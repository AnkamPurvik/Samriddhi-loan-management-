import express from 'express';
const { Router } = express;
import { z } from 'zod';
import { eq, desc, asc, and, inArray, ne } from 'drizzle-orm';
import crypto from 'crypto';
import { db } from '../../db/index.ts';
import {
  businesses,
  institutions,
  loanProducts,
  loans,
  loanTermsVersions,
  repaymentSchedules,
  payments,
  paymentAllocations,
  loanApplications,
  loanDocuments,
  loanStateHistory,
  sourceEvidence,
  transactions,
  auditLogs,
  outboxEvents,
  notifications,
  vendors,
} from '../../db/schema.ts';
import {
  requireAuth,
  assertBusinessAccess,
  resolveInstitutionForUser,
  type AuthedRequest,
} from '../services/sessionAuth.ts';
import {
  rupeesToPaise,
  generateAmortizationSchedulePaise,
  evaluatePaymentMatch,
  formatPaiseINR,
} from '../engine/financialEngine.ts';
import {
  savePrivateObject,
  readPrivateObject,
  generateSignedDownloadUrl,
  verifySignedDownloadParams,
} from '../services/privateVault.ts';
import { triggerOutboxProcessing } from '../worker/outboxWorker.ts';
import { serverResponseCache } from '../services/responseCache.ts';
import { ensureDemoDataSeeded } from '../services/seedService.ts';

export const loansAndPaymentsRouter = Router();

// 1. GET /api/v1/institutions/public (Active institutions & loan products for Vendor application & consent pickers)
loansAndPaymentsRouter.get('/institutions/public', requireAuth, async (_req, res) => {
  try {
    const cacheKey = 'institutions:public';
    const cached = serverResponseCache.get<{ institutions: unknown[] }>(cacheKey);
    if (cached) {
      res.setHeader('Cache-Control', 'private, max-age=30, stale-while-revalidate=60');
      res.setHeader('X-Cache', 'HIT');
      return res.json(cached);
    }

    let [instRows, productRows] = await Promise.all([
      db.select().from(institutions).where(eq(institutions.status, 'ACTIVE')),
      db.select().from(loanProducts).where(eq(loanProducts.isActive, true)),
    ]);

    if (instRows.length === 0) {
      await ensureDemoDataSeeded();
      [instRows, productRows] = await Promise.all([
        db.select().from(institutions).where(eq(institutions.status, 'ACTIVE')),
        db.select().from(loanProducts).where(eq(loanProducts.isActive, true)),
      ]);
    }

    const payload = {
      institutions: instRows.map((inst) => ({
        ...inst,
        products: productRows.filter((p) => p.institutionId === inst.id),
      })),
    };
    serverResponseCache.set(cacheKey, payload, 60_000, ['institutions:public']);
    res.setHeader('Cache-Control', 'private, max-age=30, stale-while-revalidate=60');
    res.setHeader('X-Cache', 'MISS');
    return res.json(payload);
  } catch (err) {
    console.error('GET /institutions/public error:', err);
    return res.status(500).json({ error: 'Failed to load institutions.' });
  }
});

// 2. GET /api/v1/businesses/:businessId/loans (Multi-loan list with versioned terms, schedules, payments, allocations & evidence)
loansAndPaymentsRouter.get(
  '/businesses/:businessId/loans',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const { businessId } = req.params;
      if (!(await assertBusinessAccess(req.authUser!.id, businessId))) {
        return res.status(403).json({ error: 'Forbidden' });
      }

      const loanRows = await db
        .select()
        .from(loans)
        .where(eq(loans.businessId, businessId))
        .orderBy(desc(loans.createdAt));

      if (loanRows.length === 0) {
        return res.json({ loans: [] });
      }

      const loanIds = loanRows.map((l) => l.id);
      const [termsRows, schedRows, paymentRows, evidenceRows] = await Promise.all([
        db
          .select()
          .from(loanTermsVersions)
          .where(inArray(loanTermsVersions.loanId, loanIds))
          .orderBy(desc(loanTermsVersions.versionNumber)),
        db
          .select()
          .from(repaymentSchedules)
          .where(inArray(repaymentSchedules.loanId, loanIds))
          .orderBy(asc(repaymentSchedules.installmentNumber)),
        db
          .select()
          .from(payments)
          .where(inArray(payments.loanId, loanIds))
          .orderBy(desc(payments.createdAt)),
        db.select().from(sourceEvidence).where(inArray(sourceEvidence.loanId, loanIds)),
      ]);

      const paymentIds = paymentRows.map((p) => p.id);
      const allocationRows =
        paymentIds.length > 0
          ? await db
              .select()
              .from(paymentAllocations)
              .where(inArray(paymentAllocations.paymentId, paymentIds))
          : [];

      const enriched = loanRows.map((loan) => ({
        ...loan,
        termsVersions: termsRows.filter((t) => t.loanId === loan.id),
        schedule: schedRows.filter((s) => s.loanId === loan.id),
        payments: paymentRows
          .filter((p) => p.loanId === loan.id)
          .map((p) => ({
            ...p,
            allocations: allocationRows.filter((a) => a.paymentId === p.id),
          })),
        sourceEvidence: evidenceRows.filter((e) => e.loanId === loan.id),
      }));

      return res.json({ loans: enriched });
    } catch (err) {
      console.error('GET /loans error:', err);
      return res.status(500).json({ error: 'Failed to load loans.' });
    }
  }
);

// 3. POST /api/v1/loans (Add Existing Loan — V2 Loans / Onboarding)
const addExistingLoanSchema = z.object({
  businessId: z.string().uuid(),
  lenderName: z.string().trim().min(2).max(120),
  loanPurpose: z.string().trim().min(2).max(160).default('Working Capital'),
  loanStructure: z.enum(['MICROLOAN', 'TERM_LOAN', 'REVOLVING_CREDIT']).default('MICROLOAN'),
  interestMethod: z.enum(['REDUCING_BALANCE', 'FLAT']).default('REDUCING_BALANCE'),
  sanctionedPrincipalRupees: z.number().positive().max(50000000),
  processingFeePct: z.number().min(0).max(15).default(2),
  annualInterestRatePct: z.number().min(0).max(60),
  tenureMonths: z.number().int().min(1).max(120),
  frequency: z.enum(['WEEKLY', 'BIWEEKLY', 'MONTHLY']).default('MONTHLY'),
  disbursedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

loansAndPaymentsRouter.post('/loans', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const parsed = addExistingLoanSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid loan fields.', issues: parsed.error.issues });
    }
    const input = parsed.data;
    if (!(await assertBusinessAccess(req.authUser!.id, input.businessId))) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const [biz] = await db
      .select()
      .from(businesses)
      .where(eq(businesses.id, input.businessId))
      .limit(1);
    if (!biz) return res.status(404).json({ error: 'Business not found.' });

    const { termsSnapshot, schedule } = generateAmortizationSchedulePaise({
      sanctionedPrincipalPaise: rupeesToPaise(input.sanctionedPrincipalRupees),
      annualInterestRatePct: input.annualInterestRatePct,
      tenureMonths: input.tenureMonths,
      processingFeePct: input.processingFeePct,
      interestMethod: input.interestMethod,
      frequency: input.frequency,
      startDate: input.disbursedDate,
    });

    const loanCode = `LN-EXT-${crypto.randomInt(1000, 9999)}`;

    const createdLoan = await db.transaction(async (tx) => {
      const [loan] = await tx
        .insert(loans)
        .values({
          loanCode,
          vendorId: biz.vendorId,
          businessId: biz.id,
          lenderName: input.lenderName,
          loanPurpose: input.loanPurpose,
          loanStructure: input.loanStructure,
          interestMethod: input.interestMethod,
          sanctionedPrincipalPaise: termsSnapshot.sanctionedPrincipalPaise,
          processingFeePaise: termsSnapshot.processingFeePaise,
          disbursedAmountPaise: termsSnapshot.disbursedAmountPaise,
          outstandingPrincipalPaise: termsSnapshot.sanctionedPrincipalPaise,
          annualInterestRatePct: input.annualInterestRatePct.toFixed(2),
          tenureMonths: input.tenureMonths,
          frequency: input.frequency,
          status: 'DISBURSED',
          sourceType: 'EXTERNAL_SELF_REPORTED',
          disbursedDate: input.disbursedDate,
        })
        .returning();

      const [terms] = await tx
        .insert(loanTermsVersions)
        .values({
          loanId: loan.id,
          versionNumber: 1,
          termsSnapshot,
          effectiveFrom: input.disbursedDate,
        })
        .returning();

      await tx.insert(repaymentSchedules).values(
        schedule.map((s) => ({
          loanId: loan.id,
          termsVersionId: terms.id,
          installmentNumber: s.installmentNumber,
          dueDate: s.dueDate,
          frequency: input.frequency,
          principalDuePaise: s.principalDuePaise,
          interestDuePaise: s.interestDuePaise,
          feesDuePaise: s.feesDuePaise,
          totalDuePaise: s.totalDuePaise,
          status: 'SCHEDULED',
        }))
      );

      await tx.insert(sourceEvidence).values({
        loanId: loan.id,
        evidenceType: 'REPAYMENT_SCHEDULE',
        verificationSource: 'SELF_REPORTED',
        verifiedStatus: 'SELF_DECLARED',
      });

      await tx.insert(loanStateHistory).values({
        loanId: loan.id,
        fromStatus: null,
        toStatus: 'DISBURSED',
        actorUserId: req.authUser!.id,
        actorRole: req.authUser!.role,
        note: 'Existing external loan added by vendor.',
      });

      await tx.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'EXISTING_LOAN_CAPTURED',
        entityType: 'LOAN',
        entityId: loan.id,
        metadata: { loanCode, lenderName: input.lenderName, principalPaise: termsSnapshot.sanctionedPrincipalPaise },
      });

      await tx.insert(outboxEvents).values({
        eventType: 'PAYMENT_RECONCILED',
        aggregateType: 'LOAN',
        aggregateId: loan.id,
        payload: { businessId: biz.id, loanId: loan.id },
        state: 'PENDING',
      });

      return loan;
    });

    await triggerOutboxProcessing();
    return res.status(201).json({ loan: createdLoan, termsSnapshot, schedule });
  } catch (err) {
    console.error('POST /loans error:', err);
    return res.status(500).json({ error: 'Failed to save existing loan.' });
  }
});

// 4. Loan Applications & Private Document Upload (V2 Loans -> Loan Applications)
loansAndPaymentsRouter.get(
  '/businesses/:businessId/loan-applications',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const { businessId } = req.params;
      if (!(await assertBusinessAccess(req.authUser!.id, businessId))) {
        return res.status(403).json({ error: 'Forbidden' });
      }

      const apps = await db
        .select()
        .from(loanApplications)
        .where(eq(loanApplications.businessId, businessId))
        .orderBy(desc(loanApplications.createdAt));

      if (apps.length === 0) return res.json({ applications: [] });

      const appIds = apps.map((a) => a.id);
      const [docs, history, instRows] = await Promise.all([
        db.select().from(loanDocuments).where(inArray(loanDocuments.applicationId, appIds)),
        db
          .select()
          .from(loanStateHistory)
          .where(inArray(loanStateHistory.applicationId, appIds))
          .orderBy(asc(loanStateHistory.createdAt)),
        db.select().from(institutions),
      ]);

      const enriched = apps.map((a) => ({
        ...a,
        institutionName: instRows.find((i) => i.id === a.institutionId)?.name || 'Partner Lender',
        documents: docs.filter((d) => d.applicationId === a.id),
        stateHistory: history.filter((h) => h.applicationId === a.id),
      }));

      return res.json({ applications: enriched });
    } catch (err) {
      console.error('GET /loan-applications error:', err);
      return res.status(500).json({ error: 'Failed to load loan applications.' });
    }
  }
);

const createApplicationSchema = z.object({
  businessId: z.string().uuid(),
  institutionId: z.string().uuid(),
  productId: z.string().uuid().optional(),
  requestedAmountRupees: z.number().positive().max(50000000),
  tenureMonths: z.number().int().min(1).max(60),
  purpose: z.string().trim().min(3).max(200),
  equipmentRupees: z.number().min(0).default(0),
  inventoryRupees: z.number().min(0).default(0),
  workingCapitalRupees: z.number().min(0).default(0),
  submitImmediately: z.boolean().default(true),
});

loansAndPaymentsRouter.post('/loan-applications', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const parsed = createApplicationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid application fields.', issues: parsed.error.issues });
    }
    const input = parsed.data;
    if (!(await assertBusinessAccess(req.authUser!.id, input.businessId))) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const [biz] = await db
      .select()
      .from(businesses)
      .where(eq(businesses.id, input.businessId))
      .limit(1);
    if (!biz) return res.status(404).json({ error: 'Business not found.' });

    const initialStatus = input.submitImmediately ? 'SUBMITTED' : 'DRAFT';
    const appCode = `APP-2026-${crypto.randomInt(100, 999)}`;

    const created = await db.transaction(async (tx) => {
      const [app] = await tx
        .insert(loanApplications)
        .values({
          applicationCode: appCode,
          vendorId: biz.vendorId,
          businessId: biz.id,
          institutionId: input.institutionId,
          productId: input.productId || null,
          requestedAmountPaise: rupeesToPaise(input.requestedAmountRupees),
          tenureMonths: input.tenureMonths,
          purpose: input.purpose,
          useOfFunds: {
            equipmentPaise: rupeesToPaise(input.equipmentRupees),
            inventoryPaise: rupeesToPaise(input.inventoryRupees),
            workingCapitalPaise: rupeesToPaise(input.workingCapitalRupees),
          },
          status: initialStatus,
        })
        .returning();

      await tx.insert(loanStateHistory).values({
        applicationId: app.id,
        fromStatus: null,
        toStatus: initialStatus,
        actorUserId: req.authUser!.id,
        actorRole: req.authUser!.role,
        note:
          initialStatus === 'SUBMITTED'
            ? 'Application submitted by vendor.'
            : 'Draft application saved.',
      });

      await tx.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'LOAN_APPLICATION_CREATED',
        entityType: 'LOAN_APPLICATION',
        entityId: app.id,
        metadata: { applicationCode: appCode, status: initialStatus },
      });

      return app;
    });

    serverResponseCache.invalidateTag(`inst:${input.institutionId}`);
    return res.status(201).json({ application: created });
  } catch (err) {
    console.error('POST /loan-applications error:', err);
    return res.status(500).json({ error: 'Failed to submit loan application.' });
  }
});

// 5. Private Document Upload -> Server Private Vault (base64 payload, max 2MB)
const uploadDocSchema = z.object({
  documentType: z.enum(['KYC_ID', 'SHOP_LICENSE', 'BANK_STATEMENT', 'RECEIPT', 'CONTRACT']),
  fileName: z.string().trim().min(3).max(120),
  mimeType: z
    .enum(['application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'text/csv'])
    .default('text/plain'),
  contentBase64: z.string().min(4).max(3_000_000),
});

loansAndPaymentsRouter.post(
  '/loan-applications/:id/documents',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      const parsed = uploadDocSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid document upload payload.' });
      }

      const [app] = await db
        .select()
        .from(loanApplications)
        .where(eq(loanApplications.id, req.params.id))
        .limit(1);
      if (!app) return res.status(404).json({ error: 'Application not found.' });

      if (!(await assertBusinessAccess(req.authUser!.id, app.businessId))) {
        return res.status(403).json({ error: 'Forbidden' });
      }

      const buf = Buffer.from(parsed.data.contentBase64, 'base64');
      if (buf.length > 2 * 1024 * 1024) {
        return res.status(413).json({ error: 'Document exceeds 2MB size limit.' });
      }

      const saved = await savePrivateObject({
        folder: 'loan-documents',
        fileName: parsed.data.fileName,
        contentBuffer: buf,
        contentType: parsed.data.mimeType,
      });

      const [docRow] = await db
        .insert(loanDocuments)
        .values({
          applicationId: app.id,
          uploadedByUserId: req.authUser!.id,
          documentType: parsed.data.documentType,
          fileName: parsed.data.fileName,
          mimeType: parsed.data.mimeType,
          sizeBytes: saved.sizeBytes,
          privateObjectKey: saved.privateObjectKey,
          reviewStatus: 'PENDING',
        })
        .returning();

      serverResponseCache.invalidateTag(`inst:${app.institutionId}`);
      return res.status(201).json({ document: docRow });
    } catch (err) {
      console.error('POST /documents error:', err);
      return res.status(500).json({ error: 'Failed to store private document.' });
    }
  }
);

// 6. Short-Lived Signed URL Minting & Verified Download
const UUID_HEX_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

loansAndPaymentsRouter.get('/vault/signed-url', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const documentId = String(req.query.documentId || '');
    if (!UUID_HEX_RE.test(documentId)) {
      return res.status(400).json({ error: 'Valid documentId UUID query parameter is required.' });
    }

    const [docRow] = await db
      .select()
      .from(loanDocuments)
      .where(eq(loanDocuments.id, documentId))
      .limit(1);
    if (!docRow) return res.status(404).json({ error: 'Document not found.' });

    const [app] = await db
      .select()
      .from(loanApplications)
      .where(eq(loanApplications.id, docRow.applicationId))
      .limit(1);
    if (!app) return res.status(404).json({ error: 'Parent application not found.' });

    // Object Permission Check: Vendor owner, assigned Lender Institution member, or Platform Admin
    const isVendorOwner = await assertBusinessAccess(req.authUser!.id, app.businessId);
    const lenderInstId = await resolveInstitutionForUser(req.authUser!.id);
    const isAssignedLender = lenderInstId !== null && lenderInstId === app.institutionId;
    const isAdmin = req.authUser!.role === 'PLATFORM_ADMIN';

    if (!isVendorOwner && !isAssignedLender && !isAdmin) {
      return res.status(403).json({ error: 'Forbidden: No access to this private document.' });
    }

    const signed = await generateSignedDownloadUrl({
      privateObjectKey: docRow.privateObjectKey,
      actorUserId: req.authUser!.id,
      mimeType: docRow.mimeType,
      downloadName: docRow.fileName,
      ttlSeconds: 180,
    });

    return res.json(signed);
  } catch (err) {
    console.error('GET /vault/signed-url error:', err);
    return res.status(500).json({ error: 'Failed to generate signed URL.' });
  }
});

loansAndPaymentsRouter.get('/vault/download', async (req, res) => {
  try {
    const key = String(req.query.key || '');
    const uid = String(req.query.uid || '');
    const exp = String(req.query.exp || '');
    const mime = String(req.query.mime || 'application/octet-stream');
    const name = String(req.query.name || 'download');
    const sig = String(req.query.sig || '');

    if (!(await verifySignedDownloadParams({ key, uid, exp, mime, name, sig }))) {
      return res.status(403).json({ error: 'Signed download URL is invalid or has expired.' });
    }

    const fileBuf = await readPrivateObject(key);
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(fileBuf);
  } catch (err) {
    console.error('GET /vault/download error:', err);
    return res.status(404).json({ error: 'Private object unavailable.' });
  }
});

// 7. POST /api/v1/payments (Vendor self-reports payment -> VENDOR_REPORTED; NEVER proof of lender receipt!)
const reportPaymentSchema = z.object({
  loanId: z.string().uuid(),
  scheduleId: z.string().uuid().optional(),
  amountRupees: z.number().positive().max(50000000),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  paymentMode: z.enum(['UPI', 'CASH', 'BANK_TRANSFER']).default('UPI'),
  referenceNumber: z.string().trim().min(3).max(80),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
});

loansAndPaymentsRouter.post('/payments', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const parsed = reportPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid payment amount, reference, and date are required.' });
    }
    const input = parsed.data;

    const [loan] = await db.select().from(loans).where(eq(loans.id, input.loanId)).limit(1);
    if (!loan) return res.status(404).json({ error: 'Loan not found.' });
    if (loan.status !== 'DISBURSED') {
      return res.status(400).json({
        error: `Repayments can only be recorded for DISBURSED loans (current status: ${loan.status}).`,
      });
    }
    if (!(await assertBusinessAccess(req.authUser!.id, loan.businessId))) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    if (input.idempotencyKey) {
      const existing = await db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.idempotencyKey, input.idempotencyKey),
            eq(payments.loanId, loan.id),
            eq(payments.vendorId, loan.vendorId)
          )
        )
        .limit(1);
      if (existing.length > 0) {
        return res.status(200).json({ payment: existing[0], deduplicated: true });
      }
    }

    if (input.scheduleId) {
      const [targetSched] = await db
        .select({ id: repaymentSchedules.id })
        .from(repaymentSchedules)
        .where(
          and(
            eq(repaymentSchedules.id, input.scheduleId),
            eq(repaymentSchedules.loanId, loan.id)
          )
        )
        .limit(1);
      if (!targetSched) {
        return res.status(400).json({ error: 'Selected schedule installment does not belong to this loan.' });
      }
    }

    const dupRef = await db
      .select({ id: payments.id })
      .from(payments)
      .where(
        and(
          eq(payments.loanId, loan.id),
          eq(payments.referenceNumber, input.referenceNumber),
          ne(payments.status, 'REVERSED')
        )
      )
      .limit(1);
    if (dupRef.length > 0) {
      return res.status(409).json({
        error: `Reference "${input.referenceNumber}" is already reported on this loan.`,
      });
    }

    const amountPaise = rupeesToPaise(input.amountRupees);
    const loanScheds = await db
      .select({
        totalDuePaise: repaymentSchedules.totalDuePaise,
        paidTotalPaise: repaymentSchedules.paidTotalPaise,
        status: repaymentSchedules.status,
      })
      .from(repaymentSchedules)
      .where(eq(repaymentSchedules.loanId, loan.id));

    const schedRemainingPaise = loanScheds
      .filter((s) => s.status !== 'CONFIRMED')
      .reduce((sum, s) => sum + Math.max(0, s.totalDuePaise - s.paidTotalPaise), 0);
    const maxPayablePaise =
      loanScheds.length > 0 ? schedRemainingPaise : loan.outstandingPrincipalPaise;

    if (amountPaise > maxPayablePaise) {
      return res.status(400).json({
        error: `Payment amount (${formatPaiseINR(amountPaise)}) exceeds remaining loan balance (${formatPaiseINR(maxPayablePaise)}).`,
      });
    }

    const createdPayment = await db.transaction(async (tx) => {
      const [pmt] = await tx
        .insert(payments)
        .values({
          loanId: loan.id,
          scheduleId: input.scheduleId || null,
          vendorId: loan.vendorId,
          amountPaise,
          paymentDate: input.paymentDate,
          paymentMode: input.paymentMode,
          referenceNumber: input.referenceNumber,
          status: 'VENDOR_REPORTED',
          idempotencyKey: input.idempotencyKey || null,
          reconciliationNote: 'Vendor self-entry awaiting lender or provider confirmation.',
        })
        .returning();

      if (input.scheduleId) {
        await tx
          .update(repaymentSchedules)
          .set({ status: 'VENDOR_REPORTED', updatedAt: new Date() })
          .where(
            and(
              eq(repaymentSchedules.id, input.scheduleId),
              eq(repaymentSchedules.loanId, loan.id)
            )
          );
      }

      // Record cashbook outflow strictly as LOAN_REPAYMENT (never BUSINESS_EXPENSE!)
      await tx.insert(transactions).values({
        businessId: loan.businessId,
        vendorId: loan.vendorId,
        entryDate: input.paymentDate,
        type: 'LOAN_REPAYMENT',
        paymentMode: input.paymentMode,
        categoryName: 'Loan Installment',
        description: `Reported repayment ${loan.loanCode} (Ref: ${input.referenceNumber})`,
        amountPaise,
        isHouseholdDraw: false,
        provenance: 'MANUAL',
        referenceId: pmt.id,
        status: 'POSTED',
      });

      await tx.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'PAYMENT_VENDOR_REPORTED',
        entityType: 'PAYMENT',
        entityId: pmt.id,
        metadata: { loanCode: loan.loanCode, amountPaise, referenceNumber: input.referenceNumber },
      });

      return pmt;
    });

    if (loan.institutionId) {
      serverResponseCache.invalidateTag(`inst:${loan.institutionId}`);
    } else {
      serverResponseCache.invalidateTag('lender:all');
    }

    return res.status(201).json({
      payment: createdPayment,
      notice:
        'Recorded as VENDOR_REPORTED. Outstanding principal updates only after lender/provider confirmation.',
    });
  } catch (err) {
    console.error('POST /payments error:', err);
    return res.status(500).json({ error: 'Failed to record vendor payment.' });
  }
});

// 8. POST /api/v1/payments/provider-callback (Signed Provider Callback Simulator -> 3-Way Match Engine)
const providerCallbackSchema = z.object({
  paymentId: z.string().uuid(),
  providerCallbackId: z.string().trim().min(3).max(100),
  providerReference: z.string().trim().min(2).max(80),
  confirmedAmountRupees: z.number().positive().max(50000000),
});

loansAndPaymentsRouter.post(
  '/payments/provider-callback',
  requireAuth,
  async (req: AuthedRequest, res) => {
    try {
      if (
        req.authUser!.role !== 'LENDER_OFFICER' &&
        req.authUser!.role !== 'LENDER_ADMIN' &&
        req.authUser!.role !== 'PLATFORM_ADMIN'
      ) {
        return res
          .status(403)
          .json({ error: 'Only Lender Officers or Admins can dispatch provider callbacks.' });
      }

      const parsed = providerCallbackSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid provider callback payload.' });
      }
      const input = parsed.data;

      const instId =
        req.authUser!.role === 'PLATFORM_ADMIN'
          ? null
          : await resolveInstitutionForUser(req.authUser!.id);

      const CALLBACK_ELIGIBLE = new Set(['VENDOR_REPORTED', 'NEEDS_REVIEW']);

      const txResult = await db.transaction(async (tx) => {
        const existingCallback = await tx
          .select()
          .from(payments)
          .where(eq(payments.providerCallbackId, input.providerCallbackId))
          .limit(1);

        const [payment] = await tx
          .select()
          .from(payments)
          .where(eq(payments.id, input.paymentId))
          .for('update')
          .limit(1);
        if (!payment) return { errorStatus: 404 as const, errorMsg: 'Payment not found.' };

        const [loan] = await tx
          .select()
          .from(loans)
          .where(eq(loans.id, payment.loanId))
          .for('update')
          .limit(1);
        if (!loan) return { errorStatus: 404 as const, errorMsg: 'Loan not found.' };

        if (req.authUser!.role !== 'PLATFORM_ADMIN' && loan.institutionId !== instId) {
          return {
            errorStatus: 403 as const,
            errorMsg: 'Forbidden: Loan belongs to another institution.',
          };
        }

        if (existingCallback.length > 0) {
          return {
            earlyStatus: 200 as const,
            body: {
              outcome: 'DUPLICATE_IGNORED' as const,
              reason: `Provider callback ${input.providerCallbackId} was already processed (idempotent).`,
              payment,
            },
          };
        }

        if (!CALLBACK_ELIGIBLE.has(payment.status)) {
          return {
            errorStatus: 409 as const,
            errorMsg: `Conflict: Payment in status ${payment.status} cannot accept provider callback.`,
          };
        }

        const schedules = await tx
          .select()
          .from(repaymentSchedules)
          .where(eq(repaymentSchedules.loanId, loan.id))
          .orderBy(asc(repaymentSchedules.installmentNumber))
          .for('update');

        const openSchedules = schedules
          .filter((s) => s.status !== 'CONFIRMED')
          .map((s) => ({
            id: s.id,
            installmentNumber: s.installmentNumber,
            dueDate: s.dueDate,
            feesRemainingPaise: Math.max(0, s.feesDuePaise - s.paidFeesPaise),
            interestRemainingPaise: Math.max(0, s.interestDuePaise - s.paidInterestPaise),
            principalRemainingPaise: Math.max(0, s.principalDuePaise - s.paidPrincipalPaise),
          }));

        const match = evaluatePaymentMatch({
          existingCallbackIds: existingCallback.map((c) => c.providerCallbackId || ''),
          providerCallbackId: input.providerCallbackId,
          reportedReference: payment.referenceNumber,
          providerReference: input.providerReference,
          reportedAmountPaise: payment.amountPaise,
          confirmedAmountPaise: rupeesToPaise(input.confirmedAmountRupees),
          openSchedules,
          allowMultiInstallmentAllocation: true,
        });

        if (match.outcome === 'DUPLICATE_IGNORED') {
          return {
            earlyStatus: 200 as const,
            body: { outcome: 'DUPLICATE_IGNORED' as const, reason: match.reason, payment },
          };
        }

        const [vendor] = await tx
          .select()
          .from(vendors)
          .where(eq(vendors.id, loan.vendorId))
          .limit(1);

        const [updatedPayment] = await tx
          .update(payments)
          .set({
            status: match.outcome,
            confirmedAmountPaise: rupeesToPaise(input.confirmedAmountRupees),
            providerCallbackId: input.providerCallbackId,
            reconciliationNote: match.reason,
            reconciledByUserId: req.authUser!.id,
            reconciledAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(payments.id, payment.id))
          .returning();

        if (match.outcome === 'NEEDS_REVIEW') {
          if (payment.scheduleId) {
            await tx
              .update(repaymentSchedules)
              .set({ status: 'NEEDS_REVIEW', updatedAt: new Date() })
              .where(eq(repaymentSchedules.id, payment.scheduleId));
          }
        } else {
          // CONFIRMED or PARTIAL -> write payment_allocations + update schedules + reduce outstanding_principal
          for (const alloc of match.allocations) {
            await tx.insert(paymentAllocations).values({
              paymentId: payment.id,
              scheduleId: alloc.scheduleId,
              allocatedFeesPaise: alloc.allocatedFeesPaise,
              allocatedInterestPaise: alloc.allocatedInterestPaise,
              allocatedPrincipalPaise: alloc.allocatedPrincipalPaise,
              allocatedTotalPaise: alloc.allocatedTotalPaise,
            });

            const origSched = schedules.find((s) => s.id === alloc.scheduleId)!;
            await tx
              .update(repaymentSchedules)
              .set({
                paidFeesPaise: origSched.paidFeesPaise + alloc.allocatedFeesPaise,
                paidInterestPaise: origSched.paidInterestPaise + alloc.allocatedInterestPaise,
                paidPrincipalPaise: origSched.paidPrincipalPaise + alloc.allocatedPrincipalPaise,
                paidTotalPaise: origSched.paidTotalPaise + alloc.allocatedTotalPaise,
                status: alloc.resultingScheduleStatus,
                updatedAt: new Date(),
              })
              .where(eq(repaymentSchedules.id, alloc.scheduleId));
          }

          // Zero-floor guard on outstanding principal
          const nextOutstanding = Math.max(
            0,
            loan.outstandingPrincipalPaise - match.totalAllocatedPrincipalPaise
          );
          const refreshedSchedules = await tx
            .select()
            .from(repaymentSchedules)
            .where(eq(repaymentSchedules.loanId, loan.id));
          const allConfirmed =
            refreshedSchedules.length > 0 &&
            refreshedSchedules.every((s) => s.status === 'CONFIRMED');
          const shouldClose = nextOutstanding === 0 && allConfirmed;

          await tx
            .update(loans)
            .set({
              outstandingPrincipalPaise: nextOutstanding,
              status: shouldClose ? 'CLOSED' : loan.status,
              closedDate: shouldClose ? new Date().toISOString().slice(0, 10) : loan.closedDate,
              updatedAt: new Date(),
            })
            .where(eq(loans.id, loan.id));
        }

        if (vendor) {
          await tx.insert(notifications).values({
            userId: vendor.userId,
            businessId: loan.businessId,
            channel: 'IN_APP',
            severity: match.outcome === 'NEEDS_REVIEW' ? 'warning' : 'success',
            title:
              match.outcome === 'CONFIRMED'
                ? `Payment Confirmed (${loan.loanCode})`
                : match.outcome === 'PARTIAL'
                  ? `Partial Payment Allocated (${loan.loanCode})`
                  : `Payment Exception Flagged (${loan.loanCode})`,
            message: match.reason,
            status: 'DELIVERED',
            actionRoute: '/app/loans',
          });
        }

        await tx.insert(auditLogs).values({
          actorUserId: req.authUser!.id,
          actorName: req.authUser!.fullName,
          actorRole: req.authUser!.role,
          action: `PAYMENT_CALLBACK_${match.outcome}`,
          entityType: 'PAYMENT',
          entityId: payment.id,
          metadata: {
            providerCallbackId: input.providerCallbackId,
            confirmedAmount: formatPaiseINR(rupeesToPaise(input.confirmedAmountRupees)),
            allocationsCount: match.allocations.length,
          },
        });

        await tx.insert(outboxEvents).values({
          eventType: 'PAYMENT_RECONCILED',
          aggregateType: 'PAYMENT',
          aggregateId: payment.id,
          payload: { businessId: loan.businessId, loanId: loan.id, outcome: match.outcome },
          state: 'PENDING',
        });

        return {
          institutionId: loan.institutionId,
          body: { outcome: match.outcome, reason: match.reason, payment: updatedPayment, match },
        };
      });

      if ('errorStatus' in txResult && txResult.errorStatus) {
        return res.status(txResult.errorStatus).json({ error: txResult.errorMsg });
      }
      if ('earlyStatus' in txResult && txResult.earlyStatus) {
        return res.status(txResult.earlyStatus).json(txResult.body);
      }

      if (txResult.institutionId) {
        serverResponseCache.invalidateTag(`inst:${txResult.institutionId}`);
      } else {
        serverResponseCache.invalidateTag('lender:all');
      }
      await triggerOutboxProcessing();
      return res.json(txResult.body);
    } catch (err) {
      console.error('POST /payments/provider-callback error:', err);
      return res.status(500).json({ error: 'Provider callback reconciliation failed.' });
    }
  }
);

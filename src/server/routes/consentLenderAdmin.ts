import { Router } from 'express';
import { z } from 'zod';
import { eq, desc, asc, and, isNull, inArray } from 'drizzle-orm';
import crypto from 'crypto';
import { db } from '../../db/index.ts';
import {
  users,
  vendors,
  businesses,
  institutions,
  institutionMembers,
  loanProducts,
  loans,
  loanTermsVersions,
  repaymentSchedules,
  payments,
  paymentAllocations,
  loanApplications,
  loanDocuments,
  loanStateHistory,
  transactions,
  consents,
  consentAccessEvents,
  auditLogs,
  outboxEvents,
  notifications,
  supportTickets,
  financialSummaries,
} from '../../db/schema.ts';
import {
  requireAuth,
  requireRole,
  assertBusinessAccess,
  resolveInstitutionForUser,
  type AuthedRequest,
} from '../services/sessionAuth.ts';
import {
  rupeesToPaise,
  generateAmortizationSchedulePaise,
  evaluatePaymentMatch,
} from '../engine/financialEngine.ts';
import { recomputeBusinessIntelligence, processOutboxBatchOnce } from '../worker/outboxWorker.ts';
import { resetDemoData } from '../services/seedService.ts';

export const consentLenderAdminRouter = Router();

// In-memory cache for consented borrower summaries (immediately invalidated on DELETE /consents/:id!)
const consentedSummaryCache = new Map<string, { data: unknown; expiresAt: number }>();

function invalidateConsentCache(businessId: string, institutionId?: string) {
  for (const key of consentedSummaryCache.keys()) {
    if (key.startsWith(`${businessId}:`) && (!institutionId || key.endsWith(`:${institutionId}`))) {
      consentedSummaryCache.delete(key);
    }
  }
}

// ============================================================================
// CONSENT MANAGEMENT (V4 Reports & Sharing)
// ============================================================================

consentLenderAdminRouter.get('/consents', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const [vendor] = await db
      .select()
      .from(vendors)
      .where(eq(vendors.userId, req.authUser!.id))
      .limit(1);
    if (!vendor) return res.json({ consents: [], accessEvents: [] });

    const [consentRows, eventRows, instRows, bizRows] = await Promise.all([
      db
        .select()
        .from(consents)
        .where(eq(consents.vendorId, vendor.id))
        .orderBy(desc(consents.createdAt)),
      db
        .select()
        .from(consentAccessEvents)
        .where(eq(consentAccessEvents.vendorId, vendor.id))
        .orderBy(desc(consentAccessEvents.createdAt))
        .limit(50),
      db.select().from(institutions),
      db.select().from(businesses).where(eq(businesses.vendorId, vendor.id)),
    ]);

    return res.json({
      consents: consentRows.map((c) => ({
        ...c,
        institutionName: instRows.find((i) => i.id === c.institutionId)?.name || 'Institution',
        businessName: bizRows.find((b) => b.id === c.businessId)?.businessName || 'Business',
      })),
      accessEvents: eventRows.map((e) => ({
        ...e,
        institutionName: instRows.find((i) => i.id === e.institutionId)?.name || 'Institution',
      })),
    });
  } catch (err) {
    console.error('GET /consents error:', err);
    return res.status(500).json({ error: 'Failed to load consents.' });
  }
});

const createConsentSchema = z.object({
  businessId: z.string().uuid(),
  institutionId: z.string().uuid(),
  purpose: z.enum(['LOAN_UNDERWRITING', 'REPAYMENT_MONITORING', 'RENEWAL_REVIEW']),
  allowedScopes: z
    .array(
      z.enum([
        'AGGREGATED_REVENUE',
        'OPERATING_EXPENSES',
        'REPAYMENT_HISTORY',
        'READINESS_STATUS',
        'HOUSEHOLD_DRAWS',
      ])
    )
    .min(1),
  includeHouseholdWithdrawals: z.boolean().default(false),
  periodDays: z.number().int().min(7).max(365).default(90),
});

consentLenderAdminRouter.post('/consents', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const parsed = createConsentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid consent configuration.' });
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

    // Exclude HOUSEHOLD_DRAWS unless explicitly opted in
    const finalScopes = input.includeHouseholdWithdrawals
      ? Array.from(new Set([...input.allowedScopes, 'HOUSEHOLD_DRAWS']))
      : input.allowedScopes.filter((s) => s !== 'HOUSEHOLD_DRAWS');

    const expiresAt = new Date(Date.now() + input.periodDays * 24 * 60 * 60 * 1000);

    const created = await db.transaction(async (tx) => {
      // Revoke older active consent for same business + institution so the latest scope governs cleanly
      await tx
        .update(consents)
        .set({ revokedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(consents.businessId, input.businessId),
            eq(consents.institutionId, input.institutionId),
            isNull(consents.revokedAt)
          )
        );

      const [row] = await tx
        .insert(consents)
        .values({
          vendorId: biz.vendorId,
          businessId: input.businessId,
          institutionId: input.institutionId,
          purpose: input.purpose,
          allowedScopes: finalScopes,
          includeHouseholdWithdrawals: input.includeHouseholdWithdrawals,
          periodDays: input.periodDays,
          expiresAt,
        })
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'CONSENT_GRANTED',
        entityType: 'CONSENT',
        entityId: row.id,
        metadata: {
          institutionId: input.institutionId,
          purpose: input.purpose,
          allowedScopes: finalScopes,
          includeHouseholdWithdrawals: input.includeHouseholdWithdrawals,
        },
      });

      return row;
    });

    invalidateConsentCache(input.businessId, input.institutionId);
    return res.status(201).json({ consent: created });
  } catch (err) {
    console.error('POST /consents error:', err);
    return res.status(500).json({ error: 'Failed to grant consent.' });
  }
});

// DELETE /api/v1/consents/:id -> Immediate revocation + cache invalidation + block future reads
consentLenderAdminRouter.delete('/consents/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const [consent] = await db
      .select()
      .from(consents)
      .where(eq(consents.id, req.params.id))
      .limit(1);
    if (!consent) return res.status(404).json({ error: 'Consent not found.' });

    if (!(await assertBusinessAccess(req.authUser!.id, consent.businessId))) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const revokedAt = new Date();
    const [updated] = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(consents)
        .set({ revokedAt, updatedAt: revokedAt })
        .where(eq(consents.id, consent.id))
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'CONSENT_REVOKED',
        entityType: 'CONSENT',
        entityId: consent.id,
        metadata: { institutionId: consent.institutionId, revokedAt: revokedAt.toISOString() },
      });

      await tx.insert(outboxEvents).values({
        eventType: 'CONSENT_REVOKED',
        aggregateType: 'CONSENT',
        aggregateId: consent.id,
        payload: { businessId: consent.businessId, institutionId: consent.institutionId },
        state: 'PENDING',
      });

      return [row];
    });

    // Immediately invalidate cached summaries
    invalidateConsentCache(consent.businessId, consent.institutionId);

    return res.json({
      consent: updated,
      message: 'Consent revoked immediately. Cached lender summaries invalidated.',
    });
  } catch (err) {
    console.error('DELETE /consents/:id error:', err);
    return res.status(500).json({ error: 'Failed to revoke consent.' });
  }
});

// ============================================================================
// LENDER WEB WORKSPACE (Institution-Scoped + Consent-Gated)
// ============================================================================

consentLenderAdminRouter.get(
  '/lender/overview',
  requireAuth,
  requireRole('LENDER_OFFICER', 'LENDER_ADMIN', 'PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const instId = await resolveInstitutionForUser(req.authUser!.id);
      if (!instId) return res.status(403).json({ error: 'No institution membership found.' });

      const [inst] = await db.select().from(institutions).where(eq(institutions.id, instId)).limit(1);
      const [instLoans, instApps, instConsents] = await Promise.all([
        db.select().from(loans).where(eq(loans.institutionId, instId)),
        db.select().from(loanApplications).where(eq(loanApplications.institutionId, instId)),
        db.select().from(consents).where(eq(consents.institutionId, instId)),
      ]);

      const loanIds = instLoans.map((l) => l.id);
      const instPayments =
        loanIds.length > 0
          ? await db.select().from(payments).where(inArray(payments.loanId, loanIds))
          : [];

      const activeLoans = instLoans.filter((l) => l.status === 'DISBURSED');
      const totalOutstandingPaise = activeLoans.reduce(
        (s, l) => s + Math.max(0, l.outstandingPrincipalPaise),
        0
      );
      const needsReviewCount = instPayments.filter((p) => p.status === 'NEEDS_REVIEW').length;
      const vendorReportedCount = instPayments.filter((p) => p.status === 'VENDOR_REPORTED').length;
      const pendingAppsCount = instApps.filter(
        (a) =>
          a.status === 'SUBMITTED' ||
          a.status === 'UNDER_REVIEW' ||
          a.status === 'DOCUMENTS_REQUIRED'
      ).length;
      const activeConsentsCount = instConsents.filter(
        (c) => !c.revokedAt && c.expiresAt.getTime() > Date.now()
      ).length;

      return res.json({
        institution: inst,
        metrics: {
          activeLoansCount: activeLoans.length,
          totalOutstandingPaise,
          pendingApplicationsCount: pendingAppsCount,
          reconciliationExceptionsCount: needsReviewCount,
          awaitingConfirmationCount: vendorReportedCount,
          activeConsentsCount,
        },
      });
    } catch (err) {
      console.error('GET /lender/overview error:', err);
      return res.status(500).json({ error: 'Failed to load lender overview.' });
    }
  }
);

consentLenderAdminRouter.get(
  '/lender/borrowers',
  requireAuth,
  requireRole('LENDER_OFFICER', 'LENDER_ADMIN', 'PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const instId = await resolveInstitutionForUser(req.authUser!.id);
      if (!instId) return res.status(403).json({ error: 'No institution membership found.' });

      const [instLoans, instApps, instConsents] = await Promise.all([
        db.select().from(loans).where(eq(loans.institutionId, instId)),
        db.select().from(loanApplications).where(eq(loanApplications.institutionId, instId)),
        db
          .select()
          .from(consents)
          .where(eq(consents.institutionId, instId))
          .orderBy(desc(consents.createdAt)),
      ]);

      const bizIdSet = new Set<string>([
        ...instLoans.map((l) => l.businessId),
        ...instApps.map((a) => a.businessId),
        ...instConsents.map((c) => c.businessId),
      ]);
      const bizIds = Array.from(bizIdSet);
      if (bizIds.length === 0) return res.json({ borrowers: [] });

      const bizRows = await db.select().from(businesses).where(inArray(businesses.id, bizIds));
      const vendorIds = Array.from(new Set(bizRows.map((b) => b.vendorId)));
      const vendorRows = await db.select().from(vendors).where(inArray(vendors.id, vendorIds));
      const userIds = Array.from(new Set(vendorRows.map((v) => v.userId)));
      const userRows = await db.select().from(users).where(inArray(users.id, userIds));

      const borrowers = bizRows.map((biz) => {
        const vendor = vendorRows.find((v) => v.id === biz.vendorId);
        const user = userRows.find((u) => u.id === vendor?.userId);
        const activeConsent = instConsents.find(
          (c) =>
            c.businessId === biz.id && !c.revokedAt && c.expiresAt.getTime() > Date.now()
        );
        const bizLoans = instLoans.filter((l) => l.businessId === biz.id);
        const bizApps = instApps.filter((a) => a.businessId === biz.id);

        return {
          businessId: biz.id,
          vendorId: biz.vendorId,
          vendorName: user?.fullName || 'Vendor',
          mobile: user?.mobile || '',
          businessName: biz.businessName,
          businessType: biz.businessType,
          location: biz.location,
          operatingYears: biz.operatingYears,
          hasActiveConsent: Boolean(activeConsent),
          consentStatus: activeConsent ? 'ACTIVE' : 'REVOKED_OR_MISSING',
          consentPurpose: activeConsent?.purpose || null,
          consentExpiresAt: activeConsent?.expiresAt || null,
          activeLoansCount: bizLoans.filter((l) => l.status === 'DISBURSED').length,
          outstandingPrincipalPaise: bizLoans
            .filter((l) => l.status === 'DISBURSED')
            .reduce((s, l) => s + Math.max(0, l.outstandingPrincipalPaise), 0),
          openApplicationsCount: bizApps.filter(
            (a) => a.status !== 'REJECTED' && a.status !== 'DISBURSED'
          ).length,
        };
      });

      return res.json({ borrowers });
    } catch (err) {
      console.error('GET /lender/borrowers error:', err);
      return res.status(500).json({ error: 'Failed to load borrower queue.' });
    }
  }
);

/**
 * HARD CONSENT-GATED LENDER READ:
 * Authentication -> Tenant Check -> Consent Guard (active, unexpired, unrevoked, scoped) -> Filtered Aggregate Summary
 * Logs EVERY allow/deny outcome in consent_access_events!
 */
consentLenderAdminRouter.get(
  '/lender/borrowers/:businessId/summary',
  requireAuth,
  requireRole('LENDER_OFFICER', 'LENDER_ADMIN', 'PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const instId = await resolveInstitutionForUser(req.authUser!.id);
      if (!instId) return res.status(403).json({ error: 'No institution membership found.' });

      const { businessId } = req.params;
      const [biz] = await db
        .select()
        .from(businesses)
        .where(eq(businesses.id, businessId))
        .limit(1);
      if (!biz) return res.status(404).json({ error: 'Borrower business not found.' });

      const requestedFields = [
        'AGGREGATED_REVENUE',
        'OPERATING_EXPENSES',
        'REPAYMENT_HISTORY',
        'READINESS_STATUS',
        'HOUSEHOLD_DRAWS',
      ];

      // 1. Check active, unrevoked, unexpired consent for this institution + business
      const consentRows = await db
        .select()
        .from(consents)
        .where(
          and(
            eq(consents.businessId, businessId),
            eq(consents.institutionId, instId),
            isNull(consents.revokedAt)
          )
        )
        .orderBy(desc(consents.createdAt))
        .limit(1);

      const activeConsent = consentRows[0];
      const isExpired = activeConsent ? activeConsent.expiresAt.getTime() <= Date.now() : true;

      if (!activeConsent || isExpired) {
        await db.insert(consentAccessEvents).values({
          consentId: activeConsent?.id || null,
          vendorId: biz.vendorId,
          businessId,
          institutionId: instId,
          actorUserId: req.authUser!.id,
          actorName: req.authUser!.fullName,
          purpose: 'BORROWER_SUMMARY_READ',
          requestedFields,
          returnedFields: [],
          blockedFields: requestedFields,
          outcome: 'DENY',
          denyReason: activeConsent ? 'CONSENT_EXPIRED' : 'CONSENT_REVOKED_OR_NOT_GRANTED',
        });

        return res.status(403).json({
          error: 'Consent Guard Denied: No active, unrevoked vendor consent for this institution.',
          code: 'CONSENT_DENIED',
        });
      }

      const scopes = activeConsent.allowedScopes || [];
      const allowHousehold =
        activeConsent.includeHouseholdWithdrawals && scopes.includes('HOUSEHOLD_DRAWS');

      const returnedFields = requestedFields.filter((f) =>
        f === 'HOUSEHOLD_DRAWS' ? allowHousehold : scopes.includes(f)
      );
      const blockedFields = requestedFields.filter((f) => !returnedFields.includes(f));

      const cacheKey = `${businessId}:${instId}`;
      const cached = consentedSummaryCache.get(cacheKey);

      let computed: Awaited<ReturnType<typeof recomputeBusinessIntelligence>>;
      if (cached && cached.expiresAt > Date.now()) {
        computed = cached.data as Awaited<ReturnType<typeof recomputeBusinessIntelligence>>;
      } else {
        computed = await recomputeBusinessIntelligence(businessId, { emitAlerts: false });
        consentedSummaryCache.set(cacheKey, {
          data: computed,
          expiresAt: Date.now() + 60_000,
        });
      }

      const bizLoans = await db
        .select()
        .from(loans)
        .where(and(eq(loans.businessId, businessId), eq(loans.institutionId, instId)));
      const loanIds = bizLoans.map((l) => l.id);
      const bizPayments =
        loanIds.length > 0
          ? await db
              .select()
              .from(payments)
              .where(inArray(payments.loanId, loanIds))
              .orderBy(desc(payments.createdAt))
          : [];

      // Log immutable ALLOW access event
      await db.insert(consentAccessEvents).values({
        consentId: activeConsent.id,
        vendorId: biz.vendorId,
        businessId,
        institutionId: instId,
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        purpose: activeConsent.purpose,
        requestedFields,
        returnedFields,
        blockedFields,
        outcome: 'ALLOW',
      });

      // Strictly filter returned payload by consented scopes
      return res.json({
        consent: {
          id: activeConsent.id,
          purpose: activeConsent.purpose,
          expiresAt: activeConsent.expiresAt,
          returnedFields,
          blockedFields,
        },
        business: {
          id: biz.id,
          businessName: biz.businessName,
          businessType: biz.businessType,
          location: biz.location,
          operatingYears: biz.operatingYears,
        },
        filteredSummary: {
          totalIncomePaise: scopes.includes('AGGREGATED_REVENUE')
            ? computed.summary.totalIncomePaise
            : null,
          upiIncomePaise: scopes.includes('AGGREGATED_REVENUE')
            ? computed.summary.upiIncomePaise
            : null,
          cashIncomePaise: scopes.includes('AGGREGATED_REVENUE')
            ? computed.summary.cashIncomePaise
            : null,
          totalOperatingExpensePaise: scopes.includes('OPERATING_EXPENSES')
            ? computed.summary.totalOperatingExpensePaise
            : null,
          netBusinessCashFlowPaise:
            scopes.includes('AGGREGATED_REVENUE') && scopes.includes('OPERATING_EXPENSES')
              ? computed.summary.netBusinessCashFlowPaise
              : null,
          // Strictly redacted unless explicitly opted in!
          totalHouseholdDrawPaise: allowHousehold ? computed.summary.totalHouseholdDrawPaise : null,
          householdPrivacyRedacted: !allowHousehold,
          readiness: scopes.includes('READINESS_STATUS')
            ? {
                level: computed.intelligence.readinessLevel,
                label: computed.intelligence.readinessLabel,
                reasonCodes: computed.intelligence.reasonCodes,
                dataConfidence: computed.intelligence.dataConfidence,
                conservativeRepaymentGapPaise:
                  computed.intelligence.scenarios.CONSERVATIVE.repaymentGapPaise,
                expectedRepaymentGapPaise:
                  computed.intelligence.scenarios.EXPECTED.repaymentGapPaise,
              }
            : null,
          repaymentHistory: scopes.includes('REPAYMENT_HISTORY')
            ? { loans: bizLoans, payments: bizPayments }
            : null,
        },
      });
    } catch (err) {
      console.error('GET /lender/borrowers/:businessId/summary error:', err);
      return res.status(500).json({ error: 'Failed to load consented borrower summary.' });
    }
  }
);

// Lender Applications Pipeline + Status Progression + Document Review
consentLenderAdminRouter.get(
  '/lender/applications',
  requireAuth,
  requireRole('LENDER_OFFICER', 'LENDER_ADMIN', 'PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const instId = await resolveInstitutionForUser(req.authUser!.id);
      if (!instId) return res.status(403).json({ error: 'No institution membership found.' });

      const apps = await db
        .select()
        .from(loanApplications)
        .where(eq(loanApplications.institutionId, instId))
        .orderBy(desc(loanApplications.createdAt));

      if (apps.length === 0) return res.json({ applications: [] });

      const appIds = apps.map((a) => a.id);
      const bizIds = Array.from(new Set(apps.map((a) => a.businessId)));
      const [docs, history, bizRows] = await Promise.all([
        db.select().from(loanDocuments).where(inArray(loanDocuments.applicationId, appIds)),
        db
          .select()
          .from(loanStateHistory)
          .where(inArray(loanStateHistory.applicationId, appIds))
          .orderBy(asc(loanStateHistory.createdAt)),
        db.select().from(businesses).where(inArray(businesses.id, bizIds)),
      ]);

      return res.json({
        applications: apps.map((a) => ({
          ...a,
          businessName: bizRows.find((b) => b.id === a.businessId)?.businessName || 'Business',
          documents: docs.filter((d) => d.applicationId === a.id),
          stateHistory: history.filter((h) => h.applicationId === a.id),
        })),
      });
    } catch (err) {
      console.error('GET /lender/applications error:', err);
      return res.status(500).json({ error: 'Failed to load applications.' });
    }
  }
);

const appStatusSchema = z.object({
  nextStatus: z.enum([
    'DOCUMENTS_REQUIRED',
    'UNDER_REVIEW',
    'APPROVED',
    'REJECTED',
    'SANCTIONED',
    'DISBURSED',
  ]),
  decisionReason: z.string().trim().max(240).optional(),
  denialReasonCode: z
    .enum([
      'INSUFFICIENT_DSCR',
      'HIGH_EXISTING_DEBT',
      'SHORT_OPERATING_TRACK_RECORD',
      'UNEXPLAINED_CASH_DROP',
    ])
    .optional(),
  annualInterestRatePct: z.number().min(1).max(48).default(18),
  processingFeePct: z.number().min(0).max(10).default(2),
});

consentLenderAdminRouter.patch(
  '/lender/applications/:id/status',
  requireAuth,
  requireRole('LENDER_OFFICER', 'LENDER_ADMIN', 'PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const instId = await resolveInstitutionForUser(req.authUser!.id);
      if (!instId) return res.status(403).json({ error: 'Forbidden' });

      const parsed = appStatusSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid status transition payload.' });

      const [app] = await db
        .select()
        .from(loanApplications)
        .where(and(eq(loanApplications.id, req.params.id), eq(loanApplications.institutionId, instId)))
        .limit(1);
      if (!app) return res.status(404).json({ error: 'Application not found for your institution.' });

      const [inst] = await db.select().from(institutions).where(eq(institutions.id, instId)).limit(1);
      const [vendor] = await db
        .select()
        .from(vendors)
        .where(eq(vendors.id, app.vendorId))
        .limit(1);

      const input = parsed.data;
      const todayStr = new Date().toISOString().slice(0, 10);

      const result = await db.transaction(async (tx) => {
        let disbursedLoanId = app.disbursedLoanId;

        if (input.nextStatus === 'DISBURSED' && !disbursedLoanId) {
          const { termsSnapshot, schedule } = generateAmortizationSchedulePaise({
            sanctionedPrincipalPaise: app.requestedAmountPaise,
            annualInterestRatePct: input.annualInterestRatePct,
            tenureMonths: app.tenureMonths,
            processingFeePct: input.processingFeePct,
            interestMethod: 'REDUCING_BALANCE',
            frequency: 'MONTHLY',
            startDate: todayStr,
          });

          const loanCode = `LN-SK-${crypto.randomInt(1000, 9999)}`;
          const [newLoan] = await tx
            .insert(loans)
            .values({
              loanCode,
              vendorId: app.vendorId,
              businessId: app.businessId,
              institutionId: app.institutionId,
              productId: app.productId,
              lenderName: inst?.name || 'Partner Institution',
              loanPurpose: app.purpose,
              loanStructure: 'MICROLOAN',
              interestMethod: 'REDUCING_BALANCE',
              sanctionedPrincipalPaise: termsSnapshot.sanctionedPrincipalPaise,
              processingFeePaise: termsSnapshot.processingFeePaise,
              disbursedAmountPaise: termsSnapshot.disbursedAmountPaise,
              outstandingPrincipalPaise: termsSnapshot.sanctionedPrincipalPaise,
              annualInterestRatePct: input.annualInterestRatePct.toFixed(2),
              tenureMonths: app.tenureMonths,
              frequency: 'MONTHLY',
              status: 'DISBURSED',
              sourceType: 'LENDER_VERIFIED',
              disbursedDate: todayStr,
            })
            .returning();

          disbursedLoanId = newLoan.id;

          const [terms] = await tx
            .insert(loanTermsVersions)
            .values({
              loanId: newLoan.id,
              versionNumber: 1,
              termsSnapshot,
              effectiveFrom: todayStr,
            })
            .returning();

          await tx.insert(repaymentSchedules).values(
            schedule.map((s) => ({
              loanId: newLoan.id,
              termsVersionId: terms.id,
              installmentNumber: s.installmentNumber,
              dueDate: s.dueDate,
              frequency: 'MONTHLY',
              principalDuePaise: s.principalDuePaise,
              interestDuePaise: s.interestDuePaise,
              feesDuePaise: s.feesDuePaise,
              totalDuePaise: s.totalDuePaise,
              status: 'SCHEDULED',
            }))
          );

          // Strict liability accounting: log disbursal as LOAN_DISBURSAL (never INCOME!)
          await tx.insert(transactions).values({
            businessId: app.businessId,
            vendorId: app.vendorId,
            entryDate: todayStr,
            type: 'LOAN_DISBURSAL',
            paymentMode: 'BANK_TRANSFER',
            categoryName: 'Loan Disbursal Reserve',
            description: `Net disbursal for ${loanCode} (upfront processing fee deducted)`,
            amountPaise: termsSnapshot.disbursedAmountPaise,
            isHouseholdDraw: false,
            provenance: 'CONFIRMED',
            referenceId: loanCode,
            status: 'POSTED',
          });
        }

        const [updatedApp] = await tx
          .update(loanApplications)
          .set({
            status: input.nextStatus,
            reviewedByUserId: req.authUser!.id,
            decisionReason: input.decisionReason || app.decisionReason,
            denialReasonCode: input.denialReasonCode || app.denialReasonCode,
            disbursedLoanId,
            updatedAt: new Date(),
          })
          .where(eq(loanApplications.id, app.id))
          .returning();

        await tx.insert(loanStateHistory).values({
          applicationId: app.id,
          loanId: disbursedLoanId,
          fromStatus: app.status,
          toStatus: input.nextStatus,
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.role,
          note: input.decisionReason || `Transitioned to ${input.nextStatus}`,
        });

        if (vendor) {
          await tx.insert(notifications).values({
            userId: vendor.userId,
            businessId: app.businessId,
            channel: 'IN_APP',
            severity:
              input.nextStatus === 'REJECTED'
                ? 'warning'
                : input.nextStatus === 'DISBURSED' || input.nextStatus === 'APPROVED'
                  ? 'success'
                  : 'info',
            title: `Application ${app.applicationCode}: ${input.nextStatus.replace('_', ' ')}`,
            message: input.decisionReason || `Status updated by ${req.authUser!.fullName}.`,
            status: 'DELIVERED',
            actionRoute: '/app/loans',
          });
        }

        await tx.insert(outboxEvents).values({
          eventType: 'PAYMENT_RECONCILED',
          aggregateType: 'LOAN_APPLICATION',
          aggregateId: app.id,
          payload: { businessId: app.businessId, status: input.nextStatus },
          state: 'PENDING',
        });

        return updatedApp;
      });

      setImmediate(() => void processOutboxBatchOnce());
      return res.json({ application: result });
    } catch (err) {
      console.error('PATCH /lender/applications/:id/status error:', err);
      return res.status(500).json({ error: 'Failed to update application status.' });
    }
  }
);

consentLenderAdminRouter.patch(
  '/lender/documents/:id/review',
  requireAuth,
  requireRole('LENDER_OFFICER', 'LENDER_ADMIN', 'PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const reviewStatus = req.body?.reviewStatus;
      if (reviewStatus !== 'VERIFIED' && reviewStatus !== 'REJECTED') {
        return res.status(400).json({ error: 'reviewStatus must be VERIFIED or REJECTED.' });
      }
      const [updated] = await db
        .update(loanDocuments)
        .set({
          reviewStatus,
          reviewNote: typeof req.body?.reviewNote === 'string' ? req.body.reviewNote.slice(0, 200) : null,
          updatedAt: new Date(),
        })
        .where(eq(loanDocuments.id, req.params.id))
        .returning();

      return res.json({ document: updated });
    } catch (err) {
      console.error('PATCH /lender/documents/:id/review error:', err);
      return res.status(500).json({ error: 'Failed to review document.' });
    }
  }
);

// Lender Reconciliation Queue & Officer Resolution Action
consentLenderAdminRouter.get(
  '/lender/reconciliation-queue',
  requireAuth,
  requireRole('LENDER_OFFICER', 'LENDER_ADMIN', 'PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const instId = await resolveInstitutionForUser(req.authUser!.id);
      if (!instId) return res.status(403).json({ error: 'Forbidden' });

      const instLoans = await db.select().from(loans).where(eq(loans.institutionId, instId));
      if (instLoans.length === 0) return res.json({ payments: [] });

      const loanIds = instLoans.map((l) => l.id);
      const bizIds = Array.from(new Set(instLoans.map((l) => l.businessId)));
      const [pmts, bizRows, schedRows] = await Promise.all([
        db
          .select()
          .from(payments)
          .where(inArray(payments.loanId, loanIds))
          .orderBy(desc(payments.createdAt)),
        db.select().from(businesses).where(inArray(businesses.id, bizIds)),
        db
          .select()
          .from(repaymentSchedules)
          .where(inArray(repaymentSchedules.loanId, loanIds)),
      ]);

      const enriched = pmts.map((p) => {
        const loan = instLoans.find((l) => l.id === p.loanId);
        const biz = bizRows.find((b) => b.id === loan?.businessId);
        const sched = schedRows.find((s) => s.id === p.scheduleId);
        return {
          ...p,
          loanCode: loan?.loanCode || '',
          businessName: biz?.businessName || '',
          installmentNumber: sched?.installmentNumber || null,
          scheduledDuePaise: sched ? sched.totalDuePaise - sched.paidTotalPaise : null,
        };
      });

      return res.json({ payments: enriched });
    } catch (err) {
      console.error('GET /lender/reconciliation-queue error:', err);
      return res.status(500).json({ error: 'Failed to load reconciliation queue.' });
    }
  }
);

const officerResolveSchema = z.object({
  action: z.enum(['CONFIRM_EXACT', 'ALLOCATE_PARTIAL', 'REVERSE_EXCEPTION']),
  verifiedAmountRupees: z.number().positive().max(50000000).optional(),
  officerNote: z.string().trim().min(3).max(240),
});

consentLenderAdminRouter.post(
  '/lender/reconciliation/:paymentId/resolve',
  requireAuth,
  requireRole('LENDER_OFFICER', 'LENDER_ADMIN', 'PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = officerResolveSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Valid officer action and note are required.' });
      }
      const input = parsed.data;

      const [payment] = await db
        .select()
        .from(payments)
        .where(eq(payments.id, req.params.paymentId))
        .limit(1);
      if (!payment) return res.status(404).json({ error: 'Payment not found.' });

      const [loan] = await db.select().from(loans).where(eq(loans.id, payment.loanId)).limit(1);
      if (!loan) return res.status(404).json({ error: 'Loan not found.' });

      const instId = await resolveInstitutionForUser(req.authUser!.id);
      if (req.authUser!.role !== 'PLATFORM_ADMIN' && loan.institutionId !== instId) {
        return res.status(403).json({ error: 'Forbidden: Loan belongs to another institution.' });
      }

      if (input.action === 'REVERSE_EXCEPTION') {
        const [reversed] = await db.transaction(async (tx) => {
          const [upd] = await tx
            .update(payments)
            .set({
              status: 'REVERSED',
              reconciliationNote: `Officer Reversal: ${input.officerNote}`,
              reconciledByUserId: req.authUser!.id,
              reconciledAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(payments.id, payment.id))
            .returning();

          if (payment.scheduleId) {
            await tx
              .update(repaymentSchedules)
              .set({ status: 'SCHEDULED', updatedAt: new Date() })
              .where(eq(repaymentSchedules.id, payment.scheduleId));
          }

          await tx.insert(auditLogs).values({
            actorUserId: req.authUser!.id,
            actorName: req.authUser!.fullName,
            actorRole: req.authUser!.role,
            action: 'OFFICER_PAYMENT_REVERSED',
            entityType: 'PAYMENT',
            entityId: payment.id,
            metadata: { officerNote: input.officerNote },
          });

          return [upd];
        });

        return res.json({ payment: reversed });
      }

      // CONFIRM_EXACT or ALLOCATE_PARTIAL via Match Engine
      const schedules = await db
        .select()
        .from(repaymentSchedules)
        .where(eq(repaymentSchedules.loanId, loan.id))
        .orderBy(asc(repaymentSchedules.installmentNumber));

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

      const confirmedPaise = input.verifiedAmountRupees
        ? rupeesToPaise(input.verifiedAmountRupees)
        : payment.confirmedAmountPaise || payment.amountPaise;

      const match = evaluatePaymentMatch({
        existingCallbackIds: [],
        providerCallbackId: `OFFICER-${Date.now()}`,
        reportedReference: payment.referenceNumber,
        providerReference: payment.referenceNumber,
        reportedAmountPaise: payment.amountPaise,
        confirmedAmountPaise: confirmedPaise,
        openSchedules,
        allowMultiInstallmentAllocation: true,
      });

      const resolved = await db.transaction(async (tx) => {
        const finalStatus = match.outcome === 'PARTIAL' ? 'PARTIAL' : 'CONFIRMED';
        const [upd] = await tx
          .update(payments)
          .set({
            status: finalStatus,
            confirmedAmountPaise: confirmedPaise,
            reconciliationNote: `Officer Reconciled (${finalStatus}): ${input.officerNote}`,
            reconciledByUserId: req.authUser!.id,
            reconciledAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(payments.id, payment.id))
          .returning();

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

        const nextOutstanding = Math.max(
          0,
          loan.outstandingPrincipalPaise - match.totalAllocatedPrincipalPaise
        );
        const refreshed = await tx
          .select()
          .from(repaymentSchedules)
          .where(eq(repaymentSchedules.loanId, loan.id));
        const allConfirmed =
          refreshed.length > 0 && refreshed.every((s) => s.status === 'CONFIRMED');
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

        await tx.insert(auditLogs).values({
          actorUserId: req.authUser!.id,
          actorName: req.authUser!.fullName,
          actorRole: req.authUser!.role,
          action: `OFFICER_RECONCILIATION_${finalStatus}`,
          entityType: 'PAYMENT',
          entityId: payment.id,
          metadata: { officerNote: input.officerNote, confirmedPaise },
        });

        await tx.insert(outboxEvents).values({
          eventType: 'PAYMENT_RECONCILED',
          aggregateType: 'PAYMENT',
          aggregateId: payment.id,
          payload: { businessId: loan.businessId, loanId: loan.id },
          state: 'PENDING',
        });

        return upd;
      });

      setImmediate(() => void processOutboxBatchOnce());
      return res.json({ payment: resolved, match });
    } catch (err) {
      console.error('POST /lender/reconciliation/:paymentId/resolve error:', err);
      return res.status(500).json({ error: 'Failed to resolve payment exception.' });
    }
  }
);

consentLenderAdminRouter.get(
  '/lender/portfolio-reports',
  requireAuth,
  requireRole('LENDER_OFFICER', 'LENDER_ADMIN', 'PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const instId = await resolveInstitutionForUser(req.authUser!.id);
      if (!instId) return res.status(403).json({ error: 'Forbidden' });

      const instLoans = await db.select().from(loans).where(eq(loans.institutionId, instId));
      const loanIds = instLoans.map((l) => l.id);
      const [pmts, scheds] =
        loanIds.length > 0
          ? await Promise.all([
              db.select().from(payments).where(inArray(payments.loanId, loanIds)),
              db.select().from(repaymentSchedules).where(inArray(repaymentSchedules.loanId, loanIds)),
            ])
          : [[], []];

      const totalSanctionedPaise = instLoans.reduce((s, l) => s + l.sanctionedPrincipalPaise, 0);
      const totalDisbursedPaise = instLoans.reduce((s, l) => s + l.disbursedAmountPaise, 0);
      const totalOutstandingPaise = instLoans.reduce(
        (s, l) => s + Math.max(0, l.outstandingPrincipalPaise),
        0
      );
      const totalCollectedPaise = pmts
        .filter((p) => p.status === 'CONFIRMED' || p.status === 'PARTIAL')
        .reduce((s, p) => s + (p.confirmedAmountPaise || p.amountPaise), 0);

      const confirmedInst = scheds.filter((s) => s.status === 'CONFIRMED').length;
      const totalInst = scheds.length;

      return res.json({
        generatedAt: new Date().toISOString(),
        totals: {
          loansCount: instLoans.length,
          totalSanctionedPaise,
          totalDisbursedPaise,
          totalOutstandingPaise,
          totalCollectedPaise,
          repaymentCompletionPct:
            totalInst > 0 ? Math.round((confirmedInst / totalInst) * 100) : 0,
          exceptionsOpenCount: pmts.filter((p) => p.status === 'NEEDS_REVIEW').length,
        },
        loans: instLoans,
      });
    } catch (err) {
      console.error('GET /lender/portfolio-reports error:', err);
      return res.status(500).json({ error: 'Failed to load portfolio reports.' });
    }
  }
);

// ============================================================================
// PLATFORM ADMIN CONSOLE (Institutions, Users & Roles, Support, Audit & Security, Demo Data)
// ============================================================================

consentLenderAdminRouter.get(
  '/admin/institutions',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (_req, res) => {
    try {
      const [instRows, prodRows, memberRows] = await Promise.all([
        db.select().from(institutions).orderBy(desc(institutions.createdAt)),
        db.select().from(loanProducts),
        db.select().from(institutionMembers),
      ]);
      return res.json({
        institutions: instRows.map((i) => ({
          ...i,
          productsCount: prodRows.filter((p) => p.institutionId === i.id).length,
          staffCount: memberRows.filter((m) => m.institutionId === i.id).length,
        })),
      });
    } catch (err) {
      console.error('GET /admin/institutions error:', err);
      return res.status(500).json({ error: 'Failed to load institutions.' });
    }
  }
);

const createInstSchema = z.object({
  name: z.string().trim().min(3).max(120),
  registrationCode: z.string().trim().min(3).max(60),
  location: z.string().trim().min(2).max(120),
});

consentLenderAdminRouter.post(
  '/admin/institutions',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = createInstSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid institution details.' });

      const created = await db.transaction(async (tx) => {
        const [inst] = await tx
          .insert(institutions)
          .values({
            name: parsed.data.name,
            registrationCode: parsed.data.registrationCode,
            location: parsed.data.location,
            status: 'ACTIVE',
          })
          .returning();

        await tx.insert(auditLogs).values({
          actorUserId: req.authUser!.id,
          actorName: req.authUser!.fullName,
          actorRole: req.authUser!.role,
          action: 'INSTITUTION_ONBOARDED',
          entityType: 'INSTITUTION',
          entityId: inst.id,
          metadata: { name: inst.name, registrationCode: inst.registrationCode },
        });
        return inst;
      });

      return res.status(201).json({ institution: created });
    } catch (err) {
      console.error('POST /admin/institutions error:', err);
      return res.status(500).json({ error: 'Failed to create institution.' });
    }
  }
);

consentLenderAdminRouter.patch(
  '/admin/institutions/:id/status',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const status = req.body?.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
      const [updated] = await db
        .update(institutions)
        .set({ status, updatedAt: new Date() })
        .where(eq(institutions.id, req.params.id))
        .returning();

      await db.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: `INSTITUTION_${status}`,
        entityType: 'INSTITUTION',
        entityId: req.params.id,
      });

      return res.json({ institution: updated });
    } catch (err) {
      console.error('PATCH /admin/institutions/:id/status error:', err);
      return res.status(500).json({ error: 'Failed to update institution status.' });
    }
  }
);

consentLenderAdminRouter.get(
  '/admin/users',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (_req, res) => {
    try {
      const rows = await db.select().from(users).orderBy(desc(users.createdAt)).limit(100);
      return res.json({ users: rows });
    } catch (err) {
      console.error('GET /admin/users error:', err);
      return res.status(500).json({ error: 'Failed to load users.' });
    }
  }
);

consentLenderAdminRouter.patch(
  '/admin/users/:id',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const role = req.body?.role;
      const status = req.body?.status;
      const allowedRoles = ['VENDOR', 'LENDER_OFFICER', 'LENDER_ADMIN', 'PLATFORM_ADMIN'];
      const allowedStatuses = ['ACTIVE', 'SUSPENDED'];

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (allowedRoles.includes(role)) patch.role = role;
      if (allowedStatuses.includes(status)) patch.status = status;

      const [updated] = await db
        .update(users)
        .set(patch)
        .where(eq(users.id, req.params.id))
        .returning();

      await db.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'USER_ROLE_OR_STATUS_UPDATED',
        entityType: 'USER',
        entityId: req.params.id,
        metadata: { role, status },
      });

      return res.json({ user: updated });
    } catch (err) {
      console.error('PATCH /admin/users/:id error:', err);
      return res.status(500).json({ error: 'Failed to update user.' });
    }
  }
);

consentLenderAdminRouter.get(
  '/admin/support-tickets',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(supportTickets)
        .orderBy(desc(supportTickets.createdAt))
        .limit(50);
      return res.json({ tickets: rows });
    } catch (err) {
      console.error('GET /admin/support-tickets error:', err);
      return res.status(500).json({ error: 'Failed to load support tickets.' });
    }
  }
);

consentLenderAdminRouter.patch(
  '/admin/support-tickets/:id',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const status = ['OPEN', 'IN_PROGRESS', 'RESOLVED'].includes(req.body?.status)
        ? req.body.status
        : 'RESOLVED';
      const resolutionNote =
        typeof req.body?.resolutionNote === 'string' ? req.body.resolutionNote.slice(0, 240) : '';

      const [updated] = await db
        .update(supportTickets)
        .set({
          status,
          resolutionNote,
          assignedAdminId: req.authUser!.id,
          updatedAt: new Date(),
        })
        .where(eq(supportTickets.id, req.params.id))
        .returning();

      await db.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'SUPPORT_TICKET_UPDATED',
        entityType: 'SUPPORT_TICKET',
        entityId: req.params.id,
        metadata: { status, resolutionNote },
      });

      return res.json({ ticket: updated });
    } catch (err) {
      console.error('PATCH /admin/support-tickets/:id error:', err);
      return res.status(500).json({ error: 'Failed to update ticket.' });
    }
  }
);

consentLenderAdminRouter.get(
  '/admin/audit-logs',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (_req, res) => {
    try {
      const [logs, outboxRows, accessEvents] = await Promise.all([
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(80),
        db.select().from(outboxEvents).orderBy(desc(outboxEvents.createdAt)).limit(40),
        db.select().from(consentAccessEvents).orderBy(desc(consentAccessEvents.createdAt)).limit(40),
      ]);
      return res.json({ auditLogs: logs, outboxEvents: outboxRows, consentAccessEvents: accessEvents });
    } catch (err) {
      console.error('GET /admin/audit-logs error:', err);
      return res.status(500).json({ error: 'Failed to load audit logs.' });
    }
  }
);

// Time-bound Controlled Privileged Access -> Mandates writing an audit_logs entry before exposing records
const privilegedAccessSchema = z.object({
  supportTicketId: z.string().trim().min(3).max(80),
  justificationReason: z.string().trim().min(10).max(240),
});

consentLenderAdminRouter.post(
  '/admin/privileged-access',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = privilegedAccessSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Privileged access requires a support reference and a detailed justification (min 10 chars).',
        });
      }

      const grantExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      const [auditEntry] = await db
        .insert(auditLogs)
        .values({
          actorUserId: req.authUser!.id,
          actorName: req.authUser!.fullName,
          actorRole: req.authUser!.role,
          action: 'CONTROLLED_PRIVILEGED_ACCESS_GRANTED',
          entityType: 'PLATFORM_SUPPORT',
          entityId: parsed.data.supportTicketId,
          isPrivilegedAccess: true,
          privilegedReason: parsed.data.justificationReason,
          metadata: { grantExpiresAt, scope: 'READ_ONLY_DIAGNOSTICS' },
        })
        .returning();

      const recentSummaries = await db
        .select()
        .from(financialSummaries)
        .orderBy(desc(financialSummaries.calculatedAt))
        .limit(10);

      return res.status(201).json({
        auditEntry,
        grantExpiresAt,
        diagnosticSnapshot: recentSummaries,
      });
    } catch (err) {
      console.error('POST /admin/privileged-access error:', err);
      return res.status(500).json({ error: 'Failed to open privileged access session.' });
    }
  }
);

consentLenderAdminRouter.post(
  '/admin/outbox/process',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (_req, res) => {
    try {
      const result = await processOutboxBatchOnce();
      return res.json(result);
    } catch (err) {
      console.error('POST /admin/outbox/process error:', err);
      return res.status(500).json({ error: 'Outbox processing failed.' });
    }
  }
);

consentLenderAdminRouter.post(
  '/admin/demo-data/reset',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      await resetDemoData();
      consentedSummaryCache.clear();
      return res.json({
        status: 'RESET_COMPLETE',
        message: 'Demo workspaces cleanly reset to baseline seed state (real user accounts preserved).',
        resetBy: req.authUser!.fullName,
      });
    } catch (err) {
      console.error('POST /admin/demo-data/reset error:', err);
      return res.status(500).json({ error: 'Failed to reset demo data.' });
    }
  }
);

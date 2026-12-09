import express from 'express';
const { Router } = express;
import { z } from 'zod';
import { eq, desc, asc, and, isNull, inArray } from 'drizzle-orm';
import crypto from 'crypto';
import { db, getDatabaseDiagnostics } from '../../db/index.ts';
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
  riskAssessments,
  authorizedAdmins,
} from '../../db/schema.ts';
import {
  getEnvAuthorizedAdminEmails,
  isAdminAccessKeyConfigured,
  normalizeAdminEmail,
} from '../services/adminAccess.ts';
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
import {
  recomputeBusinessIntelligence,
  processOutboxBatchOnce,
  triggerOutboxProcessing,
} from '../worker/outboxWorker.ts';
import { resetDemoData } from '../services/seedService.ts';
import { serverResponseCache } from '../services/responseCache.ts';

export const consentLenderAdminRouter = Router();

const LENDER_CACHE_TTL_MS = 20_000;
const LENDER_CACHE_HEADER = 'private, max-age=10, stale-while-revalidate=30';

// In-memory cache for consented borrower summaries (immediately invalidated on DELETE /consents/:id!)
const consentedSummaryCache = new Map<string, { data: unknown; expiresAt: number }>();

function invalidateInstitutionLenderCache(institutionId?: string | null) {
  if (institutionId) {
    serverResponseCache.invalidateTag(`inst:${institutionId}`);
  } else {
    serverResponseCache.invalidateTag('lender:all');
  }
}

function invalidateConsentCache(businessId: string, institutionId?: string) {
  for (const key of consentedSummaryCache.keys()) {
    if (key.startsWith(`${businessId}:`) && (!institutionId || key.endsWith(`:${institutionId}`))) {
      consentedSummaryCache.delete(key);
    }
  }
  invalidateInstitutionLenderCache(institutionId);
}

async function loadVendorUsersByVendorId(vendorIds: string[]) {
  const map = new Map<string, { vendorId: string; userId: string; fullName: string; mobile: string }>();
  if (vendorIds.length === 0) return map;
  const rows = await db
    .select({
      vendorId: vendors.id,
      userId: users.id,
      fullName: users.fullName,
      mobile: users.mobile,
    })
    .from(vendors)
    .innerJoin(users, eq(vendors.userId, users.id))
    .where(inArray(vendors.id, vendorIds));
  for (const r of rows) {
    map.set(r.vendorId, r);
  }
  return map;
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

function daysDiffFromToday(dateStr: string): number {
  const todayStr = new Date().toISOString().slice(0, 10);
  const a = new Date(`${todayStr}T00:00:00Z`).getTime();
  const b = new Date(`${dateStr}T00:00:00Z`).getTime();
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

function readinessLabelFor(level: string): string {
  switch (level) {
    case 'ON_TRACK':
      return 'On Track';
    case 'ATTENTION':
      return 'Attention Needed';
    case 'POTENTIAL_SHORTFALL':
      return 'Potential Shortfall';
    case 'CONSENT_LOCKED':
      return 'Consent Locked';
    default:
      return 'Insufficient Data';
  }
}

consentLenderAdminRouter.get(
  '/lender/overview',
  requireAuth,
  requireRole('LENDER_OFFICER', 'LENDER_ADMIN', 'PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const instId = await resolveInstitutionForUser(req.authUser!.id);
      if (!instId) return res.status(403).json({ error: 'No institution membership found.' });

      const cacheKey = `lender:overview:${instId}`;
      const cached = serverResponseCache.get<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.setHeader('Cache-Control', LENDER_CACHE_HEADER);
        res.setHeader('X-Cache', 'HIT');
        return res.json(cached);
      }

      const [instRows, instLoans, instApps, instConsents, recentEvents] = await Promise.all([
        db.select().from(institutions).where(eq(institutions.id, instId)).limit(1),
        db.select().from(loans).where(eq(loans.institutionId, instId)),
        db.select().from(loanApplications).where(eq(loanApplications.institutionId, instId)),
        db
          .select()
          .from(consents)
          .where(eq(consents.institutionId, instId))
          .orderBy(desc(consents.createdAt)),
        db
          .select()
          .from(consentAccessEvents)
          .where(eq(consentAccessEvents.institutionId, instId))
          .orderBy(desc(consentAccessEvents.createdAt))
          .limit(8),
      ]);
      const inst = instRows[0];

      const loanIds = instLoans.map((l) => l.id);
      const bizIds = Array.from(
        new Set<string>([
          ...instLoans.map((l) => l.businessId),
          ...instApps.map((a) => a.businessId),
          ...instConsents.map((c) => c.businessId),
          ...recentEvents.map((e) => e.businessId).filter((id): id is string => Boolean(id)),
        ])
      );

      const [instPayments, instSchedules, bizRows, riskRows] = await Promise.all([
        loanIds.length > 0
          ? db.select().from(payments).where(inArray(payments.loanId, loanIds))
          : Promise.resolve([]),
        loanIds.length > 0
          ? db
              .select()
              .from(repaymentSchedules)
              .where(inArray(repaymentSchedules.loanId, loanIds))
              .orderBy(asc(repaymentSchedules.dueDate))
          : Promise.resolve([]),
        bizIds.length > 0
          ? db.select().from(businesses).where(inArray(businesses.id, bizIds))
          : Promise.resolve([]),
        bizIds.length > 0
          ? db
              .select()
              .from(riskAssessments)
              .where(inArray(riskAssessments.businessId, bizIds))
              .orderBy(desc(riskAssessments.createdAt))
          : Promise.resolve([]),
      ]);

      const vendorIds = Array.from(new Set(bizRows.map((b) => b.vendorId)));
      const vendorUsersMap = await loadVendorUsersByVendorId(vendorIds);

      const activeLoans = instLoans.filter((l) => l.status === 'DISBURSED');
      const totalSanctionedPaise = instLoans.reduce((s, l) => s + l.sanctionedPrincipalPaise, 0);
      const totalOutstandingPaise = activeLoans.reduce(
        (s, l) => s + Math.max(0, l.outstandingPrincipalPaise),
        0
      );
      const totalCollectedPaise = instPayments
        .filter((p) => p.status === 'CONFIRMED' || p.status === 'PARTIAL')
        .reduce((s, p) => s + (p.confirmedAmountPaise || p.amountPaise), 0);

      const maturedSchedules = instSchedules.filter((s) => daysDiffFromToday(s.dueDate) <= 0);
      const totalMaturedDuePaise = maturedSchedules.reduce((s, sc) => s + sc.totalDuePaise, 0);
      const totalMaturedPaidPaise = maturedSchedules.reduce((s, sc) => s + sc.paidTotalPaise, 0);
      const collectionEfficiencyPct =
        totalMaturedDuePaise > 0
          ? Math.min(100, Math.round((totalMaturedPaidPaise / totalMaturedDuePaise) * 100))
          : 100;

      // PAR exposure: loans with any overdue unpaid installment (> 0 days past due)
      const parLoanIds = new Set<string>();
      for (const sc of instSchedules) {
        if (sc.status !== 'CONFIRMED' && sc.paidTotalPaise < sc.totalDuePaise && daysDiffFromToday(sc.dueDate) < 0) {
          parLoanIds.add(sc.loanId);
        }
      }
      const parExposurePaise = activeLoans
        .filter((l) => parLoanIds.has(l.id))
        .reduce((s, l) => s + Math.max(0, l.outstandingPrincipalPaise), 0);
      const parRatePct =
        totalOutstandingPaise > 0
          ? Number(((parExposurePaise / totalOutstandingPaise) * 100).toFixed(1))
          : 0;

      const needsReviewCount = instPayments.filter((p) => p.status === 'NEEDS_REVIEW').length;
      const vendorReportedCount = instPayments.filter((p) => p.status === 'VENDOR_REPORTED').length;
      const pendingApps = instApps.filter(
        (a) =>
          a.status === 'SUBMITTED' ||
          a.status === 'UNDER_REVIEW' ||
          a.status === 'DOCUMENTS_REQUIRED'
      );
      const pendingPipelineAmountPaise = pendingApps.reduce(
        (s, a) => s + a.requestedAmountPaise,
        0
      );

      // Unique businesses with active consent
      const activeConsentByBiz = new Map<string, (typeof instConsents)[number]>();
      for (const c of instConsents) {
        if (!c.revokedAt && c.expiresAt.getTime() > Date.now() && !activeConsentByBiz.has(c.businessId)) {
          activeConsentByBiz.set(c.businessId, c);
        }
      }

      const latestRiskByBiz = new Map<string, (typeof riskRows)[number]>();
      for (const r of riskRows) {
        if (!latestRiskByBiz.has(r.businessId)) {
          latestRiskByBiz.set(r.businessId, r);
        }
      }

      const readinessBreakdown = {
        onTrack: 0,
        attention: 0,
        shortfall: 0,
        insufficientData: 0,
        consentLocked: 0,
      };

      const earlyDistressQueue: Array<{
        businessId: string;
        businessName: string;
        vendorName: string;
        businessType: string;
        location: string;
        readinessLevel: string;
        readinessLabel: string;
        reasonSummary: string;
        outstandingPrincipalPaise: number;
        openExceptionsCount: number;
        overdueDays: number;
        hasActiveConsent: boolean;
      }> = [];

      for (const biz of bizRows) {
        const hasConsent = activeConsentByBiz.has(biz.id);
        const latestRisk = latestRiskByBiz.get(biz.id);
        const bizLoans = activeLoans.filter((l) => l.businessId === biz.id);
        const bizLoanIds = new Set(bizLoans.map((l) => l.id));
        const bizOpenExceptions = instPayments.filter(
          (p) => bizLoanIds.has(p.loanId) && p.status === 'NEEDS_REVIEW'
        ).length;
        const bizOverdueDays = instSchedules
          .filter(
            (sc) =>
              bizLoanIds.has(sc.loanId) &&
              sc.status !== 'CONFIRMED' &&
              sc.paidTotalPaise < sc.totalDuePaise &&
              daysDiffFromToday(sc.dueDate) < 0
          )
          .reduce((maxD, sc) => Math.max(maxD, Math.abs(daysDiffFromToday(sc.dueDate))), 0);

        const level = !hasConsent
          ? 'CONSENT_LOCKED'
          : latestRisk?.readinessLevel || 'INSUFFICIENT_DATA';

        if (level === 'ON_TRACK') readinessBreakdown.onTrack += 1;
        else if (level === 'ATTENTION') readinessBreakdown.attention += 1;
        else if (level === 'POTENTIAL_SHORTFALL') readinessBreakdown.shortfall += 1;
        else if (level === 'CONSENT_LOCKED') readinessBreakdown.consentLocked += 1;
        else readinessBreakdown.insufficientData += 1;

        const isPriority =
          level === 'POTENTIAL_SHORTFALL' ||
          level === 'ATTENTION' ||
          level === 'CONSENT_LOCKED' ||
          bizOpenExceptions > 0 ||
          bizOverdueDays > 0;

        if (isPriority) {
          const vendorUser = vendorUsersMap.get(biz.vendorId);
          const reasonSummary = !hasConsent
            ? 'Consent revoked — financial dossier locked by DPDP firewall'
            : bizOverdueDays > 0
              ? `Installment overdue by ${bizOverdueDays}d with ${bizOpenExceptions} exception${bizOpenExceptions === 1 ? '' : 's'}`
              : bizOpenExceptions > 0
                ? `${bizOpenExceptions} payment reconciliation mismatch awaiting officer review`
                : latestRisk?.reasonCodes?.[0]?.replace(/_/g, ' ').toLowerCase() ||
                  'Thin repayment buffer detected in conservative stress test';

          earlyDistressQueue.push({
            businessId: biz.id,
            businessName: biz.businessName,
            vendorName: vendorUser?.fullName || 'Vendor',
            businessType: biz.businessType,
            location: biz.location,
            readinessLevel: level,
            readinessLabel: readinessLabelFor(level),
            reasonSummary,
            outstandingPrincipalPaise: bizLoans.reduce(
              (s, l) => s + Math.max(0, l.outstandingPrincipalPaise),
              0
            ),
            openExceptionsCount: bizOpenExceptions,
            overdueDays: bizOverdueDays,
            hasActiveConsent: hasConsent,
          });
        }
      }

      const priorityRank: Record<string, number> = {
        POTENTIAL_SHORTFALL: 0,
        ATTENTION: 1,
        CONSENT_LOCKED: 2,
        ON_TRACK: 3,
        INSUFFICIENT_DATA: 4,
      };
      earlyDistressQueue.sort(
        (a, b) =>
          (priorityRank[a.readinessLevel] ?? 9) - (priorityRank[b.readinessLevel] ?? 9) ||
          b.overdueDays - a.overdueDays ||
          b.openExceptionsCount - a.openExceptionsCount
      );

      // Upcoming 14-day + overdue unpaid installments
      const upcomingRepayments = instSchedules
        .filter((sc) => {
          if (sc.status === 'CONFIRMED') return false;
          const diff = daysDiffFromToday(sc.dueDate);
          return diff <= 14;
        })
        .map((sc) => {
          const loan = instLoans.find((l) => l.id === sc.loanId);
          const biz = bizRows.find((b) => b.id === loan?.businessId);
          const diff = daysDiffFromToday(sc.dueDate);
          return {
            scheduleId: sc.id,
            loanId: sc.loanId,
            loanCode: loan?.loanCode || '',
            businessId: loan?.businessId || '',
            businessName: biz?.businessName || 'Borrower',
            installmentNumber: sc.installmentNumber,
            dueDate: sc.dueDate,
            daysUntilDue: diff,
            totalDuePaise: sc.totalDuePaise,
            paidTotalPaise: sc.paidTotalPaise,
            remainingPaise: Math.max(0, sc.totalDuePaise - sc.paidTotalPaise),
            status: sc.status,
          };
        })
        .sort((a, b) => a.daysUntilDue - b.daysUntilDue)
        .slice(0, 8);

      const recentConsentEvents = recentEvents.map((ev) => {
        const biz = bizRows.find((b) => b.id === ev.businessId);
        return {
          id: ev.id,
          businessId: ev.businessId,
          businessName: biz?.businessName || 'Borrower',
          actorName: ev.actorName,
          purpose: ev.purpose,
          outcome: ev.outcome,
          denyReason: ev.denyReason,
          returnedFieldsCount: (ev.returnedFields || []).length,
          blockedFieldsCount: (ev.blockedFields || []).length,
          createdAt: ev.createdAt,
        };
      });

      const payload = {
        institution: inst,
        metrics: {
          activeLoansCount: activeLoans.length,
          totalBorrowersCount: bizRows.length,
          totalSanctionedPaise,
          totalOutstandingPaise,
          totalCollectedPaise,
          collectionEfficiencyPct,
          parExposurePaise,
          parRatePct,
          pendingApplicationsCount: pendingApps.length,
          pendingPipelineAmountPaise,
          reconciliationExceptionsCount: needsReviewCount,
          awaitingConfirmationCount: vendorReportedCount,
          activeConsentsCount: activeConsentByBiz.size,
        },
        readinessBreakdown,
        earlyDistressQueue,
        upcomingRepayments,
        recentConsentEvents,
      };
      serverResponseCache.set(cacheKey, payload, LENDER_CACHE_TTL_MS, ['lender:all', `inst:${instId}`]);
      res.setHeader('Cache-Control', LENDER_CACHE_HEADER);
      res.setHeader('X-Cache', 'MISS');
      return res.json(payload);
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

      const cacheKey = `lender:borrowers:${instId}`;
      const cached = serverResponseCache.get<{ borrowers: unknown[] }>(cacheKey);
      if (cached) {
        res.setHeader('Cache-Control', LENDER_CACHE_HEADER);
        res.setHeader('X-Cache', 'HIT');
        return res.json(cached);
      }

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

      const loanIds = instLoans.map((l) => l.id);
      const [bizRows, riskRows, instPayments, instSchedules] = await Promise.all([
        db.select().from(businesses).where(inArray(businesses.id, bizIds)),
        db
          .select()
          .from(riskAssessments)
          .where(inArray(riskAssessments.businessId, bizIds))
          .orderBy(desc(riskAssessments.createdAt)),
        loanIds.length > 0
          ? db.select().from(payments).where(inArray(payments.loanId, loanIds))
          : Promise.resolve([]),
        loanIds.length > 0
          ? db
              .select()
              .from(repaymentSchedules)
              .where(inArray(repaymentSchedules.loanId, loanIds))
              .orderBy(asc(repaymentSchedules.dueDate))
          : Promise.resolve([]),
      ]);

      const vendorIds = Array.from(new Set(bizRows.map((b) => b.vendorId)));
      const vendorUsersMap = await loadVendorUsersByVendorId(vendorIds);

      const latestRiskByBiz = new Map<string, (typeof riskRows)[number]>();
      for (const r of riskRows) {
        if (!latestRiskByBiz.has(r.businessId)) latestRiskByBiz.set(r.businessId, r);
      }

      const borrowers = bizRows.map((biz) => {
        const vendorUser = vendorUsersMap.get(biz.vendorId);
        const activeConsent = instConsents.find(
          (c) =>
            c.businessId === biz.id && !c.revokedAt && c.expiresAt.getTime() > Date.now()
        );
        const bizLoans = instLoans.filter((l) => l.businessId === biz.id);
        const bizLoanIds = new Set(bizLoans.map((l) => l.id));
        const bizApps = instApps.filter((a) => a.businessId === biz.id);
        const bizPmts = instPayments.filter((p) => bizLoanIds.has(p.loanId));
        const nextOpenSched = instSchedules.find(
          (s) => bizLoanIds.has(s.loanId) && s.status !== 'CONFIRMED'
        );
        const latestRisk = latestRiskByBiz.get(biz.id);
        const canExposeReadiness =
          Boolean(activeConsent) &&
          (activeConsent?.allowedScopes || []).includes('READINESS_STATUS');
        const readinessLevel = !activeConsent
          ? 'CONSENT_LOCKED'
          : canExposeReadiness
            ? latestRisk?.readinessLevel || 'INSUFFICIENT_DATA'
            : 'INSUFFICIENT_DATA';

        return {
          businessId: biz.id,
          vendorId: biz.vendorId,
          vendorName: vendorUser?.fullName || 'Vendor',
          mobile: vendorUser?.mobile || '',
          businessName: biz.businessName,
          businessType: biz.businessType,
          location: biz.location,
          operatingYears: biz.operatingYears,
          hasActiveConsent: Boolean(activeConsent),
          consentStatus: activeConsent ? 'ACTIVE' : 'REVOKED_OR_MISSING',
          consentPurpose: activeConsent?.purpose || null,
          consentExpiresAt: activeConsent?.expiresAt || null,
          readinessLevel,
          readinessLabel: readinessLabelFor(readinessLevel),
          dataConfidenceGrade: canExposeReadiness
            ? latestRisk?.dataConfidenceJson?.qualityGrade || null
            : null,
          nextDueDate: nextOpenSched?.dueDate || null,
          nextDuePaise: nextOpenSched
            ? Math.max(0, nextOpenSched.totalDuePaise - nextOpenSched.paidTotalPaise)
            : 0,
          openExceptionsCount: bizPmts.filter((p) => p.status === 'NEEDS_REVIEW').length,
          totalCollectedPaise: bizPmts
            .filter((p) => p.status === 'CONFIRMED' || p.status === 'PARTIAL')
            .reduce((s, p) => s + (p.confirmedAmountPaise || p.amountPaise), 0),
          activeLoansCount: bizLoans.filter((l) => l.status === 'DISBURSED').length,
          outstandingPrincipalPaise: bizLoans
            .filter((l) => l.status === 'DISBURSED')
            .reduce((s, l) => s + Math.max(0, l.outstandingPrincipalPaise), 0),
          openApplicationsCount: bizApps.filter(
            (a) => a.status !== 'REJECTED' && a.status !== 'DISBURSED'
          ).length,
        };
      });

      const payload = { borrowers };
      serverResponseCache.set(cacheKey, payload, LENDER_CACHE_TTL_MS, ['lender:all', `inst:${instId}`]);
      res.setHeader('Cache-Control', LENDER_CACHE_HEADER);
      res.setHeader('X-Cache', 'MISS');
      return res.json(payload);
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

      // Build 7-day consented sales vs operating expenses trend (strictly excluding household draws & loan disbursals)
      let recentTrend: Array<{ date: string; salesPaise: number; expensePaise: number }> | null =
        null;
      if (scopes.includes('AGGREGATED_REVENUE')) {
        const allowExp = scopes.includes('OPERATING_EXPENSES');
        const bizTx = await db
          .select()
          .from(transactions)
          .where(and(eq(transactions.businessId, businessId), eq(transactions.status, 'POSTED')))
          .orderBy(desc(transactions.entryDate));

        const buckets = new Map<string, { salesPaise: number; expensePaise: number }>();
        const todayMs = Date.now();
        for (let i = 6; i >= 0; i--) {
          const d = new Date(todayMs - i * 86_400_000).toISOString().slice(0, 10);
          buckets.set(d, { salesPaise: 0, expensePaise: 0 });
        }
        for (const t of bizTx) {
          if (t.isHouseholdDraw || t.type === 'HOUSEHOLD_DRAW' || t.type === 'LOAN_DISBURSAL') {
            continue;
          }
          const b = buckets.get(t.entryDate);
          if (!b) continue;
          if (t.type === 'INCOME') b.salesPaise += t.amountPaise;
          else if ((t.type === 'BUSINESS_EXPENSE' || t.type === 'EXPENSE') && allowExp) {
            b.expensePaise += t.amountPaise;
          }
        }
        recentTrend = Array.from(buckets.entries()).map(([date, val]) => ({
          date,
          salesPaise: val.salesPaise,
          expensePaise: val.expensePaise,
        }));
      }

      // Compute strictly consent-filtered 5 C's underwriting signals
      const allowRev = scopes.includes('AGGREGATED_REVENUE');
      const allowExp = scopes.includes('OPERATING_EXPENSES');
      const allowRepay = scopes.includes('REPAYMENT_HISTORY');
      const allowReadiness = scopes.includes('READINESS_STATUS');

      const totalIncome = computed.summary.totalIncomePaise;
      const operatingMarginPct =
        allowRev && allowExp && totalIncome > 0
          ? Math.round((computed.summary.netBusinessCashFlowPaise / totalIncome) * 100)
          : null;
      const expectedDebtDue = computed.intelligence.scenarios.EXPECTED.contractualRepaymentsDuePaise;
      const coverageMultiple =
        allowReadiness && expectedDebtDue > 0
          ? Number(
              (
                computed.intelligence.scenarios.EXPECTED.forecastCashForDebtPaise / expectedDebtDue
              ).toFixed(2)
            )
          : null;

      const confirmedPmtsCount = bizPayments.filter((p) => p.status === 'CONFIRMED').length;
      const openExceptionsCount = bizPayments.filter((p) => p.status === 'NEEDS_REVIEW').length;
      const onTimeRatePct =
        allowRepay && bizPayments.length > 0
          ? Math.round((confirmedPmtsCount / bizPayments.length) * 100)
          : null;
      const upiSharePct =
        allowRev && totalIncome > 0
          ? Math.round((computed.summary.upiIncomePaise / totalIncome) * 100)
          : null;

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
          operatingDaysPerWeek: biz.operatingDaysPerWeek,
        },
        filteredSummary: {
          totalIncomePaise: allowRev ? computed.summary.totalIncomePaise : null,
          upiIncomePaise: allowRev ? computed.summary.upiIncomePaise : null,
          cashIncomePaise: allowRev ? computed.summary.cashIncomePaise : null,
          totalOperatingExpensePaise: allowExp ? computed.summary.totalOperatingExpensePaise : null,
          netBusinessCashFlowPaise:
            allowRev && allowExp ? computed.summary.netBusinessCashFlowPaise : null,
          // Strictly redacted unless explicitly opted in!
          totalHouseholdDrawPaise: allowHousehold ? computed.summary.totalHouseholdDrawPaise : null,
          householdPrivacyRedacted: !allowHousehold,
          fiveCs: {
            capacity: {
              netCashFlowPaise: allowRev && allowExp ? computed.summary.netBusinessCashFlowPaise : null,
              operatingMarginPct,
              coverageMultiple,
            },
            character: {
              confirmedPaymentsCount: allowRepay ? confirmedPmtsCount : null,
              totalPaymentsCount: allowRepay ? bizPayments.length : null,
              onTimeRatePct,
              openExceptionsCount: allowRepay ? openExceptionsCount : null,
            },
            capital: {
              cashReservedPaise: allowReadiness ? biz.cashReservedPaise : null,
              upiSharePct,
              cashSharePct: upiSharePct !== null ? Math.max(0, 100 - upiSharePct) : null,
            },
            conditions: {
              operatingYears: biz.operatingYears,
              operatingDaysPerWeek: biz.operatingDaysPerWeek,
              dataConfidenceGrade: allowReadiness
                ? computed.intelligence.dataConfidence.qualityGrade
                : null,
              recordedDays: allowReadiness
                ? computed.intelligence.dataConfidence.recordedDays
                : null,
              windowDays: allowReadiness ? computed.intelligence.dataConfidence.windowDays : null,
            },
          },
          scenarios: allowReadiness
            ? {
                EXPECTED: {
                  forecastCashForDebtPaise:
                    computed.intelligence.scenarios.EXPECTED.forecastCashForDebtPaise,
                  contractualRepaymentsDuePaise:
                    computed.intelligence.scenarios.EXPECTED.contractualRepaymentsDuePaise,
                  repaymentGapPaise: computed.intelligence.scenarios.EXPECTED.repaymentGapPaise,
                },
                CONSERVATIVE: {
                  forecastCashForDebtPaise:
                    computed.intelligence.scenarios.CONSERVATIVE.forecastCashForDebtPaise,
                  contractualRepaymentsDuePaise:
                    computed.intelligence.scenarios.CONSERVATIVE.contractualRepaymentsDuePaise,
                  repaymentGapPaise: computed.intelligence.scenarios.CONSERVATIVE.repaymentGapPaise,
                },
                OPTIMISTIC: {
                  forecastCashForDebtPaise:
                    computed.intelligence.scenarios.OPTIMISTIC.forecastCashForDebtPaise,
                  contractualRepaymentsDuePaise:
                    computed.intelligence.scenarios.OPTIMISTIC.contractualRepaymentsDuePaise,
                  repaymentGapPaise: computed.intelligence.scenarios.OPTIMISTIC.repaymentGapPaise,
                },
              }
            : null,
          recentTrend,
          readiness: allowReadiness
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
          repaymentHistory: allowRepay ? { loans: bizLoans, payments: bizPayments } : null,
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

      const cacheKey = `lender:applications:${instId}`;
      const cached = serverResponseCache.get<{ applications: unknown[] }>(cacheKey);
      if (cached) {
        res.setHeader('Cache-Control', LENDER_CACHE_HEADER);
        res.setHeader('X-Cache', 'HIT');
        return res.json(cached);
      }

      const apps = await db
        .select()
        .from(loanApplications)
        .where(eq(loanApplications.institutionId, instId))
        .orderBy(desc(loanApplications.createdAt));

      if (apps.length === 0) {
        const emptyPayload = { applications: [] };
        serverResponseCache.set(cacheKey, emptyPayload, LENDER_CACHE_TTL_MS, ['lender:all', `inst:${instId}`]);
        res.setHeader('Cache-Control', LENDER_CACHE_HEADER);
        res.setHeader('X-Cache', 'MISS');
        return res.json(emptyPayload);
      }

      const appIds = apps.map((a) => a.id);
      const bizIds = Array.from(new Set(apps.map((a) => a.businessId)));
      const [docs, history, bizRows, instConsents, riskRows] = await Promise.all([
        db.select().from(loanDocuments).where(inArray(loanDocuments.applicationId, appIds)),
        db
          .select()
          .from(loanStateHistory)
          .where(inArray(loanStateHistory.applicationId, appIds))
          .orderBy(asc(loanStateHistory.createdAt)),
        db.select().from(businesses).where(inArray(businesses.id, bizIds)),
        db
          .select()
          .from(consents)
          .where(and(eq(consents.institutionId, instId), inArray(consents.businessId, bizIds)))
          .orderBy(desc(consents.createdAt)),
        db
          .select()
          .from(riskAssessments)
          .where(inArray(riskAssessments.businessId, bizIds))
          .orderBy(desc(riskAssessments.createdAt)),
      ]);

      const vendorIds = Array.from(new Set(bizRows.map((b) => b.vendorId)));
      const vendorUsersMap = await loadVendorUsersByVendorId(vendorIds);

      const payload = {
        applications: apps.map((a) => {
          const biz = bizRows.find((b) => b.id === a.businessId);
          const vendorUser = biz ? vendorUsersMap.get(biz.vendorId) : undefined;
          const activeConsent = instConsents.find(
            (c) => c.businessId === a.businessId && !c.revokedAt && c.expiresAt.getTime() > Date.now()
          );
          const latestRisk = riskRows.find((r) => r.businessId === a.businessId);
          const readinessLevel = !activeConsent
            ? 'CONSENT_LOCKED'
            : (activeConsent.allowedScopes || []).includes('READINESS_STATUS')
              ? latestRisk?.readinessLevel || 'INSUFFICIENT_DATA'
              : 'INSUFFICIENT_DATA';

          return {
            ...a,
            businessName: biz?.businessName || 'Business',
            vendorName: vendorUser?.fullName || 'Vendor',
            businessType: biz?.businessType || 'Micro-Enterprise',
            location: biz?.location || '',
            hasActiveConsent: Boolean(activeConsent),
            readinessLevel,
            readinessLabel: readinessLabelFor(readinessLevel),
            documents: docs.filter((d) => d.applicationId === a.id),
            stateHistory: history.filter((h) => h.applicationId === a.id),
          };
        }),
      };
      serverResponseCache.set(cacheKey, payload, LENDER_CACHE_TTL_MS, ['lender:all', `inst:${instId}`]);
      res.setHeader('Cache-Control', LENDER_CACHE_HEADER);
      res.setHeader('X-Cache', 'MISS');
      return res.json(payload);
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

      invalidateInstitutionLenderCache(instId);
      await triggerOutboxProcessing();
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

      invalidateInstitutionLenderCache();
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

      const cacheKey = `lender:recon:${instId}`;
      const cached = serverResponseCache.get<{ payments: unknown[] }>(cacheKey);
      if (cached) {
        res.setHeader('Cache-Control', LENDER_CACHE_HEADER);
        res.setHeader('X-Cache', 'HIT');
        return res.json(cached);
      }

      const instLoans = await db.select().from(loans).where(eq(loans.institutionId, instId));
      if (instLoans.length === 0) {
        const emptyPayload = { payments: [] };
        serverResponseCache.set(cacheKey, emptyPayload, LENDER_CACHE_TTL_MS, ['lender:all', `inst:${instId}`]);
        res.setHeader('Cache-Control', LENDER_CACHE_HEADER);
        res.setHeader('X-Cache', 'MISS');
        return res.json(emptyPayload);
      }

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

      const payload = { payments: enriched };
      serverResponseCache.set(cacheKey, payload, LENDER_CACHE_TTL_MS, ['lender:all', `inst:${instId}`]);
      res.setHeader('Cache-Control', LENDER_CACHE_HEADER);
      res.setHeader('X-Cache', 'MISS');
      return res.json(payload);
    } catch (err) {
      console.error('GET /lender/reconciliation-queue error:', err);
      return res.status(500).json({ error: 'Failed to load reconciliation queue.' });
    }
  }
);

const officerResolveSchema = z.object({
  action: z.enum(['CONFIRM_EXACT', 'ALLOCATE_PARTIAL', 'REVERSE_EXCEPTION']),
  verifiedAmountPaise: z.number().int().positive().max(5_000_000_000).optional(),
  providerReference: z.string().trim().min(1).max(120).optional(),
  officerNote: z.string().trim().min(3).max(240),
});

const RESOLVABLE_PAYMENT_STATUSES = new Set(['NEEDS_REVIEW', 'VENDOR_REPORTED', 'PARTIAL']);

class HttpStatusError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

consentLenderAdminRouter.post(
  '/lender/reconciliation/:paymentId/resolve',
  requireAuth,
  requireRole('LENDER_OFFICER', 'LENDER_ADMIN', 'PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = officerResolveSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Valid officer action, integer paise amount, and note are required.' });
      }
      const input = parsed.data;
      const instId = await resolveInstitutionForUser(req.authUser!.id);

      const outcome = await db.transaction(async (tx) => {
        const [payment] = await tx
          .select()
          .from(payments)
          .where(eq(payments.id, req.params.paymentId))
          .for('update')
          .limit(1);
        if (!payment) throw new HttpStatusError(404, 'Payment not found.');

        const [loan] = await tx
          .select()
          .from(loans)
          .where(eq(loans.id, payment.loanId))
          .for('update')
          .limit(1);
        if (!loan) throw new HttpStatusError(404, 'Loan not found.');

        if (req.authUser!.role !== 'PLATFORM_ADMIN' && loan.institutionId !== instId) {
          throw new HttpStatusError(403, 'Forbidden: Loan belongs to another institution.');
        }

        if (!RESOLVABLE_PAYMENT_STATUSES.has(payment.status)) {
          throw new HttpStatusError(
            409,
            `Conflict: Payment is already in status ${payment.status} and cannot be resolved again.`
          );
        }

        if (input.action === 'REVERSE_EXCEPTION') {
          const existingAllocs = await tx
            .select()
            .from(paymentAllocations)
            .where(eq(paymentAllocations.paymentId, payment.id));

          let totalReversedPrincipalPaise = 0;

          if (existingAllocs.length > 0) {
            const allocBySched = new Map<
              string,
              { fees: number; interest: number; principal: number; total: number }
            >();
            for (const a of existingAllocs) {
              totalReversedPrincipalPaise += a.allocatedPrincipalPaise;
              const cur = allocBySched.get(a.scheduleId) || {
                fees: 0,
                interest: 0,
                principal: 0,
                total: 0,
              };
              cur.fees += a.allocatedFeesPaise;
              cur.interest += a.allocatedInterestPaise;
              cur.principal += a.allocatedPrincipalPaise;
              cur.total += a.allocatedTotalPaise;
              allocBySched.set(a.scheduleId, cur);
            }

            const schedRows = await tx
              .select()
              .from(repaymentSchedules)
              .where(inArray(repaymentSchedules.id, [...allocBySched.keys()]))
              .for('update');

            for (const sched of schedRows) {
              const rev = allocBySched.get(sched.id)!;
              const nextFees = Math.max(0, sched.paidFeesPaise - rev.fees);
              const nextInt = Math.max(0, sched.paidInterestPaise - rev.interest);
              const nextPrin = Math.max(0, sched.paidPrincipalPaise - rev.principal);
              const nextTotal = Math.max(0, sched.paidTotalPaise - rev.total);
              const nextStatus =
                nextTotal <= 0
                  ? 'SCHEDULED'
                  : nextTotal < sched.totalDuePaise
                    ? 'PARTIAL'
                    : 'CONFIRMED';

              await tx
                .update(repaymentSchedules)
                .set({
                  paidFeesPaise: nextFees,
                  paidInterestPaise: nextInt,
                  paidPrincipalPaise: nextPrin,
                  paidTotalPaise: nextTotal,
                  status: nextStatus,
                  updatedAt: new Date(),
                })
                .where(eq(repaymentSchedules.id, sched.id));
            }

            await tx
              .delete(paymentAllocations)
              .where(eq(paymentAllocations.paymentId, payment.id));
          } else if (payment.scheduleId) {
            const [sched] = await tx
              .select()
              .from(repaymentSchedules)
              .where(eq(repaymentSchedules.id, payment.scheduleId))
              .for('update')
              .limit(1);
            if (sched && sched.paidTotalPaise <= 0) {
              await tx
                .update(repaymentSchedules)
                .set({ status: 'SCHEDULED', updatedAt: new Date() })
                .where(eq(repaymentSchedules.id, sched.id));
            }
          }

          if (totalReversedPrincipalPaise > 0 || loan.status === 'CLOSED') {
            const restoredOutstanding = Math.min(
              loan.sanctionedPrincipalPaise,
              loan.outstandingPrincipalPaise + totalReversedPrincipalPaise
            );
            await tx
              .update(loans)
              .set({
                outstandingPrincipalPaise: restoredOutstanding,
                status: loan.status === 'CLOSED' && restoredOutstanding > 0 ? 'DISBURSED' : loan.status,
                closedDate: loan.status === 'CLOSED' && restoredOutstanding > 0 ? null : loan.closedDate,
                updatedAt: new Date(),
              })
              .where(eq(loans.id, loan.id));
          }

          const [reversed] = await tx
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

          // Insert compensating reversal row in cashbook (immutable ledger; never delete)
          const [origCashTx] = await tx
            .select()
            .from(transactions)
            .where(
              and(
                eq(transactions.referenceId, payment.id),
                eq(transactions.type, 'LOAN_REPAYMENT'),
                eq(transactions.isReversal, false)
              )
            )
            .limit(1);

          if (origCashTx) {
            await tx.insert(transactions).values({
              businessId: origCashTx.businessId,
              vendorId: origCashTx.vendorId,
              entryDate: new Date().toISOString().slice(0, 10),
              type: 'LOAN_REPAYMENT',
              paymentMode: origCashTx.paymentMode,
              categoryName: origCashTx.categoryName,
              description: `Reversal of payment ${payment.referenceNumber}: ${input.officerNote}`,
              amountPaise: origCashTx.amountPaise,
              isHouseholdDraw: false,
              provenance: 'CONFIRMED',
              isReversal: true,
              reversedTransactionId: origCashTx.id,
              referenceId: payment.id,
              status: 'POSTED',
            });
          }

          await tx.insert(auditLogs).values({
            actorUserId: req.authUser!.id,
            actorName: req.authUser!.fullName,
            actorRole: req.authUser!.role,
            action: 'OFFICER_PAYMENT_REVERSED',
            entityType: 'PAYMENT',
            entityId: payment.id,
            metadata: {
              officerNote: input.officerNote,
              reversedPrincipalPaise: totalReversedPrincipalPaise,
            },
          });

          return {
            institutionId: loan.institutionId,
            body: { payment: reversed },
            ranOutbox: false,
          };
        }

        // CONFIRM_EXACT vs ALLOCATE_PARTIAL distinct integer-paise validation
        const verifiedPaise = input.verifiedAmountPaise ?? payment.confirmedAmountPaise ?? null;

        if (input.action === 'CONFIRM_EXACT') {
          if (verifiedPaise === null || !Number.isInteger(verifiedPaise) || verifiedPaise <= 0) {
            throw new HttpStatusError(422, 'no bank credit; use verifiedAmount');
          }
          if (verifiedPaise < payment.amountPaise) {
            throw new HttpStatusError(
              422,
              `Verified bank credit (${verifiedPaise} paise) is less than claimed (${payment.amountPaise} paise); use ALLOCATE_PARTIAL.`
            );
          }
        } else {
          // ALLOCATE_PARTIAL
          if (
            verifiedPaise === null ||
            !Number.isInteger(verifiedPaise) ||
            verifiedPaise <= 0 ||
            verifiedPaise >= payment.amountPaise
          ) {
            throw new HttpStatusError(
              422,
              `ALLOCATE_PARTIAL requires 0 < verifiedAmountPaise < claimed amountPaise (${payment.amountPaise}).`
            );
          }
        }

        const providerRef =
          input.providerReference ??
          (payment.providerCallbackId ? payment.referenceNumber : 'UNVERIFIED-NO-UTR');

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
          existingCallbackIds: [],
          providerCallbackId: `OFFICER-${Date.now()}`,
          reportedReference: payment.referenceNumber,
          providerReference: providerRef,
          reportedAmountPaise: payment.amountPaise,
          confirmedAmountPaise: verifiedPaise,
          openSchedules,
          allowMultiInstallmentAllocation: true,
        });

        const finalStatus = input.action === 'ALLOCATE_PARTIAL' ? 'PARTIAL' : 'CONFIRMED';

        const [upd] = await tx
          .update(payments)
          .set({
            status: finalStatus,
            confirmedAmountPaise: verifiedPaise,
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
          metadata: {
            officerNote: input.officerNote,
            confirmedPaise: verifiedPaise,
            action: input.action,
            providerRef,
          },
        });

        await tx.insert(outboxEvents).values({
          eventType: 'PAYMENT_RECONCILED',
          aggregateType: 'PAYMENT',
          aggregateId: payment.id,
          payload: { businessId: loan.businessId, loanId: loan.id },
          state: 'PENDING',
        });

        return {
          institutionId: loan.institutionId,
          body: { payment: upd, match },
          ranOutbox: true,
        };
      });

      invalidateInstitutionLenderCache(outcome.institutionId);
      if (outcome.ranOutbox) {
        await triggerOutboxProcessing();
      }
      return res.json(outcome.body);
    } catch (err) {
      if (err instanceof HttpStatusError) {
        return res.status(err.status).json({ error: err.message });
      }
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

      const cacheKey = `lender:portfolio:${instId}`;
      const cached = serverResponseCache.get<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.setHeader('Cache-Control', LENDER_CACHE_HEADER);
        res.setHeader('X-Cache', 'HIT');
        return res.json(cached);
      }

      const instLoans = await db.select().from(loans).where(eq(loans.institutionId, instId));
      const loanIds = instLoans.map((l) => l.id);
      const bizIds = Array.from(new Set(instLoans.map((l) => l.businessId)));

      const [pmts, scheds, bizRows, instConsents, riskRows] =
        loanIds.length > 0
          ? await Promise.all([
              db.select().from(payments).where(inArray(payments.loanId, loanIds)),
              db
                .select()
                .from(repaymentSchedules)
                .where(inArray(repaymentSchedules.loanId, loanIds))
                .orderBy(asc(repaymentSchedules.dueDate)),
              bizIds.length > 0
                ? db.select().from(businesses).where(inArray(businesses.id, bizIds))
                : Promise.resolve([]),
              db
                .select()
                .from(consents)
                .where(eq(consents.institutionId, instId))
                .orderBy(desc(consents.createdAt)),
              bizIds.length > 0
                ? db
                    .select()
                    .from(riskAssessments)
                    .where(inArray(riskAssessments.businessId, bizIds))
                    .orderBy(desc(riskAssessments.createdAt))
                : Promise.resolve([]),
            ])
          : [[], [], [], [], []];

      const vendorIds = Array.from(new Set(bizRows.map((b) => b.vendorId)));
      const vendorUsersMap = await loadVendorUsersByVendorId(vendorIds);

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

      const maturedScheds = scheds.filter((s) => daysDiffFromToday(s.dueDate) <= 0);
      const maturedDue = maturedScheds.reduce((s, sc) => s + sc.totalDuePaise, 0);
      const maturedPaid = maturedScheds.reduce((s, sc) => s + sc.paidTotalPaise, 0);
      const collectionEfficiencyPct =
        maturedDue > 0 ? Math.min(100, Math.round((maturedPaid / maturedDue) * 100)) : 100;

      const weightedAprNum = instLoans.reduce(
        (s, l) => s + Number(l.annualInterestRatePct || 0) * Math.max(0, l.outstandingPrincipalPaise),
        0
      );
      const weightedAvgAprPct =
        totalOutstandingPaise > 0 ? Number((weightedAprNum / totalOutstandingPaise).toFixed(1)) : 0;

      // Enrich loans + compute PAR buckets & Sector exposure
      const parBucketsMap = {
        CURRENT: { key: 'CURRENT', label: 'Current (PAR 0)', loanCount: 0, outstandingPaise: 0 },
        WATCH: { key: 'WATCH', label: 'Early Watch / Unreconciled', loanCount: 0, outstandingPaise: 0 },
        PAR_1_30: { key: 'PAR_1_30', label: 'PAR 1–30 Days', loanCount: 0, outstandingPaise: 0 },
        PAR_31_PLUS: { key: 'PAR_31_PLUS', label: 'PAR 31+ Days', loanCount: 0, outstandingPaise: 0 },
      };

      const sectorMap = new Map<
        string,
        {
          sector: string;
          borrowerIds: Set<string>;
          loanCount: number;
          sanctionedPaise: number;
          outstandingPaise: number;
          atRiskCount: number;
        }
      >();

      let parAtRiskPaise = 0;

      const enrichedLoans = instLoans.map((loan) => {
        const biz = bizRows.find((b) => b.id === loan.businessId);
        const vendorUser = biz ? vendorUsersMap.get(biz.vendorId) : undefined;
        const loanScheds = scheds.filter((s) => s.loanId === loan.id);
        const loanPmts = pmts.filter((p) => p.loanId === loan.id);
        const nextOpen = loanScheds.find((s) => s.status !== 'CONFIRMED');

        const parDays = loanScheds
          .filter(
            (s) =>
              s.status !== 'CONFIRMED' &&
              s.paidTotalPaise < s.totalDuePaise &&
              daysDiffFromToday(s.dueDate) < 0
          )
          .reduce((maxD, s) => Math.max(maxD, Math.abs(daysDiffFromToday(s.dueDate))), 0);

        const hasOpenException = loanPmts.some(
          (p) => p.status === 'NEEDS_REVIEW' || p.status === 'VENDOR_REPORTED'
        );

        const activeConsent = instConsents.find(
          (c) =>
            c.businessId === loan.businessId &&
            !c.revokedAt &&
            c.expiresAt.getTime() > Date.now()
        );
        const latestRisk = riskRows.find((r) => r.businessId === loan.businessId);
        const readinessLevel = !activeConsent
          ? 'CONSENT_LOCKED'
          : (activeConsent.allowedScopes || []).includes('READINESS_STATUS')
            ? latestRisk?.readinessLevel || 'INSUFFICIENT_DATA'
            : 'INSUFFICIENT_DATA';

        const outPaise = Math.max(0, loan.outstandingPrincipalPaise);
        if (parDays >= 31) {
          parBucketsMap.PAR_31_PLUS.loanCount += 1;
          parBucketsMap.PAR_31_PLUS.outstandingPaise += outPaise;
          parAtRiskPaise += outPaise;
        } else if (parDays >= 1) {
          parBucketsMap.PAR_1_30.loanCount += 1;
          parBucketsMap.PAR_1_30.outstandingPaise += outPaise;
          parAtRiskPaise += outPaise;
        } else if (hasOpenException || readinessLevel === 'ATTENTION' || readinessLevel === 'POTENTIAL_SHORTFALL') {
          parBucketsMap.WATCH.loanCount += 1;
          parBucketsMap.WATCH.outstandingPaise += outPaise;
        } else {
          parBucketsMap.CURRENT.loanCount += 1;
          parBucketsMap.CURRENT.outstandingPaise += outPaise;
        }

        const sectorName = biz?.businessType || 'Micro-Enterprise';
        const sec = sectorMap.get(sectorName) || {
          sector: sectorName,
          borrowerIds: new Set<string>(),
          loanCount: 0,
          sanctionedPaise: 0,
          outstandingPaise: 0,
          atRiskCount: 0,
        };
        sec.borrowerIds.add(loan.businessId);
        sec.loanCount += 1;
        sec.sanctionedPaise += loan.sanctionedPrincipalPaise;
        sec.outstandingPaise += outPaise;
        if (parDays > 0 || readinessLevel === 'POTENTIAL_SHORTFALL' || readinessLevel === 'ATTENTION') {
          sec.atRiskCount += 1;
        }
        sectorMap.set(sectorName, sec);

        const repaidPaise = Math.max(0, loan.sanctionedPrincipalPaise - outPaise);
        const repaidPct =
          loan.sanctionedPrincipalPaise > 0
            ? Math.min(100, Math.round((repaidPaise / loan.sanctionedPrincipalPaise) * 100))
            : 0;

        return {
          ...loan,
          businessName: biz?.businessName || 'Borrower',
          vendorName: vendorUser?.fullName || 'Vendor',
          businessType: sectorName,
          location: biz?.location || '',
          repaidPct,
          nextDueDate: nextOpen?.dueDate || null,
          nextDuePaise: nextOpen
            ? Math.max(0, nextOpen.totalDuePaise - nextOpen.paidTotalPaise)
            : 0,
          readinessLevel,
          readinessLabel: readinessLabelFor(readinessLevel),
          parDays,
        };
      });

      const parBuckets = Object.values(parBucketsMap).map((b) => ({
        ...b,
        sharePct:
          totalOutstandingPaise > 0
            ? Math.round((b.outstandingPaise / totalOutstandingPaise) * 100)
            : 0,
      }));

      const sectorExposure = Array.from(sectorMap.values())
        .map((s) => ({
          sector: s.sector,
          borrowerCount: s.borrowerIds.size,
          loanCount: s.loanCount,
          sanctionedPaise: s.sanctionedPaise,
          outstandingPaise: s.outstandingPaise,
          sharePct:
            totalOutstandingPaise > 0
              ? Math.round((s.outstandingPaise / totalOutstandingPaise) * 100)
              : 0,
          atRiskCount: s.atRiskCount,
        }))
        .sort((a, b) => b.outstandingPaise - a.outstandingPaise);

      const parRatePct =
        totalOutstandingPaise > 0
          ? Number(((parAtRiskPaise / totalOutstandingPaise) * 100).toFixed(1))
          : 0;

      const payload = {
        generatedAt: new Date().toISOString(),
        totals: {
          loansCount: instLoans.length,
          totalSanctionedPaise,
          totalDisbursedPaise,
          totalOutstandingPaise,
          totalCollectedPaise,
          repaymentCompletionPct:
            totalInst > 0 ? Math.round((confirmedInst / totalInst) * 100) : 0,
          collectionEfficiencyPct,
          parAtRiskPaise,
          parRatePct,
          weightedAvgAprPct,
          exceptionsOpenCount: pmts.filter((p) => p.status === 'NEEDS_REVIEW').length,
        },
        parBuckets,
        sectorExposure,
        loans: enrichedLoans,
      };
      serverResponseCache.set(cacheKey, payload, LENDER_CACHE_TTL_MS, ['lender:all', `inst:${instId}`]);
      res.setHeader('Cache-Control', LENDER_CACHE_HEADER);
      res.setHeader('X-Cache', 'MISS');
      return res.json(payload);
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
  '/admin/overview',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (_req, res) => {
    try {
      const [
        allUsers,
        allInsts,
        allLoans,
        allApps,
        allTickets,
        allOutbox,
        recentLogs,
        dbAllowedAdmins,
      ] = await Promise.all([
        db.select({ id: users.id, role: users.role, status: users.status, isDemo: users.isDemo }).from(users),
        db.select({ id: institutions.id, status: institutions.status }).from(institutions),
        db.select({ id: loans.id, status: loans.status, outstandingPrincipalPaise: loans.outstandingPrincipalPaise }).from(loans),
        db.select({ id: loanApplications.id, status: loanApplications.status }).from(loanApplications),
        db.select({ id: supportTickets.id, status: supportTickets.status, priority: supportTickets.priority }).from(supportTickets),
        db.select({ id: outboxEvents.id, state: outboxEvents.state }).from(outboxEvents),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(25),
        db.select().from(authorizedAdmins).where(eq(authorizedAdmins.isActive, true)),
      ]);

      return res.json({
        generatedAt: new Date().toISOString(),
        kpis: {
          usersTotal: allUsers.length,
          realUsersCount: allUsers.filter((u) => !u.isDemo).length,
          vendorsCount: allUsers.filter((u) => u.role === 'VENDOR').length,
          lendersCount: allUsers.filter((u) => u.role === 'LENDER_OFFICER' || u.role === 'LENDER_ADMIN').length,
          adminsCount: allUsers.filter((u) => u.role === 'PLATFORM_ADMIN').length,
          suspendedUsersCount: allUsers.filter((u) => u.status === 'SUSPENDED').length,
          institutionsActive: allInsts.filter((i) => i.status === 'ACTIVE').length,
          institutionsTotal: allInsts.length,
          loansDisbursed: allLoans.filter((l) => l.status === 'DISBURSED').length,
          outstandingPortfolioPaise: allLoans
            .filter((l) => l.status === 'DISBURSED')
            .reduce((acc, l) => acc + l.outstandingPrincipalPaise, 0),
          applicationsOpen: allApps.filter((a) => !['APPROVED', 'REJECTED', 'DISBURSED'].includes(a.status)).length,
          ticketsOpen: allTickets.filter((t) => t.status !== 'RESOLVED').length,
          ticketsHighPriority: allTickets.filter((t) => t.status !== 'RESOLVED' && t.priority === 'HIGH').length,
          outboxPending: allOutbox.filter((o) => o.state === 'PENDING').length,
          outboxFailed: allOutbox.filter((o) => o.state === 'FAILED').length,
          privilegedEventsCount: recentLogs.filter((l) => l.isPrivilegedAccess).length,
        },
        recentAuditLogs: recentLogs,
        databaseDiagnostics: getDatabaseDiagnostics(),
        securityConfig: {
          keyAuthEnabled: isAdminAccessKeyConfigured(),
          envAllowedEmails: getEnvAuthorizedAdminEmails(),
          dbAllowedCount: dbAllowedAdmins.length,
        },
      });
    } catch (err) {
      console.error('GET /admin/overview error:', err);
      return res.status(500).json({ error: 'Failed to load admin overview.' });
    }
  }
);

consentLenderAdminRouter.get(
  '/admin/institutions',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (_req, res) => {
    try {
      const [instRows, prodRows, memberRows, userRows] = await Promise.all([
        db.select().from(institutions).orderBy(desc(institutions.createdAt)),
        db.select().from(loanProducts),
        db.select().from(institutionMembers),
        db.select({ id: users.id, fullName: users.fullName, email: users.email, mobile: users.mobile, role: users.role }).from(users),
      ]);
      const userMap = new Map(userRows.map((u) => [u.id, u]));
      return res.json({
        institutions: instRows.map((i) => {
          const products = prodRows.filter((p) => p.institutionId === i.id);
          const members = memberRows
            .filter((m) => m.institutionId === i.id)
            .map((m) => ({
              ...m,
              user: userMap.get(m.userId) || null,
            }));
          return {
            ...i,
            productsCount: products.length,
            staffCount: members.length,
            products,
            members,
          };
        }),
      });
    } catch (err) {
      console.error('GET /admin/institutions error:', err);
      return res.status(500).json({ error: 'Failed to load institutions.' });
    }
  }
);

const createInstProductSchema = z.object({
  name: z.string().trim().min(3).max(120),
  loanStructure: z.enum(['MICROLOAN', 'WORKING_CAPITAL_LINE', 'EQUIPMENT']).default('MICROLOAN'),
  minAmountRupees: z.number().positive().max(10000000),
  maxAmountRupees: z.number().positive().max(50000000),
  annualInterestRatePct: z.number().min(0).max(48),
  processingFeePct: z.number().min(0).max(10).default(2),
  minTenureMonths: z.number().int().min(1).max(60).default(3),
  maxTenureMonths: z.number().int().min(1).max(60).default(24),
});

consentLenderAdminRouter.post(
  '/admin/institutions/:id/products',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = createInstProductSchema.safeParse(req.body);
      if (!parsed.success || parsed.data.maxAmountRupees < parsed.data.minAmountRupees) {
        return res.status(400).json({ error: 'Valid product bounds and rates are required.' });
      }
      const d = parsed.data;
      const [created] = await db
        .insert(loanProducts)
        .values({
          institutionId: req.params.id,
          name: d.name,
          loanStructure: d.loanStructure,
          minAmountPaise: rupeesToPaise(d.minAmountRupees),
          maxAmountPaise: rupeesToPaise(d.maxAmountRupees),
          annualInterestRatePct: d.annualInterestRatePct.toFixed(2),
          processingFeePct: d.processingFeePct.toFixed(2),
          minTenureMonths: d.minTenureMonths,
          maxTenureMonths: Math.max(d.minTenureMonths, d.maxTenureMonths),
          isActive: true,
        })
        .returning();

      await db.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'LOAN_PRODUCT_CREATED',
        entityType: 'LOAN_PRODUCT',
        entityId: created.id,
        metadata: { institutionId: req.params.id, name: created.name },
      });
      serverResponseCache.invalidateTag('institutions:public');
      return res.status(201).json({ product: created });
    } catch (err) {
      console.error('POST /admin/institutions/:id/products error:', err);
      return res.status(500).json({ error: 'Failed to add loan product.' });
    }
  }
);

consentLenderAdminRouter.patch(
  '/admin/products/:productId',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const isActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : undefined;
      if (isActive === undefined) {
        return res.status(400).json({ error: 'isActive boolean is required.' });
      }
      const [updated] = await db
        .update(loanProducts)
        .set({ isActive, updatedAt: new Date() })
        .where(eq(loanProducts.id, req.params.productId))
        .returning();
      serverResponseCache.invalidateTag('institutions:public');
      return res.json({ product: updated });
    } catch (err) {
      console.error('PATCH /admin/products/:productId error:', err);
      return res.status(500).json({ error: 'Failed to update loan product.' });
    }
  }
);

const assignStaffSchema = z.object({
  userId: z.string().uuid(),
  designation: z.string().trim().min(2).max(80).default('Credit Officer'),
  memberRole: z.enum(['LENDER_OFFICER', 'LENDER_ADMIN']).default('LENDER_OFFICER'),
});

consentLenderAdminRouter.post(
  '/admin/institutions/:id/members',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = assignStaffSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Valid userId and designation are required.' });
      }

      const [targetUser] = await db.select().from(users).where(eq(users.id, parsed.data.userId)).limit(1);
      if (!targetUser) return res.status(404).json({ error: 'User not found.' });

      await db
        .insert(institutionMembers)
        .values({
          institutionId: req.params.id,
          userId: targetUser.id,
          designation: parsed.data.designation,
          memberRole: parsed.data.memberRole,
          badgeCode: 'LND',
        })
        .onConflictDoUpdate({
          target: [institutionMembers.institutionId, institutionMembers.userId],
          set: {
            designation: parsed.data.designation,
            memberRole: parsed.data.memberRole,
            updatedAt: new Date(),
          },
        });

      if (targetUser.role === 'VENDOR') {
        await db
          .update(users)
          .set({ role: parsed.data.memberRole, updatedAt: new Date() })
          .where(eq(users.id, targetUser.id));
      }

      serverResponseCache.invalidateTag(`user:${targetUser.id}`);
      await db.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'INSTITUTION_STAFF_ASSIGNED',
        entityType: 'INSTITUTION',
        entityId: req.params.id,
        metadata: { userId: targetUser.id, email: targetUser.email, memberRole: parsed.data.memberRole },
      });

      return res.status(201).json({ ok: true });
    } catch (err) {
      console.error('POST /admin/institutions/:id/members error:', err);
      return res.status(500).json({ error: 'Failed to assign institution member.' });
    }
  }
);

consentLenderAdminRouter.delete(
  '/admin/institutions/:id/members/:memberId',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const [removed] = await db
        .delete(institutionMembers)
        .where(
          and(
            eq(institutionMembers.institutionId, req.params.id),
            eq(institutionMembers.id, req.params.memberId)
          )
        )
        .returning();
      if (removed) {
        serverResponseCache.invalidateTag(`user:${removed.userId}`);
      }
      return res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /admin/institutions/:id/members/:memberId error:', err);
      return res.status(500).json({ error: 'Failed to remove institution member.' });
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

      serverResponseCache.invalidateTag('institutions:public');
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

      serverResponseCache.invalidateTag('institutions:public');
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
      const rows = await db
        .select({
          id: users.id,
          firebaseUid: users.firebaseUid,
          username: users.username,
          email: users.email,
          mobile: users.mobile,
          fullName: users.fullName,
          role: users.role,
          status: users.status,
          language: users.language,
          isDemo: users.isDemo,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(100);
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

      if (
        req.params.id === req.authUser!.id &&
        ((role && role !== 'PLATFORM_ADMIN') || status === 'SUSPENDED')
      ) {
        return res.status(400).json({
          error: 'Safety lock: You cannot demote or suspend your own active Platform Admin session.',
        });
      }

      const [existingTarget] = await db
        .select()
        .from(users)
        .where(eq(users.id, req.params.id))
        .limit(1);
      if (!existingTarget) {
        return res.status(404).json({ error: 'User not found.' });
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (allowedRoles.includes(role)) patch.role = role;
      if (allowedStatuses.includes(status)) patch.status = status;

      const [updated] = await db
        .update(users)
        .set(patch)
        .where(eq(users.id, req.params.id))
        .returning();

      // Sync authorized_admins allowlist when promoting/demoting PLATFORM_ADMIN
      if (existingTarget.email) {
        const normalizedEmail = normalizeAdminEmail(existingTarget.email);
        if (role === 'PLATFORM_ADMIN' && normalizedEmail.includes('@')) {
          await db
            .insert(authorizedAdmins)
            .values({
              email: normalizedEmail,
              fullName: existingTarget.fullName,
              note: `Granted by ${req.authUser!.fullName}`,
              isActive: true,
              addedByUserId: req.authUser!.id,
            })
            .onConflictDoUpdate({
              target: authorizedAdmins.email,
              set: { isActive: true, updatedAt: new Date() },
            });
        } else if (role && role !== 'PLATFORM_ADMIN') {
          await db
            .update(authorizedAdmins)
            .set({ isActive: false, updatedAt: new Date() })
            .where(eq(authorizedAdmins.email, normalizedEmail));
        }
      }

      serverResponseCache.invalidateTag(`user:${req.params.id}`);

      await db.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'USER_ROLE_OR_STATUS_UPDATED',
        entityType: 'USER',
        entityId: req.params.id,
        isPrivilegedAccess: role === 'PLATFORM_ADMIN' || existingTarget.role === 'PLATFORM_ADMIN',
        metadata: { previousRole: existingTarget.role, role, status },
      });

      const { passwordHash: _omitPasswordHash, ...safeUser } = updated;
      return res.json({ user: safeUser });
    } catch (err) {
      console.error('PATCH /admin/users/:id error:', err);
      return res.status(500).json({ error: 'Failed to update user.' });
    }
  }
);

// Authorized Platform Admin Allowlist CRUD
consentLenderAdminRouter.get(
  '/admin/authorized-admins',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (_req, res) => {
    try {
      const dbAdmins = await db
        .select()
        .from(authorizedAdmins)
        .orderBy(desc(authorizedAdmins.createdAt));
      return res.json({
        envAllowedEmails: getEnvAuthorizedAdminEmails(),
        authorizedAdmins: dbAdmins,
        keyAuthEnabled: isAdminAccessKeyConfigured(),
      });
    } catch (err) {
      console.error('GET /admin/authorized-admins error:', err);
      return res.status(500).json({ error: 'Failed to load authorized admin allowlist.' });
    }
  }
);

const addAuthorizedAdminSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(2).max(120).optional(),
  note: z.string().trim().max(200).optional(),
});

consentLenderAdminRouter.post(
  '/admin/authorized-admins',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = addAuthorizedAdminSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Valid administrator email is required.' });
      }
      const email = normalizeAdminEmail(parsed.data.email);
      const [row] = await db
        .insert(authorizedAdmins)
        .values({
          email,
          fullName: parsed.data.fullName || email.split('@')[0],
          note: parsed.data.note || 'Authorized via Admin Console',
          isActive: true,
          addedByUserId: req.authUser!.id,
        })
        .onConflictDoUpdate({
          target: authorizedAdmins.email,
          set: {
            fullName: parsed.data.fullName || email.split('@')[0],
            note: parsed.data.note || 'Re-authorized via Admin Console',
            isActive: true,
            updatedAt: new Date(),
          },
        })
        .returning();

      await db.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'AUTHORIZED_ADMIN_ADDED',
        entityType: 'SECURITY',
        entityId: email,
        isPrivilegedAccess: true,
        privilegedReason: 'Added email to Platform Admin allowlist',
      });

      return res.status(201).json({ authorizedAdmin: row });
    } catch (err) {
      console.error('POST /admin/authorized-admins error:', err);
      return res.status(500).json({ error: 'Failed to add authorized admin.' });
    }
  }
);

consentLenderAdminRouter.delete(
  '/admin/authorized-admins/:id',
  requireAuth,
  requireRole('PLATFORM_ADMIN'),
  async (req: AuthedRequest, res) => {
    try {
      const [target] = await db
        .select()
        .from(authorizedAdmins)
        .where(eq(authorizedAdmins.id, req.params.id))
        .limit(1);
      if (!target) return res.status(404).json({ error: 'Allowlist entry not found.' });

      if (
        req.authUser!.email &&
        normalizeAdminEmail(req.authUser!.email) === normalizeAdminEmail(target.email)
      ) {
        return res.status(400).json({
          error: 'Safety lock: Cannot revoke your own currently signed-in admin email.',
        });
      }

      await db
        .update(authorizedAdmins)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(authorizedAdmins.id, target.id));

      await db.insert(auditLogs).values({
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        actorRole: req.authUser!.role,
        action: 'AUTHORIZED_ADMIN_REVOKED',
        entityType: 'SECURITY',
        entityId: target.email,
        isPrivilegedAccess: true,
        privilegedReason: 'Revoked email from Platform Admin allowlist',
      });

      return res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /admin/authorized-admins/:id error:', err);
      return res.status(500).json({ error: 'Failed to revoke authorized admin.' });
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

      const [recentSummaries, bizRows] = await Promise.all([
        db.select().from(financialSummaries).orderBy(desc(financialSummaries.calculatedAt)).limit(12),
        db.select({ id: businesses.id, businessName: businesses.businessName, location: businesses.location }).from(businesses),
      ]);
      const bizMap = new Map(bizRows.map((b) => [b.id, b]));

      return res.status(201).json({
        auditEntry,
        grantExpiresAt,
        diagnosticSnapshot: recentSummaries.map((s) => ({
          ...s,
          businessName: bizMap.get(s.businessId)?.businessName || 'Unmapped Business',
          businessLocation: bizMap.get(s.businessId)?.location || '',
        })),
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
      serverResponseCache.clear();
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

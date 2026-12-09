import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { eq, inArray } from 'drizzle-orm';
import { db, getDatabaseDiagnostics } from '../../db/index.ts';
import {
  businesses,
  cashPlanLines,
  cashPlans,
  consents,
  dailyCloses,
  loanApplications,
  loanProducts,
  loanStateHistory,
  loanTermsVersions,
  loans,
  paymentAllocations,
  payments,
  receivables,
  repaymentSchedules,
  supplierPayables,
  transactions,
  institutions,
} from '../../db/schema.ts';
import { serverResponseCache } from './responseCache.ts';
import { getSigningSecret } from './runtimeSecrets.ts';
import {
  DEMO_ENTITY_IDS,
  ensureDefaultExpenseCategoriesSeeded,
  ensureDemoDataSeeded,
  isSeededDemoUuid,
} from './seedService.ts';

export const WS_SYNC_HEADER = 'x-samriddhi-ws-sync';
const MAX_SYNC_PACKET_LEN = 12_288;

export function isEphemeralSyncEnabled(): boolean {
  const diag = getDatabaseDiagnostics();
  if (!diag.isEphemeralFallback || diag.hostConfigured) {
    return false;
  }
  if (process.env.DISABLE_EPHEMERAL_WORKSPACE === 'true') {
    return false;
  }
  if (process.env.VERCEL_ENV === 'production' && process.env.ALLOW_EPHEMERAL_IN_PROD !== 'true') {
    return false;
  }
  return true;
}

// Tracks the latest synced revision applied in THIS serverless container per businessId.
const appliedBusinessRevs = new Map<string, string>();

export function clearAppliedEphemeralRev(businessId?: string): void {
  if (businessId) {
    appliedBusinessRevs.delete(businessId);
  } else {
    appliedBusinessRevs.clear();
  }
}

interface WorkspaceDeltaPayload {
  biz?: {
    openingCashPaise: number;
    openingBankPaise: number;
    openingDate: string;
    cashReservedPaise: number;
  };
  newTxs?: Array<typeof transactions.$inferInsert>;
  txStatusUpdates?: Array<{ id: string; status: string }>;
  newRecs?: Array<typeof receivables.$inferInsert>;
  recStatusUpdates?: Array<{ id: string; status: string }>;
  newPays?: Array<typeof supplierPayables.$inferInsert>;
  payStatusUpdates?: Array<{ id: string; status: string }>;
  newCloses?: Array<typeof dailyCloses.$inferInsert>;
  plans?: Array<typeof cashPlans.$inferInsert>;
  planLines?: Array<typeof cashPlanLines.$inferInsert>;
  newLoans?: Array<typeof loans.$inferInsert>;
  loanUpdates?: Array<{ id: string; outstandingPrincipalPaise: number; status: string }>;
  newTerms?: Array<typeof loanTermsVersions.$inferInsert>;
  newScheds?: Array<typeof repaymentSchedules.$inferInsert>;
  schedUpdates?: Array<{
    id: string;
    paidPrincipalPaise: number;
    paidInterestPaise: number;
    paidFeesPaise: number;
    paidTotalPaise: number;
    status: string;
  }>;
  newPmts?: Array<typeof payments.$inferInsert>;
  pmtUpdates?: Array<{
    id: string;
    status: string;
    confirmedAmountPaise: number | null;
    reconciliationNote: string | null;
  }>;
  newAllocs?: Array<typeof paymentAllocations.$inferInsert>;
  newApps?: Array<typeof loanApplications.$inferInsert>;
  appStatusUpdates?: Array<{ id: string; status: string; decisionReason: string | null }>;
  newAppHistory?: Array<typeof loanStateHistory.$inferInsert>;
  consentsData?: Array<typeof consents.$inferInsert>;
}

async function signPacket(unsigned: string): Promise<string> {
  const secret = await getSigningSecret('session');
  return crypto.createHmac('sha256', secret).update(`ws-sync:${unsigned}`).digest('base64url');
}

export interface EphemeralSyncEnvelope {
  businessId: string;
  rev: string;
  packet: string;
}

/**
 * Exports a compact, HMAC-signed, gzipped delta packet of all non-demo records and
 * modified demo statuses for `businessId` in `pglite_vercel_ephemeral` mode.
 */
export async function buildEphemeralWorkspaceSync(
  userId: string,
  businessId: string
): Promise<EphemeralSyncEnvelope | null> {
  if (!isEphemeralSyncEnabled() || !userId || !businessId) {
    return null;
  }

  const [bizRow] = await db
    .select()
    .from(businesses)
    .where(eq(businesses.id, businessId))
    .limit(1);
  if (!bizRow) return null;

  const [
    txRows,
    recRows,
    payRows,
    closeRows,
    planRows,
    loanRows,
    appRows,
    consentRows,
  ] = await Promise.all([
    db.select().from(transactions).where(eq(transactions.businessId, businessId)),
    db.select().from(receivables).where(eq(receivables.businessId, businessId)),
    db.select().from(supplierPayables).where(eq(supplierPayables.businessId, businessId)),
    db.select().from(dailyCloses).where(eq(dailyCloses.businessId, businessId)),
    db.select().from(cashPlans).where(eq(cashPlans.businessId, businessId)),
    db.select().from(loans).where(eq(loans.businessId, businessId)),
    db.select().from(loanApplications).where(eq(loanApplications.businessId, businessId)),
    db.select().from(consents).where(eq(consents.businessId, businessId)),
  ]);

  const planIds = planRows.filter((p) => !isSeededDemoUuid(p.id)).map((p) => p.id);
  const loanIds = loanRows.map((l) => l.id);
  const newLoanIds = loanRows.filter((l) => !isSeededDemoUuid(l.id)).map((l) => l.id);
  const newAppIds = appRows.filter((a) => !isSeededDemoUuid(a.id)).map((a) => a.id);

  const [lineRows, termsRows, schedRows, pmtRows, histRows] = await Promise.all([
    planIds.length > 0
      ? db.select().from(cashPlanLines).where(inArray(cashPlanLines.planId, planIds))
      : Promise.resolve([]),
    newLoanIds.length > 0
      ? db.select().from(loanTermsVersions).where(inArray(loanTermsVersions.loanId, newLoanIds))
      : Promise.resolve([]),
    loanIds.length > 0
      ? db.select().from(repaymentSchedules).where(inArray(repaymentSchedules.loanId, loanIds))
      : Promise.resolve([]),
    loanIds.length > 0
      ? db.select().from(payments).where(inArray(payments.loanId, loanIds))
      : Promise.resolve([]),
    newAppIds.length > 0
      ? db.select().from(loanStateHistory).where(inArray(loanStateHistory.applicationId, newAppIds))
      : Promise.resolve([]),
  ]);

  const newPmtIds = pmtRows.filter((p) => !isSeededDemoUuid(p.id)).map((p) => p.id);
  const allocRows =
    newPmtIds.length > 0
      ? await db
          .select()
          .from(paymentAllocations)
          .where(inArray(paymentAllocations.paymentId, newPmtIds))
      : [];

  const payload: WorkspaceDeltaPayload = {
    biz: {
      openingCashPaise: bizRow.openingCashPaise,
      openingBankPaise: bizRow.openingBankPaise,
      openingDate: bizRow.openingDate,
      cashReservedPaise: bizRow.cashReservedPaise,
    },
    newTxs: txRows.filter((t) => !isSeededDemoUuid(t.id)),
    txStatusUpdates: txRows
      .filter((t) => isSeededDemoUuid(t.id) && t.status !== 'POSTED')
      .map((t) => ({ id: t.id, status: t.status })),
    newRecs: recRows.filter((r) => !isSeededDemoUuid(r.id)),
    recStatusUpdates: recRows
      .filter((r) => isSeededDemoUuid(r.id) && r.status !== 'PENDING')
      .map((r) => ({ id: r.id, status: r.status })),
    newPays: payRows.filter((p) => !isSeededDemoUuid(p.id)),
    payStatusUpdates: payRows
      .filter((p) => isSeededDemoUuid(p.id) && p.status !== 'OPEN')
      .map((p) => ({ id: p.id, status: p.status })),
    newCloses: closeRows.filter((c) => !isSeededDemoUuid(c.id)),
    plans: planRows.filter((p) => !isSeededDemoUuid(p.id) || p.status !== 'ACTIVE'),
    planLines: lineRows,
    newLoans: loanRows.filter((l) => !isSeededDemoUuid(l.id)),
    loanUpdates: loanRows
      .filter((l) => isSeededDemoUuid(l.id))
      .map((l) => ({
        id: l.id,
        outstandingPrincipalPaise: l.outstandingPrincipalPaise,
        status: l.status,
      })),
    newTerms: termsRows,
    newScheds: schedRows.filter((s) => !isSeededDemoUuid(s.id)),
    schedUpdates: schedRows
      .filter((s) => isSeededDemoUuid(s.id))
      .map((s) => ({
        id: s.id,
        paidPrincipalPaise: s.paidPrincipalPaise,
        paidInterestPaise: s.paidInterestPaise,
        paidFeesPaise: s.paidFeesPaise,
        paidTotalPaise: s.paidTotalPaise,
        status: s.status,
      })),
    newPmts: pmtRows.filter((p) => !isSeededDemoUuid(p.id)),
    pmtUpdates: pmtRows
      .filter((p) => isSeededDemoUuid(p.id))
      .map((p) => ({
        id: p.id,
        status: p.status,
        confirmedAmountPaise: p.confirmedAmountPaise ?? null,
        reconciliationNote: p.reconciliationNote ?? null,
      })),
    newAllocs: allocRows,
    newApps: appRows.filter((a) => !isSeededDemoUuid(a.id)),
    appStatusUpdates: appRows
      .filter((a) => isSeededDemoUuid(a.id))
      .map((a) => ({
        id: a.id,
        status: a.status,
        decisionReason: a.decisionReason ?? null,
      })),
    newAppHistory: histRows,
    consentsData: consentsRowsFilter(consentRows),
  };

  let packet = await encodeSignedEnvelope(userId, businessId, payload);
  if (packet.packet.length > MAX_SYNC_PACKET_LEN && payload.newTxs && payload.newTxs.length > 25) {
    payload.newTxs = payload.newTxs.slice(-25);
    packet = await encodeSignedEnvelope(userId, businessId, payload);
  }
  if (packet.packet.length > MAX_SYNC_PACKET_LEN) {
    return null;
  }

  appliedBusinessRevs.set(businessId, packet.rev);
  return packet;
}

function consentsRowsFilter(consentRows: Array<typeof consents.$inferSelect>) {
  const now = Date.now();
  return consentRows.filter(
    (c) =>
      !isSeededDemoUuid(c.id) ||
      c.revokedAt !== null ||
      c.expiresAt.getTime() <= now
  );
}

async function encodeSignedEnvelope(
  userId: string,
  businessId: string,
  payload: WorkspaceDeltaPayload
): Promise<EphemeralSyncEnvelope> {
  const gzB64 = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8')).toString('base64url');
  const rev = crypto.createHash('sha256').update(gzB64).digest('hex').slice(0, 16);
  const unsigned = `${userId}.${businessId}.${rev}.${gzB64}`;
  const sig = await signPacket(unsigned);
  return {
    businessId,
    rev,
    packet: `ws.${unsigned}.${sig}`,
  };
}

/**
 * Attaches `_ephemeralSync` to a mutation JSON payload only when running on ephemeral Vercel.
 */
export async function withEphemeralSync<T extends Record<string, unknown>>(
  userId: string,
  businessId: string | null | undefined,
  payload: T
): Promise<T & { _ephemeralSync?: EphemeralSyncEnvelope }> {
  if (!getDatabaseDiagnostics().isEphemeralFallback || !businessId) {
    return payload;
  }
  try {
    const sync = await buildEphemeralWorkspaceSync(userId, businessId);
    return sync ? { ...payload, _ephemeralSync: sync } : payload;
  } catch {
    return payload;
  }
}

function reviveDates<T extends Record<string, unknown>>(row: T): T {
  const copy: Record<string, unknown> = { ...row };
  for (const field of ['createdAt', 'updatedAt', 'reconciledAt', 'expiresAt', 'revokedAt']) {
    if (typeof copy[field] === 'string') {
      copy[field] = new Date(copy[field] as string);
    }
  }
  return copy as T;
}

/**
 * Verifies an incoming `X-Samriddhi-Ws-Sync` header and idempotently hydrates missing
 * business/loan records into this Vercel container's PGlite database.
 */
export async function hydrateEphemeralWorkspaceFromHeader(
  rawHeader: string | undefined,
  authUserId: string
): Promise<void> {
  if (!isEphemeralSyncEnabled() || !rawHeader) {
    return;
  }

  const parts = rawHeader.trim().split('.');
  if (parts.length !== 6 || parts[0] !== 'ws') return;

  const [, uid, bid, rev, gzB64, sig] = parts;
  if (uid !== authUserId || !bid || !rev || !gzB64 || !sig) return;

  if (appliedBusinessRevs.get(bid) === rev) {
    return;
  }

  const expectedSig = await signPacket(`${uid}.${bid}.${rev}.${gzB64}`);
  try {
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return;
    }
  } catch {
    return;
  }

  let data: WorkspaceDeltaPayload;
  try {
    const jsonBuf = zlib.gunzipSync(Buffer.from(gzB64, 'base64url'));
    data = JSON.parse(jsonBuf.toString('utf8')) as WorkspaceDeltaPayload;
  } catch {
    return;
  }

  if (bid === DEMO_ENTITY_IDS.BIZ_MAIN || bid === DEMO_ENTITY_IDS.BIZ_SECOND) {
    await ensureDemoDataSeeded();
  } else {
    await ensureDefaultExpenseCategoriesSeeded();
  }

  const [bizRow] = await db
    .select({ id: businesses.id })
    .from(businesses)
    .where(eq(businesses.id, bid))
    .limit(1);
  if (!bizRow) return;

  await db.transaction(async (tx) => {
    const instSet = new Set(
      (await tx.select({ id: institutions.id }).from(institutions)).map((r) => r.id)
    );
    const prodSet = new Set(
      (await tx.select({ id: loanProducts.id }).from(loanProducts)).map((r) => r.id)
    );

    if (data.biz) {
      await tx
        .update(businesses)
        .set({
          openingCashPaise: data.biz.openingCashPaise,
          openingBankPaise: data.biz.openingBankPaise,
          openingDate: data.biz.openingDate,
          cashReservedPaise: data.biz.cashReservedPaise,
        })
        .where(eq(businesses.id, bid));
    }

    for (const row of data.newTxs || []) {
      const clean = reviveDates({
        ...row,
        businessId: bid,
        categoryId: null,
        dataSourceId: null,
      });
      await tx
        .insert(transactions)
        .values(clean)
        .onConflictDoUpdate({
          target: transactions.id,
          set: { status: clean.status || 'POSTED' },
        });
    }
    for (const u of data.txStatusUpdates || []) {
      await tx.update(transactions).set({ status: u.status }).where(eq(transactions.id, u.id));
    }

    for (const row of data.newRecs || []) {
      const clean = reviveDates({ ...row, businessId: bid });
      await tx
        .insert(receivables)
        .values(clean)
        .onConflictDoUpdate({
          target: receivables.id,
          set: { status: clean.status || 'PENDING' },
        });
    }
    for (const u of data.recStatusUpdates || []) {
      await tx.update(receivables).set({ status: u.status }).where(eq(receivables.id, u.id));
    }

    for (const row of data.newPays || []) {
      const clean = reviveDates({ ...row, businessId: bid });
      await tx
        .insert(supplierPayables)
        .values(clean)
        .onConflictDoUpdate({
          target: supplierPayables.id,
          set: { status: clean.status || 'OPEN' },
        });
    }
    for (const u of data.payStatusUpdates || []) {
      await tx
        .update(supplierPayables)
        .set({ status: u.status })
        .where(eq(supplierPayables.id, u.id));
    }

    for (const row of data.newCloses || []) {
      await tx
        .insert(dailyCloses)
        .values(reviveDates({ ...row, businessId: bid }))
        .onConflictDoNothing();
    }

    for (const row of data.plans || []) {
      const clean = reviveDates({ ...row, businessId: bid });
      await tx
        .insert(cashPlans)
        .values(clean)
        .onConflictDoUpdate({
          target: cashPlans.id,
          set: { status: clean.status || 'ACTIVE' },
        });
    }
    for (const row of data.planLines || []) {
      await tx.insert(cashPlanLines).values(reviveDates(row)).onConflictDoNothing();
    }

    for (const row of data.newLoans || []) {
      const clean = reviveDates({
        ...row,
        businessId: bid,
        institutionId: row.institutionId && instSet.has(row.institutionId) ? row.institutionId : null,
        productId: row.productId && prodSet.has(row.productId) ? row.productId : null,
      });
      await tx
        .insert(loans)
        .values(clean)
        .onConflictDoUpdate({
          target: loans.id,
          set: {
            outstandingPrincipalPaise: clean.outstandingPrincipalPaise,
            status: clean.status || 'DISBURSED',
          },
        });
    }
    for (const u of data.loanUpdates || []) {
      await tx
        .update(loans)
        .set({ outstandingPrincipalPaise: u.outstandingPrincipalPaise, status: u.status })
        .where(eq(loans.id, u.id));
    }

    for (const row of data.newTerms || []) {
      await tx.insert(loanTermsVersions).values(reviveDates(row)).onConflictDoNothing();
    }
    for (const row of data.newScheds || []) {
      const clean = reviveDates(row);
      await tx
        .insert(repaymentSchedules)
        .values(clean)
        .onConflictDoUpdate({
          target: repaymentSchedules.id,
          set: {
            paidPrincipalPaise: clean.paidPrincipalPaise ?? 0,
            paidInterestPaise: clean.paidInterestPaise ?? 0,
            paidFeesPaise: clean.paidFeesPaise ?? 0,
            paidTotalPaise: clean.paidTotalPaise ?? 0,
            status: clean.status || 'SCHEDULED',
          },
        });
    }
    for (const u of data.schedUpdates || []) {
      await tx
        .update(repaymentSchedules)
        .set({
          paidPrincipalPaise: u.paidPrincipalPaise,
          paidInterestPaise: u.paidInterestPaise,
          paidFeesPaise: u.paidFeesPaise,
          paidTotalPaise: u.paidTotalPaise,
          status: u.status,
        })
        .where(eq(repaymentSchedules.id, u.id));
    }

    for (const row of data.newPmts || []) {
      const clean = reviveDates(row);
      await tx
        .insert(payments)
        .values(clean)
        .onConflictDoUpdate({
          target: payments.id,
          set: {
            status: clean.status || 'VENDOR_REPORTED',
            confirmedAmountPaise: clean.confirmedAmountPaise ?? null,
            reconciliationNote: clean.reconciliationNote ?? null,
          },
        });
    }
    for (const u of data.pmtUpdates || []) {
      await tx
        .update(payments)
        .set({
          status: u.status,
          confirmedAmountPaise: u.confirmedAmountPaise,
          reconciliationNote: u.reconciliationNote,
        })
        .where(eq(payments.id, u.id));
    }

    for (const row of data.newAllocs || []) {
      await tx.insert(paymentAllocations).values(reviveDates(row)).onConflictDoNothing();
    }

    for (const row of data.newApps || []) {
      if (!instSet.has(row.institutionId)) continue;
      const clean = reviveDates({
        ...row,
        businessId: bid,
        productId: row.productId && prodSet.has(row.productId) ? row.productId : null,
      });
      await tx
        .insert(loanApplications)
        .values(clean)
        .onConflictDoUpdate({
          target: loanApplications.id,
          set: {
            status: clean.status || 'SUBMITTED',
            decisionReason: clean.decisionReason ?? null,
          },
        });
    }
    for (const u of data.appStatusUpdates || []) {
      await tx
        .update(loanApplications)
        .set({ status: u.status, decisionReason: u.decisionReason })
        .where(eq(loanApplications.id, u.id));
    }
    for (const row of data.newAppHistory || []) {
      await tx.insert(loanStateHistory).values(reviveDates(row)).onConflictDoNothing();
    }

    for (const row of data.consentsData || []) {
      if (!instSet.has(row.institutionId)) continue;
      const clean = reviveDates({ ...row, businessId: bid });
      await tx
        .insert(consents)
        .values(clean)
        .onConflictDoUpdate({
          target: consents.id,
          set: {
            revokedAt: clean.revokedAt ?? null,
            expiresAt: clean.expiresAt,
            allowedScopes: clean.allowedScopes,
            includeHouseholdWithdrawals: Boolean(clean.includeHouseholdWithdrawals),
            updatedAt: new Date(),
          },
        });
    }
  });

  appliedBusinessRevs.set(bid, rev);
  serverResponseCache.invalidateTag(`biz:${bid}`);
  serverResponseCache.invalidateTag(`user:${authUserId}`);
}

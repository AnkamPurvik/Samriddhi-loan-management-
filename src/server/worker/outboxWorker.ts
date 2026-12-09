import { eq, and, lte, asc, desc, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  outboxEvents,
  businesses,
  transactions,
  loans,
  repaymentSchedules,
  cashPlans,
  cashPlanLines,
  financialSummaries,
  forecastSnapshots,
  riskAssessments,
  recommendations,
  notifications,
  vendors,
} from '../../db/schema.ts';
import {
  computeThreeScenarioForecast,
  formatPaiseINR,
  type FinancialIntelligenceOutput,
} from '../engine/financialEngine.ts';

let workerTimer: NodeJS.Timeout | null = null;
let isProcessing = false;

/**
 * Recomputes financial_summaries, 3-scenario forecast_snapshots, risk_assessments,
 * and recommendations for a specific business and persists them to PostgreSQL.
 */
export async function recomputeBusinessIntelligence(
  businessId: string,
  options?: { emitAlerts?: boolean }
): Promise<{
  summary: {
    openingCashPaise: number;
    openingBankPaise: number;
    cashReservedPaise: number;
    totalIncomePaise: number;
    cashIncomePaise: number;
    upiIncomePaise: number;
    totalOperatingExpensePaise: number;
    totalHouseholdDrawPaise: number;
    totalDisbursedLoanCapitalPaise: number;
    totalLoanRepaymentsPaise: number;
    netBusinessCashFlowPaise: number;
    availableCashPaise: number;
    todayIncomePaise: number;
    todayExpensePaise: number;
    weekIncomePaise: number;
    weekExpensePaise: number;
  };
  intelligence: FinancialIntelligenceOutput;
}> {
  const [biz] = await db
    .select()
    .from(businesses)
    .where(eq(businesses.id, businessId))
    .limit(1);

  if (!biz) {
    throw new Error('Business not found for intelligence refresh');
  }

  const [vendor] = await db
    .select()
    .from(vendors)
    .where(eq(vendors.id, biz.vendorId))
    .limit(1);

  const txRows = await db
    .select()
    .from(transactions)
    .where(eq(transactions.businessId, businessId))
    .orderBy(desc(transactions.entryDate), desc(transactions.createdAt));

  const activeTxs = txRows.filter((t) => t.status === 'POSTED');

  const todayStr = new Date().toISOString().slice(0, 10);
  const weekAgoDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  let totalIncomePaise = 0;
  let cashIncomePaise = 0;
  let upiIncomePaise = 0;
  let totalOperatingExpensePaise = 0;
  let totalHouseholdDrawPaise = 0;
  let totalDisbursedLoanCapitalPaise = 0;
  let totalLoanRepaymentsPaise = 0;
  let todayIncomePaise = 0;
  let todayExpensePaise = 0;
  let weekIncomePaise = 0;
  let weekExpensePaise = 0;

  const provenanceCounts: Record<string, number> = {};
  const recordedDates: string[] = [];

  for (const tx of activeTxs) {
    const sign = tx.isReversal ? -1 : 1;
    const signedAmt = sign * tx.amountPaise;

    if (tx.type === 'LOAN_DISBURSAL') {
      totalDisbursedLoanCapitalPaise += signedAmt;
      continue;
    }
    if (tx.type === 'LOAN_REPAYMENT') {
      totalLoanRepaymentsPaise += signedAmt;
      continue;
    }

    provenanceCounts[tx.provenance] = (provenanceCounts[tx.provenance] || 0) + 1;
    recordedDates.push(tx.entryDate);

    if (tx.type === 'INCOME') {
      totalIncomePaise += signedAmt;
      if (tx.paymentMode === 'CASH') cashIncomePaise += signedAmt;
      else upiIncomePaise += signedAmt;

      if (tx.entryDate === todayStr) todayIncomePaise += signedAmt;
      if (tx.entryDate >= weekAgoDate) weekIncomePaise += signedAmt;
    } else if (tx.type === 'HOUSEHOLD_DRAW' || tx.isHouseholdDraw) {
      totalHouseholdDrawPaise += signedAmt;
    } else if (tx.type === 'BUSINESS_EXPENSE' || tx.type === 'COMMITMENT') {
      totalOperatingExpensePaise += signedAmt;
      if (tx.entryDate === todayStr) todayExpensePaise += signedAmt;
      if (tx.entryDate >= weekAgoDate) weekExpensePaise += signedAmt;
    }
  }

  const netBusinessCashFlowPaise = totalIncomePaise - totalOperatingExpensePaise;
  const openingLiquidPaise = biz.openingCashPaise + biz.openingBankPaise;
  const availableCashPaise =
    openingLiquidPaise + netBusinessCashFlowPaise - totalHouseholdDrawPaise;

  // Fetch active cash plan (or synthesize default 30-day window)
  const [activePlan] = await db
    .select()
    .from(cashPlans)
    .where(and(eq(cashPlans.businessId, businessId), eq(cashPlans.status, 'ACTIVE')))
    .orderBy(desc(cashPlans.updatedAt))
    .limit(1);

  // Fetch DISBURSED loans and their open contractual repayment schedules inside the window
  const bizLoans = await db
    .select()
    .from(loans)
    .where(and(eq(loans.businessId, businessId), eq(loans.status, 'DISBURSED')));

  const windowStart = activePlan?.startDate || todayStr;
  const defaultWindowEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const windowEnd = activePlan?.endDate || defaultWindowEnd;
  const reserveFloorPaise = activePlan ? activePlan.reserveFloorPaise : bizLoans.length > 0 ? 300000 : 0;

  const planLinesRows = activePlan
    ? await db
        .select()
        .from(cashPlanLines)
        .where(eq(cashPlanLines.planId, activePlan.id))
        .orderBy(asc(cashPlanLines.lineDate))
    : [];

  let contractualRepaymentsDuePaise = 0;
  let nextDueDate: string | undefined;
  const scheduledRepayments: Array<{ dueDate: string; amountDuePaise: number }> = [];

  if (bizLoans.length > 0) {
    const loanIds = bizLoans.map((l) => l.id);
    const schedRows = await db
      .select()
      .from(repaymentSchedules)
      .where(inArray(repaymentSchedules.loanId, loanIds))
      .orderBy(asc(repaymentSchedules.dueDate));

    for (const s of schedRows) {
      if (s.status === 'CONFIRMED') continue;
      const openDue = Math.max(0, s.totalDuePaise - s.paidTotalPaise);
      if (openDue <= 0) continue;
      if (!nextDueDate) nextDueDate = s.dueDate;
      if (s.dueDate <= windowEnd) {
        contractualRepaymentsDuePaise += openDue;
        scheduledRepayments.push({ dueDate: s.dueDate, amountDuePaise: openDue });
      }
    }
  }

  const intelligence = computeThreeScenarioForecast({
    asOfDate: todayStr,
    windowStart,
    windowEnd,
    openingLiquidCashPaise: Math.max(0, availableCashPaise),
    reserveFloorPaise,
    planLines: planLinesRows.map((l) => ({
      lineDate: l.lineDate,
      lineType: l.lineType as
        | 'EXPECTED_RECEIPT'
        | 'ESSENTIAL_OUTFLOW'
        | 'COMMITTED_OUTFLOW'
        | 'PLANNED_HOUSEHOLD',
      label: l.label,
      estimateAmountPaise: l.estimateAmountPaise,
      confidenceLabel: l.confidenceLabel,
    })),
    contractualRepaymentsDuePaise,
    scheduledRepayments,
    nextDueDate,
    recordedDatesInLast30Days: recordedDates,
    windowDaysForConfidence: 14,
    transactionsProvenanceCounts: provenanceCounts,
    conservativeHaircutPct: activePlan?.assumptions?.conservativeHaircutPct ?? 25,
    optimisticLiftPct: activePlan?.assumptions?.optimisticLiftPct ?? 15,
  });

  const periodLabel = todayStr.slice(0, 7);

  // Persist Financial Summary
  await db.insert(financialSummaries).values({
    businessId,
    periodLabel,
    totalIncomePaise,
    totalOperatingExpensePaise,
    totalHouseholdDrawPaise,
    netBusinessCashFlowPaise,
    availableCashPaise,
    metricsJson: {
      cashIncomePaise,
      upiIncomePaise,
      totalDisbursedLoanCapitalPaise,
      totalLoanRepaymentsPaise,
      todayIncomePaise,
      todayExpensePaise,
      weekIncomePaise,
      weekExpensePaise,
    },
  });

  // Persist 3 Forecast Snapshots (Expected, Conservative, Optimistic)
  const scenarioList = [
    intelligence.scenarios.EXPECTED,
    intelligence.scenarios.CONSERVATIVE,
    intelligence.scenarios.OPTIMISTIC,
  ];
  for (const sc of scenarioList) {
    await db.insert(forecastSnapshots).values({
      businessId,
      planId: activePlan?.id ?? null,
      asOfDate: intelligence.asOfDate,
      windowStart: intelligence.windowStart,
      windowEnd: intelligence.windowEnd,
      scenario: sc.scenario,
      openingLiquidCashPaise: sc.openingLiquidCashPaise,
      expectedReceiptsPaise: sc.expectedReceiptsPaise,
      essentialOutflowsPaise: sc.essentialOutflowsPaise,
      committedOutflowsPaise: sc.committedOutflowsPaise,
      plannedHouseholdPaise: sc.plannedHouseholdPaise,
      reserveFloorPaise: sc.reserveFloorPaise,
      forecastCashForDebtPaise: sc.forecastCashForDebtPaise,
      contractualRepaymentsDuePaise: sc.contractualRepaymentsDuePaise,
      repaymentGapPaise: sc.repaymentGapPaise,
      inputsJson: {
        multiplierLabel: sc.multiplierLabel,
        headroomAboveReservePaise: sc.headroomAboveReservePaise,
        planLinesCount: planLinesRows.length,
      },
    });
  }

  // Persist Risk Assessment & Recommendations
  const [assessmentRow] = await db
    .insert(riskAssessments)
    .values({
      businessId,
      readinessLevel: intelligence.readinessLevel,
      reasonCodes: intelligence.reasonCodes,
      dataConfidenceJson: intelligence.dataConfidence,
    })
    .returning();

  if (assessmentRow && intelligence.recommendations.length > 0) {
    await db.insert(recommendations).values(
      intelligence.recommendations.map((rec) => ({
        businessId,
        riskAssessmentId: assessmentRow.id,
        reasonCode: rec.reasonCode,
        title: rec.title,
        actionText: rec.actionText,
        dueDate: rec.dueDate ?? null,
        priority: rec.priority,
      }))
    );
  }

  // Rule-based asynchronous alert creation (never rolls back source transaction)
  if (
    options?.emitAlerts &&
    vendor &&
    (intelligence.readinessLevel === 'POTENTIAL_SHORTFALL' ||
      intelligence.readinessLevel === 'ATTENTION')
  ) {
    const gapAmt =
      intelligence.readinessLevel === 'POTENTIAL_SHORTFALL'
        ? intelligence.scenarios.EXPECTED.repaymentGapPaise
        : intelligence.scenarios.CONSERVATIVE.repaymentGapPaise;

    await db.insert(notifications).values({
      userId: vendor.userId,
      businessId,
      channel: 'IN_APP',
      severity: intelligence.readinessLevel === 'POTENTIAL_SHORTFALL' ? 'critical' : 'warning',
      title:
        intelligence.readinessLevel === 'POTENTIAL_SHORTFALL'
          ? 'Repayment Shortfall Risk Detected'
          : 'Conservative Cashflow Buffer Watch',
      message: `Updated forecast shows a ${formatPaiseINR(gapAmt)} potential gap before ${nextDueDate || windowEnd}. Review your V3 Cash Plan.`,
      status: 'DELIVERED',
      actionRoute: '/app/cash-plan',
    });
  }

  return {
    summary: {
      openingCashPaise: biz.openingCashPaise,
      openingBankPaise: biz.openingBankPaise,
      cashReservedPaise: biz.cashReservedPaise,
      totalIncomePaise,
      cashIncomePaise,
      upiIncomePaise,
      totalOperatingExpensePaise,
      totalHouseholdDrawPaise,
      totalDisbursedLoanCapitalPaise,
      totalLoanRepaymentsPaise,
      netBusinessCashFlowPaise,
      availableCashPaise,
      todayIncomePaise,
      todayExpensePaise,
      weekIncomePaise,
      weekExpensePaise,
    },
    intelligence,
  };
}

/**
 * Processes a batch of pending committed outbox_events.
 * Isolated try/catch per event ensures async failure retries without rolling back domain commits.
 */
export async function processOutboxBatchOnce(): Promise<{ processed: number; failed: number }> {
  if (isProcessing) return { processed: 0, failed: 0 };
  isProcessing = true;
  let processed = 0;
  let failed = 0;

  try {
    const now = new Date();
    const pendingEvents = await db
      .select()
      .from(outboxEvents)
      .where(and(eq(outboxEvents.state, 'PENDING'), lte(outboxEvents.nextRetryAt, now)))
      .orderBy(asc(outboxEvents.createdAt))
      .limit(10);

    for (const evt of pendingEvents) {
      try {
        await db
          .update(outboxEvents)
          .set({ state: 'PROCESSING', attempts: evt.attempts + 1, updatedAt: new Date() })
          .where(eq(outboxEvents.id, evt.id));

        const payload = evt.payload as Record<string, unknown>;
        const businessId = typeof payload.businessId === 'string' ? payload.businessId : null;

        if (
          businessId &&
          (evt.eventType === 'TRANSACTION_RECORDED' ||
            evt.eventType === 'CASH_PLAN_UPDATED' ||
            evt.eventType === 'PAYMENT_RECONCILED')
        ) {
          await recomputeBusinessIntelligence(businessId, { emitAlerts: true });
        }

        await db
          .update(outboxEvents)
          .set({
            state: 'PROCESSED',
            processedAt: new Date(),
            lastError: null,
            updatedAt: new Date(),
          })
          .where(eq(outboxEvents.id, evt.id));
        processed += 1;
      } catch (err) {
        failed += 1;
        const nextAttempts = evt.attempts + 1;
        const shouldFailPermanently = nextAttempts >= 3;
        const backoffMs = Math.min(60000, 3000 * Math.pow(2, nextAttempts));
        await db
          .update(outboxEvents)
          .set({
            state: shouldFailPermanently ? 'FAILED' : 'PENDING',
            lastError: err instanceof Error ? err.message : 'Outbox dispatch failed',
            nextRetryAt: new Date(Date.now() + backoffMs),
            updatedAt: new Date(),
          })
          .where(eq(outboxEvents.id, evt.id));
      }
    }
  } catch (err) {
    console.error('Outbox poller tick encountered a database error:', err);
  } finally {
    isProcessing = false;
  }

  return { processed, failed };
}

export async function triggerOutboxProcessing(): Promise<void> {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    try {
      await processOutboxBatchOnce();
    } catch (err) {
      console.error('Serverless outbox flush error:', err);
    }
    return;
  }
  setImmediate(() => {
    void processOutboxBatchOnce();
  });
}

export function startOutboxWorker(intervalMs = 8000) {
  if (workerTimer || process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) return;
  // Delay first tick so server boots cleanly without eager DB probes at module import time
  workerTimer = setInterval(() => {
    void processOutboxBatchOnce();
  }, intervalMs);
}

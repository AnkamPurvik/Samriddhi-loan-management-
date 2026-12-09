/**
 * Canonical Shared Financial Intelligence, Cashflow, Amortization, Reconciliation & Lender Analytics Engine.
 *
 * Single source of truth imported by both frontend React workspaces and Express/Serverless API handlers:
 * - Zero client/server math drift
 * - All monetary accumulation executes in exact integer paise (100 paise = ₹1.00)
 * - All calendar date cutoffs normalize explicitly to Asia/Kolkata (IST, UTC+05:30)
 */

import {
  CollateralType,
  DenialReasonCode,
  LedgerTransaction,
  LoanFacility,
  LoanStatus,
  LoanStructureType,
  RepaymentInstallment,
  RepaymentStatus,
  RiskAlertLevel,
  TransactionType,
} from '../types/domain';

// ============================================================================
// IST (Asia/Kolkata) DATE UTILITIES & EXACT PAISE CURRENCY PRIMITIVES
// ============================================================================

export const IST_TIMEZONE = 'Asia/Kolkata';

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Returns the canonical YYYY-MM-DD calendar date in Asia/Kolkata (IST).
 */
export function getTodayIST(referenceNow: Date = new Date()): string {
  return IST_DATE_FORMATTER.format(referenceNow);
}

/**
 * Parses a YYYY-MM-DD calendar date at 00:00:00 IST (+05:30).
 */
export function parseISODateIST(dateStr: string): Date {
  const clean = (dateStr || '').trim().slice(0, 10);
  const parsed = new Date(`${clean}T00:00:00+05:30`);
  if (!Number.isFinite(parsed.getTime())) {
    return new Date(`${getTodayIST()}T00:00:00+05:30`);
  }
  return parsed;
}

/**
 * Adds integer days to a YYYY-MM-DD date string using exact IST calendar boundaries.
 */
export function addDaysIST(dateStr: string, days: number): string {
  const baseMs = parseISODateIST(dateStr).getTime();
  return getTodayIST(new Date(baseMs + Math.round(days) * 86_400_000));
}

/**
 * Adds integer calendar months to a YYYY-MM-DD date string in IST, clamping day-of-month
 * (e.g. Jan 31 + 1 month -> Feb 28/29 rather than rolling into March).
 */
export function addMonthsIST(dateStr: string, months: number): string {
  const clean = (dateStr || getTodayIST()).trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return getTodayIST();
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);

  const targetMonthTotal = monthIdx + Math.round(months);
  const targetYear = year + Math.floor(targetMonthTotal / 12);
  const normalizedMonth = ((targetMonthTotal % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);

  return `${String(targetYear).padStart(4, '0')}-${String(normalizedMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Signed integer calendar day delta (toDateStr - fromDateStr) anchored at 00:00 IST.
 */
export function daysBetweenIST(fromDateStr: string, toDateStr: string): number {
  const a = parseISODateIST(fromDateStr).getTime();
  const b = parseISODateIST(toDateStr).getTime();
  return Math.round((b - a) / 86_400_000);
}

/**
 * Converts rupees to exact integer paise (half-up).
 */
export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) return 0;
  return Math.round((rupees + Math.sign(rupees) * Number.EPSILON) * 100);
}

/**
 * Converts integer paise back to exact 2-decimal rupees.
 */
export function paiseToRupees(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

/**
 * Paise-exact currency rounding helper eliminating IEEE-754 float accumulation drift.
 */
export function roundCurrency(amount: number): number {
  return paiseToRupees(rupeesToPaise(amount));
}

export function formatPaiseINR(paise: number): string {
  const rupees = paiseToRupees(paise);
  const abs = Math.abs(rupees);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${rupees < 0 ? '-' : ''}₹${formatted}`;
}

export function formatINR(amount: number): string {
  return formatPaiseINR(rupeesToPaise(amount));
}

// ============================================================================
// THREE-SCENARIO CASH-FLOW FORECAST ENGINE
// ============================================================================

export type ForecastScenario = 'EXPECTED' | 'CONSERVATIVE' | 'OPTIMISTIC';
export type ReadinessLevel = 'ON_TRACK' | 'ATTENTION' | 'POTENTIAL_SHORTFALL' | 'INSUFFICIENT_DATA';
export type MatchOutcome = 'CONFIRMED' | 'PARTIAL' | 'NEEDS_REVIEW' | 'DUPLICATE_IGNORED';

export interface PlanLineInput {
  lineDate: string;
  lineType: 'EXPECTED_RECEIPT' | 'ESSENTIAL_OUTFLOW' | 'COMMITTED_OUTFLOW' | 'PLANNED_HOUSEHOLD';
  label: string;
  estimateAmountPaise: number;
  confidenceLabel: string;
}

export interface DataConfidenceMetrics {
  recordedDays: number;
  windowDays: number;
  missingDatesCount: number; // Explicitly treated as unknown, NEVER zero
  manualRatioPct: number;
  confirmedRatioPct: number;
  sourceMix: Record<string, number>;
  qualityGrade: 'HIGH' | 'MEDIUM' | 'LOW';
  calculatedAt: string;
}

export interface ScenarioTrajectoryPoint {
  date: string;
  balancePaise: number;
}

export interface ScenarioForecastResult {
  scenario: ForecastScenario;
  multiplierLabel: string;
  openingLiquidCashPaise: number;
  expectedReceiptsPaise: number;
  essentialOutflowsPaise: number;
  committedOutflowsPaise: number;
  plannedHouseholdPaise: number;
  reserveFloorPaise: number;
  endingLiquidityAfterDebtPaise: number;
  forecastCashForDebtPaise: number;
  contractualRepaymentsDuePaise: number;
  repaymentGapPaise: number;
  headroomAboveReservePaise: number;
  trajectory: ScenarioTrajectoryPoint[];
}

export interface FinancialIntelligenceOutput {
  asOfDate: string;
  windowStart: string;
  windowEnd: string;
  scenarios: {
    EXPECTED: ScenarioForecastResult;
    CONSERVATIVE: ScenarioForecastResult;
    OPTIMISTIC: ScenarioForecastResult;
  };
  readinessLevel: ReadinessLevel;
  readinessLabel: string;
  reasonCodes: string[];
  recommendations: Array<{
    reasonCode: string;
    title: string;
    actionText: string;
    dueDate?: string;
    priority: 'LOW' | 'MEDIUM' | 'HIGH';
  }>;
  dataConfidence: DataConfidenceMetrics;
}

export interface ThreeScenarioInput {
  asOfDate: string;
  windowStart: string;
  windowEnd: string;
  openingLiquidCashPaise: number;
  reserveFloorPaise: number;
  planLines: PlanLineInput[];
  contractualRepaymentsDuePaise: number;
  scheduledRepayments?: Array<{ dueDate: string; amountDuePaise: number }>;
  nextDueDate?: string;
  recordedDatesInLast30Days: string[];
  windowDaysForConfidence?: number;
  transactionsProvenanceCounts: Record<string, number>;
  conservativeHaircutPct?: number;
  optimisticLiftPct?: number;
}

/**
 * Computes Expected, Conservative, and Optimistic scenarios in integer paise using IST windows:
 * Forecast Cash Available for Debt =
 *   Opening Liquid Cash + Scenario Expected Receipts - Essential Outflows
 *   - Other Committed Outflows - Planned Household Draws - Reserve Floor
 */
export function computeThreeScenarioForecast(
  input: ThreeScenarioInput
): FinancialIntelligenceOutput {
  const windowDays = input.windowDaysForConfidence ?? 14;
  const uniqueDates = new Set(input.recordedDatesInLast30Days);
  const recordedDays = uniqueDates.size;
  const missingDatesCount = Math.max(0, windowDays - recordedDays);

  let totalTxCount = 0;
  let manualCount = 0;
  let confirmedCount = 0;
  for (const [source, count] of Object.entries(input.transactionsProvenanceCounts)) {
    totalTxCount += count;
    if (source === 'MANUAL') manualCount += count;
    if (source === 'CONFIRMED' || source === 'DAILY_CLOSE') confirmedCount += count;
  }

  const manualRatioPct = totalTxCount > 0 ? Math.round((manualCount / totalTxCount) * 100) : 0;
  const confirmedRatioPct = totalTxCount > 0 ? Math.round((confirmedCount / totalTxCount) * 100) : 0;

  let qualityGrade: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
  if (recordedDays >= Math.ceil(windowDays * 0.7) && totalTxCount >= 6) {
    qualityGrade = 'HIGH';
  } else if (recordedDays >= 3 && totalTxCount >= 2) {
    qualityGrade = 'MEDIUM';
  }

  const dataConfidence: DataConfidenceMetrics = {
    recordedDays,
    windowDays,
    missingDatesCount,
    manualRatioPct,
    confirmedRatioPct,
    sourceMix: input.transactionsProvenanceCounts,
    qualityGrade,
    calculatedAt: new Date().toISOString(),
  };

  let baseExpectedReceiptsPaise = 0;
  let essentialOutflowsPaise = 0;
  let committedOutflowsPaise = 0;
  let plannedHouseholdPaise = 0;

  for (const line of input.planLines) {
    const amt = Math.max(0, Math.round(line.estimateAmountPaise));
    if (line.lineType === 'EXPECTED_RECEIPT') {
      baseExpectedReceiptsPaise += amt;
    } else if (line.lineType === 'ESSENTIAL_OUTFLOW') {
      essentialOutflowsPaise += amt;
    } else if (line.lineType === 'COMMITTED_OUTFLOW') {
      committedOutflowsPaise += amt;
    } else if (line.lineType === 'PLANNED_HOUSEHOLD') {
      plannedHouseholdPaise += amt;
    }
  }

  const haircutPct = input.conservativeHaircutPct ?? 25;
  const liftPct = input.optimisticLiftPct ?? 15;

  const enumerateWindowDates = (startIso: string, endIso: string): string[] => {
    const span = daysBetweenIST(startIso, endIso);
    if (!Number.isFinite(span) || span < 0) {
      return [startIso];
    }
    const totalDays = Math.min(365, span);
    const list: string[] = [];
    for (let i = 0; i <= totalDays; i += 1) {
      list.push(addDaysIST(startIso, i));
    }
    return list;
  };

  const windowDates = enumerateWindowDates(input.windowStart, input.windowEnd);
  const firstDate = windowDates[0];
  const lastDate = windowDates[windowDates.length - 1];
  const clampDateToWindow = (iso: string): string => {
    if (!iso || iso < firstDate) return firstDate;
    if (iso > lastDate) return lastDate;
    return iso;
  };

  const rawReceiptsByDate = new Map<string, number>();
  const outflowsByDate = new Map<string, number>();
  for (const line of input.planLines) {
    const amt = Math.max(0, Math.round(line.estimateAmountPaise));
    const bucket = clampDateToWindow(line.lineDate);
    if (line.lineType === 'EXPECTED_RECEIPT') {
      rawReceiptsByDate.set(bucket, (rawReceiptsByDate.get(bucket) || 0) + amt);
    } else if (
      line.lineType === 'ESSENTIAL_OUTFLOW' ||
      line.lineType === 'COMMITTED_OUTFLOW' ||
      line.lineType === 'PLANNED_HOUSEHOLD'
    ) {
      outflowsByDate.set(bucket, (outflowsByDate.get(bucket) || 0) + amt);
    }
  }

  const repaymentsByDate = new Map<string, number>();
  const contractualDue = Math.max(0, Math.round(input.contractualRepaymentsDuePaise));
  if (input.scheduledRepayments && input.scheduledRepayments.length > 0) {
    let scheduledTotal = 0;
    for (const rep of input.scheduledRepayments) {
      const amt = Math.max(0, Math.round(rep.amountDuePaise));
      if (amt <= 0) continue;
      scheduledTotal += amt;
      const bucket = clampDateToWindow(rep.dueDate);
      repaymentsByDate.set(bucket, (repaymentsByDate.get(bucket) || 0) + amt);
    }
    const diff = contractualDue - scheduledTotal;
    if (diff !== 0) {
      const fallbackBucket = clampDateToWindow(input.nextDueDate || lastDate);
      repaymentsByDate.set(fallbackBucket, (repaymentsByDate.get(fallbackBucket) || 0) + diff);
    }
  } else if (contractualDue > 0) {
    const fallbackBucket = clampDateToWindow(input.nextDueDate || lastDate);
    repaymentsByDate.set(fallbackBucket, contractualDue);
  }

  const buildScenario = (
    scenario: ForecastScenario,
    receiptMultiplier: number,
    multiplierLabel: string
  ): ScenarioForecastResult => {
    const openingPaise = Math.round(input.openingLiquidCashPaise);
    const scenarioReceipts = Math.round(baseExpectedReceiptsPaise * receiptMultiplier);
    const endingLiquidityAfterDebtPaise =
      openingPaise +
      scenarioReceipts -
      essentialOutflowsPaise -
      committedOutflowsPaise -
      plannedHouseholdPaise -
      contractualDue;

    const forecastCashForDebt =
      openingPaise +
      scenarioReceipts -
      essentialOutflowsPaise -
      committedOutflowsPaise -
      plannedHouseholdPaise -
      Math.round(input.reserveFloorPaise);

    const repaymentGap = Math.max(0, contractualDue - forecastCashForDebt);
    const headroom = forecastCashForDebt - contractualDue;

    let cumRawReceipts = 0;
    let cumOutflows = 0;
    let cumRepayments = 0;
    const trajectory: ScenarioTrajectoryPoint[] = windowDates.map((date) => {
      cumRawReceipts += rawReceiptsByDate.get(date) || 0;
      cumOutflows += outflowsByDate.get(date) || 0;
      cumRepayments += repaymentsByDate.get(date) || 0;
      const cumScaledReceipts = Math.round(cumRawReceipts * receiptMultiplier);
      return {
        date,
        balancePaise: openingPaise + cumScaledReceipts - cumOutflows - cumRepayments,
      };
    });

    if (trajectory.length > 0) {
      trajectory[trajectory.length - 1] = {
        date: trajectory[trajectory.length - 1].date,
        balancePaise: endingLiquidityAfterDebtPaise,
      };
    }

    return {
      scenario,
      multiplierLabel,
      openingLiquidCashPaise: openingPaise,
      expectedReceiptsPaise: scenarioReceipts,
      essentialOutflowsPaise,
      committedOutflowsPaise,
      plannedHouseholdPaise,
      reserveFloorPaise: Math.round(input.reserveFloorPaise),
      endingLiquidityAfterDebtPaise,
      forecastCashForDebtPaise: forecastCashForDebt,
      contractualRepaymentsDuePaise: contractualDue,
      repaymentGapPaise: repaymentGap,
      headroomAboveReservePaise: headroom,
      trajectory,
    };
  };

  const expected = buildScenario('EXPECTED', 1.0, 'Baseline (100% planned receipts)');
  const conservative = buildScenario(
    'CONSERVATIVE',
    Math.max(0, 1 - haircutPct / 100),
    `Downside stress (-${haircutPct}% receipts)`
  );
  const optimistic = buildScenario(
    'OPTIMISTIC',
    1 + liftPct / 100,
    `Scenario-only upside (+${liftPct}% receipts)`
  );

  const reasonCodes: string[] = [];
  const recommendations: FinancialIntelligenceOutput['recommendations'] = [];

  let readinessLevel: ReadinessLevel = 'ON_TRACK';
  let readinessLabel = 'On track';

  if (totalTxCount === 0 && input.planLines.length === 0) {
    readinessLevel = 'INSUFFICIENT_DATA';
    readinessLabel = 'Insufficient data';
    reasonCodes.push('INSUFFICIENT_CASHBOOK_HISTORY');
    recommendations.push({
      reasonCode: 'INSUFFICIENT_CASHBOOK_HISTORY',
      title: 'Record daily cashbook entries',
      actionText:
        'Missing dates are treated as unknown rather than zero. Log at least 3 days of sales and expenses to unlock reliable repayment forecasts.',
      priority: 'HIGH',
    });
  } else if (expected.repaymentGapPaise > 0) {
    readinessLevel = 'POTENTIAL_SHORTFALL';
    readinessLabel = 'Potential shortfall';
    reasonCodes.push('EXPECTED_REPAYMENT_GAP');
    recommendations.push({
      reasonCode: 'EXPECTED_REPAYMENT_GAP',
      title: 'Close projected instalment shortfall',
      actionText: `Projected ${formatPaiseINR(expected.repaymentGapPaise)} gap in the expected case. Follow up on pending credit receivables or trim non-essential draws before ${input.nextDueDate || input.windowEnd}.`,
      dueDate: input.nextDueDate || input.windowEnd,
      priority: 'HIGH',
    });
  } else if (conservative.repaymentGapPaise > 0) {
    readinessLevel = 'ATTENTION';
    readinessLabel = 'Attention';
    reasonCodes.push('CONSERVATIVE_REPAYMENT_GAP');
    recommendations.push({
      reasonCode: 'CONSERVATIVE_REPAYMENT_GAP',
      title: 'Build early instalment reserve buffer',
      actionText: `Expected case covers dues, but a ${haircutPct}% dip in sales opens a ${formatPaiseINR(conservative.repaymentGapPaise)} gap. Set aside cash early from daily UPI/cash receipts.`,
      dueDate: input.nextDueDate || input.windowEnd,
      priority: 'MEDIUM',
    });
  } else {
    readinessLevel = 'ON_TRACK';
    readinessLabel = 'On track';
    reasonCodes.push('RESERVE_AND_DUES_COVERED');
    recommendations.push({
      reasonCode: 'RESERVE_AND_DUES_COVERED',
      title: 'Maintain operating reserve discipline',
      actionText: `Both expected and conservative scenarios cover contractual dues while protecting your ${formatPaiseINR(input.reserveFloorPaise)} minimum reserve floor.`,
      priority: 'LOW',
    });
  }

  if (missingDatesCount > Math.floor(windowDays * 0.5) && totalTxCount > 0) {
    reasonCodes.push('MISSING_DAYS_UNKNOWN');
    recommendations.push({
      reasonCode: 'MISSING_DAYS_UNKNOWN',
      title: 'Close unrecorded days via Daily Close',
      actionText: `${missingDatesCount} of the last ${windowDays} days have no entries (treated as unknown, not zero). Complete Daily Close to raise data confidence.`,
      priority: 'MEDIUM',
    });
  }

  if (manualRatioPct >= 80 && totalTxCount >= 3) {
    reasonCodes.push('HIGH_SELF_REPORTED_RATIO');
  }

  return {
    asOfDate: input.asOfDate,
    windowStart: input.windowStart,
    windowEnd: input.windowEnd,
    scenarios: {
      EXPECTED: expected,
      CONSERVATIVE: conservative,
      OPTIMISTIC: optimistic,
    },
    readinessLevel,
    readinessLabel,
    reasonCodes,
    recommendations,
    dataConfidence,
  };
}

// ============================================================================
// REPAYMENT RECONCILIATION MATCH ENGINE
// ============================================================================

export interface ScheduleOpenItem {
  id: string;
  installmentNumber: number;
  dueDate: string;
  principalRemainingPaise: number;
  interestRemainingPaise: number;
  feesRemainingPaise: number;
}

export interface AllocationPlanItem {
  scheduleId: string;
  allocatedFeesPaise: number;
  allocatedInterestPaise: number;
  allocatedPrincipalPaise: number;
  allocatedTotalPaise: number;
  resultingScheduleStatus: 'CONFIRMED' | 'PARTIAL';
}

export interface PaymentMatchInput {
  existingCallbackIds: string[];
  providerCallbackId: string;
  reportedReference: string;
  providerReference: string;
  reportedAmountPaise: number;
  confirmedAmountPaise: number;
  openSchedules: ScheduleOpenItem[];
  allowMultiInstallmentAllocation?: boolean;
}

export interface PaymentMatchResult {
  outcome: MatchOutcome;
  reason: string;
  allocations: AllocationPlanItem[];
  totalAllocatedPrincipalPaise: number;
  totalAllocatedInterestPaise: number;
  totalAllocatedFeesPaise: number;
  unallocatedRemainderPaise: number;
}

export function evaluatePaymentMatch(input: PaymentMatchInput): PaymentMatchResult {
  if (input.existingCallbackIds.includes(input.providerCallbackId)) {
    return {
      outcome: 'DUPLICATE_IGNORED',
      reason: `Duplicate provider callback ${input.providerCallbackId} ignored idempotently.`,
      allocations: [],
      totalAllocatedPrincipalPaise: 0,
      totalAllocatedInterestPaise: 0,
      totalAllocatedFeesPaise: 0,
      unallocatedRemainderPaise: 0,
    };
  }

  const normalizedReported = input.reportedReference.trim().toUpperCase();
  const normalizedProvider = input.providerReference.trim().toUpperCase();

  if (!normalizedProvider || normalizedReported !== normalizedProvider) {
    return {
      outcome: 'NEEDS_REVIEW',
      reason: `Reference mismatch (reported: "${input.reportedReference}", provider: "${input.providerReference}"). Routed to Lender Reconciliation Queue.`,
      allocations: [],
      totalAllocatedPrincipalPaise: 0,
      totalAllocatedInterestPaise: 0,
      totalAllocatedFeesPaise: 0,
      unallocatedRemainderPaise: input.confirmedAmountPaise,
    };
  }

  if (input.confirmedAmountPaise <= 0 || input.openSchedules.length === 0) {
    return {
      outcome: 'NEEDS_REVIEW',
      reason: 'Invalid confirmed amount or no open repayment schedules found.',
      allocations: [],
      totalAllocatedPrincipalPaise: 0,
      totalAllocatedInterestPaise: 0,
      totalAllocatedFeesPaise: 0,
      unallocatedRemainderPaise: Math.max(0, input.confirmedAmountPaise),
    };
  }

  const totalOpenDue = input.openSchedules.reduce(
    (sum, s) => sum + s.feesRemainingPaise + s.interestRemainingPaise + s.principalRemainingPaise,
    0
  );

  // Overpayment rejection: excess credit never silently mutates principal below 0
  if (input.confirmedAmountPaise > totalOpenDue) {
    return {
      outcome: 'NEEDS_REVIEW',
      reason: `Confirmed amount (${formatPaiseINR(input.confirmedAmountPaise)}) exceeds total open loan balance (${formatPaiseINR(totalOpenDue)}). Requires officer review.`,
      allocations: [],
      totalAllocatedPrincipalPaise: 0,
      totalAllocatedInterestPaise: 0,
      totalAllocatedFeesPaise: 0,
      unallocatedRemainderPaise: input.confirmedAmountPaise,
    };
  }

  let remainingToAllocate = input.confirmedAmountPaise;
  const allocations: AllocationPlanItem[] = [];
  let totalAllocatedPrincipalPaise = 0;
  let totalAllocatedInterestPaise = 0;
  let totalAllocatedFeesPaise = 0;

  const targetSchedules =
    input.allowMultiInstallmentAllocation === false
      ? input.openSchedules.slice(0, 1)
      : input.openSchedules;

  for (const sched of targetSchedules) {
    if (remainingToAllocate <= 0) break;

    const allocFees = Math.min(remainingToAllocate, Math.max(0, sched.feesRemainingPaise));
    remainingToAllocate -= allocFees;

    const allocInterest = Math.min(remainingToAllocate, Math.max(0, sched.interestRemainingPaise));
    remainingToAllocate -= allocInterest;

    const allocPrincipal = Math.min(remainingToAllocate, Math.max(0, sched.principalRemainingPaise));
    remainingToAllocate -= allocPrincipal;

    const allocTotal = allocFees + allocInterest + allocPrincipal;
    if (allocTotal > 0) {
      const schedTotalOpen =
        sched.feesRemainingPaise + sched.interestRemainingPaise + sched.principalRemainingPaise;
      allocations.push({
        scheduleId: sched.id,
        allocatedFeesPaise: allocFees,
        allocatedInterestPaise: allocInterest,
        allocatedPrincipalPaise: allocPrincipal,
        allocatedTotalPaise: allocTotal,
        resultingScheduleStatus: allocTotal >= schedTotalOpen ? 'CONFIRMED' : 'PARTIAL',
      });
      totalAllocatedFeesPaise += allocFees;
      totalAllocatedInterestPaise += allocInterest;
      totalAllocatedPrincipalPaise += allocPrincipal;
    }
  }

  const firstSched = input.openSchedules[0];
  const firstSchedDue =
    firstSched.feesRemainingPaise +
    firstSched.interestRemainingPaise +
    firstSched.principalRemainingPaise;

  const outcome: MatchOutcome =
    input.confirmedAmountPaise < firstSchedDue ||
    allocations.some((a) => a.resultingScheduleStatus === 'PARTIAL')
      ? 'PARTIAL'
      : 'CONFIRMED';

  return {
    outcome,
    reason:
      outcome === 'CONFIRMED'
        ? `Exact confirmation matched (${formatPaiseINR(input.confirmedAmountPaise)} allocated across ${allocations.length} instalment${allocations.length > 1 ? 's' : ''}).`
        : `Partial confirmation matched (${formatPaiseINR(input.confirmedAmountPaise)} allocated; instalment remains partly due).`,
    allocations,
    totalAllocatedPrincipalPaise,
    totalAllocatedInterestPaise,
    totalAllocatedFeesPaise,
    unallocatedRemainderPaise: remainingToAllocate,
  };
}

// ============================================================================
// EXACT PAISE AMORTIZATION, KFS APR & SCHEDULE GENERATORS
// ============================================================================

export function generateAmortizationSchedulePaise(params: {
  sanctionedPrincipalPaise: number;
  annualInterestRatePct: number;
  tenureMonths: number;
  processingFeePct?: number;
  interestMethod?: 'REDUCING_BALANCE' | 'FLAT';
  frequency?: 'MONTHLY' | 'BIWEEKLY' | 'WEEKLY';
  startDate: string;
}) {
  const principal = Math.max(0, Math.round(params.sanctionedPrincipalPaise));
  const ratePct = Math.max(0, params.annualInterestRatePct);
  const months = Math.max(1, Math.round(params.tenureMonths));
  const feePct = Math.max(0, params.processingFeePct ?? 2);
  const method = params.interestMethod ?? 'REDUCING_BALANCE';
  const frequency = params.frequency ?? 'MONTHLY';

  const processingFeePaise = Math.round((principal * feePct) / 100);
  const disbursedAmountPaise = Math.max(0, principal - processingFeePaise);

  const periodsPerYear = frequency === 'WEEKLY' ? 52 : frequency === 'BIWEEKLY' ? 26 : 12;
  const totalInstallments =
    frequency === 'WEEKLY'
      ? Math.max(1, Math.round((months / 12) * 52))
      : frequency === 'BIWEEKLY'
        ? Math.max(1, Math.round((months / 12) * 26))
        : months;

  const periodRate = ratePct / 100 / periodsPerYear;
  const stepDays = frequency === 'WEEKLY' ? 7 : 14;

  const schedule: Array<{
    installmentNumber: number;
    dueDate: string;
    principalDuePaise: number;
    interestDuePaise: number;
    feesDuePaise: number;
    totalDuePaise: number;
  }> = [];

  let remainingPrincipal = principal;
  let totalInterestPayablePaise = 0;

  const computeDueDate = (installmentIndex: number): string => {
    if (frequency === 'MONTHLY') {
      return addMonthsIST(params.startDate, installmentIndex);
    }
    return addDaysIST(params.startDate, installmentIndex * stepDays);
  };

  if (method === 'FLAT' || periodRate === 0) {
    const totalFlatInterest = Math.round((principal * (ratePct / 100) * months) / 12);
    const basePrincipal = Math.floor(principal / totalInstallments);
    const baseInterest = Math.floor(totalFlatInterest / totalInstallments);

    for (let i = 1; i <= totalInstallments; i++) {
      const dueDate = computeDueDate(i);
      const isLast = i === totalInstallments;
      const pDue = isLast ? remainingPrincipal : basePrincipal;
      const iDue = isLast
        ? totalFlatInterest - baseInterest * (totalInstallments - 1)
        : baseInterest;
      remainingPrincipal -= pDue;
      totalInterestPayablePaise += iDue;
      schedule.push({
        installmentNumber: i,
        dueDate,
        principalDuePaise: pDue,
        interestDuePaise: iDue,
        feesDuePaise: 0,
        totalDuePaise: pDue + iDue,
      });
    }
  } else {
    const emiExact =
      (principal * periodRate * Math.pow(1 + periodRate, totalInstallments)) /
      (Math.pow(1 + periodRate, totalInstallments) - 1);
    const emiPaise = Math.round(emiExact);

    for (let i = 1; i <= totalInstallments; i++) {
      const dueDate = computeDueDate(i);
      const isLast = i === totalInstallments;
      const iDue = Math.round(remainingPrincipal * periodRate);
      const pDue = isLast
        ? remainingPrincipal
        : Math.min(remainingPrincipal, Math.max(0, emiPaise - iDue));
      remainingPrincipal -= pDue;
      totalInterestPayablePaise += iDue;
      schedule.push({
        installmentNumber: i,
        dueDate,
        principalDuePaise: pDue,
        interestDuePaise: iDue,
        feesDuePaise: 0,
        totalDuePaise: pDue + iDue,
      });
    }
  }

  const totalPaybackPaise = principal + totalInterestPayablePaise;
  const totalFinanceChargePaise = totalInterestPayablePaise + processingFeePaise;
  const effectiveAprPct =
    disbursedAmountPaise > 0
      ? Math.round((totalFinanceChargePaise / disbursedAmountPaise) * (12 / months) * 10000) / 100
      : ratePct;

  return {
    termsSnapshot: {
      sanctionedPrincipalPaise: principal,
      disbursedAmountPaise,
      processingFeePaise,
      annualInterestRatePct: ratePct,
      interestMethod: method,
      tenureMonths: months,
      frequency,
      effectiveAprPct,
      totalInterestPayablePaise,
      totalPaybackPaise,
    },
    schedule,
  };
}

export interface KfsPreviewInput {
  principalPaise: number;
  annualInterestRatePct: number;
  tenureMonths: number;
  processingFeePct: number;
}

export interface KfsPreviewResult {
  sanctionedPrincipalPaise: number;
  processingFeePaise: number;
  netDisbursedPaise: number;
  monthlyEmiPaise: number;
  totalInterestPaise: number;
  totalPayablePaise: number;
  effectiveAprPct: number;
}

export function computeKfsPreview(input: KfsPreviewInput): KfsPreviewResult {
  const principal = Math.max(0, Math.round(input.principalPaise));
  const tenure = Math.max(1, Math.round(input.tenureMonths));
  const annualRate = Math.max(0, input.annualInterestRatePct);
  const feePct = Math.max(0, input.processingFeePct);

  const processingFeePaise = Math.round((principal * feePct) / 100);
  const netDisbursedPaise = Math.max(0, principal - processingFeePaise);

  const monthlyRate = annualRate / 12 / 100;
  let monthlyEmiPaise: number;
  if (monthlyRate === 0) {
    monthlyEmiPaise = Math.round(principal / tenure);
  } else {
    const pow = Math.pow(1 + monthlyRate, tenure);
    monthlyEmiPaise = Math.round((principal * monthlyRate * pow) / (pow - 1));
  }

  const totalPayablePaise = monthlyEmiPaise * tenure;
  const totalInterestPaise = Math.max(0, totalPayablePaise - principal);

  let effectiveAprPct = 0;
  if (netDisbursedPaise > 0 && totalPayablePaise > netDisbursedPaise) {
    let low = 0;
    let high = 0.5;
    for (let iter = 0; iter < 48; iter += 1) {
      const mid = (low + high) / 2;
      const pv =
        mid === 0
          ? monthlyEmiPaise * tenure
          : (monthlyEmiPaise * (1 - Math.pow(1 + mid, -tenure))) / mid;
      if (pv > netDisbursedPaise) low = mid;
      else high = mid;
    }
    effectiveAprPct = Number((((low + high) / 2) * 12 * 100).toFixed(1));
  }

  return {
    sanctionedPrincipalPaise: principal,
    processingFeePaise,
    netDisbursedPaise,
    monthlyEmiPaise,
    totalInterestPaise,
    totalPayablePaise,
    effectiveAprPct,
  };
}

// ============================================================================
// VENDOR FINANCIALS, SCORECARD & READINESS (Integer Paise + IST Cutoffs)
// ============================================================================

export interface VendorFinancialSummary {
  totalBusinessIncome: number;
  totalBusinessExpenses: number;
  netBusinessCashFlow: number;
  totalHouseholdDraws: number;
  totalLoanRepaymentsPaid: number;
  availableCash: number;
  physicalCashBalance: number;
  upiBankBalance: number;
  cashIncome: number;
  upiIncome: number;
  cashOutflows: number;
  upiOutflows: number;
  initialCapital: number;
  disbursedLoanCapital: number;
  reservedLoanFunds: number;
  totalSanctionedPrincipal: number;
  totalOutstandingPrincipal: number;
  totalOutstandingDebt: number;
  upcoming7DayDues: number;
  upcoming30DayDues: number;
  totalScheduledDebtService: number;
  dscr: number | null;
  dscrLabel: string;
  installmentReadinessPct: number;
  repaymentGap: number;
  debtBurdenRatioPct: number;
  repaymentBurdenLabel: string;
  riskAlertLevel: RiskAlertLevel;
  riskLevel: RiskAlertLevel;
  riskStatusText: string;
  riskStatusLabel: string;
  hasSufficientData: boolean;
  operationalTxCount: number;
  anomalyNotesCount: number;
  upiSharePct: number;
  cashSharePct: number;
}

export function calculateVendorFinancials(
  transactions: LedgerTransaction[],
  loans: LoanFacility[],
  initialWorkingCapital: number = 0,
  referenceDateStr: string = getTodayIST()
): VendorFinancialSummary {
  let totalBusinessIncomePaise = 0;
  let totalBusinessExpensesPaise = 0;
  let totalHouseholdDrawsPaise = 0;
  let totalLoanRepaymentsPaidPaise = 0;
  let upiVolumePaise = 0;
  let cashVolumePaise = 0;
  let cashOutflowsPaise = 0;
  let upiOutflowsPaise = 0;
  let operationalTxCount = 0;
  let anomalyNotesCount = 0;
  let txDisbursedCapitalPaise = 0;

  for (const tx of transactions) {
    const amtPaise = rupeesToPaise(tx.amount);
    if (tx.anomalyNote && tx.anomalyNote.trim().length > 0) {
      anomalyNotesCount += 1;
    }

    if (tx.type === TransactionType.LOAN_DISBURSAL || tx.category === 'Loan Disbursal Reserve') {
      txDisbursedCapitalPaise += amtPaise;
      continue;
    }

    if (tx.type === TransactionType.LOAN_REPAYMENT || tx.category === 'Loan Installment') {
      totalLoanRepaymentsPaidPaise += amtPaise;
      continue;
    }

    if (tx.type === TransactionType.INCOME) {
      operationalTxCount += 1;
      totalBusinessIncomePaise += amtPaise;
      if (tx.paymentMode === 'CASH') cashVolumePaise += amtPaise;
      else upiVolumePaise += amtPaise;
    } else if (tx.type === TransactionType.HOUSEHOLD_DRAW || tx.isHouseholdDraw) {
      operationalTxCount += 1;
      totalHouseholdDrawsPaise += amtPaise;
      if (tx.paymentMode === 'CASH') cashOutflowsPaise += amtPaise;
      else upiOutflowsPaise += amtPaise;
    } else if (tx.type === TransactionType.BUSINESS_EXPENSE) {
      operationalTxCount += 1;
      totalBusinessExpensesPaise += amtPaise;
      if (tx.paymentMode === 'CASH') cashOutflowsPaise += amtPaise;
      else upiOutflowsPaise += amtPaise;
    }
  }

  const initialCapitalPaise = rupeesToPaise(initialWorkingCapital);
  const netBusinessCashFlowPaise = totalBusinessIncomePaise - totalBusinessExpensesPaise;
  const physicalCashBalancePaise = initialCapitalPaise + cashVolumePaise - cashOutflowsPaise;
  const upiBankBalancePaise = upiVolumePaise - upiOutflowsPaise;
  const availableCashPaise =
    initialCapitalPaise + netBusinessCashFlowPaise - totalHouseholdDrawsPaise;

  const activeDisbursedLoans = loans.filter((l) => l.status === LoanStatus.DISBURSED);

  let disbursedLoanCapitalFromLoansPaise = 0;
  let totalSanctionedPrincipalPaise = 0;
  let totalOutstandingPrincipalPaise = 0;
  let upcoming7DayDuesPaise = 0;
  let upcoming30DayDuesPaise = 0;
  let hasOverdue = false;

  for (const loan of activeDisbursedLoans) {
    totalSanctionedPrincipalPaise += rupeesToPaise(loan.sanctionedAmount);
    totalOutstandingPrincipalPaise += Math.max(0, rupeesToPaise(loan.remainingPrincipal));
    disbursedLoanCapitalFromLoansPaise += rupeesToPaise(
      loan.disbursedAmount || loan.sanctionedAmount
    );

    for (const inst of loan.schedule) {
      if (
        inst.status === RepaymentStatus.UPCOMING ||
        inst.status === RepaymentStatus.OVERDUE ||
        inst.status === RepaymentStatus.PARTIAL
      ) {
        const unpaidPaise = Math.max(0, rupeesToPaise(inst.totalAmount) - rupeesToPaise(inst.paidAmount));
        const dayDiff = daysBetweenIST(referenceDateStr, inst.dueDate);

        if (inst.status === RepaymentStatus.OVERDUE || dayDiff < 0) {
          hasOverdue = true;
          upcoming7DayDuesPaise += unpaidPaise;
          upcoming30DayDuesPaise += unpaidPaise;
        } else if (dayDiff <= 7) {
          upcoming7DayDuesPaise += unpaidPaise;
          upcoming30DayDuesPaise += unpaidPaise;
        } else if (dayDiff <= 30) {
          upcoming30DayDuesPaise += unpaidPaise;
        }
      }
    }
  }

  const disbursedLoanCapitalPaise = Math.max(
    disbursedLoanCapitalFromLoansPaise,
    txDisbursedCapitalPaise
  );
  const targetShortTermDuePaise =
    upcoming7DayDuesPaise > 0 ? upcoming7DayDuesPaise : upcoming30DayDuesPaise;
  const totalScheduledDebtServicePaise =
    upcoming30DayDuesPaise > 0 ? upcoming30DayDuesPaise : targetShortTermDuePaise;

  const positiveReservedCashPaise = Math.max(0, availableCashPaise);
  const repaymentGapPaise =
    targetShortTermDuePaise > 0
      ? Math.max(0, targetShortTermDuePaise - positiveReservedCashPaise)
      : 0;

  const installmentReadinessPct =
    targetShortTermDuePaise === 0
      ? availableCashPaise < 0
        ? 0
        : 100
      : Math.max(
          0,
          Math.min(100, Math.round((positiveReservedCashPaise / targetShortTermDuePaise) * 100))
        );

  const netBusinessCashFlow = paiseToRupees(netBusinessCashFlowPaise);
  const availableCash = paiseToRupees(availableCashPaise);
  const totalScheduledDebtService = paiseToRupees(totalScheduledDebtServicePaise);
  const repaymentGap = paiseToRupees(repaymentGapPaise);

  let dscr: number | null = null;
  let dscrLabel = 'No Active Debt';
  if (totalScheduledDebtServicePaise > 0) {
    if (netBusinessCashFlowPaise <= 0) {
      dscr = 0;
      dscrLabel = '0.00x (Insufficient Cash Flow)';
    } else {
      dscr = roundCurrency(netBusinessCashFlowPaise / totalScheduledDebtServicePaise);
      dscrLabel = `${dscr.toFixed(2)}x`;
    }
  } else if (operationalTxCount > 0) {
    dscrLabel = 'Debt-Free';
  } else {
    dscrLabel = 'Insufficient Data';
  }

  let debtBurdenRatioPct = 0;
  let repaymentBurdenLabel = '0%';
  if (availableCashPaise <= 0 && (totalScheduledDebtServicePaise > 0 || netBusinessCashFlowPaise < 0)) {
    debtBurdenRatioPct = 100;
    repaymentBurdenLabel = 'CRITICAL_DEFICIT (Insufficient Cash Flow)';
  } else if (totalScheduledDebtServicePaise > 0 && availableCashPaise > 0) {
    debtBurdenRatioPct = Math.min(
      100,
      Math.round((totalScheduledDebtServicePaise / availableCashPaise) * 100)
    );
    repaymentBurdenLabel = `${debtBurdenRatioPct}%`;
  }

  const hasSufficientData = operationalTxCount > 0;
  let riskAlertLevel = RiskAlertLevel.HEALTHY;
  let riskStatusText = 'Healthy Cash Coverage';

  if (!hasSufficientData) {
    riskAlertLevel = RiskAlertLevel.INSUFFICIENT_DATA;
    riskStatusText = 'Insufficient transaction data to assess risk';
  } else if (
    availableCashPaise <= 0 &&
    (totalScheduledDebtServicePaise > 0 || netBusinessCashFlowPaise < 0)
  ) {
    riskAlertLevel = RiskAlertLevel.CRITICAL_DEFICIT;
    riskStatusText = 'CRITICAL_DEFICIT (Insufficient Cash Flow)';
  } else if (
    hasOverdue ||
    repaymentGapPaise > 0 ||
    debtBurdenRatioPct >= 55 ||
    (dscr !== null && dscr < 1.0)
  ) {
    riskAlertLevel = RiskAlertLevel.CRITICAL_SHORTFALL;
    riskStatusText =
      repaymentGapPaise > 0
        ? `Projected Shortfall of ${formatPaiseINR(repaymentGapPaise)}`
        : 'High Debt Burden / Low DSCR';
  } else if (
    debtBurdenRatioPct >= 35 ||
    installmentReadinessPct < 100 ||
    (dscr !== null && dscr < 1.25)
  ) {
    riskAlertLevel = RiskAlertLevel.MODERATE_WATCH;
    riskStatusText = 'Moderate Watch — Tight Debt Coverage';
  }

  const totalIncomeVolumePaise = upiVolumePaise + cashVolumePaise;
  const upiSharePct =
    totalIncomeVolumePaise > 0 ? Math.round((upiVolumePaise / totalIncomeVolumePaise) * 100) : 0;
  const cashSharePct = totalIncomeVolumePaise > 0 ? 100 - upiSharePct : 0;

  return {
    totalBusinessIncome: paiseToRupees(totalBusinessIncomePaise),
    totalBusinessExpenses: paiseToRupees(totalBusinessExpensesPaise),
    netBusinessCashFlow,
    totalHouseholdDraws: paiseToRupees(totalHouseholdDrawsPaise),
    totalLoanRepaymentsPaid: paiseToRupees(totalLoanRepaymentsPaidPaise),
    availableCash,
    physicalCashBalance: paiseToRupees(physicalCashBalancePaise),
    upiBankBalance: paiseToRupees(upiBankBalancePaise),
    cashIncome: paiseToRupees(cashVolumePaise),
    upiIncome: paiseToRupees(upiVolumePaise),
    cashOutflows: paiseToRupees(cashOutflowsPaise),
    upiOutflows: paiseToRupees(upiOutflowsPaise),
    initialCapital: paiseToRupees(initialCapitalPaise),
    disbursedLoanCapital: paiseToRupees(disbursedLoanCapitalPaise),
    reservedLoanFunds: paiseToRupees(disbursedLoanCapitalPaise),
    totalSanctionedPrincipal: paiseToRupees(totalSanctionedPrincipalPaise),
    totalOutstandingPrincipal: paiseToRupees(totalOutstandingPrincipalPaise),
    totalOutstandingDebt: paiseToRupees(totalOutstandingPrincipalPaise),
    upcoming7DayDues: paiseToRupees(targetShortTermDuePaise),
    upcoming30DayDues: paiseToRupees(upcoming30DayDuesPaise),
    totalScheduledDebtService,
    dscr,
    dscrLabel,
    installmentReadinessPct,
    repaymentGap,
    debtBurdenRatioPct,
    repaymentBurdenLabel,
    riskAlertLevel,
    riskLevel: riskAlertLevel,
    riskStatusText,
    riskStatusLabel: riskStatusText,
    hasSufficientData,
    operationalTxCount,
    anomalyNotesCount,
    upiSharePct,
    cashSharePct,
  };
}

export interface LoanDisclosureMetrics {
  sanctionedPrincipal: number;
  processingFeePct: number;
  processingFeeAmount: number;
  netDisbursedCash: number;
  interestRateAnnual: number;
  effectiveAprPct: number;
  totalInterestPayable: number;
  totalPaybackAmount: number;
  totalCostOfCapital: number;
  monthlyInstallmentEstimate: number;
  monthlyInstallment: number;
  prepaymentPenaltyText: string;
}

export function calculateLoanDisclosure(
  principalOrParams:
    | number
    | {
        principalAmount: number;
        annualInterestRate: number;
        tenureMonths: number;
        processingFeePct?: number;
      },
  annualInterestRateArg?: number,
  tenureMonthsArg?: number,
  processingFeePctArg?: number
): LoanDisclosureMetrics {
  const params =
    typeof principalOrParams === 'number'
      ? {
          principalAmount: principalOrParams,
          annualInterestRate: annualInterestRateArg ?? 17.5,
          tenureMonths: tenureMonthsArg ?? 6,
          processingFeePct: processingFeePctArg ?? 2.0,
        }
      : principalOrParams;

  const principalPaise = Math.max(0, rupeesToPaise(params.principalAmount));
  const tenure = Math.max(1, Math.round(params.tenureMonths));
  const feePct = Math.max(0, params.processingFeePct ?? 2);
  const annualRate = Math.max(0, params.annualInterestRate);
  const feePaise = Math.round((principalPaise * feePct) / 100);
  const netDisbursedPaise = Math.max(0, principalPaise - feePaise);

  const totalInterestPaise = Math.round((principalPaise * (annualRate / 100) * tenure) / 12);
  const totalPaybackPaise = principalPaise + totalInterestPaise;
  const totalCostPaise = totalInterestPaise + feePaise;
  const monthlyEmiPaise = Math.round(totalPaybackPaise / tenure);

  const effectiveAprPct =
    netDisbursedPaise > 0
      ? roundCurrency(((totalCostPaise / netDisbursedPaise) * (12 / tenure)) * 100)
      : 0;

  return {
    sanctionedPrincipal: paiseToRupees(principalPaise),
    processingFeePct: feePct,
    processingFeeAmount: paiseToRupees(feePaise),
    netDisbursedCash: paiseToRupees(netDisbursedPaise),
    interestRateAnnual: annualRate,
    effectiveAprPct,
    totalInterestPayable: paiseToRupees(totalInterestPaise),
    totalPaybackAmount: paiseToRupees(totalPaybackPaise),
    totalCostOfCapital: paiseToRupees(totalCostPaise),
    monthlyInstallmentEstimate: paiseToRupees(monthlyEmiPaise),
    monthlyInstallment: paiseToRupees(monthlyEmiPaise),
    prepaymentPenaltyText:
      '₹0 (Zero Prepayment / Foreclosure Penalty under Borrowers’ Bill of Rights)',
  };
}

const ALLOWED_LOAN_TRANSITIONS: Record<LoanStatus, LoanStatus[]> = {
  [LoanStatus.DRAFT]: [LoanStatus.SUBMITTED],
  [LoanStatus.SUBMITTED]: [LoanStatus.UNDER_REVIEW, LoanStatus.APPROVED, LoanStatus.REJECTED],
  [LoanStatus.UNDER_REVIEW]: [LoanStatus.APPROVED, LoanStatus.SANCTIONED, LoanStatus.REJECTED],
  [LoanStatus.APPROVED]: [LoanStatus.SANCTIONED, LoanStatus.DISBURSED, LoanStatus.REJECTED],
  [LoanStatus.SANCTIONED]: [LoanStatus.DISBURSED, LoanStatus.REJECTED],
  [LoanStatus.DISBURSED]: [LoanStatus.CLOSED],
  [LoanStatus.CLOSED]: [],
  [LoanStatus.REJECTED]: [],
};

export function canTransitionLoanStatus(current: LoanStatus, next: LoanStatus): boolean {
  if (current === next) return true;
  return ALLOWED_LOAN_TRANSITIONS[current]?.includes(next) ?? false;
}

export interface FiveCsScorecardItem {
  dimension: 'Capacity' | 'Character' | 'Capital' | 'Collateral' | 'Conditions';
  score: number;
  status: 'STRONG' | 'MODERATE' | 'WEAK' | 'INSUFFICIENT_DATA';
  headline: string;
  detail: string;
}

export interface FiveCsUnderwritingReport {
  overallScore: number;
  recommendation: string;
  readinessVerdict: 'STRONG_APPROVAL' | 'CONDITIONAL_REVIEW' | 'ACTION_REQUIRED';
  capacityScore: number;
  capacitySummary: string;
  characterScore: number;
  characterSummary: string;
  capitalScore: number;
  capitalSummary: string;
  collateralScore: number;
  collateralSummary: string;
  conditionsScore: number;
  conditionsSummary: string;
  items: FiveCsScorecardItem[];
}

export function calculateFiveCsScorecard(
  financialsOrParams:
    | VendorFinancialSummary
    | {
        financials: VendorFinancialSummary;
        operatingYears: number;
        loans: LoanFacility[];
        collateralType?: CollateralType;
        loanStructure?: LoanStructureType;
      },
  loansArg?: LoanFacility[],
  operatingYearsArg?: number,
  _initialWorkingCapitalArg?: number
): FiveCsUnderwritingReport {
  const params =
    'financials' in financialsOrParams
      ? financialsOrParams
      : {
          financials: financialsOrParams,
          loans: loansArg ?? [],
          operatingYears: operatingYearsArg ?? 1,
        };
  const { financials, operatingYears, loans } = params;

  if (!financials.hasSufficientData) {
    const capDetail = 'Insufficient transaction data to compute DSCR or debt burden.';
    const charDetail = `${operatingYears} yrs in operation; 0 ledger entries logged so far.`;
    const capitalDetail = `Starting working capital float: ${formatINR(financials.initialCapital)}.`;
    const collDetail = 'Evaluated under micro-enterprise collateral norms.';
    const condDetail = 'Requires itemized Use-of-Funds breakdown before sanction.';
    const items: FiveCsScorecardItem[] = [
      {
        dimension: 'Capacity',
        score: 0,
        status: 'INSUFFICIENT_DATA',
        headline: 'No Earned Cash-Flow Logged',
        detail: capDetail,
      },
      {
        dimension: 'Character',
        score: 30,
        status: 'INSUFFICIENT_DATA',
        headline: 'New Ledger Account',
        detail: charDetail,
      },
      {
        dimension: 'Capital',
        score: financials.initialCapital > 0 ? 60 : 20,
        status: financials.initialCapital > 0 ? 'MODERATE' : 'WEAK',
        headline: `Retained Reserve: ${formatINR(financials.availableCash)}`,
        detail: capitalDetail,
      },
      {
        dimension: 'Collateral',
        score: 50,
        status: 'MODERATE',
        headline: params.collateralType || 'Unsecured / Micro-Asset',
        detail: collDetail,
      },
      {
        dimension: 'Conditions',
        score: 50,
        status: 'MODERATE',
        headline: 'Productive Working Capital Verification Pending',
        detail: condDetail,
      },
    ];
    return {
      overallScore: 30,
      recommendation:
        'Insufficient transaction data to assess risk — request at least 7 days of daily ledger entries.',
      readinessVerdict: 'ACTION_REQUIRED',
      capacityScore: 0,
      capacitySummary: capDetail,
      characterScore: 30,
      characterSummary: charDetail,
      capitalScore: financials.initialCapital > 0 ? 60 : 20,
      capitalSummary: capitalDetail,
      collateralScore: 50,
      collateralSummary: collDetail,
      conditionsScore: 50,
      conditionsSummary: condDetail,
      items,
    };
  }

  const dscrVal = financials.dscr ?? (financials.netBusinessCashFlow > 0 ? 2.0 : 0);
  const capacityScore =
    financials.availableCash <= 0
      ? 15
      : dscrVal >= 1.5 && financials.debtBurdenRatioPct <= 35
        ? 92
        : dscrVal >= 1.15 && financials.debtBurdenRatioPct <= 50
          ? 72
          : 38;

  let paidInstallments = 0;
  let overdueInstallments = 0;
  for (const l of loans) {
    for (const s of l.schedule) {
      if (s.status === RepaymentStatus.PAID) paidInstallments += 1;
      if (s.status === RepaymentStatus.OVERDUE) overdueInstallments += 1;
    }
  }
  const characterScore = Math.min(
    98,
    Math.max(
      35,
      55 +
        Math.min(20, financials.operationalTxCount * 4) +
        paidInstallments * 6 -
        overdueInstallments * 20 +
        (financials.anomalyNotesCount > 0 ? 8 : 0)
    )
  );

  const householdRatio =
    financials.netBusinessCashFlow > 0
      ? Math.round((financials.totalHouseholdDraws / financials.netBusinessCashFlow) * 100)
      : 100;
  const capitalScore =
    financials.availableCash > 0 && householdRatio <= 45
      ? 88
      : financials.availableCash > 0 && householdRatio <= 65
        ? 68
        : 35;

  const activeCollateral =
    params.collateralType ||
    loans.find((l) => l.collateralType)?.collateralType ||
    'UNSECURED';
  const collateralScore =
    activeCollateral === 'SECURED_EQUIPMENT'
      ? 86
      : activeCollateral === 'GROUP_GUARANTEE'
        ? 78
        : 64;

  const conditionsScore = Math.min(94, 58 + Math.min(30, operatingYears * 4));

  const capacitySummary = `DSCR: ${financials.dscrLabel} · Burden: ${financials.repaymentBurdenLabel}`;
  const characterSummary = `${financials.operationalTxCount} Ledger Entries · ${paidInstallments} Paid On-Time`;
  const capitalSummary = `Retained Cash: ${formatINR(financials.availableCash)} (Household draw ${householdRatio}%)`;
  const collateralSummary =
    activeCollateral === 'SECURED_EQUIPMENT'
      ? 'Secured (Shop Equipment / Machinery)'
      : activeCollateral === 'GROUP_GUARANTEE'
        ? 'Joint Liability / SHG Group Guarantee'
        : 'Unsecured Cash-Flow Backed Microloan';
  const conditionsSummary = `${operatingYears} Years Operating Track Record · Productive Use-of-Funds`;

  const items: FiveCsScorecardItem[] = [
    {
      dimension: 'Capacity',
      score: capacityScore,
      status: capacityScore >= 75 ? 'STRONG' : capacityScore >= 55 ? 'MODERATE' : 'WEAK',
      headline: capacitySummary,
      detail: `Net Business Cash Flow ${formatINR(financials.netBusinessCashFlow)} vs Debt Service ${formatINR(financials.totalScheduledDebtService)}.`,
    },
    {
      dimension: 'Character',
      score: characterScore,
      status: characterScore >= 75 ? 'STRONG' : characterScore >= 55 ? 'MODERATE' : 'WEAK',
      headline: characterSummary,
      detail:
        financials.anomalyNotesCount > 0
          ? `Proactively disclosed ${financials.anomalyNotesCount} ledger anomaly note(s).`
          : 'Consistent daily cash-flow separation between shop and household.',
    },
    {
      dimension: 'Capital',
      score: capitalScore,
      status: capitalScore >= 75 ? 'STRONG' : capitalScore >= 55 ? 'MODERATE' : 'WEAK',
      headline: `Retained Available Cash: ${formatINR(financials.availableCash)}`,
      detail: capitalSummary,
    },
    {
      dimension: 'Collateral',
      score: collateralScore,
      status: collateralScore >= 75 ? 'STRONG' : 'MODERATE',
      headline: collateralSummary,
      detail: 'Evaluated conservatively without overvaluing depreciating shop tools.',
    },
    {
      dimension: 'Conditions',
      score: conditionsScore,
      status: conditionsScore >= 75 ? 'STRONG' : 'MODERATE',
      headline: `${operatingYears} Years Operating Track Record`,
      detail: conditionsSummary,
    },
  ];

  const overallScore = Math.round(
    items.reduce((acc, item) => acc + item.score, 0) / items.length
  );

  const recommendation =
    overallScore >= 75
      ? 'Strong Underwriting Profile — Eligible for Standard Sanction'
      : overallScore >= 58
        ? 'Moderate Risk — Sanction with Smaller Ticket or Group Guarantee'
        : 'High Risk — Recommend Denial with Structured Recovery Action Plan';

  const readinessVerdict =
    overallScore >= 75
      ? 'STRONG_APPROVAL'
      : overallScore >= 58
        ? 'CONDITIONAL_REVIEW'
        : 'ACTION_REQUIRED';

  return {
    overallScore,
    recommendation,
    readinessVerdict,
    capacityScore,
    capacitySummary,
    characterScore,
    characterSummary,
    capitalScore,
    capitalSummary,
    collateralScore,
    collateralSummary,
    conditionsScore,
    conditionsSummary,
    items,
  };
}

export function generateDenialRecoveryPlan(
  code: DenialReasonCode,
  financials?: VendorFinancialSummary
): { title: string; headline: string; steps: string[] } {
  switch (code) {
    case 'INSUFFICIENT_DSCR': {
      const title = 'Insufficient Debt Service Coverage Ratio (DSCR < 1.25x)';
      return {
        title,
        headline: title,
        steps: [
          `Log 30 more days of consistent daily sales (${financials ? formatINR(financials.totalBusinessIncome) : 'current'} logged so far) to prove higher operating margin.`,
          'Keep personal Household Draws below 25% of Net Business Cash Flow for the next 4 weeks.',
          'Re-apply for a smaller principal ticket or longer tenure (9–12 months) so monthly installments stay below 35% of Available Cash.',
        ],
      };
    }
    case 'HIGH_EXISTING_DEBT': {
      const title = 'High Existing Debt Burden Ratio';
      return {
        title,
        headline: title,
        steps: [
          'Clear at least 2 upcoming installments on your active disbursed facility before adding new debt.',
          'Avoid taking short-term informal credit while your Repayment Burden Ratio exceeds 50%.',
          'Once existing outstanding principal drops by 30%, your DSCR will qualify for a top-up working capital line.',
        ],
      };
    }
    case 'SHORT_OPERATING_TRACK_RECORD': {
      const title = 'Insufficient Verified Ledger History';
      return {
        title,
        headline: title,
        steps: [
          'Record daily UPI and Physical Cash sales consistently for at least 21 consecutive operating days.',
          'Separate all stock purchases from personal household grocery withdrawals in the ledger.',
          'Enable 30-Day Aggregated Revenue sharing in your Privacy Vault so the underwriting officer can verify cash velocity.',
        ],
      };
    }
    case 'UNEXPLAINED_CASH_DROP': {
      const title = 'Unexplained Cash-Flow Drop or Expense Spike';
      return {
        title,
        headline: title,
        steps: [
          'Attach an Explanatory Anomaly Note to any large stock purchase or temporary shop closure in your Cash Ledger.',
          'Build a positive Available Cash reserve covering at least 1.5x your proposed monthly installment.',
          'Submit an itemized Use-of-Funds breakdown showing exact equipment and inventory costs.',
        ],
      };
    }
  }
}

export function calculateRepaymentReadiness(params: {
  dailySales: number;
  dailyStockCost: number;
  monthlyHouseholdNeed: number;
  proposedMonthlyInstallment: number;
  operatingDaysPerMonth?: number;
}) {
  const days = params.operatingDaysPerMonth ?? 26;
  const monthlyGrossSalesPaise = Math.round(rupeesToPaise(params.dailySales) * days);
  const monthlyBusinessExpensesPaise = Math.round(rupeesToPaise(params.dailyStockCost) * days);
  const netBusinessCashFlowPaise = monthlyGrossSalesPaise - monthlyBusinessExpensesPaise;
  const householdNeedPaise = rupeesToPaise(params.monthlyHouseholdNeed);
  const installmentPaise = rupeesToPaise(params.proposedMonthlyInstallment);
  const availableMonthlyCashPaise = netBusinessCashFlowPaise - householdNeedPaise;

  const dscr =
    installmentPaise > 0
      ? netBusinessCashFlowPaise <= 0
        ? 0
        : roundCurrency(netBusinessCashFlowPaise / installmentPaise)
      : 9.99;

  const debtBurdenRatio =
    availableMonthlyCashPaise <= 0
      ? 100
      : Math.min(100, Math.round((installmentPaise / availableMonthlyCashPaise) * 100));

  const readinessCoverPct =
    installmentPaise <= 0
      ? availableMonthlyCashPaise < 0
        ? 0
        : 100
      : Math.max(
          0,
          Math.min(
            100,
            Math.round((Math.max(0, availableMonthlyCashPaise) / installmentPaise) * 100)
          )
        );

  const projectedSurplusOrGapPaise = availableMonthlyCashPaise - installmentPaise;
  const repaymentGapPaise = Math.max(0, installmentPaise - Math.max(0, availableMonthlyCashPaise));

  let riskLevel: RiskAlertLevel = RiskAlertLevel.CRITICAL_SHORTFALL;
  if (availableMonthlyCashPaise <= 0) {
    riskLevel = RiskAlertLevel.CRITICAL_DEFICIT;
  } else if (projectedSurplusOrGapPaise >= 0 && debtBurdenRatio <= 35 && dscr >= 1.25) {
    riskLevel = RiskAlertLevel.HEALTHY;
  } else if (projectedSurplusOrGapPaise >= 0 && debtBurdenRatio <= 55) {
    riskLevel = RiskAlertLevel.MODERATE_WATCH;
  }

  return {
    monthlyGrossSales: paiseToRupees(monthlyGrossSalesPaise),
    monthlyBusinessExpenses: paiseToRupees(monthlyBusinessExpensesPaise),
    netBusinessCashFlow: paiseToRupees(netBusinessCashFlowPaise),
    availableMonthlyCash: paiseToRupees(availableMonthlyCashPaise),
    dscr,
    debtBurdenRatio,
    readinessCoverPct,
    projectedSurplusOrGap: paiseToRupees(projectedSurplusOrGapPaise),
    repaymentGap: paiseToRupees(repaymentGapPaise),
    riskLevel,
  };
}

/**
 * Generates an amortized repayment schedule in exact integer paise anchored on IST month boundaries.
 */
export function generateRepaymentSchedule(
  loanId: string,
  principal: number,
  annualInterestRate: number,
  tenureMonths: number,
  startDateStr: string = getTodayIST()
): RepaymentInstallment[] {
  const cleanPrincipalPaise = Math.max(0, rupeesToPaise(principal));
  const tenure = Math.max(1, Math.round(tenureMonths));
  const rate = Math.max(0, annualInterestRate);
  const totalInterestPaise = Math.round((cleanPrincipalPaise * (rate / 100) * tenure) / 12);
  const basePrincipalPaise = Math.floor(cleanPrincipalPaise / tenure);
  const baseInterestPaise = Math.floor(totalInterestPaise / tenure);

  const schedule: RepaymentInstallment[] = [];
  for (let i = 1; i <= tenure; i++) {
    const dueDate = i === 1 ? startDateStr : addMonthsIST(startDateStr, i - 1);
    const isLast = i === tenure;
    const pPaise = isLast
      ? cleanPrincipalPaise - basePrincipalPaise * (tenure - 1)
      : basePrincipalPaise;
    const iPaise = isLast
      ? totalInterestPaise - baseInterestPaise * (tenure - 1)
      : baseInterestPaise;

    schedule.push({
      id: `${loanId}-inst-${i}`,
      loanId,
      installmentNumber: i,
      dueDate,
      principalAmount: paiseToRupees(pPaise),
      interestAmount: paiseToRupees(iPaise),
      totalAmount: paiseToRupees(pPaise + iPaise),
      paidAmount: 0,
      status: RepaymentStatus.UPCOMING,
    });
  }

  return schedule;
}

// ============================================================================
// LENDER ANALYTICS, RECOVERY TEMPLATES & RFC-4180 PORTFOLIO CSV
// ============================================================================

export interface PathToYesTemplate {
  code: DenialReasonCode;
  label: string;
  officerSummary: string;
  vendorRecoverySteps: string[];
}

export const PATH_TO_YES_TEMPLATES: PathToYesTemplate[] = [
  {
    code: 'INSUFFICIENT_DSCR',
    label: 'Thin Cashflow Coverage (DSCR < 1.25x)',
    officerSummary:
      'Conservative cashflow coverage is below 1.25x EMI. Recommend logging 14 consecutive cashbook days or stepping down ticket size by 20%.',
    vendorRecoverySteps: [
      'Record 14 consecutive days of UPI + cash receipts in Samriddhi Cashbook',
      'Maintain a ₹2,000 repayment reserve floor before re-applying',
      'Re-apply for a 20% smaller starter tranche or extended 12-month tenure',
    ],
  },
  {
    code: 'HIGH_EXISTING_DEBT',
    label: 'High Active Debt Load',
    officerSummary:
      'Existing active installments absorb >45% of net operating cash flow. Re-eligible upon clearing 2 more confirmed installments.',
    vendorRecoverySteps: [
      'Complete 2 consecutive on-time confirmed installments on existing loan',
      'Avoid stacking informal external credit during the 30-day review window',
      'Re-submit renewal once active principal drops below 60% of sanctioned limit',
    ],
  },
  {
    code: 'SHORT_OPERATING_TRACK_RECORD',
    label: 'Insufficient Verified Cashbook History',
    officerSummary:
      'Fewer than 21 days of verified ledger records available. Eligible for fast-track review after building 3 weeks of consistent entries.',
    vendorRecoverySteps: [
      'Log daily sales and supplier purchases for 21 consecutive operating days',
      'Upload current shop license or municipal vendor registration to Vault',
      'Keep DPDP underwriting consent active for automatic score refresh',
    ],
  },
  {
    code: 'UNEXPLAINED_CASH_DROP',
    label: 'Recent Unexplained Revenue Dip',
    officerSummary:
      'Operating sales dipped >30% over the trailing 14 days without seasonal note. Requesting brief explanation and 2-week recovery check.',
    vendorRecoverySteps: [
      'Add operating note explaining temporary closure or seasonal lull',
      'Demonstrate 10 days of stabilized UPI and cash receipts',
      'Schedule a quick field officer verification call',
    ],
  },
];

export interface PortfolioLoanCsvRow {
  loanCode: string;
  businessName: string;
  vendorName: string;
  businessType: string;
  location: string;
  status: string;
  annualInterestRatePct: string | number;
  tenureMonths: number;
  sanctionedPrincipalPaise: number;
  disbursedAmountPaise: number;
  outstandingPrincipalPaise: number;
  repaidPct: number;
  parDays: number;
  readinessLabel: string;
  nextDueDate: string | null;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildPortfolioLoanBookCsv(loans: PortfolioLoanCsvRow[]): string {
  const headers = [
    'Loan Code',
    'Business Name',
    'Vendor Name',
    'Sector',
    'Location',
    'Status',
    'APR (%)',
    'Tenure (Mo)',
    'Sanctioned (INR)',
    'Disbursed (INR)',
    'Outstanding (INR)',
    'Repaid (%)',
    'PAR Days',
    'Readiness',
    'Next Due Date',
  ];

  const rows = loans.map((l) =>
    [
      l.loanCode,
      l.businessName,
      l.vendorName,
      l.businessType,
      l.location,
      l.status,
      l.annualInterestRatePct,
      l.tenureMonths,
      paiseToRupees(l.sanctionedPrincipalPaise).toFixed(2),
      paiseToRupees(l.disbursedAmountPaise).toFixed(2),
      paiseToRupees(l.outstandingPrincipalPaise).toFixed(2),
      l.repaidPct,
      l.parDays,
      l.readinessLabel,
      l.nextDueDate || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function rateFiveCCoverage(coverageMultiple: number | null): {
  label: string;
  tone: 'cobalt' | 'gold' | 'crimson' | 'neutral';
} {
  if (coverageMultiple === null) return { label: 'Scoped Out', tone: 'neutral' };
  if (coverageMultiple >= 1.5) return { label: 'Strong Coverage', tone: 'cobalt' };
  if (coverageMultiple >= 1.15) return { label: 'Thin Buffer', tone: 'gold' };
  return { label: 'Shortfall Risk', tone: 'crimson' };
}

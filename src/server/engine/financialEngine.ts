/**
 * Pure Financial Intelligence, Amortization & Repayment Match Engine.
 * All monetary math operates on exact integer paise (100 paise = ₹1.00)
 * to eliminate IEEE-754 floating-point drift.
 */

export type ForecastScenario = 'EXPECTED' | 'CONSERVATIVE' | 'OPTIMISTIC';
export type ReadinessLevel = 'ON_TRACK' | 'ATTENTION' | 'POTENTIAL_SHORTFALL' | 'INSUFFICIENT_DATA';
export type MatchOutcome = 'CONFIRMED' | 'PARTIAL' | 'NEEDS_REVIEW' | 'DUPLICATE_IGNORED';

export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) return 0;
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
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
  missingDatesCount: number; // Explicitly treated as unknown, NEVER zero!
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
  conservativeHaircutPct?: number; // Default 25% haircut -> 0.75x receipts
  optimisticLiftPct?: number; // Default 15% lift -> 1.15x receipts
}

/**
 * Computes Expected, Conservative, and Optimistic scenarios using the System.pdf Page 8 formula:
 *
 * Forecast Cash Available for Debt =
 *   Opening Liquid Cash
 *   + Scenario Expected Receipts
 *   - Essential Operating Outflows
 *   - Other Committed Outflows
 *   - Planned Household Withdrawals
 *   - Minimum Operating Reserve
 *
 * Repayment Gap = max(0, Contractual Repayments Due by Date D - Forecast Cash Available for Debt)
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
    const startMs = Date.parse(`${startIso}T00:00:00Z`);
    const endMs = Date.parse(`${endIso}T00:00:00Z`);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
      return [startIso];
    }
    const totalDays = Math.min(365, Math.floor((endMs - startMs) / 86_400_000));
    const list: string[] = [];
    for (let i = 0; i <= totalDays; i += 1) {
      list.push(new Date(startMs + i * 86_400_000).toISOString().slice(0, 10));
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
// REPAYMENT RECONCILIATION MATCH ENGINE (System.pdf Page 5)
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
  openSchedules: ScheduleOpenItem[]; // ordered by installmentNumber ASC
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

/**
 * Evaluates incoming provider / lender confirmation evidence against a vendor-reported payment.
 * Enforces:
 * 1. Idempotency on providerCallbackId
 * 2. Reference matching (unmatched reference -> NEEDS_REVIEW)
 * 3. Waterfall allocation order per instalment: Fees -> Interest -> Principal
 * 4. Multi-instalment overflow allocation or partial instalment tracking
 */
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

  // If provider amount exceeds total remaining obligation on the loan, route to NEEDS_REVIEW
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

  const targetSchedules = input.allowMultiInstallmentAllocation === false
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
    firstSched.feesRemainingPaise + firstSched.interestRemainingPaise + firstSched.principalRemainingPaise;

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
// EXACT PAISE AMORTIZATION & TERMS SNAPSHOT GENERATOR
// ============================================================================

export function generateAmortizationSchedulePaise(params: {
  sanctionedPrincipalPaise: number;
  annualInterestRatePct: number;
  tenureMonths: number;
  processingFeePct?: number;
  interestMethod?: 'REDUCING_BALANCE' | 'FLAT';
  frequency?: 'MONTHLY' | 'BIWEEKLY' | 'WEEKLY';
  startDate: string; // YYYY-MM-DD
}) {
  const principal = Math.max(0, Math.round(params.sanctionedPrincipalPaise));
  const ratePct = Math.max(0, params.annualInterestRatePct);
  const months = Math.max(1, Math.round(params.tenureMonths));
  const feePct = params.processingFeePct ?? 2;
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
  const stepDays = frequency === 'WEEKLY' ? 7 : frequency === 'BIWEEKLY' ? 14 : 30;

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

  const baseDate = new Date(params.startDate + 'T00:00:00Z');
  const formatDate = (d: Date) => d.toISOString().slice(0, 10);

  if (method === 'FLAT' || periodRate === 0) {
    const totalFlatInterest = Math.round((principal * (ratePct / 100) * months) / 12);
    const basePrincipal = Math.floor(principal / totalInstallments);
    const baseInterest = Math.floor(totalFlatInterest / totalInstallments);

    for (let i = 1; i <= totalInstallments; i++) {
      const due = new Date(baseDate.getTime() + i * stepDays * 24 * 60 * 60 * 1000);
      const isLast = i === totalInstallments;
      const pDue = isLast ? remainingPrincipal : basePrincipal;
      const iDue = isLast ? totalFlatInterest - baseInterest * (totalInstallments - 1) : baseInterest;
      remainingPrincipal -= pDue;
      totalInterestPayablePaise += iDue;
      schedule.push({
        installmentNumber: i,
        dueDate: formatDate(due),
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
      const due = new Date(baseDate.getTime() + i * stepDays * 24 * 60 * 60 * 1000);
      const isLast = i === totalInstallments;
      const iDue = Math.round(remainingPrincipal * periodRate);
      const pDue = isLast ? remainingPrincipal : Math.min(remainingPrincipal, Math.max(0, emiPaise - iDue));
      remainingPrincipal -= pDue;
      totalInterestPayablePaise += iDue;
      schedule.push({
        installmentNumber: i,
        dueDate: formatDate(due),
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
      ? Math.round(((totalFinanceChargePaise / disbursedAmountPaise) * (12 / months)) * 10000) / 100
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

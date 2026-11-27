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

/**
 * Paise-exact currency rounding helper to eliminate IEEE-754 floating-point drift (e.g., 0.1 + 0.2).
 * Rounds any intermediate or final rupee value strictly to 2 decimal places.
 */
export function roundCurrency(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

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

/**
 * Pure calculation of Vendor Financial Metrics according to the Master Architecture Directive:
 * 1. Loans are Liabilities, NEVER Income:
 *    - LOAN_DISBURSAL is tracked strictly in `disbursedLoanCapital` (Reserved Loan Capital), never added to Business Income.
 *    - Net Business Cash Flow = Earned Business Income - Business Operating Expenses
 *    - Available Cash in Business = Initial Working Capital + Net Business Cash Flow - Household Draws
 * 2. Active Debt & Schedules apply ONLY to loans in `LoanStatus.DISBURSED`.
 * 3. DSCR = Net Business Cash Flow / Total Debt Service (Principal + Interest)
 * 4. Repayment Burden = (Monthly Debt Repayments / Monthly Available Cash) * 100 with Division-by-Zero / Negative Guard.
 * 5. Repayment Gap = max(0, Upcoming Repayment - max(0, Available Cash)) (clamped >= 0).
 * 6. Incomplete Data Guard: 0 operational transactions returns RiskAlertLevel.INSUFFICIENT_DATA.
 */
export function calculateVendorFinancials(
  transactions: LedgerTransaction[],
  loans: LoanFacility[],
  initialWorkingCapital: number = 0,
  referenceDateStr: string = '2026-11-11'
): VendorFinancialSummary {
  let totalBusinessIncome = 0;
  let totalBusinessExpenses = 0;
  let totalHouseholdDraws = 0;
  let totalLoanRepaymentsPaid = 0;
  let upiVolume = 0;
  let cashVolume = 0;
  let cashOutflows = 0;
  let upiOutflows = 0;
  let operationalTxCount = 0;
  let anomalyNotesCount = 0;
  let txDisbursedCapital = 0;

  for (const tx of transactions) {
    const amt = roundCurrency(tx.amount);
    if (tx.anomalyNote && tx.anomalyNote.trim().length > 0) {
      anomalyNotesCount += 1;
    }

    // Strict Liability vs Income Firewall:
    // LOAN_DISBURSAL is never counted as operational business income!
    if (tx.type === TransactionType.LOAN_DISBURSAL || tx.category === 'Loan Disbursal Reserve') {
      txDisbursedCapital = roundCurrency(txDisbursedCapital + amt);
      continue;
    }

    // LOAN_REPAYMENT is tracked separately as debt service outflow, not operating expense
    if (tx.type === TransactionType.LOAN_REPAYMENT || tx.category === 'Loan Installment') {
      totalLoanRepaymentsPaid = roundCurrency(totalLoanRepaymentsPaid + amt);
      continue;
    }

    if (tx.type === TransactionType.INCOME) {
      operationalTxCount += 1;
      totalBusinessIncome = roundCurrency(totalBusinessIncome + amt);
      if (tx.paymentMode === 'CASH') cashVolume = roundCurrency(cashVolume + amt);
      else upiVolume = roundCurrency(upiVolume + amt);
    } else if (tx.type === TransactionType.HOUSEHOLD_DRAW || tx.isHouseholdDraw) {
      operationalTxCount += 1;
      totalHouseholdDraws = roundCurrency(totalHouseholdDraws + amt);
      if (tx.paymentMode === 'CASH') cashOutflows = roundCurrency(cashOutflows + amt);
      else upiOutflows = roundCurrency(upiOutflows + amt);
    } else if (tx.type === TransactionType.BUSINESS_EXPENSE) {
      operationalTxCount += 1;
      totalBusinessExpenses = roundCurrency(totalBusinessExpenses + amt);
      if (tx.paymentMode === 'CASH') cashOutflows = roundCurrency(cashOutflows + amt);
      else upiOutflows = roundCurrency(upiOutflows + amt);
    }
  }

  const cleanInitialCapital = roundCurrency(initialWorkingCapital);
  // Core Formula 1: Net Business Cash Flow = Business Income - Business Operating Expenses
  const netBusinessCashFlow = roundCurrency(totalBusinessIncome - totalBusinessExpenses);
  const physicalCashBalance = roundCurrency(cleanInitialCapital + cashVolume - cashOutflows);
  const upiBankBalance = roundCurrency(upiVolume - upiOutflows);
  // Core Formula 2: Available Cash in Business = Net Business Cash Flow - Household Draws (+ initial float)
  const availableCash = roundCurrency(
    cleanInitialCapital + netBusinessCashFlow - totalHouseholdDraws
  );

  // Evaluate ONLY DISBURSED loans for active debt obligations and schedules (State Machine Guard 1.D)
  const activeDisbursedLoans = loans.filter((l) => l.status === LoanStatus.DISBURSED);

  let disbursedLoanCapitalFromLoans = 0;
  let totalSanctionedPrincipal = 0;
  let totalOutstandingPrincipal = 0;

  const refTime = new Date(referenceDateStr + 'T00:00:00Z').getTime();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  let upcoming7DayDues = 0;
  let upcoming30DayDues = 0;
  let hasOverdue = false;

  for (const loan of activeDisbursedLoans) {
    totalSanctionedPrincipal = roundCurrency(totalSanctionedPrincipal + loan.sanctionedAmount);
    // Zero-floor guard on outstanding_principal
    const safeRemainingPrincipal = Math.max(0, roundCurrency(loan.remainingPrincipal));
    totalOutstandingPrincipal = roundCurrency(totalOutstandingPrincipal + safeRemainingPrincipal);
    disbursedLoanCapitalFromLoans = roundCurrency(
      disbursedLoanCapitalFromLoans + (loan.disbursedAmount || loan.sanctionedAmount)
    );

    for (const inst of loan.schedule) {
      // Only UPCOMING, OVERDUE, or PARTIAL are still open on the schedule
      if (
        inst.status === RepaymentStatus.UPCOMING ||
        inst.status === RepaymentStatus.OVERDUE ||
        inst.status === RepaymentStatus.PARTIAL
      ) {
        const unpaid = Math.max(0, roundCurrency(inst.totalAmount - inst.paidAmount));
        const dueTime = new Date(inst.dueDate + 'T00:00:00Z').getTime();
        const diff = dueTime - refTime;

        if (inst.status === RepaymentStatus.OVERDUE || diff < 0) {
          hasOverdue = true;
          upcoming7DayDues = roundCurrency(upcoming7DayDues + unpaid);
          upcoming30DayDues = roundCurrency(upcoming30DayDues + unpaid);
        } else if (diff <= sevenDaysMs) {
          upcoming7DayDues = roundCurrency(upcoming7DayDues + unpaid);
          upcoming30DayDues = roundCurrency(upcoming30DayDues + unpaid);
        } else if (diff <= thirtyDaysMs) {
          upcoming30DayDues = roundCurrency(upcoming30DayDues + unpaid);
        }
      }
    }
  }

  const disbursedLoanCapital = Math.max(disbursedLoanCapitalFromLoans, txDisbursedCapital);
  const targetShortTermDue = upcoming7DayDues > 0 ? upcoming7DayDues : upcoming30DayDues;
  const totalScheduledDebtService = upcoming30DayDues > 0 ? upcoming30DayDues : targetShortTermDue;

  // 1.E.2 Repayment Gap Sign Guard: max(0, Upcoming Repayment - Cash Reserved / Available)
  // Clamps surpluses to ₹0 shortfall rather than displaying negative gaps.
  const positiveReservedCash = Math.max(0, availableCash);
  const repaymentGap =
    targetShortTermDue > 0
      ? Math.max(0, roundCurrency(targetShortTermDue - positiveReservedCash))
      : 0;

  const installmentReadinessPct =
    targetShortTermDue === 0
      ? availableCash < 0
        ? 0
        : 100
      : Math.max(0, Math.min(100, Math.round((positiveReservedCash / targetShortTermDue) * 100)));

  // 1.E.1 DSCR = Net Business Cash Flow / Total Debt Service (Principal + Interest)
  let dscr: number | null = null;
  let dscrLabel = 'No Active Debt';
  if (totalScheduledDebtService > 0) {
    if (netBusinessCashFlow <= 0) {
      dscr = 0;
      dscrLabel = '0.00x (Insufficient Cash Flow)';
    } else {
      dscr = roundCurrency(netBusinessCashFlow / totalScheduledDebtService);
      dscrLabel = `${dscr.toFixed(2)}x`;
    }
  } else if (operationalTxCount > 0) {
    dscrLabel = 'Debt-Free';
  } else {
    dscrLabel = 'Insufficient Data';
  }

  // 1.E.1 Repayment Burden Ratio = (Monthly Debt Repayments / Monthly Available Cash) * 100
  // Division-by-Zero / Negative Guard: If Monthly Available Cash <= 0, never return NaN, Infinity, or negative %
  let debtBurdenRatioPct = 0;
  let repaymentBurdenLabel = '0%';
  if (availableCash <= 0 && (totalScheduledDebtService > 0 || netBusinessCashFlow < 0)) {
    debtBurdenRatioPct = 100;
    repaymentBurdenLabel = 'CRITICAL_DEFICIT (Insufficient Cash Flow)';
  } else if (totalScheduledDebtService > 0 && availableCash > 0) {
    debtBurdenRatioPct = Math.min(
      100,
      Math.round((totalScheduledDebtService / availableCash) * 100)
    );
    repaymentBurdenLabel = `${debtBurdenRatioPct}%`;
  }

  // 1.E.3 Incomplete Data Guard: If a vendor has zero logged operational transactions
  const hasSufficientData = operationalTxCount > 0;
  let riskAlertLevel = RiskAlertLevel.HEALTHY;
  let riskStatusText = 'Healthy Cash Coverage';

  if (!hasSufficientData) {
    riskAlertLevel = RiskAlertLevel.INSUFFICIENT_DATA;
    riskStatusText = 'Insufficient transaction data to assess risk';
  } else if (availableCash <= 0 && (totalScheduledDebtService > 0 || netBusinessCashFlow < 0)) {
    riskAlertLevel = RiskAlertLevel.CRITICAL_DEFICIT;
    riskStatusText = 'CRITICAL_DEFICIT (Insufficient Cash Flow)';
  } else if (
    hasOverdue ||
    repaymentGap > 0 ||
    debtBurdenRatioPct >= 55 ||
    (dscr !== null && dscr < 1.0)
  ) {
    riskAlertLevel = RiskAlertLevel.CRITICAL_SHORTFALL;
    riskStatusText =
      repaymentGap > 0
        ? `Projected Shortfall of ${formatINR(repaymentGap)}`
        : 'High Debt Burden / Low DSCR';
  } else if (
    debtBurdenRatioPct >= 35 ||
    installmentReadinessPct < 100 ||
    (dscr !== null && dscr < 1.25)
  ) {
    riskAlertLevel = RiskAlertLevel.MODERATE_WATCH;
    riskStatusText = 'Moderate Watch — Tight Debt Coverage';
  }

  const totalIncomeVolume = roundCurrency(upiVolume + cashVolume);
  const upiSharePct = totalIncomeVolume > 0 ? Math.round((upiVolume / totalIncomeVolume) * 100) : 0;
  const cashSharePct = totalIncomeVolume > 0 ? 100 - upiSharePct : 0;

  return {
    totalBusinessIncome,
    totalBusinessExpenses,
    netBusinessCashFlow,
    totalHouseholdDraws,
    totalLoanRepaymentsPaid,
    availableCash,
    physicalCashBalance,
    upiBankBalance,
    cashIncome: cashVolume,
    upiIncome: upiVolume,
    cashOutflows,
    upiOutflows,
    initialCapital: cleanInitialCapital,
    disbursedLoanCapital,
    reservedLoanFunds: disbursedLoanCapital,
    totalSanctionedPrincipal,
    totalOutstandingPrincipal,
    totalOutstandingDebt: totalOutstandingPrincipal,
    upcoming7DayDues: targetShortTermDue,
    upcoming30DayDues,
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

/**
 * 2.C True Cost of Credit & Smart Disclosure Box Calculator
 * Deducts upfront origination/processing fee from Net Disbursed Cash while keeping
 * Sanctioned Principal as the amortization base.
 */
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

  const sanctionedPrincipal = Math.max(0, roundCurrency(params.principalAmount));
  const tenure = Math.max(1, Math.round(params.tenureMonths));
  const feePct = params.processingFeePct ?? 2; // Default 2% upfront processing fee
  const processingFeeAmount = roundCurrency(sanctionedPrincipal * (feePct / 100));
  const netDisbursedCash = Math.max(0, roundCurrency(sanctionedPrincipal - processingFeeAmount));

  const totalInterestPayable = roundCurrency(
    sanctionedPrincipal * (params.annualInterestRate / 100) * (tenure / 12)
  );
  const totalPaybackAmount = roundCurrency(sanctionedPrincipal + totalInterestPayable);
  const totalCostOfCapital = roundCurrency(totalInterestPayable + processingFeeAmount);
  const monthlyInstallmentEstimate = roundCurrency(totalPaybackAmount / tenure);

  const effectiveAprPct =
    netDisbursedCash > 0
      ? roundCurrency(((totalCostOfCapital / netDisbursedCash) * (12 / tenure)) * 100)
      : 0;

  return {
    sanctionedPrincipal,
    processingFeePct: feePct,
    processingFeeAmount,
    netDisbursedCash,
    interestRateAnnual: params.annualInterestRate,
    effectiveAprPct,
    totalInterestPayable,
    totalPaybackAmount,
    totalCostOfCapital,
    monthlyInstallmentEstimate,
    monthlyInstallment: monthlyInstallmentEstimate,
    prepaymentPenaltyText:
      '₹0 (Zero Prepayment / Foreclosure Penalty under Borrowers’ Bill of Rights)',
  };
}

/**
 * 1.D Strict Loan Lifecycle State Machine Guard
 * Enforces valid transitions: DRAFT -> SUBMITTED -> UNDER_REVIEW -> APPROVED -> SANCTIONED -> DISBURSED -> CLOSED (or REJECTED)
 */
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

/**
 * 2.A The 5 C's of Credit Underwriting Scorecard
 */
export interface FiveCsScorecardItem {
  dimension: 'Capacity' | 'Character' | 'Capital' | 'Collateral' | 'Conditions';
  score: number; // 0 - 100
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

  // 1. Capacity (DSCR & Repayment Burden)
  const dscrVal = financials.dscr ?? (financials.netBusinessCashFlow > 0 ? 2.0 : 0);
  const capacityScore =
    financials.availableCash <= 0
      ? 15
      : dscrVal >= 1.5 && financials.debtBurdenRatioPct <= 35
        ? 92
        : dscrVal >= 1.15 && financials.debtBurdenRatioPct <= 50
          ? 72
          : 38;

  // 2. Character (Ledger consistency, repayment history, anomaly transparency)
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

  // 3. Capital ("Skin in the Game" — retained business cash & household draw discipline)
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

  // 4. Collateral (Secured Equipment vs Group Guarantee vs Unsecured)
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

  // 5. Conditions (Operating tenure & itemized productive use of funds)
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

/**
 * 2.D Actionable Denial Recovery ("Turn a 'No' into a 'Yes'")
 */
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

/**
 * Interactive Repayment Readiness Calculator formula for Landing Page & Loan Simulator
 */
export function calculateRepaymentReadiness(params: {
  dailySales: number;
  dailyStockCost: number;
  monthlyHouseholdNeed: number;
  proposedMonthlyInstallment: number;
  operatingDaysPerMonth?: number;
}) {
  const days = params.operatingDaysPerMonth ?? 26;
  const monthlyGrossSales = roundCurrency(params.dailySales * days);
  const monthlyBusinessExpenses = roundCurrency(params.dailyStockCost * days);
  const netBusinessCashFlow = roundCurrency(monthlyGrossSales - monthlyBusinessExpenses);
  const availableMonthlyCash = roundCurrency(netBusinessCashFlow - params.monthlyHouseholdNeed);

  const dscr =
    params.proposedMonthlyInstallment > 0
      ? netBusinessCashFlow <= 0
        ? 0
        : roundCurrency(netBusinessCashFlow / params.proposedMonthlyInstallment)
      : 9.99;

  const debtBurdenRatio =
    availableMonthlyCash <= 0
      ? 100
      : Math.min(100, Math.round((params.proposedMonthlyInstallment / availableMonthlyCash) * 100));

  const readinessCoverPct =
    params.proposedMonthlyInstallment <= 0
      ? availableMonthlyCash < 0
        ? 0
        : 100
      : Math.max(
          0,
          Math.min(
            100,
            Math.round((Math.max(0, availableMonthlyCash) / params.proposedMonthlyInstallment) * 100)
          )
        );

  const projectedSurplusOrGap = roundCurrency(
    availableMonthlyCash - params.proposedMonthlyInstallment
  );
  const repaymentGap = Math.max(
    0,
    roundCurrency(params.proposedMonthlyInstallment - Math.max(0, availableMonthlyCash))
  );

  let riskLevel: RiskAlertLevel = RiskAlertLevel.CRITICAL_SHORTFALL;
  if (availableMonthlyCash <= 0) {
    riskLevel = RiskAlertLevel.CRITICAL_DEFICIT;
  } else if (projectedSurplusOrGap >= 0 && debtBurdenRatio <= 35 && dscr >= 1.25) {
    riskLevel = RiskAlertLevel.HEALTHY;
  } else if (projectedSurplusOrGap >= 0 && debtBurdenRatio <= 55) {
    riskLevel = RiskAlertLevel.MODERATE_WATCH;
  }

  return {
    monthlyGrossSales,
    monthlyBusinessExpenses,
    netBusinessCashFlow,
    availableMonthlyCash,
    dscr,
    debtBurdenRatio,
    readinessCoverPct,
    projectedSurplusOrGap,
    repaymentGap,
    riskLevel,
  };
}

/**
 * Generates an amortized repayment schedule when a loan is disbursed.
 * Uses paise-accurate rounding so the sum of installment principals equals exact sanctioned principal.
 */
export function generateRepaymentSchedule(
  loanId: string,
  principal: number,
  annualInterestRate: number,
  tenureMonths: number,
  startDateStr: string = '2026-11-18'
): RepaymentInstallment[] {
  const schedule: RepaymentInstallment[] = [];
  const cleanPrincipal = roundCurrency(principal);
  const totalInterest = roundCurrency(
    cleanPrincipal * (annualInterestRate / 100) * (tenureMonths / 12)
  );
  const monthlyPrincipal = Math.round(cleanPrincipal / tenureMonths);
  const monthlyInterest = Math.round(totalInterest / tenureMonths);
  const start = new Date(startDateStr + 'T00:00:00Z');

  for (let i = 1; i <= tenureMonths; i++) {
    const due = new Date(start.getTime());
    due.setUTCMonth(due.getUTCMonth() + (i - 1));
    const dueDate = due.toISOString().slice(0, 10);
    const isLast = i === tenureMonths;
    const pAmt = isLast
      ? roundCurrency(cleanPrincipal - monthlyPrincipal * (tenureMonths - 1))
      : monthlyPrincipal;
    const iAmt = isLast
      ? roundCurrency(totalInterest - monthlyInterest * (tenureMonths - 1))
      : monthlyInterest;

    schedule.push({
      id: `${loanId}-inst-${i}`,
      loanId,
      installmentNumber: i,
      dueDate,
      principalAmount: pAmt,
      interestAmount: iAmt,
      totalAmount: roundCurrency(pAmt + iAmt),
      paidAmount: 0,
      status: RepaymentStatus.UPCOMING,
    });
  }

  return schedule;
}

export function formatINR(amount: number): string {
  const clean = roundCurrency(amount);
  const isNegative = clean < 0;
  const absVal = Math.abs(clean);
  const hasDecimals = Math.round(absVal * 100) % 100 !== 0;
  const formatted = absVal.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `${isNegative ? '-₹' : '₹'}${formatted}`;
}

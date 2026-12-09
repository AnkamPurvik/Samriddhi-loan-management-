import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateFiveCsScorecard,
  calculateLoanDisclosure,
  calculateRepaymentReadiness,
  calculateVendorFinancials,
  canTransitionLoanStatus,
  formatINR,
  generateDenialRecoveryPlan,
  generateRepaymentSchedule,
  roundCurrency,
} from './calculations';
import {
  LedgerTransaction,
  LoanFacility,
  LoanStatus,
  PaymentMode,
  RepaymentStatus,
  RiskAlertLevel,
  TransactionType,
} from '../types/domain';

test('Section 5 End-to-End Verification Trace: ₹10,000 loan disbursed + ₹2,000 daily sales + ₹500 business expense + ₹200 household draw + ₹2,000 installment payment', () => {
  // 1. Disbursing a ₹10,000 loan (with 2% upfront fee = ₹200 fee, ₹9,800 net cash disbursed)
  const disclosure = calculateLoanDisclosure(10000, 18, 5, 2.0);
  assert.equal(disclosure.sanctionedPrincipal, 10000);
  assert.equal(disclosure.processingFeeAmount, 200);
  assert.equal(disclosure.netDisbursedCash, 9800);

  const schedule = generateRepaymentSchedule('LOAN-TRACE-10K', 10000, 18, 5, '2026-11-15');
  assert.equal(schedule.length, 5);
  assert.equal(
    schedule.reduce((acc, s) => acc + s.principalAmount, 0),
    10000
  );

  // Override first installment to exact ₹2,000 (₹1,850 principal + ₹150 interest) to match the exact Section 5 trace
  schedule[0] = {
    ...schedule[0],
    principalAmount: 1850,
    interestAmount: 150,
    totalAmount: 2000,
    paidAmount: 0,
    status: RepaymentStatus.UPCOMING,
  };

  const traceLoan: LoanFacility = {
    id: 'LOAN-TRACE-10K',
    vendorId: 'v-trace',
    vendorName: 'Trace Vendor',
    businessName: 'Trace Shop',
    businessCategory: 'Kirana & Provision',
    lenderName: 'Janakalyan Mahila Sahakari Bank',
    loanPurpose: 'Inventory Expansion',
    sanctionedAmount: 10000,
    processingFeePct: 2.0,
    processingFeeAmount: 200,
    disbursedAmount: 9800,
    remainingPrincipal: 10000,
    interestRateAnnual: 18,
    tenureMonths: 5,
    status: LoanStatus.DISBURSED,
    appliedDate: '2026-11-10',
    disbursedDate: '2026-11-11',
    schedule,
    documentsVerified: {
      kycVerified: true,
      shopLicenseVerified: true,
      cashFlowConsented: true,
    },
  };

  // Transactions:
  // - ₹9,800 net loan disbursal (LOAN_DISBURSAL liability — MUST NOT be added to Business Income!)
  // - ₹2,000 daily sales (INCOME)
  // - ₹500 business expense (BUSINESS_EXPENSE)
  // - ₹200 household draw (HOUSEHOLD_DRAW)
  const traceTransactions: LedgerTransaction[] = [
    {
      id: 'tx-disb',
      vendorId: 'v-trace',
      date: '2026-11-11',
      timestamp: '2026-11-11T09:00:00Z',
      description: 'Loan Disbursal Reserve',
      amount: 9800,
      type: TransactionType.LOAN_DISBURSAL,
      category: 'Loan Disbursal Reserve',
      paymentMode: PaymentMode.BANK_TRANSFER,
      isHouseholdDraw: false,
      referenceId: 'LOAN-TRACE-10K',
    },
    {
      id: 'tx-sale',
      vendorId: 'v-trace',
      date: '2026-11-11',
      timestamp: '2026-11-11T12:00:00Z',
      description: 'Daily Counter Sales',
      amount: 2000,
      type: TransactionType.INCOME,
      category: 'Daily Sales',
      paymentMode: PaymentMode.UPI,
      isHouseholdDraw: false,
    },
    {
      id: 'tx-exp',
      vendorId: 'v-trace',
      date: '2026-11-11',
      timestamp: '2026-11-11T14:00:00Z',
      description: 'Shop Stock Purchase',
      amount: 500,
      type: TransactionType.BUSINESS_EXPENSE,
      category: 'Stock/Raw Materials',
      paymentMode: PaymentMode.CASH,
      isHouseholdDraw: false,
    },
    {
      id: 'tx-draw',
      vendorId: 'v-trace',
      date: '2026-11-11',
      timestamp: '2026-11-11T18:00:00Z',
      description: 'Home Groceries',
      amount: 200,
      type: TransactionType.HOUSEHOLD_DRAW,
      category: 'Home Food / Groceries',
      paymentMode: PaymentMode.CASH,
      isHouseholdDraw: true,
    },
  ];

  const prePaymentFin = calculateVendorFinancials(
    traceTransactions,
    [traceLoan],
    0,
    '2026-11-11'
  );

  // Verify Loan Disbursal is NEVER added to Business Income or Net Business Profit
  assert.equal(prePaymentFin.totalBusinessIncome, 2000);
  assert.equal(prePaymentFin.totalBusinessExpenses, 500);
  assert.equal(prePaymentFin.netBusinessCashFlow, 1500); // 2000 - 500 = 1500
  assert.equal(prePaymentFin.totalHouseholdDraws, 200);
  assert.equal(prePaymentFin.availableCash, 1300); // 1500 - 200 = 1300
  assert.equal(prePaymentFin.disbursedLoanCapital, 9800);
  assert.equal(prePaymentFin.upcoming7DayDues, 2000);
  assert.equal(prePaymentFin.repaymentGap, 700); // max(0, 2000 - 1300) = 700

  // Step 1 of Installment Payment: Vendor submits ₹2,000 installment -> AWAITING_CONFIRMATION
  // Principal remains ₹10,000 until lender confirms reconciliation!
  traceLoan.schedule[0].status = RepaymentStatus.AWAITING_CONFIRMATION;
  traceLoan.schedule[0].submittedAmount = 2000;
  traceTransactions.push({
    id: 'tx-rep-1',
    vendorId: 'v-trace',
    date: '2026-11-11',
    timestamp: '2026-11-11T19:00:00Z',
    description: 'Installment #1 Submitted',
    amount: 2000,
    type: TransactionType.LOAN_REPAYMENT,
    category: 'Loan Installment',
    paymentMode: PaymentMode.UPI,
    isHouseholdDraw: false,
    referenceId: 'LOAN-TRACE-10K',
  });

  const awaitingFin = calculateVendorFinancials(traceTransactions, [traceLoan], 0, '2026-11-11');
  assert.equal(awaitingFin.totalBusinessIncome, 2000); // Still 2000
  assert.equal(awaitingFin.netBusinessCashFlow, 1500); // Operating profit untouched by principal repayment!
  assert.equal(awaitingFin.totalOutstandingDebt, 10000); // Unchanged while AWAITING_CONFIRMATION

  // Step 2 of Installment Payment: Lender confirms PAID -> remainingPrincipal reduces by ₹1,850 to ₹8,150
  traceLoan.schedule[0].status = RepaymentStatus.PAID;
  traceLoan.schedule[0].paidAmount = 2000;
  traceLoan.remainingPrincipal = Math.max(
    0,
    roundCurrency(traceLoan.remainingPrincipal - traceLoan.schedule[0].principalAmount)
  );

  const reconciledFin = calculateVendorFinancials(
    traceTransactions,
    [traceLoan],
    0,
    '2026-11-11'
  );
  assert.equal(traceLoan.sanctionedAmount, 10000); // Immutable sanctioned principal
  assert.equal(reconciledFin.totalOutstandingDebt, 8150); // Reduced only on PAID confirmation
  assert.equal(reconciledFin.repaymentGap, 0); // Installment #1 is now PAID
});

test('Edge Cases: Incomplete Data Guard, Division-by-Zero / Negative Cash Flow Guard, Clamped Gap, and State Machine', () => {
  // 1. Incomplete Data Guard (0 operational transactions)
  const emptyFin = calculateVendorFinancials([], [], 0, '2026-11-11');
  assert.equal(emptyFin.hasSufficientData, false);
  assert.equal(emptyFin.riskAlertLevel, RiskAlertLevel.INSUFFICIENT_DATA);
  assert.equal(emptyFin.riskStatusLabel, 'Insufficient transaction data to assess risk');

  // 2. Negative Available Cash Guard (CRITICAL_DEFICIT — no NaN, Infinity, or negative burden %)
  const deficitFin = calculateVendorFinancials(
    [
      {
        id: 'tx-neg',
        vendorId: 'v-1',
        date: '2026-11-11',
        timestamp: '2026-11-11T10:00:00Z',
        description: 'Stock purchase exceeding sales',
        amount: 3000,
        type: TransactionType.BUSINESS_EXPENSE,
        category: 'Stock/Raw Materials',
        paymentMode: PaymentMode.CASH,
        isHouseholdDraw: false,
      },
    ],
    [],
    500,
    '2026-11-11'
  );
  assert.equal(deficitFin.availableCash, -2500);
  assert.equal(deficitFin.riskAlertLevel, RiskAlertLevel.CRITICAL_DEFICIT);
  assert.equal(deficitFin.repaymentBurdenLabel, 'CRITICAL_DEFICIT (Insufficient Cash Flow)');
  assert.equal(deficitFin.repaymentGap, 0); // No upcoming dues -> gap is 0, never fake positive gap

  // 3. Loan Lifecycle State Machine Guards
  assert.equal(canTransitionLoanStatus(LoanStatus.SUBMITTED, LoanStatus.UNDER_REVIEW), true);
  assert.equal(canTransitionLoanStatus(LoanStatus.SUBMITTED, LoanStatus.CLOSED), false);
  assert.equal(canTransitionLoanStatus(LoanStatus.CLOSED, LoanStatus.DISBURSED), false);

  // 4. 5 C's Scorecard & Actionable Denial Recovery Plan
  const scorecard = calculateFiveCsScorecard(deficitFin, [], 3, 500);
  assert.ok(scorecard.overallScore >= 0 && scorecard.overallScore <= 100);
  const recovery = generateDenialRecoveryPlan('INSUFFICIENT_DSCR');
  assert.equal(recovery.steps.length, 3);
  assert.equal(formatINR(10000), '₹10,000');
});

test('calculateRepaymentReadiness evaluates healthy vs critical deficit scenarios', () => {
  const healthy = calculateRepaymentReadiness({
    dailySales: 1800,
    dailyStockCost: 900,
    monthlyHouseholdNeed: 8000,
    proposedMonthlyInstallment: 4000,
    operatingDaysPerMonth: 26,
  });

  assert.equal(healthy.netBusinessCashFlow, 23400);
  assert.equal(healthy.availableMonthlyCash, 15400);
  assert.equal(healthy.repaymentGap, 0); // Clamped >= 0
  assert.equal(healthy.riskLevel, RiskAlertLevel.HEALTHY);
});

test('Phase 4 Edge Cases: 0% 1-month disclosure, negative working capital, overdue rollover & partial schedule', () => {
  const zeroSingle = calculateLoanDisclosure(10000, 0, 1, 0);
  assert.equal(zeroSingle.totalInterestPayable, 0);
  assert.equal(zeroSingle.monthlyInstallment, 10000);
  assert.equal(zeroSingle.effectiveAprPct, 0);

  const sched = generateRepaymentSchedule('LN-SHORT', 5000, 0, 1, '2026-12-01');
  assert.equal(sched.length, 1);
  assert.equal(sched[0].principalAmount, 5000);
  assert.equal(sched[0].totalAmount, 5000);

  // Negative working capital with partial overdue schedule
  const negCapLoan: LoanFacility = {
    id: 'LN-OVR',
    vendorId: 'v-neg',
    vendorName: 'Test',
    businessName: 'Shop',
    businessCategory: 'Kirana',
    lenderName: 'MFI',
    loanPurpose: 'Stock',
    sanctionedAmount: 5000,
    disbursedAmount: 5000,
    remainingPrincipal: 4000,
    interestRateAnnual: 12,
    tenureMonths: 2,
    status: LoanStatus.DISBURSED,
    appliedDate: '2026-10-01',
    schedule: [
      {
        id: 'i-ovr',
        loanId: 'LN-OVR',
        installmentNumber: 1,
        dueDate: '2026-11-05',
        principalAmount: 2500,
        interestAmount: 100,
        totalAmount: 2600,
        paidAmount: 1000,
        status: RepaymentStatus.PARTIAL,
      },
    ],
    documentsVerified: { kycVerified: true, shopLicenseVerified: true, cashFlowConsented: true },
  };

  const negFin = calculateVendorFinancials(
    [
      {
        id: 'tx-sale-1',
        vendorId: 'v-neg',
        date: '2026-11-10',
        timestamp: '2026-11-10T10:00:00Z',
        description: 'Counter sales',
        amount: 300.55,
        type: TransactionType.INCOME,
        category: 'Daily Sales',
        paymentMode: PaymentMode.CASH,
        isHouseholdDraw: false,
      },
    ],
    [negCapLoan],
    -1500.25,
    '2026-11-11'
  );
  assert.equal(negFin.availableCash, -1199.7); // -1500.25 + 300.55 exact paise math
  assert.equal(negFin.upcoming7DayDues, 1600); // Overdue partial remaining 2600 - 1000 = 1600
  assert.equal(negFin.riskAlertLevel, RiskAlertLevel.CRITICAL_DEFICIT);
});

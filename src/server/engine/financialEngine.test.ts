import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeThreeScenarioForecast,
  evaluatePaymentMatch,
  generateAmortizationSchedulePaise,
  rupeesToPaise,
} from './financialEngine';

test('3-Scenario Financial Engine reproduces System.pdf worked example exactly', () => {
  // Worked example from System.pdf Page 8:
  // Two instalments total ₹8,000.
  // Expected case: ₹10,000 available for debt (₹2,000 headroom above ₹3,000 buffer).
  // Conservative case (after downside receipt drop): ₹1,000 available -> ₹7,000 repayment gap.
  const result = computeThreeScenarioForecast({
    asOfDate: '2026-11-27',
    windowStart: '2026-11-27',
    windowEnd: '2026-12-27',
    openingLiquidCashPaise: rupeesToPaise(4000),
    reserveFloorPaise: rupeesToPaise(3000),
    planLines: [
      {
        lineDate: '2026-12-05',
        lineType: 'EXPECTED_RECEIPT',
        label: 'Retail & Bulk Tailoring Sales',
        estimateAmountPaise: rupeesToPaise(36000),
        confidenceLabel: 'HISTORICAL_BENCHMARK',
      },
      {
        lineDate: '2026-12-08',
        lineType: 'ESSENTIAL_OUTFLOW',
        label: 'Fabric Stock & Rent',
        estimateAmountPaise: rupeesToPaise(20000),
        confidenceLabel: 'ESTIMATE',
      },
      {
        lineDate: '2026-12-12',
        lineType: 'COMMITTED_OUTFLOW',
        label: 'Supplier Payable',
        estimateAmountPaise: rupeesToPaise(4000),
        confidenceLabel: 'CONFIRMED_EVENT',
      },
      {
        lineDate: '2026-12-15',
        lineType: 'PLANNED_HOUSEHOLD',
        label: 'Household Groceries & School',
        estimateAmountPaise: rupeesToPaise(3000),
        confidenceLabel: 'ESTIMATE',
      },
    ],
    contractualRepaymentsDuePaise: rupeesToPaise(8000),
    nextDueDate: '2026-12-10',
    recordedDatesInLast30Days: ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24'],
    windowDaysForConfidence: 14,
    transactionsProvenanceCounts: { MANUAL: 6, DAILY_CLOSE: 4 },
    conservativeHaircutPct: 25, // 25% of 36,000 = 9,000 drop -> 10,000 - 9,000 = 1,000 available!
    optimisticLiftPct: 15,
  });

  // Expected: 4000 + 36000 - 20000 - 4000 - 3000 - 3000 = 10,000
  assert.equal(result.scenarios.EXPECTED.forecastCashForDebtPaise, rupeesToPaise(10000));
  assert.equal(result.scenarios.EXPECTED.repaymentGapPaise, 0);
  assert.equal(result.scenarios.EXPECTED.headroomAboveReservePaise, rupeesToPaise(2000));

  // Conservative: 4000 + 27000 - 20000 - 4000 - 3000 - 3000 = 1,000 -> Gap = 8,000 - 1,000 = 7,000
  assert.equal(result.scenarios.CONSERVATIVE.forecastCashForDebtPaise, rupeesToPaise(1000));
  assert.equal(result.scenarios.CONSERVATIVE.repaymentGapPaise, rupeesToPaise(7000));

  // Readiness should be ATTENTION because Expected covers dues while Conservative shows ₹7,000 gap
  assert.equal(result.readinessLevel, 'ATTENTION');
  assert.ok(result.reasonCodes.includes('CONSERVATIVE_REPAYMENT_GAP'));
  assert.equal(result.dataConfidence.missingDatesCount, 9); // 14 - 5 = 9 missing days (unknown, not zero)
});

test('Payment Reconciliation Match Engine enforces exact, partial, unmatched, and idempotent callbacks', () => {
  const openSchedules = [
    {
      id: 'sched-1',
      installmentNumber: 1,
      dueDate: '2026-12-05',
      feesRemainingPaise: rupeesToPaise(100),
      interestRemainingPaise: rupeesToPaise(300),
      principalRemainingPaise: rupeesToPaise(1600),
    },
    {
      id: 'sched-2',
      installmentNumber: 2,
      dueDate: '2027-01-05',
      feesRemainingPaise: 0,
      interestRemainingPaise: rupeesToPaise(250),
      principalRemainingPaise: rupeesToPaise(1750),
    },
  ];

  // 1. Exact Match
  const exact = evaluatePaymentMatch({
    existingCallbackIds: [],
    providerCallbackId: 'CB-001',
    reportedReference: 'UTR-9988',
    providerReference: 'UTR-9988',
    reportedAmountPaise: rupeesToPaise(2000),
    confirmedAmountPaise: rupeesToPaise(2000),
    openSchedules,
  });
  assert.equal(exact.outcome, 'CONFIRMED');
  assert.equal(exact.allocations.length, 1);
  assert.equal(exact.totalAllocatedFeesPaise, rupeesToPaise(100));
  assert.equal(exact.totalAllocatedInterestPaise, rupeesToPaise(300));
  assert.equal(exact.totalAllocatedPrincipalPaise, rupeesToPaise(1600));

  // 2. Partial Match (allocates Fees -> Interest -> Principal)
  const partial = evaluatePaymentMatch({
    existingCallbackIds: [],
    providerCallbackId: 'CB-002',
    reportedReference: 'UTR-9988',
    providerReference: 'UTR-9988',
    reportedAmountPaise: rupeesToPaise(2000),
    confirmedAmountPaise: rupeesToPaise(1000),
    openSchedules,
  });
  assert.equal(partial.outcome, 'PARTIAL');
  assert.equal(partial.totalAllocatedFeesPaise, rupeesToPaise(100));
  assert.equal(partial.totalAllocatedInterestPaise, rupeesToPaise(300));
  assert.equal(partial.totalAllocatedPrincipalPaise, rupeesToPaise(600));
  assert.equal(partial.allocations[0].resultingScheduleStatus, 'PARTIAL');

  // 3. Reference Mismatch -> NEEDS_REVIEW
  const unmatched = evaluatePaymentMatch({
    existingCallbackIds: [],
    providerCallbackId: 'CB-003',
    reportedReference: 'UTR-9988',
    providerReference: 'UTR-WRONG',
    reportedAmountPaise: rupeesToPaise(2000),
    confirmedAmountPaise: rupeesToPaise(2000),
    openSchedules,
  });
  assert.equal(unmatched.outcome, 'NEEDS_REVIEW');
  assert.equal(unmatched.allocations.length, 0);

  // 4. Duplicate Callback -> DUPLICATE_IGNORED
  const duplicate = evaluatePaymentMatch({
    existingCallbackIds: ['CB-001'],
    providerCallbackId: 'CB-001',
    reportedReference: 'UTR-9988',
    providerReference: 'UTR-9988',
    reportedAmountPaise: rupeesToPaise(2000),
    confirmedAmountPaise: rupeesToPaise(2000),
    openSchedules,
  });
  assert.equal(duplicate.outcome, 'DUPLICATE_IGNORED');
});

test('Amortization generator preserves exact integer paise principal sum', () => {
  const { termsSnapshot, schedule } = generateAmortizationSchedulePaise({
    sanctionedPrincipalPaise: rupeesToPaise(25000),
    annualInterestRatePct: 18,
    tenureMonths: 6,
    processingFeePct: 2,
    startDate: '2026-11-27',
  });

  assert.equal(termsSnapshot.processingFeePaise, rupeesToPaise(500));
  assert.equal(termsSnapshot.disbursedAmountPaise, rupeesToPaise(24500));
  const principalSum = schedule.reduce((sum, s) => sum + s.principalDuePaise, 0);
  assert.equal(principalSum, rupeesToPaise(25000));
});

test('Cash-plan trajectory emits daily dated points and ends at endingLiquidityAfterDebtPaise', () => {
  const out = computeThreeScenarioForecast({
    asOfDate: '2026-12-01',
    windowStart: '2026-12-01',
    windowEnd: '2026-12-05',
    openingLiquidCashPaise: rupeesToPaise(10000),
    reserveFloorPaise: rupeesToPaise(3000),
    planLines: [
      {
        lineDate: '2026-12-02',
        lineType: 'EXPECTED_RECEIPT',
        label: 'Sales batch',
        estimateAmountPaise: rupeesToPaise(4000),
        confidenceLabel: 'ESTIMATE',
      },
      {
        lineDate: '2026-12-03',
        lineType: 'ESSENTIAL_OUTFLOW',
        label: 'Stock',
        estimateAmountPaise: rupeesToPaise(1500),
        confidenceLabel: 'ESTIMATE',
      },
      {
        lineDate: '2026-12-03',
        lineType: 'PLANNED_HOUSEHOLD',
        label: 'Groceries',
        estimateAmountPaise: rupeesToPaise(500),
        confidenceLabel: 'ESTIMATE',
      },
    ],
    contractualRepaymentsDuePaise: rupeesToPaise(2500),
    scheduledRepayments: [{ dueDate: '2026-12-04', amountDuePaise: rupeesToPaise(2500) }],
    recordedDatesInLast30Days: ['2026-11-30'],
    transactionsProvenanceCounts: { MANUAL: 1 },
  });

  const exp = out.scenarios.EXPECTED.trajectory;
  assert.equal(exp.length, 5);
  assert.deepEqual(exp, [
    { date: '2026-12-01', balancePaise: rupeesToPaise(10000) },
    { date: '2026-12-02', balancePaise: rupeesToPaise(14000) },
    { date: '2026-12-03', balancePaise: rupeesToPaise(12000) },
    { date: '2026-12-04', balancePaise: rupeesToPaise(9500) },
    { date: '2026-12-05', balancePaise: rupeesToPaise(9500) },
  ]);

  for (const key of ['EXPECTED', 'CONSERVATIVE', 'OPTIMISTIC'] as const) {
    const sc = out.scenarios[key];
    assert.equal(sc.trajectory.length, 5);
    assert.equal(
      sc.trajectory[sc.trajectory.length - 1].balancePaise,
      sc.endingLiquidityAfterDebtPaise
    );
  }
});

import {
  addMonthsIST,
  daysBetweenIST,
  getTodayIST,
} from '../../shared/financialEngine.ts';

test('Phase 4 Edge Cases: 0% interest, 1-month tenure, overpayment rejection, Jan 31 clamping & IST boundaries', () => {
  // 1. 0% interest & single-month tenure amortization
  const zeroOne = generateAmortizationSchedulePaise({
    sanctionedPrincipalPaise: rupeesToPaise(15000),
    annualInterestRatePct: 0,
    tenureMonths: 1,
    processingFeePct: 0,
    startDate: '2026-01-31',
  });
  assert.equal(zeroOne.schedule.length, 1);
  assert.equal(zeroOne.schedule[0].dueDate, '2026-02-28'); // Jan 31 + 1 month clamps cleanly to Feb 28
  assert.equal(zeroOne.schedule[0].principalDuePaise, rupeesToPaise(15000));
  assert.equal(zeroOne.schedule[0].interestDuePaise, 0);
  assert.equal(zeroOne.termsSnapshot.totalPaybackPaise, rupeesToPaise(15000));

  // 2. Overpayment rejection (> total open due) -> NEEDS_REVIEW with zero allocation
  const overpay = evaluatePaymentMatch({
    existingCallbackIds: [],
    providerCallbackId: 'CB-OVER-1',
    reportedReference: 'UTR-OVER',
    providerReference: 'UTR-OVER',
    reportedAmountPaise: rupeesToPaise(5000),
    confirmedAmountPaise: rupeesToPaise(5000),
    openSchedules: [
      {
        id: 's1',
        installmentNumber: 1,
        dueDate: '2026-12-01',
        feesRemainingPaise: 0,
        interestRemainingPaise: rupeesToPaise(200),
        principalRemainingPaise: rupeesToPaise(1800),
      },
    ],
  });
  assert.equal(overpay.outcome, 'NEEDS_REVIEW');
  assert.equal(overpay.allocations.length, 0);
  assert.match(overpay.reason, /exceeds total open loan balance/i);

  // 3. Explicit Asia/Kolkata IST boundary check (20:00 UTC on Dec 8 is 01:30 IST on Dec 9)
  assert.equal(getTodayIST(new Date('2026-12-08T20:00:00Z')), '2026-12-09');
  assert.equal(daysBetweenIST('2026-12-09', '2026-12-06'), -3); // Overdue by 3 days
  assert.equal(addMonthsIST('2024-01-31', 1), '2024-02-29'); // Leap year Feb 29
});

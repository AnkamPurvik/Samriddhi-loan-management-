import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeKfsPreview,
  buildPortfolioLoanBookCsv,
  rateFiveCCoverage,
} from './lenderAnalytics';

test('computeKfsPreview calculates reducing-balance EMI, processing fee, and net disbursal in integer paise', () => {
  const kfs = computeKfsPreview({
    principalPaise: 2_500_000, // ₹25,000
    annualInterestRatePct: 18,
    tenureMonths: 12,
    processingFeePct: 2,
  });

  assert.equal(kfs.sanctionedPrincipalPaise, 2_500_000);
  assert.equal(kfs.processingFeePaise, 50_000); // ₹500
  assert.equal(kfs.netDisbursedPaise, 2_450_000); // ₹24,500
  assert.ok(kfs.monthlyEmiPaise >= 229_000 && kfs.monthlyEmiPaise <= 230_000);
  assert.ok(kfs.totalInterestPaise > 240_000);
  assert.ok(kfs.effectiveAprPct >= 21.0 && kfs.effectiveAprPct <= 22.5);
});

test('computeKfsPreview handles zero interest cleanly without NaN', () => {
  const kfs = computeKfsPreview({
    principalPaise: 1_200_000,
    annualInterestRatePct: 0,
    tenureMonths: 6,
    processingFeePct: 0,
  });

  assert.equal(kfs.monthlyEmiPaise, 200_000);
  assert.equal(kfs.totalInterestPaise, 0);
  assert.equal(kfs.effectiveAprPct, 0);
});

test('buildPortfolioLoanBookCsv escapes commas and quotes per RFC-4180', () => {
  const csv = buildPortfolioLoanBookCsv([
    {
      loanCode: 'LN-SK-2026-01',
      businessName: 'Ananya Textiles, "Jaipur"',
      vendorName: 'Ananya Devi',
      businessType: 'Tailoring & Apparel',
      location: 'Johari Bazaar, Jaipur',
      status: 'DISBURSED',
      annualInterestRatePct: '18.00',
      tenureMonths: 12,
      sanctionedPrincipalPaise: 2_500_000,
      disbursedAmountPaise: 2_450_000,
      outstandingPrincipalPaise: 1_850_000,
      repaidPct: 26,
      parDays: 0,
      readinessLabel: 'On Track',
      nextDueDate: '2026-12-05',
    },
  ]);

  const lines = csv.split('\r\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('Loan Code,Business Name,Vendor Name'));
  assert.ok(lines[1].includes('"Ananya Textiles, ""Jaipur"""'));
  assert.ok(lines[1].includes('25000.00,24500.00,18500.00'));
});

test('rateFiveCCoverage maps coverage multiples to Cobalt Ledger risk tones', () => {
  assert.equal(rateFiveCCoverage(1.85).tone, 'cobalt');
  assert.equal(rateFiveCCoverage(1.25).tone, 'gold');
  assert.equal(rateFiveCCoverage(0.85).tone, 'crimson');
  assert.equal(rateFiveCCoverage(null).tone, 'neutral');
});

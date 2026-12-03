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

/**
 * Pure reducing-balance Key Fact Statement (KFS) calculator in integer paise.
 */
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

  // Solve exact annualized IRR where PV(monthlyEmiPaise, r, tenure) == netDisbursedPaise (RBI KFS APR)
  let effectiveAprPct = 0;
  if (netDisbursedPaise > 0 && totalPayablePaise > netDisbursedPaise) {
    let low = 0;
    let high = 0.5; // up to 600% APR bound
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

export interface PathToYesTemplate {
  code:
    | 'INSUFFICIENT_DSCR'
    | 'HIGH_EXISTING_DEBT'
    | 'SHORT_OPERATING_TRACK_RECORD'
    | 'UNEXPLAINED_CASH_DROP';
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

/**
 * Pure RFC-4180 CSV serializer for the Lender Active Loan Book.
 */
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
      (l.sanctionedPrincipalPaise / 100).toFixed(2),
      (l.disbursedAmountPaise / 100).toFixed(2),
      (l.outstandingPrincipalPaise / 100).toFixed(2),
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

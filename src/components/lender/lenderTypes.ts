export type LenderTab = 'overview' | 'borrowers' | 'applications' | 'reconciliation' | 'reports';

export interface EarlyDistressItem {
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
}

export interface UpcomingRepaymentItem {
  scheduleId: string;
  loanId: string;
  loanCode: string;
  businessId: string;
  businessName: string;
  installmentNumber: number;
  dueDate: string;
  daysUntilDue: number;
  totalDuePaise: number;
  paidTotalPaise: number;
  remainingPaise: number;
  status: string;
}

export interface ConsentPulseEvent {
  id: string;
  businessId: string;
  businessName: string;
  actorName: string;
  purpose: string;
  outcome: 'ALLOW' | 'DENY' | string;
  denyReason?: string | null;
  returnedFieldsCount: number;
  blockedFieldsCount: number;
  createdAt: string;
}

export interface LenderOverviewPayload {
  institution: { id: string; name: string; registrationCode: string; location: string };
  metrics: {
    activeLoansCount: number;
    totalBorrowersCount: number;
    totalSanctionedPaise: number;
    totalOutstandingPaise: number;
    totalCollectedPaise: number;
    collectionEfficiencyPct: number;
    parExposurePaise: number;
    parRatePct: number;
    pendingApplicationsCount: number;
    pendingPipelineAmountPaise: number;
    reconciliationExceptionsCount: number;
    awaitingConfirmationCount: number;
    activeConsentsCount: number;
  };
  readinessBreakdown: {
    onTrack: number;
    attention: number;
    shortfall: number;
    insufficientData: number;
    consentLocked: number;
  };
  earlyDistressQueue: EarlyDistressItem[];
  upcomingRepayments: UpcomingRepaymentItem[];
  recentConsentEvents: ConsentPulseEvent[];
}

export interface BorrowerQueueRow {
  businessId: string;
  vendorId: string;
  vendorName: string;
  mobile: string;
  businessName: string;
  businessType: string;
  location: string;
  operatingYears: number;
  hasActiveConsent: boolean;
  consentStatus: string;
  consentPurpose: string | null;
  consentExpiresAt?: string | null;
  readinessLevel: string;
  readinessLabel: string;
  dataConfidenceGrade: string | null;
  nextDueDate: string | null;
  nextDuePaise: number;
  openExceptionsCount: number;
  totalCollectedPaise: number;
  activeLoansCount: number;
  outstandingPrincipalPaise: number;
  openApplicationsCount: number;
}

export interface ScenarioNumbers {
  forecastCashForDebtPaise: number;
  contractualRepaymentsDuePaise: number;
  repaymentGapPaise: number;
}

export interface ConsentedSummaryPayload {
  consent: {
    id: string;
    purpose: string;
    expiresAt: string;
    returnedFields: string[];
    blockedFields: string[];
  };
  business: {
    id: string;
    businessName: string;
    businessType: string;
    location: string;
    operatingYears: number;
    operatingDaysPerWeek?: number;
  };
  filteredSummary: {
    totalIncomePaise: number | null;
    upiIncomePaise: number | null;
    cashIncomePaise: number | null;
    totalOperatingExpensePaise: number | null;
    netBusinessCashFlowPaise: number | null;
    totalHouseholdDrawPaise: number | null;
    householdPrivacyRedacted: boolean;
    fiveCs?: {
      capacity: {
        netCashFlowPaise: number | null;
        operatingMarginPct: number | null;
        coverageMultiple: number | null;
      };
      character: {
        confirmedPaymentsCount: number | null;
        totalPaymentsCount: number | null;
        onTimeRatePct: number | null;
        openExceptionsCount: number | null;
      };
      capital: {
        cashReservedPaise: number | null;
        upiSharePct: number | null;
        cashSharePct: number | null;
      };
      conditions: {
        operatingYears: number;
        operatingDaysPerWeek: number;
        dataConfidenceGrade: string | null;
        recordedDays: number | null;
        windowDays: number | null;
      };
    };
    scenarios?: {
      EXPECTED: ScenarioNumbers;
      CONSERVATIVE: ScenarioNumbers;
      OPTIMISTIC: ScenarioNumbers;
    } | null;
    recentTrend?: Array<{ date: string; salesPaise: number; expensePaise: number }> | null;
    readiness: {
      level: string;
      label: string;
      reasonCodes: string[];
      dataConfidence: { recordedDays: number; windowDays: number; qualityGrade: string };
      conservativeRepaymentGapPaise: number;
      expectedRepaymentGapPaise: number;
    } | null;
    repaymentHistory: {
      loans: Array<{
        id: string;
        loanCode: string;
        loanPurpose?: string;
        annualInterestRatePct?: string;
        tenureMonths?: number;
        sanctionedPrincipalPaise: number;
        outstandingPrincipalPaise: number;
        status: string;
      }>;
      payments: Array<{
        id: string;
        paymentDate: string;
        amountPaise: number;
        confirmedAmountPaise?: number | null;
        status: string;
        paymentMode?: string;
        referenceNumber: string;
      }>;
    } | null;
  };
}

export interface LenderAppRow {
  id: string;
  applicationCode: string;
  businessId: string;
  businessName: string;
  vendorName?: string;
  businessType?: string;
  location?: string;
  hasActiveConsent?: boolean;
  readinessLevel?: string;
  readinessLabel?: string;
  requestedAmountPaise: number;
  tenureMonths: number;
  purpose: string;
  useOfFunds?: {
    equipmentPaise: number;
    inventoryPaise: number;
    workingCapitalPaise: number;
  } | null;
  status: string;
  decisionReason?: string | null;
  denialReasonCode?: string | null;
  createdAt?: string;
  documents: Array<{
    id: string;
    documentType: string;
    fileName: string;
    reviewStatus: string;
    reviewNote?: string | null;
  }>;
  stateHistory?: Array<{
    id: string;
    fromStatus?: string | null;
    toStatus: string;
    note?: string | null;
    createdAt: string;
  }>;
}

export interface ReconciliationRow {
  id: string;
  loanId: string;
  loanCode: string;
  businessName: string;
  installmentNumber: number | null;
  scheduledDuePaise: number | null;
  amountPaise: number;
  confirmedAmountPaise?: number | null;
  paymentDate: string;
  paymentMode: string;
  referenceNumber: string;
  status: string;
  reconciliationNote?: string | null;
  providerCallbackId?: string | null;
}

export interface ParBucketRow {
  key: string;
  label: string;
  loanCount: number;
  outstandingPaise: number;
  sharePct: number;
}

export interface SectorExposureRow {
  sector: string;
  borrowerCount: number;
  loanCount: number;
  sanctionedPaise: number;
  outstandingPaise: number;
  sharePct: number;
  atRiskCount: number;
}

export interface EnrichedPortfolioLoan {
  id: string;
  loanCode: string;
  businessId: string;
  businessName: string;
  vendorName: string;
  businessType: string;
  location: string;
  loanPurpose: string;
  annualInterestRatePct: string;
  tenureMonths: number;
  disbursedDate?: string | null;
  sanctionedPrincipalPaise: number;
  disbursedAmountPaise: number;
  outstandingPrincipalPaise: number;
  repaidPct: number;
  nextDueDate: string | null;
  nextDuePaise: number;
  readinessLevel: string;
  readinessLabel: string;
  parDays: number;
  status: string;
}

export interface PortfolioReportPayload {
  generatedAt: string;
  totals: {
    loansCount: number;
    totalSanctionedPaise: number;
    totalDisbursedPaise: number;
    totalOutstandingPaise: number;
    totalCollectedPaise: number;
    repaymentCompletionPct: number;
    collectionEfficiencyPct: number;
    parAtRiskPaise: number;
    parRatePct: number;
    weightedAvgAprPct: number;
    exceptionsOpenCount: number;
  };
  parBuckets: ParBucketRow[];
  sectorExposure: SectorExposureRow[];
  loans: EnrichedPortfolioLoan[];
}

export function readinessBadgeClasses(level: string): string {
  switch (level) {
    case 'ON_TRACK':
      return 'bg-status-confirmed-bg text-status-confirmed-text ring-1 ring-primary-container/25';
    case 'ATTENTION':
      return 'bg-status-reported-bg text-status-reported-text ring-1 ring-tertiary-soft/45';
    case 'POTENTIAL_SHORTFALL':
    case 'CONSENT_LOCKED':
      return 'bg-status-shortfall-bg text-status-shortfall-text ring-1 ring-error-crimson/25';
    default:
      return 'bg-status-draft-bg text-status-draft-text ring-1 ring-outline-border';
  }
}

export function paymentStatusClasses(status: string): string {
  switch (status) {
    case 'CONFIRMED':
      return 'bg-status-confirmed-bg text-status-confirmed-text';
    case 'NEEDS_REVIEW':
    case 'OVERDUE':
      return 'bg-status-shortfall-bg text-status-shortfall-text';
    case 'VENDOR_REPORTED':
    case 'PARTIAL':
      return 'bg-status-reported-bg text-status-reported-text';
    default:
      return 'bg-status-draft-bg text-status-draft-text';
  }
}

export function appStatusClasses(status: string): string {
  switch (status) {
    case 'APPROVED':
    case 'SANCTIONED':
    case 'DISBURSED':
      return 'bg-status-confirmed-bg text-status-confirmed-text';
    case 'REJECTED':
      return 'bg-status-shortfall-bg text-status-shortfall-text';
    case 'DOCUMENTS_REQUIRED':
    case 'UNDER_REVIEW':
      return 'bg-status-reported-bg text-status-reported-text';
    default:
      return 'bg-secondary-fixed/50 text-secondary';
  }
}

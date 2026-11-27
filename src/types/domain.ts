export enum TransactionType {
  INCOME = 'INCOME',
  BUSINESS_EXPENSE = 'BUSINESS_EXPENSE',
  HOUSEHOLD_DRAW = 'HOUSEHOLD_DRAW',
  LOAN_DISBURSAL = 'LOAN_DISBURSAL',
  LOAN_REPAYMENT = 'LOAN_REPAYMENT',
}

export enum PaymentMode {
  UPI = 'UPI',
  CASH = 'CASH',
  BANK_TRANSFER = 'BANK_TRANSFER',
}

export enum LoanStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  UNDER_REVIEW = 'UNDER_REVIEW',
  APPROVED = 'APPROVED',
  SANCTIONED = 'SANCTIONED',
  DISBURSED = 'DISBURSED',
  CLOSED = 'CLOSED',
  REJECTED = 'REJECTED',
}

export enum RepaymentStatus {
  UPCOMING = 'UPCOMING',
  PAID = 'PAID',
  PARTIAL = 'PARTIAL',
  OVERDUE = 'OVERDUE',
  AWAITING_CONFIRMATION = 'AWAITING_CONFIRMATION',
}

export enum RiskAlertLevel {
  HEALTHY = 'HEALTHY',
  MODERATE_WATCH = 'MODERATE_WATCH',
  CRITICAL_SHORTFALL = 'CRITICAL_SHORTFALL',
  CRITICAL_DEFICIT = 'CRITICAL_DEFICIT',
  INSUFFICIENT_DATA = 'INSUFFICIENT_DATA',
}

export enum UserRole {
  VENDOR = 'VENDOR',
  LENDER_OFFICER = 'LENDER_OFFICER',
  ADMIN = 'ADMIN',
}

export type LoanStructureType = 'TERM_LOAN' | 'REVOLVING_CREDIT' | 'MICROLOAN';

export type CollateralType = 'UNSECURED' | 'SECURED_EQUIPMENT' | 'GROUP_GUARANTEE';

export type DenialReasonCode =
  | 'INSUFFICIENT_DSCR'
  | 'HIGH_EXISTING_DEBT'
  | 'SHORT_OPERATING_TRACK_RECORD'
  | 'UNEXPLAINED_CASH_DROP';

export interface UseOfFundsBreakdown {
  equipmentAmt?: number;
  inventoryAmt?: number;
  workingCapitalAmt?: number;
  equipmentAmount?: number;
  inventoryAmount?: number;
  workingCapitalBufferAmount?: number;
}

export type BusinessCategoryType =
  | 'Tailor & Apparel'
  | 'Kirana & Provision'
  | 'Street Food & Tea'
  | 'Handloom Artisan'
  | 'MFI Operations';

export type TransactionCategory =
  | 'Daily Sales'
  | 'Bulk Order'
  | 'Custom Stitching'
  | 'Stock Purchase'
  | 'Stock/Raw Materials'
  | 'Daily Stock Batch'
  | 'Daily Sundry & Travel'
  | 'Shop Rent'
  | 'Shop Rent/Fee'
  | 'Electricity & Utility'
  | 'Electricity/Fuel'
  | 'Transport'
  | 'Daily Misc/Refreshments'
  | 'Equipment Repair'
  | 'Loan Disbursal Reserve'
  | 'Loan Installment'
  | 'Household Groceries'
  | 'Home Food / Groceries'
  | 'Medical & Health'
  | 'School Fees'
  | 'Family Support';

// Relational Table 1: users
export interface DbUserRecord {
  id: string;
  full_name: string;
  mobile_number: string;
  email?: string;
  role: UserRole;
  created_at: string;
  isDemo?: boolean;
}

// Relational Table 2: vendors
export interface DbVendorRecord {
  id: string;
  user_id: string;
  onboarding_status: 'PENDING' | 'COMPLETED';
  badge_code: string;
  isDemo?: boolean;
}

// Relational Table 3: businesses
export interface DbBusinessRecord {
  id: string;
  vendor_id: string;
  user_id: string;
  business_name: string;
  business_type: BusinessCategoryType;
  location: string;
  operating_years: number;
  initial_working_capital: number;
  isDemo?: boolean;
}

// Relational Table 4: institutions
export interface DbInstitutionRecord {
  id: string;
  user_id: string;
  institution_name: string;
  registration_code: string;
  location: string;
  isDemo?: boolean;
}

// Relational Table 5: institution_members
export interface DbInstitutionMemberRecord {
  id: string;
  user_id: string;
  institution_id: string;
  designation: string;
  badge_code: string;
  isDemo?: boolean;
}

// Relational Table 6: transactions
export interface LedgerTransaction {
  id: string;
  vendorId: string;
  businessId?: string;
  userId?: string;
  date: string; // YYYY-MM-DD
  timestamp: string;
  description: string;
  amount: number;
  type: TransactionType;
  category: TransactionCategory;
  paymentMode: PaymentMode;
  isHouseholdDraw: boolean;
  anomalyNote?: string;
  isAnomalyFlagged?: boolean;
  referenceId?: string;
  installmentId?: string;
  isDemo?: boolean;
}

// Relational Table 7: repayment_schedules
export interface RepaymentInstallment {
  id: string;
  loanId?: string;
  vendorId?: string;
  userId?: string;
  installmentNumber: number;
  dueDate: string; // YYYY-MM-DD
  principalAmount: number;
  interestAmount: number;
  totalAmount: number;
  paidAmount: number;
  submittedAmount?: number;
  status: RepaymentStatus;
  paidAt?: string;
  reconciledAt?: string;
  paymentMode?: PaymentMode;
  isDemo?: boolean;
}

// Relational Table 8: loans
export interface LoanFacility {
  id: string;
  vendorId: string;
  businessId?: string;
  userId?: string;
  vendorName: string;
  businessName: string;
  businessCategory: string;
  lenderName: string;
  loanPurpose: string;
  loanStructure?: LoanStructureType;
  collateralType?: CollateralType;
  collateralDescription?: string;
  useOfFundsBreakdown?: UseOfFundsBreakdown;
  sanctionedAmount: number; // principal_amount (immutable once sanctioned)
  processingFeePct?: number; // e.g. 2%
  processingFeeAmount?: number; // upfront fee deducted
  disbursedAmount: number; // net disbursed cash handed over (principal - upfront fee)
  remainingPrincipal: number; // outstanding_principal (decreases ONLY on PAID confirmation, >= 0)
  revolvingCreditLimit?: number;
  availableRevolvingLimit?: number; // replenishes as principal is repaid for REVOLVING_CREDIT
  interestRateAnnual: number;
  effectiveAprPct?: number;
  totalInterestPayable?: number;
  totalPaybackAmount?: number;
  prepaymentPenaltyPct?: number;
  tenureMonths: number;
  status: LoanStatus;
  appliedDate: string;
  disbursedDate?: string;
  closedDate?: string;
  rejectionReason?: string;
  denialReasonCode?: DenialReasonCode;
  denialRecoveryPlan?: string[];
  nextDueDate?: string;
  nextInstallmentAmount?: number;
  schedule: RepaymentInstallment[];
  documentsVerified: {
    kycVerified: boolean;
    shopLicenseVerified: boolean;
    cashFlowConsented: boolean;
  };
  isDemo?: boolean;
}

// Relational Table 9: consents
export interface ConsentPermissions {
  vendorId: string;
  userId?: string;
  share30DayAggregatedRevenue: boolean;
  shareBusinessExpenseBreakdown: boolean;
  shareHouseholdWithdrawalDetails: boolean;
  shareRepaymentHistory: boolean;
  allowAutomatedEarlyWarningAlerts: boolean;
  lastUpdated: string;
  isDemo?: boolean;
}

// Relational Table 10: audit_logs
export interface AuditLogEntry {
  id: string;
  vendorId: string;
  userId?: string;
  viewerName: string;
  viewerInstitution: string;
  viewerRole: UserRole;
  action: string;
  accessedFields: string[];
  blockedFields: string[];
  timestamp: string;
  isDemo?: boolean;
}

export interface SystemNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  timestamp: string;
  read: boolean;
  actionTab?: string;
  isDemo?: boolean;
}

// Resolved Session Profile joined from users + (vendors & businesses | institution_members & institutions)
export interface UserProfile {
  id: string; // vendor.id or institution_member.id
  userId: string; // users.id
  businessId?: string; // businesses.id
  institutionId?: string; // institutions.id
  name: string;
  phone: string;
  email?: string;
  role: UserRole;
  businessName: string;
  businessCategory: BusinessCategoryType;
  location: string;
  operatingYears: number;
  initialWorkingCapital: number;
  institutionName?: string;
  designation?: string;
  badgeCode: string;
  isDemo: boolean;
}

export interface RelationalDatabaseStore {
  users: DbUserRecord[];
  vendors: DbVendorRecord[];
  businesses: DbBusinessRecord[];
  institutions: DbInstitutionRecord[];
  institution_members: DbInstitutionMemberRecord[];
  transactions: LedgerTransaction[];
  loans: Omit<LoanFacility, 'schedule'>[];
  repayment_schedules: RepaymentInstallment[];
  consents: Record<string, ConsentPermissions>;
  audit_logs: AuditLogEntry[];
  notifications: SystemNotification[];
}

import {
  pgTable,
  uuid,
  text,
  integer,
  bigint,
  boolean,
  timestamp,
  jsonb,
  numeric,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ============================================================================
// DOMAIN 1: IDENTITY & BUSINESS
// ============================================================================

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    firebaseUid: text('firebase_uid').unique(),
    username: text('username').unique(),
    email: text('email'),
    passwordHash: text('password_hash'),
    mobile: text('mobile').notNull(),
    fullName: text('full_name').notNull(),
    role: text('role').notNull().default('VENDOR'), // VENDOR | LENDER_OFFICER | LENDER_ADMIN | PLATFORM_ADMIN
    status: text('status').notNull().default('ACTIVE'), // PENDING_VERIFICATION | ACTIVE | SUSPENDED
    language: text('language').notNull().default('en'), // en | hi | mr | ta | te
    accessibilityPrefs: jsonb('accessibility_prefs')
      .$type<{ highContrast: boolean; largeText: boolean; simplifiedMode: boolean }>()
      .default({ highContrast: false, largeText: false, simplifiedMode: false }),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_users_mobile').on(table.mobile),
    index('idx_users_email').on(table.email),
    index('idx_users_role').on(table.role),
  ]
);

export const otpVerifications = pgTable(
  'otp_verifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    mobile: text('mobile').notNull(),
    codeHash: text('code_hash').notNull(),
    demoCodePreview: text('demo_code_preview'), // MVP simulated OTP preview
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_otp_mobile').on(table.mobile)]
);

export const vendors = pgTable(
  'vendors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    onboardingStatus: text('onboarding_status').notNull().default('PENDING'), // PENDING | COMPLETED
    householdTrackingOptIn: boolean('household_tracking_opt_in').notNull().default(false),
    badgeCode: text('badge_code').notNull().default('VND'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_vendors_user_id').on(table.userId)]
);

export const businesses = pgTable(
  'businesses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    businessName: text('business_name').notNull(),
    businessType: text('business_type').notNull(),
    location: text('location').notNull().default('India'),
    operatingDaysPerWeek: integer('operating_days_per_week').notNull().default(6),
    operatingDays: jsonb('operating_days')
      .$type<string[]>()
      .default(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']),
    operatingYears: integer('operating_years').notNull().default(1),
    openingCashPaise: bigint('opening_cash_paise', { mode: 'number' }).notNull().default(0),
    openingBankPaise: bigint('opening_bank_paise', { mode: 'number' }).notNull().default(0),
    openingDate: text('opening_date').notNull().default('2026-11-01'),
    cashReservedPaise: bigint('cash_reserved_paise', { mode: 'number' }).notNull().default(0),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_businesses_vendor_id').on(table.vendorId)]
);

export const businessMemberships = pgTable(
  'business_memberships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    memberRole: text('member_role').notNull().default('OWNER'), // OWNER | MANAGER | STAFF
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_business_membership_user').on(table.businessId, table.userId),
    index('idx_business_memberships_user').on(table.userId),
  ]
);

// ============================================================================
// DOMAIN 2: CASHBOOK & PLANNING
// ============================================================================

export const expenseCategories = pgTable('expense_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  type: text('type').notNull(), // INCOME | BUSINESS_EXPENSE | HOUSEHOLD_DRAW | COMMITMENT | LOAN_DISBURSAL | LOAN_REPAYMENT
  isEssential: boolean('is_essential').notNull().default(true),
  isSystemDefault: boolean('is_system_default').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const dataSources = pgTable('data_sources', {
  id: uuid('id').defaultRandom().primaryKey(),
  businessId: uuid('business_id').references(() => businesses.id, { onDelete: 'cascade' }),
  sourceType: text('source_type').notNull(), // MANUAL_ENTRY | DAILY_CLOSE | PROVIDER_CONFIRMED | OPENING_BALANCE | IMPORTED
  label: text('label').notNull(),
  verifiedStatus: text('verified_status').notNull().default('UNVERIFIED'), // UNVERIFIED | SELF_DECLARED | VERIFIED
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => expenseCategories.id, { onDelete: 'set null' }),
    dataSourceId: uuid('data_source_id').references(() => dataSources.id, { onDelete: 'set null' }),
    entryDate: text('entry_date').notNull(), // YYYY-MM-DD
    type: text('type').notNull(), // INCOME | BUSINESS_EXPENSE | HOUSEHOLD_DRAW | COMMITMENT | LOAN_DISBURSAL | LOAN_REPAYMENT | TRANSFER
    paymentMode: text('payment_mode').notNull().default('CASH'), // CASH | UPI | BANK_TRANSFER | CREDIT
    categoryName: text('category_name').notNull(),
    description: text('description').notNull(),
    amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(),
    isHouseholdDraw: boolean('is_household_draw').notNull().default(false),
    provenance: text('provenance').notNull().default('MANUAL'), // MANUAL | CONFIRMED | DAILY_CLOSE | SYSTEM
    anomalyNote: text('anomaly_note'),
    idempotencyKey: text('idempotency_key'),
    // Reversal semantics (never silent deletion for financial entries)
    reversedTransactionId: uuid('reversed_transaction_id'),
    isReversal: boolean('is_reversal').notNull().default(false),
    status: text('status').notNull().default('POSTED'), // POSTED | REVERSED
    referenceId: text('reference_id'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_transactions_business_date').on(table.businessId, table.entryDate),
    index('idx_transactions_vendor').on(table.vendorId),
    uniqueIndex('uq_transactions_idempotency').on(table.businessId, table.idempotencyKey),
  ]
);

export const receivables = pgTable(
  'receivables',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    customerName: text('customer_name').notNull(),
    invoiceRef: text('invoice_ref'),
    amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(),
    expectedDate: text('expected_date').notNull(), // YYYY-MM-DD
    status: text('status').notNull().default('PENDING'), // PENDING | RECEIVED | OVERDUE
    receivedTransactionId: uuid('received_transaction_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_receivables_business').on(table.businessId)]
);

export const supplierPayables = pgTable(
  'supplier_payables',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    supplierName: text('supplier_name').notNull(),
    categoryName: text('category_name').notNull().default('Stock/Raw Materials'),
    amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(),
    dueDate: text('due_date').notNull(), // YYYY-MM-DD
    isEssential: boolean('is_essential').notNull().default(true),
    status: text('status').notNull().default('OPEN'), // OPEN | PAID
    paidTransactionId: uuid('paid_transaction_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_payables_business').on(table.businessId)]
);

export const dailyCloses = pgTable(
  'daily_closes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    closeDate: text('close_date').notNull(), // YYYY-MM-DD
    expectedCashPaise: bigint('expected_cash_paise', { mode: 'number' }).notNull(),
    countedCashPaise: bigint('counted_cash_paise', { mode: 'number' }).notNull(),
    variancePaise: bigint('variance_paise', { mode: 'number' }).notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_daily_closes_business_date').on(table.businessId, table.closeDate)]
);

export const cashPlans = pgTable(
  'cash_plans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default('30-Day Cash Plan'),
    startDate: text('start_date').notNull(), // YYYY-MM-DD
    endDate: text('end_date').notNull(), // YYYY-MM-DD
    reserveFloorPaise: bigint('reserve_floor_paise', { mode: 'number' }).notNull().default(0),
    assumptions: jsonb('assumptions')
      .$type<{ conservativeHaircutPct: number; optimisticLiftPct: number; notes?: string }>()
      .default({ conservativeHaircutPct: 25, optimisticLiftPct: 15 }),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | ARCHIVED
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_cash_plans_business').on(table.businessId)]
);

export const cashPlanLines = pgTable(
  'cash_plan_lines',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => cashPlans.id, { onDelete: 'cascade' }),
    lineDate: text('line_date').notNull(), // YYYY-MM-DD
    lineType: text('line_type').notNull(), // EXPECTED_RECEIPT | ESSENTIAL_OUTFLOW | COMMITTED_OUTFLOW | PLANNED_HOUSEHOLD
    label: text('label').notNull(),
    estimateAmountPaise: bigint('estimate_amount_paise', { mode: 'number' }).notNull(),
    confidenceLabel: text('confidence_label').notNull().default('ESTIMATE'), // CONFIRMED_EVENT | HISTORICAL_BENCHMARK | ESTIMATE
    sourceNote: text('source_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_cash_plan_lines_plan').on(table.planId)]
);

// ============================================================================
// DOMAIN 3: INSTITUTIONS, LOANS & REPAYMENTS
// ============================================================================

export const institutions = pgTable('institutions', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  registrationCode: text('registration_code').notNull().unique(),
  location: text('location').notNull(),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | SUSPENDED
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const institutionMembers = pgTable(
  'institution_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    designation: text('designation').notNull().default('Credit Officer'),
    memberRole: text('member_role').notNull().default('LENDER_OFFICER'), // LENDER_OFFICER | LENDER_ADMIN
    badgeCode: text('badge_code').notNull().default('LND'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_institution_member_user').on(table.institutionId, table.userId),
    index('idx_institution_members_user').on(table.userId),
  ]
);

export const loanProducts = pgTable(
  'loan_products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    loanStructure: text('loan_structure').notNull().default('MICROLOAN'), // MICROLOAN | TERM_LOAN | REVOLVING_CREDIT
    minAmountPaise: bigint('min_amount_paise', { mode: 'number' }).notNull(),
    maxAmountPaise: bigint('max_amount_paise', { mode: 'number' }).notNull(),
    annualInterestRatePct: numeric('annual_interest_rate_pct', { precision: 5, scale: 2 }).notNull(),
    processingFeePct: numeric('processing_fee_pct', { precision: 5, scale: 2 }).notNull().default('2.00'),
    minTenureMonths: integer('min_tenure_months').notNull().default(3),
    maxTenureMonths: integer('max_tenure_months').notNull().default(24),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_loan_products_inst').on(table.institutionId)]
);

export const loans = pgTable(
  'loans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    loanCode: text('loan_code').notNull(),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    institutionId: uuid('institution_id').references(() => institutions.id, { onDelete: 'set null' }),
    productId: uuid('product_id').references(() => loanProducts.id, { onDelete: 'set null' }),
    lenderName: text('lender_name').notNull(),
    loanPurpose: text('loan_purpose').notNull(),
    loanStructure: text('loan_structure').notNull().default('MICROLOAN'),
    interestMethod: text('interest_method').notNull().default('REDUCING_BALANCE'), // REDUCING_BALANCE | FLAT
    sanctionedPrincipalPaise: bigint('sanctioned_principal_paise', { mode: 'number' }).notNull(),
    processingFeePaise: bigint('processing_fee_paise', { mode: 'number' }).notNull().default(0),
    disbursedAmountPaise: bigint('disbursed_amount_paise', { mode: 'number' }).notNull().default(0),
    outstandingPrincipalPaise: bigint('outstanding_principal_paise', { mode: 'number' }).notNull(),
    annualInterestRatePct: numeric('annual_interest_rate_pct', { precision: 5, scale: 2 }).notNull(),
    tenureMonths: integer('tenure_months').notNull(),
    frequency: text('frequency').notNull().default('MONTHLY'), // WEEKLY | BIWEEKLY | MONTHLY
    status: text('status').notNull().default('DISBURSED'), // DRAFT | SUBMITTED | DOCUMENTS_REQUIRED | UNDER_REVIEW | APPROVED | SANCTIONED | DISBURSED | CLOSED | REJECTED
    sourceType: text('source_type').notNull().default('EXTERNAL_SELF_REPORTED'), // EXTERNAL_SELF_REPORTED | PLATFORM_ORIGINATED | LENDER_VERIFIED
    disbursedDate: text('disbursed_date'),
    closedDate: text('closed_date'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_loans_vendor').on(table.vendorId),
    index('idx_loans_business').on(table.businessId),
    index('idx_loans_institution').on(table.institutionId),
  ]
);

export const loanTermsVersions = pgTable(
  'loan_terms_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    loanId: uuid('loan_id')
      .notNull()
      .references(() => loans.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull().default(1),
    termsSnapshot: jsonb('terms_snapshot')
      .$type<{
        sanctionedPrincipalPaise: number;
        disbursedAmountPaise: number;
        processingFeePaise: number;
        annualInterestRatePct: number;
        interestMethod: string;
        tenureMonths: number;
        frequency: string;
        effectiveAprPct: number;
        totalInterestPayablePaise: number;
        totalPaybackPaise: number;
      }>()
      .notNull(),
    effectiveFrom: text('effective_from').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_loan_terms_loan').on(table.loanId)]
);

export const repaymentSchedules = pgTable(
  'repayment_schedules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    loanId: uuid('loan_id')
      .notNull()
      .references(() => loans.id, { onDelete: 'cascade' }),
    termsVersionId: uuid('terms_version_id').references(() => loanTermsVersions.id, { onDelete: 'set null' }),
    installmentNumber: integer('installment_number').notNull(),
    dueDate: text('due_date').notNull(), // YYYY-MM-DD
    frequency: text('frequency').notNull().default('MONTHLY'),
    principalDuePaise: bigint('principal_due_paise', { mode: 'number' }).notNull(),
    interestDuePaise: bigint('interest_due_paise', { mode: 'number' }).notNull(),
    feesDuePaise: bigint('fees_due_paise', { mode: 'number' }).notNull().default(0),
    totalDuePaise: bigint('total_due_paise', { mode: 'number' }).notNull(),
    paidPrincipalPaise: bigint('paid_principal_paise', { mode: 'number' }).notNull().default(0),
    paidInterestPaise: bigint('paid_interest_paise', { mode: 'number' }).notNull().default(0),
    paidFeesPaise: bigint('paid_fees_paise', { mode: 'number' }).notNull().default(0),
    paidTotalPaise: bigint('paid_total_paise', { mode: 'number' }).notNull().default(0),
    status: text('status').notNull().default('SCHEDULED'), // SCHEDULED | VENDOR_REPORTED | PARTIAL | CONFIRMED | OVERDUE | NEEDS_REVIEW
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_repayment_schedules_loan').on(table.loanId),
    index('idx_repayment_schedules_due').on(table.dueDate),
  ]
);

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    loanId: uuid('loan_id')
      .notNull()
      .references(() => loans.id, { onDelete: 'cascade' }),
    scheduleId: uuid('schedule_id').references(() => repaymentSchedules.id, { onDelete: 'set null' }),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(),
    confirmedAmountPaise: bigint('confirmed_amount_paise', { mode: 'number' }),
    paymentDate: text('payment_date').notNull(), // YYYY-MM-DD
    paymentMode: text('payment_mode').notNull().default('UPI'),
    referenceNumber: text('reference_number').notNull(),
    status: text('status').notNull().default('VENDOR_REPORTED'), // VENDOR_REPORTED | CONFIRMED | PARTIAL | NEEDS_REVIEW | REVERSED
    providerCallbackId: text('provider_callback_id').unique(),
    idempotencyKey: text('idempotency_key').unique(),
    reconciliationNote: text('reconciliation_note'),
    reconciledByUserId: uuid('reconciled_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    reconciledAt: timestamp('reconciled_at', { withTimezone: true }),
    reversedPaymentId: uuid('reversed_payment_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_payments_loan').on(table.loanId),
    index('idx_payments_status').on(table.status),
    index('idx_payments_reference').on(table.referenceNumber),
  ]
);

export const paymentAllocations = pgTable(
  'payment_allocations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => payments.id, { onDelete: 'cascade' }),
    scheduleId: uuid('schedule_id')
      .notNull()
      .references(() => repaymentSchedules.id, { onDelete: 'cascade' }),
    allocatedPrincipalPaise: bigint('allocated_principal_paise', { mode: 'number' }).notNull().default(0),
    allocatedInterestPaise: bigint('allocated_interest_paise', { mode: 'number' }).notNull().default(0),
    allocatedFeesPaise: bigint('allocated_fees_paise', { mode: 'number' }).notNull().default(0),
    allocatedTotalPaise: bigint('allocated_total_paise', { mode: 'number' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_payment_allocations_payment').on(table.paymentId),
    index('idx_payment_allocations_schedule').on(table.scheduleId),
  ]
);

// ============================================================================
// DOMAIN 4: APPLICATIONS & DOCUMENTS
// ============================================================================

export const loanApplications = pgTable(
  'loan_applications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicationCode: text('application_code').notNull(),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => loanProducts.id, { onDelete: 'set null' }),
    requestedAmountPaise: bigint('requested_amount_paise', { mode: 'number' }).notNull(),
    tenureMonths: integer('tenure_months').notNull(),
    purpose: text('purpose').notNull(),
    useOfFunds: jsonb('use_of_funds').$type<{
      equipmentPaise: number;
      inventoryPaise: number;
      workingCapitalPaise: number;
    }>(),
    status: text('status').notNull().default('SUBMITTED'), // DRAFT | SUBMITTED | DOCUMENTS_REQUIRED | UNDER_REVIEW | APPROVED | REJECTED | SANCTIONED | DISBURSED
    reviewedByUserId: uuid('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    decisionReason: text('decision_reason'),
    denialReasonCode: text('denial_reason_code'),
    disbursedLoanId: uuid('disbursed_loan_id').references(() => loans.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_loan_apps_vendor').on(table.vendorId),
    index('idx_loan_apps_inst').on(table.institutionId),
    index('idx_loan_apps_status').on(table.status),
  ]
);

export const loanDocuments = pgTable(
  'loan_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => loanApplications.id, { onDelete: 'cascade' }),
    uploadedByUserId: uuid('uploaded_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    documentType: text('document_type').notNull(), // KYC_ID | SHOP_LICENSE | BANK_STATEMENT | RECEIPT | CONTRACT
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    privateObjectKey: text('private_object_key').notNull(),
    reviewStatus: text('review_status').notNull().default('PENDING'), // PENDING | VERIFIED | REJECTED
    reviewNote: text('review_note'),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_loan_docs_app').on(table.applicationId)]
);

export const loanStateHistory = pgTable(
  'loan_state_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicationId: uuid('application_id').references(() => loanApplications.id, { onDelete: 'cascade' }),
    loanId: uuid('loan_id').references(() => loans.id, { onDelete: 'cascade' }),
    fromStatus: text('from_status'),
    toStatus: text('to_status').notNull(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorRole: text('actor_role').notNull(),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_loan_state_history_app').on(table.applicationId),
    index('idx_loan_state_history_loan').on(table.loanId),
  ]
);

export const sourceEvidence = pgTable(
  'source_evidence',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    loanId: uuid('loan_id')
      .notNull()
      .references(() => loans.id, { onDelete: 'cascade' }),
    evidenceType: text('evidence_type').notNull(), // SANCTION_LETTER | REPAYMENT_SCHEDULE | PROVIDER_CALLBACK | MANUAL_UPLOAD
    verificationSource: text('verification_source').notNull(), // SELF_REPORTED | LENDER_CONFIRMED | SANDBOX_PROVIDER
    privateObjectKey: text('private_object_key'),
    verifiedStatus: text('verified_status').notNull().default('SELF_DECLARED'), // SELF_DECLARED | VERIFIED | DISPUTED
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_source_evidence_loan').on(table.loanId)]
);

// ============================================================================
// DOMAIN 5: FINANCIAL INTELLIGENCE
// ============================================================================

export const forecastSnapshots = pgTable(
  'forecast_snapshots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    planId: uuid('plan_id').references(() => cashPlans.id, { onDelete: 'set null' }),
    asOfDate: text('as_of_date').notNull(),
    windowStart: text('window_start').notNull(),
    windowEnd: text('window_end').notNull(),
    scenario: text('scenario').notNull(), // EXPECTED | CONSERVATIVE | OPTIMISTIC
    openingLiquidCashPaise: bigint('opening_liquid_cash_paise', { mode: 'number' }).notNull(),
    expectedReceiptsPaise: bigint('expected_receipts_paise', { mode: 'number' }).notNull(),
    essentialOutflowsPaise: bigint('essential_outflows_paise', { mode: 'number' }).notNull(),
    committedOutflowsPaise: bigint('committed_outflows_paise', { mode: 'number' }).notNull(),
    plannedHouseholdPaise: bigint('planned_household_paise', { mode: 'number' }).notNull(),
    reserveFloorPaise: bigint('reserve_floor_paise', { mode: 'number' }).notNull(),
    forecastCashForDebtPaise: bigint('forecast_cash_for_debt_paise', { mode: 'number' }).notNull(),
    contractualRepaymentsDuePaise: bigint('contractual_repayments_due_paise', { mode: 'number' }).notNull(),
    repaymentGapPaise: bigint('repayment_gap_paise', { mode: 'number' }).notNull(),
    inputsJson: jsonb('inputs_json').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_forecast_snapshots_business').on(table.businessId, table.asOfDate)]
);

export const financialSummaries = pgTable(
  'financial_summaries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    periodLabel: text('period_label').notNull(), // e.g., 2026-11
    totalIncomePaise: bigint('total_income_paise', { mode: 'number' }).notNull(),
    totalOperatingExpensePaise: bigint('total_operating_expense_paise', { mode: 'number' }).notNull(),
    totalHouseholdDrawPaise: bigint('total_household_draw_paise', { mode: 'number' }).notNull(),
    netBusinessCashFlowPaise: bigint('net_business_cash_flow_paise', { mode: 'number' }).notNull(),
    availableCashPaise: bigint('available_cash_paise', { mode: 'number' }).notNull(),
    metricsJson: jsonb('metrics_json').notNull(),
    calculatedAt: timestamp('calculated_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_financial_summaries_business').on(table.businessId)]
);

export const riskAssessments = pgTable(
  'risk_assessments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    readinessLevel: text('readiness_level').notNull(), // ON_TRACK | ATTENTION | POTENTIAL_SHORTFALL | INSUFFICIENT_DATA
    reasonCodes: jsonb('reason_codes').$type<string[]>().notNull(),
    dataConfidenceJson: jsonb('data_confidence_json')
      .$type<{
        recordedDays: number;
        windowDays: number;
        missingDatesCount: number;
        manualRatioPct: number;
        confirmedRatioPct: number;
        sourceMix: Record<string, number>;
        qualityGrade: 'HIGH' | 'MEDIUM' | 'LOW';
        calculatedAt: string;
      }>()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_risk_assessments_business').on(table.businessId)]
);

export const recommendations = pgTable(
  'recommendations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    riskAssessmentId: uuid('risk_assessment_id').references(() => riskAssessments.id, { onDelete: 'cascade' }),
    reasonCode: text('reason_code').notNull(),
    title: text('title').notNull(),
    actionText: text('action_text').notNull(),
    dueDate: text('due_date'),
    priority: text('priority').notNull().default('MEDIUM'), // LOW | MEDIUM | HIGH
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_recommendations_business').on(table.businessId)]
);

// ============================================================================
// DOMAIN 6: CONSENT, AUDIT & OPERATIONS
// ============================================================================

export const consents = pgTable(
  'consents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    purpose: text('purpose').notNull(), // LOAN_UNDERWRITING | REPAYMENT_MONITORING | RENEWAL_REVIEW
    allowedScopes: jsonb('allowed_scopes').$type<string[]>().notNull(), // ['AGGREGATED_REVENUE', 'OPERATING_EXPENSES', 'REPAYMENT_HISTORY', 'READINESS_STATUS', 'HOUSEHOLD_DRAWS']
    includeHouseholdWithdrawals: boolean('include_household_withdrawals').notNull().default(false),
    periodDays: integer('period_days').notNull().default(90),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_consents_vendor_inst').on(table.vendorId, table.institutionId),
    index('idx_consents_business').on(table.businessId),
  ]
);

export const consentAccessEvents = pgTable(
  'consent_access_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    consentId: uuid('consent_id').references(() => consents.id, { onDelete: 'set null' }),
    vendorId: uuid('vendor_id')
      .notNull()
      .references(() => vendors.id, { onDelete: 'cascade' }),
    businessId: uuid('business_id').references(() => businesses.id, { onDelete: 'set null' }),
    institutionId: uuid('institution_id').references(() => institutions.id, { onDelete: 'set null' }),
    actorUserId: uuid('actor_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    actorName: text('actor_name').notNull(),
    purpose: text('purpose').notNull(),
    requestedFields: jsonb('requested_fields').$type<string[]>().notNull(),
    returnedFields: jsonb('returned_fields').$type<string[]>().notNull(),
    blockedFields: jsonb('blocked_fields').$type<string[]>().notNull(),
    outcome: text('outcome').notNull(), // ALLOW | DENY
    denyReason: text('deny_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_consent_events_vendor').on(table.vendorId),
    index('idx_consent_events_inst').on(table.institutionId),
  ]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorName: text('actor_name').notNull(),
    actorRole: text('actor_role').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    isPrivilegedAccess: boolean('is_privileged_access').notNull().default(false),
    privilegedReason: text('privileged_reason'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_logs_entity').on(table.entityType, table.entityId),
    index('idx_audit_logs_created').on(table.createdAt),
  ]
);

export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventType: text('event_type').notNull(), // TRANSACTION_RECORDED | PAYMENT_RECONCILED | CASH_PLAN_UPDATED | DUE_REMINDER_CHECK | CONSENT_REVOKED
    aggregateType: text('aggregate_type').notNull(),
    aggregateId: text('aggregate_id').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    state: text('state').notNull().default('PENDING'), // PENDING | PROCESSING | PROCESSED | FAILED
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    nextRetryAt: timestamp('next_retry_at', { withTimezone: true }).defaultNow().notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_outbox_state_retry').on(table.state, table.nextRetryAt)]
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    businessId: uuid('business_id').references(() => businesses.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull().default('IN_APP'), // IN_APP | SMS | EMAIL
    severity: text('severity').notNull().default('info'), // info | success | warning | critical
    title: text('title').notNull(),
    message: text('message').notNull(),
    status: text('status').notNull().default('DELIVERED'), // PENDING | DELIVERED | FAILED
    actionRoute: text('action_route'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_notifications_user').on(table.userId)]
);

export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reporterUserId: uuid('reporter_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    businessId: uuid('business_id').references(() => businesses.id, { onDelete: 'set null' }),
    reporterName: text('reporter_name').notNull(),
    subject: text('subject').notNull(),
    description: text('description'),
    category: text('category').notNull().default('RECONCILIATION'), // RECONCILIATION | CONSENT | ACCOUNT | TECHNICAL
    status: text('status').notNull().default('OPEN'), // OPEN | IN_PROGRESS | RESOLVED
    priority: text('priority').notNull().default('MEDIUM'),
    resolutionNote: text('resolution_note'),
    assignedAdminId: uuid('assigned_admin_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_support_tickets_status').on(table.status)]
);

export const vaultObjects = pgTable(
  'vault_objects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    objectPath: text('object_path').notNull().unique(),
    contentType: text('content_type').notNull().default('application/octet-stream'),
    fileName: text('file_name').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    dataBase64: text('data_base_64').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_vault_objects_path').on(table.objectPath)]
);

export const authorizedAdmins = pgTable(
  'authorized_admins',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull().unique(),
    fullName: text('full_name'),
    note: text('note'),
    isActive: boolean('is_active').notNull().default(true),
    addedByUserId: uuid('added_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_authorized_admins_email').on(table.email)]
);

export const systemSettings = pgTable('system_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

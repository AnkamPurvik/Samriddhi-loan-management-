import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, ensureDatabaseReady } from '../../db/index.ts';
import {
  users,
  vendors,
  businesses,
  businessMemberships,
  institutions,
  institutionMembers,
  loanProducts,
  expenseCategories,
  dataSources,
  transactions,
  receivables,
  supplierPayables,
  dailyCloses,
  cashPlans,
  cashPlanLines,
  loans,
  loanTermsVersions,
  repaymentSchedules,
  payments,
  paymentAllocations,
  loanApplications,
  loanDocuments,
  loanStateHistory,
  sourceEvidence,
  consents,
  consentAccessEvents,
  auditLogs,
  notifications,
  supportTickets,
} from '../../db/schema.ts';
import {
  generateAmortizationSchedulePaise,
  rupeesToPaise,
} from '../engine/financialEngine.ts';
import { savePrivateObject } from './privateVault.ts';
import { recomputeBusinessIntelligence } from '../worker/outboxWorker.ts';

export const DEMO_ENTITY_IDS = {
  VENDOR_USER: '11111111-1111-4111-8111-111111111101',
  LENDER_USER: '11111111-1111-4111-8111-111111111102',
  ADMIN_USER: '11111111-1111-4111-8111-111111111103',
  INSTITUTION: '22222222-2222-4222-8222-222222222201',
  VENDOR: '33333333-3333-4333-8333-333333333301',
  BIZ_MAIN: '44444444-4444-4444-8444-444444444401',
  BIZ_SECOND: '44444444-4444-4444-8444-444444444402',
} as const;

export const DEMO_UUID_PREFIX = 'dddddddd-dddd-4ddd-8ddd-';

/**
 * Generates deterministic UUID v4 strings for seeded demo records so every
 * serverless instance produces identical entity IDs across reloads.
 */
export function demoUuid(key: string): string {
  const hex = crypto.createHash('sha256').update(`samriddhi-demo:${key}`).digest('hex').slice(0, 12);
  return `${DEMO_UUID_PREFIX}${hex}`;
}

export function isSeededDemoUuid(id: string | null | undefined): boolean {
  if (!id) return false;
  if (id.startsWith(DEMO_UUID_PREFIX)) return true;
  return (Object.values(DEMO_ENTITY_IDS) as string[]).includes(id);
}

export const DEMO_MOBILES = {
  VENDOR: '+91 98201 44510',
  LENDER: '+91 98201 77820',
  ADMIN: '+91 98201 99900',
};

const DEFAULT_CATEGORIES: Array<{ name: string; type: string; isEssential: boolean }> = [
  { name: 'Daily Sales', type: 'INCOME', isEssential: true },
  { name: 'Bulk Order', type: 'INCOME', isEssential: true },
  { name: 'Custom Stitching', type: 'INCOME', isEssential: true },
  { name: 'Credit Receivable Collection', type: 'INCOME', isEssential: true },
  { name: 'Stock/Raw Materials', type: 'BUSINESS_EXPENSE', isEssential: true },
  { name: 'Shop Rent', type: 'BUSINESS_EXPENSE', isEssential: true },
  { name: 'Electricity & Utilities', type: 'BUSINESS_EXPENSE', isEssential: true },
  { name: 'Transport & Delivery', type: 'BUSINESS_EXPENSE', isEssential: true },
  { name: 'Equipment Maintenance', type: 'BUSINESS_EXPENSE', isEssential: true },
  { name: 'Recurring Wages', type: 'COMMITMENT', isEssential: true },
  { name: 'Supplier Payable', type: 'COMMITMENT', isEssential: true },
  { name: 'Household Groceries', type: 'HOUSEHOLD_DRAW', isEssential: false },
  { name: 'School Fees', type: 'HOUSEHOLD_DRAW', isEssential: false },
  { name: 'Medical & Health', type: 'HOUSEHOLD_DRAW', isEssential: false },
  { name: 'Loan Disbursal Reserve', type: 'LOAN_DISBURSAL', isEssential: false },
  { name: 'Loan Installment', type: 'LOAN_REPAYMENT', isEssential: true },
];

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function daysFromNow(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export async function ensureDefaultExpenseCategoriesSeeded(): Promise<void> {
  const existingCats = await db.select().from(expenseCategories).limit(1);
  if (existingCats.length === 0) {
    await db.insert(expenseCategories).values(
      DEFAULT_CATEGORIES.map((c) => ({
        name: c.name,
        type: c.type,
        isEssential: c.isEssential,
        isSystemDefault: true,
      }))
    );
  }
}

let activeDemoSeedPromise: Promise<{ seeded: boolean }> | null = null;

export async function ensureDemoDataSeeded(): Promise<{ seeded: boolean }> {
  if (activeDemoSeedPromise) {
    return activeDemoSeedPromise;
  }
  activeDemoSeedPromise = (async () => {
    try {
      await ensureDatabaseReady();
      const existingDemoUser = await db
        .select()
        .from(users)
        .where(eq(users.mobile, DEMO_MOBILES.VENDOR))
        .limit(1);

      if (existingDemoUser.length > 0) {
        await ensureExpandedLenderCohortSeeded();
        return { seeded: false };
      }

      await seedDemoDataInternal();
      return { seeded: true };
    } finally {
      activeDemoSeedPromise = null;
    }
  })();
  return activeDemoSeedPromise;
}

export async function resetDemoData(): Promise<void> {
  activeDemoSeedPromise = null;
  await ensureDatabaseReady();
  // Delete only isDemo records (cascade cleans up dependent demo rows cleanly while preserving real user accounts)
  await db.delete(users).where(eq(users.isDemo, true));
  await db.delete(institutions).where(eq(institutions.isDemo, true));
  await seedDemoDataInternal();
}

async function seedDemoDataInternal(): Promise<void> {
  // 1. Ensure default expense categories exist
  await ensureDefaultExpenseCategoriesSeeded();

  // 2. Demo Users (Vendor, Lender Officer, Platform Admin) with deterministic IDs
  const [vendorUser] = await db
    .insert(users)
    .values({
      id: DEMO_ENTITY_IDS.VENDOR_USER,
      mobile: DEMO_MOBILES.VENDOR,
      email: 'ananya.textiles@samriddhi.demo',
      fullName: 'Ananya Devi',
      role: 'VENDOR',
      status: 'ACTIVE',
      language: 'en',
      accessibilityPrefs: { highContrast: false, largeText: false, simplifiedMode: false },
      isDemo: true,
    })
    .returning();

  const [lenderUser] = await db
    .insert(users)
    .values({
      id: DEMO_ENTITY_IDS.LENDER_USER,
      mobile: DEMO_MOBILES.LENDER,
      email: 'vikram.rathore@sankalpmfi.demo',
      fullName: 'Vikram Rathore',
      role: 'LENDER_OFFICER',
      status: 'ACTIVE',
      language: 'en',
      accessibilityPrefs: { highContrast: false, largeText: false, simplifiedMode: false },
      isDemo: true,
    })
    .returning();

  const [adminUser] = await db
    .insert(users)
    .values({
      id: DEMO_ENTITY_IDS.ADMIN_USER,
      mobile: DEMO_MOBILES.ADMIN,
      email: 'meera.admin@samriddhi.demo',
      fullName: 'Meera Iyer',
      role: 'PLATFORM_ADMIN',
      status: 'ACTIVE',
      language: 'en',
      accessibilityPrefs: { highContrast: false, largeText: false, simplifiedMode: false },
      isDemo: true,
    })
    .returning();

  // 3. Institution & Loan Products
  const [inst] = await db
    .insert(institutions)
    .values({
      id: DEMO_ENTITY_IDS.INSTITUTION,
      name: 'Sankalp Microfinance Collective',
      registrationCode: 'NBFC-MFI-2026-SK01',
      location: 'Jaipur, Rajasthan',
      status: 'ACTIVE',
      isDemo: true,
    })
    .returning();

  await db.insert(institutionMembers).values({
    institutionId: inst.id,
    userId: lenderUser.id,
    designation: 'Senior Credit & Reconciliation Officer',
    memberRole: 'LENDER_OFFICER',
    badgeCode: 'MFI-04',
  });

  const [prodMicro, prodEquip] = await db
    .insert(loanProducts)
    .values([
      {
        id: demoUuid('prod-micro'),
        institutionId: inst.id,
        name: 'Pragati Working Capital Microloan',
        loanStructure: 'MICROLOAN',
        minAmountPaise: rupeesToPaise(5000),
        maxAmountPaise: rupeesToPaise(50000),
        annualInterestRatePct: '18.00',
        processingFeePct: '2.00',
        minTenureMonths: 3,
        maxTenureMonths: 12,
        isActive: true,
      },
      {
        id: demoUuid('prod-equip'),
        institutionId: inst.id,
        name: 'Kaushal Equipment & Loom Term Loan',
        loanStructure: 'TERM_LOAN',
        minAmountPaise: rupeesToPaise(15000),
        maxAmountPaise: rupeesToPaise(150000),
        annualInterestRatePct: '16.50',
        processingFeePct: '2.00',
        minTenureMonths: 6,
        maxTenureMonths: 24,
        isActive: true,
      },
    ])
    .returning();

  // 4. Vendor & Two Businesses (enabling Multi-Business Switcher!)
  const [vendor] = await db
    .insert(vendors)
    .values({
      id: DEMO_ENTITY_IDS.VENDOR,
      userId: vendorUser.id,
      onboardingStatus: 'COMPLETED',
      householdTrackingOptIn: true,
      badgeCode: 'VND-101',
      isDemo: true,
    })
    .returning();

  const [bizMain, bizWholesale] = await db
    .insert(businesses)
    .values([
      {
        id: DEMO_ENTITY_IDS.BIZ_MAIN,
        vendorId: vendor.id,
        businessName: 'Ananya Textiles & Tailoring',
        businessType: 'Tailor & Apparel',
        location: 'Johari Bazaar, Jaipur',
        operatingDaysPerWeek: 6,
        operatingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        operatingYears: 4,
        openingCashPaise: rupeesToPaise(4500),
        openingBankPaise: rupeesToPaise(3200),
        openingDate: daysAgo(14),
        cashReservedPaise: rupeesToPaise(3500),
        isDemo: true,
      },
      {
        id: DEMO_ENTITY_IDS.BIZ_SECOND,
        vendorId: vendor.id,
        businessName: 'Ananya Wholesale Threads & Lace',
        businessType: 'Handloom Artisan',
        location: 'Bapu Bazaar, Jaipur',
        operatingDaysPerWeek: 5,
        operatingDays: ['Mon', 'Tue', 'Wed', 'Fri', 'Sat'],
        operatingYears: 2,
        openingCashPaise: rupeesToPaise(2200),
        openingBankPaise: rupeesToPaise(1800),
        openingDate: daysAgo(14),
        cashReservedPaise: rupeesToPaise(1200),
        isDemo: true,
      },
    ])
    .returning();

  await db.insert(businessMemberships).values([
    { businessId: bizMain.id, userId: vendorUser.id, memberRole: 'OWNER' },
    { businessId: bizWholesale.id, userId: vendorUser.id, memberRole: 'OWNER' },
  ]);

  // 5. Data Sources & 10 Days of Realistic Cashbook Transactions (leaving 4 days missing = unknown)
  const [dsManual, dsClose] = await db
    .insert(dataSources)
    .values([
      {
        id: demoUuid('ds-manual'),
        businessId: bizMain.id,
        sourceType: 'MANUAL_ENTRY',
        label: 'Vendor Cashbook Entry',
        verifiedStatus: 'SELF_DECLARED',
      },
      {
        id: demoUuid('ds-close'),
        businessId: bizMain.id,
        sourceType: 'DAILY_CLOSE',
        label: 'End-of-Day Physical Cash Count',
        verifiedStatus: 'VERIFIED',
      },
    ])
    .returning();

  const seededTxs = [
    { d: 12, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Festive blouse & suit stitching orders', amt: 2400, prov: 'CONFIRMED', hh: false },
    { d: 12, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Stock/Raw Materials', desc: 'Cotton lining & thread spools', amt: 950, prov: 'MANUAL', hh: false },
    { d: 10, type: 'INCOME', mode: 'CASH', cat: 'Daily Sales', desc: 'Walk-in alteration & retail sales', amt: 1850, prov: 'DAILY_CLOSE', hh: false },
    { d: 10, type: 'HOUSEHOLD_DRAW', mode: 'CASH', cat: 'Household Groceries', desc: 'Weekly family rations (private)', amt: 650, prov: 'MANUAL', hh: true },
    { d: 8, type: 'INCOME', mode: 'UPI', cat: 'Bulk Order', desc: 'Boutique uniform batch advance', amt: 4200, prov: 'CONFIRMED', hh: false },
    { d: 8, type: 'BUSINESS_EXPENSE', mode: 'UPI', cat: 'Shop Rent', desc: 'Monthly stall rent transfer', amt: 2500, prov: 'CONFIRMED', hh: false },
    { d: 6, type: 'INCOME', mode: 'CASH', cat: 'Custom Stitching', desc: 'Wedding lehenga finishing', amt: 2900, prov: 'DAILY_CLOSE', hh: false },
    { d: 6, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Electricity & Utilities', desc: 'Shop electricity meter recharge', amt: 480, prov: 'MANUAL', hh: false },
    { d: 4, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'QR counter sales', amt: 2150, prov: 'CONFIRMED', hh: false },
    { d: 4, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Transport & Delivery', desc: 'Wholesale market auto fare', amt: 220, prov: 'MANUAL', hh: false },
    { d: 2, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Tailoring pickups & retail', amt: 2600, prov: 'CONFIRMED', hh: false },
    { d: 2, type: 'HOUSEHOLD_DRAW', mode: 'UPI', cat: 'School Fees', desc: 'Quarterly school tuition (private)', amt: 900, prov: 'MANUAL', hh: true },
    { d: 1, type: 'INCOME', mode: 'CASH', cat: 'Daily Sales', desc: 'Counter cash receipts', amt: 1950, prov: 'DAILY_CLOSE', hh: false },
    { d: 1, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Stock/Raw Materials', desc: 'Zari border & buttons', amt: 700, prov: 'MANUAL', hh: false },
    { d: 0, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Morning UPI sales batch', amt: 1650, prov: 'CONFIRMED', hh: false },
    { d: 0, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Equipment Maintenance', desc: 'Sewing machine needle & oil service', amt: 280, prov: 'MANUAL', hh: false },
  ];

  await db.insert(transactions).values(
    seededTxs.map((t, idx) => ({
      id: demoUuid(`tx-main-${idx}`),
      businessId: bizMain.id,
      vendorId: vendor.id,
      dataSourceId: t.prov === 'DAILY_CLOSE' ? dsClose.id : dsManual.id,
      entryDate: daysAgo(t.d),
      type: t.type,
      paymentMode: t.mode,
      categoryName: t.cat,
      description: t.desc,
      amountPaise: rupeesToPaise(t.amt),
      isHouseholdDraw: t.hh,
      provenance: t.prov,
      status: 'POSTED',
      isDemo: true,
    }))
  );

  // Add 3 entries for the second business so multi-business switch shows distinct numbers
  await db.insert(transactions).values([
    {
      id: demoUuid('tx-wholesale-0'),
      businessId: bizWholesale.id,
      vendorId: vendor.id,
      entryDate: daysAgo(3),
      type: 'INCOME',
      paymentMode: 'UPI',
      categoryName: 'Bulk Order',
      description: 'Wholesale lace rolls to Sanganer unit',
      amountPaise: rupeesToPaise(3800),
      isHouseholdDraw: false,
      provenance: 'CONFIRMED',
      status: 'POSTED',
      isDemo: true,
    },
    {
      id: demoUuid('tx-wholesale-1'),
      businessId: bizWholesale.id,
      vendorId: vendor.id,
      entryDate: daysAgo(1),
      type: 'BUSINESS_EXPENSE',
      paymentMode: 'CASH',
      categoryName: 'Stock/Raw Materials',
      description: 'Dyeing yarn cones restock',
      amountPaise: rupeesToPaise(1450),
      isHouseholdDraw: false,
      provenance: 'MANUAL',
      status: 'POSTED',
      isDemo: true,
    },
  ]);

  // 6. Credit Receivables, Supplier Payables & Daily Close
  await db.insert(receivables).values([
    {
      id: demoUuid('rec-0'),
      businessId: bizMain.id,
      customerName: 'Meenakshi Boutique',
      invoiceRef: 'INV-2026-104',
      amountPaise: rupeesToPaise(3400),
      expectedDate: daysFromNow(4),
      status: 'PENDING',
    },
    {
      id: demoUuid('rec-1'),
      businessId: bizMain.id,
      customerName: 'Jaipur Craft Collective',
      invoiceRef: 'INV-2026-098',
      amountPaise: rupeesToPaise(2100),
      expectedDate: daysFromNow(9),
      status: 'PENDING',
    },
  ]);

  await db.insert(supplierPayables).values([
    {
      id: demoUuid('pay-0'),
      businessId: bizMain.id,
      supplierName: 'Shree Ganesh Textile Mills',
      categoryName: 'Stock/Raw Materials',
      amountPaise: rupeesToPaise(2800),
      dueDate: daysFromNow(6),
      isEssential: true,
      status: 'OPEN',
    },
    {
      id: demoUuid('pay-1'),
      businessId: bizMain.id,
      supplierName: 'Assistant Tailor Weekly Wages',
      categoryName: 'Recurring Wages',
      amountPaise: rupeesToPaise(1800),
      dueDate: daysFromNow(3),
      isEssential: true,
      status: 'OPEN',
    },
  ]);

  await db.insert(dailyCloses).values({
    id: demoUuid('close-0'),
    businessId: bizMain.id,
    closeDate: daysAgo(1),
    expectedCashPaise: rupeesToPaise(8150),
    countedCashPaise: rupeesToPaise(8100),
    variancePaise: rupeesToPaise(-50),
    notes: 'Minor ₹50 petty tea & change rounding variance.',
  });

  // 7. Active 30-Day Cash Plan with Dated Lines (V3 Cash Plan)
  const [plan] = await db
    .insert(cashPlans)
    .values({
      id: demoUuid('plan-0'),
      businessId: bizMain.id,
      title: '30-Day Festive Season Cash Plan',
      startDate: daysAgo(0),
      endDate: daysFromNow(30),
      reserveFloorPaise: rupeesToPaise(3000),
      assumptions: {
        conservativeHaircutPct: 25,
        optimisticLiftPct: 15,
        notes: 'Conservative case models 25% softer walk-in demand after festive week.',
      },
      status: 'ACTIVE',
    })
    .returning();

  await db.insert(cashPlanLines).values([
    {
      planId: plan.id,
      lineDate: daysFromNow(4),
      lineType: 'EXPECTED_RECEIPT',
      label: 'Meenakshi Boutique Receivable',
      estimateAmountPaise: rupeesToPaise(3400),
      confidenceLabel: 'CONFIRMED_EVENT',
      sourceNote: 'Invoice INV-2026-104 confirmed over WhatsApp',
    },
    {
      planId: plan.id,
      lineDate: daysFromNow(12),
      lineType: 'EXPECTED_RECEIPT',
      label: 'Projected 3-Week Counter & UPI Sales',
      estimateAmountPaise: rupeesToPaise(22000),
      confidenceLabel: 'HISTORICAL_BENCHMARK',
      sourceNote: 'Based on ₹1,900/day 14-day average',
    },
    {
      planId: plan.id,
      lineDate: daysFromNow(6),
      lineType: 'ESSENTIAL_OUTFLOW',
      label: 'Fabric Stock & Shop Rent',
      estimateAmountPaise: rupeesToPaise(11500),
      confidenceLabel: 'HISTORICAL_BENCHMARK',
      sourceNote: 'Core shop operations',
    },
    {
      planId: plan.id,
      lineDate: daysFromNow(3),
      lineType: 'COMMITTED_OUTFLOW',
      label: 'Supplier Payables & Assistant Wages',
      estimateAmountPaise: rupeesToPaise(4600),
      confidenceLabel: 'CONFIRMED_EVENT',
      sourceNote: 'Committed dues from V1 Commitments',
    },
    {
      planId: plan.id,
      lineDate: daysFromNow(15),
      lineType: 'PLANNED_HOUSEHOLD',
      label: 'Planned Family Groceries & Utilities',
      estimateAmountPaise: rupeesToPaise(3500),
      confidenceLabel: 'ESTIMATE',
      sourceNote: 'Private household allocation',
    },
  ]);

  // 8. Active Disbursed Loan + Versioned Terms + Schedule + Payments (1 CONFIRMED, 1 VENDOR_REPORTED, 1 NEEDS_REVIEW)
  const { termsSnapshot, schedule } = generateAmortizationSchedulePaise({
    sanctionedPrincipalPaise: rupeesToPaise(24000),
    annualInterestRatePct: 18,
    tenureMonths: 6,
    processingFeePct: 2,
    interestMethod: 'REDUCING_BALANCE',
    frequency: 'MONTHLY',
    startDate: daysAgo(65),
  });

  const [loan1] = await db
    .insert(loans)
    .values({
      id: demoUuid('loan-1'),
      loanCode: 'LN-SK-2026-01',
      vendorId: vendor.id,
      businessId: bizMain.id,
      institutionId: inst.id,
      productId: prodMicro.id,
      lenderName: inst.name,
      loanPurpose: 'Festive fabric inventory expansion',
      loanStructure: 'MICROLOAN',
      interestMethod: 'REDUCING_BALANCE',
      sanctionedPrincipalPaise: termsSnapshot.sanctionedPrincipalPaise,
      processingFeePaise: termsSnapshot.processingFeePaise,
      disbursedAmountPaise: termsSnapshot.disbursedAmountPaise,
      outstandingPrincipalPaise:
        termsSnapshot.sanctionedPrincipalPaise - schedule[0].principalDuePaise,
      annualInterestRatePct: '18.00',
      tenureMonths: 6,
      frequency: 'MONTHLY',
      status: 'DISBURSED',
      sourceType: 'LENDER_VERIFIED',
      disbursedDate: daysAgo(65),
      isDemo: true,
    })
    .returning();

  const [termsV1] = await db
    .insert(loanTermsVersions)
    .values({
      id: demoUuid('loan-1-terms-v1'),
      loanId: loan1.id,
      versionNumber: 1,
      termsSnapshot,
      effectiveFrom: daysAgo(65),
    })
    .returning();

  await db.insert(sourceEvidence).values({
    loanId: loan1.id,
    evidenceType: 'SANCTION_LETTER',
    verificationSource: 'LENDER_CONFIRMED',
    verifiedStatus: 'VERIFIED',
  });

  // Log Loan Disbursal strictly as LOAN_DISBURSAL (never INCOME!)
  await db.insert(transactions).values({
    id: demoUuid('tx-disbursal-1'),
    businessId: bizMain.id,
    vendorId: vendor.id,
    entryDate: daysAgo(65),
    type: 'LOAN_DISBURSAL',
    paymentMode: 'BANK_TRANSFER',
    categoryName: 'Loan Disbursal Reserve',
    description: `Net loan disbursal ${loan1.loanCode} (after ₹480 processing fee)`,
    amountPaise: termsSnapshot.disbursedAmountPaise,
    isHouseholdDraw: false,
    provenance: 'CONFIRMED',
    status: 'POSTED',
    referenceId: loan1.loanCode,
    isDemo: true,
  });

  const insertedSchedules = await db
    .insert(repaymentSchedules)
    .values(
      schedule.map((s, idx) => {
        const dueDate =
          idx === 0
            ? daysAgo(35)
            : idx === 1
              ? daysAgo(5)
              : idx === 2
                ? daysFromNow(6)
                : daysFromNow(6 + (idx - 2) * 30);
        return {
          id: demoUuid(`loan-1-sched-${s.installmentNumber}`),
          loanId: loan1.id,
          termsVersionId: termsV1.id,
          installmentNumber: s.installmentNumber,
          dueDate,
          frequency: 'MONTHLY',
          principalDuePaise: s.principalDuePaise,
          interestDuePaise: s.interestDuePaise,
          feesDuePaise: 0,
          totalDuePaise: s.totalDuePaise,
          paidPrincipalPaise: idx === 0 ? s.principalDuePaise : 0,
          paidInterestPaise: idx === 0 ? s.interestDuePaise : 0,
          paidFeesPaise: 0,
          paidTotalPaise: idx === 0 ? s.totalDuePaise : 0,
          status:
            idx === 0
              ? 'CONFIRMED'
              : idx === 1
                ? 'NEEDS_REVIEW'
                : idx === 2
                  ? 'VENDOR_REPORTED'
                  : 'SCHEDULED',
        };
      })
    )
    .returning();

  // Payment 1: CONFIRMED + allocated
  const [p1] = await db
    .insert(payments)
    .values({
      id: demoUuid('loan-1-pmt-1'),
      loanId: loan1.id,
      scheduleId: insertedSchedules[0].id,
      vendorId: vendor.id,
      amountPaise: insertedSchedules[0].totalDuePaise,
      confirmedAmountPaise: insertedSchedules[0].totalDuePaise,
      paymentDate: daysAgo(35),
      paymentMode: 'UPI',
      referenceNumber: 'UTR-SK-880101',
      status: 'CONFIRMED',
      providerCallbackId: 'CB-SEED-001',
      reconciliationNote: 'Auto-matched exact UPI settlement.',
      reconciledByUserId: lenderUser.id,
      reconciledAt: new Date(Date.now() - 35 * 24 * 60 * 60 * 1000),
    })
    .returning();

  await db.insert(paymentAllocations).values({
    paymentId: p1.id,
    scheduleId: insertedSchedules[0].id,
    allocatedPrincipalPaise: insertedSchedules[0].principalDuePaise,
    allocatedInterestPaise: insertedSchedules[0].interestDuePaise,
    allocatedFeesPaise: 0,
    allocatedTotalPaise: insertedSchedules[0].totalDuePaise,
  });

  // Payment 2: NEEDS_REVIEW (ready for Lender Reconciliation Queue officer action!)
  await db.insert(payments).values({
    id: demoUuid('loan-1-pmt-2'),
    loanId: loan1.id,
    scheduleId: insertedSchedules[1].id,
    vendorId: vendor.id,
    amountPaise: insertedSchedules[1].totalDuePaise,
    confirmedAmountPaise: insertedSchedules[1].totalDuePaise - rupeesToPaise(250),
    paymentDate: daysAgo(4),
    paymentMode: 'UPI',
    referenceNumber: 'UTR-SK-880219',
    status: 'NEEDS_REVIEW',
    reconciliationNote:
      'Provider callback reported ₹250 less than vendor entry with mismatched UTR suffix. Requires Officer reconciliation.',
  });

  // Payment 3: VENDOR_REPORTED (ready for Payment Callback Simulator!)
  await db.insert(payments).values({
    id: demoUuid('loan-1-pmt-3'),
    loanId: loan1.id,
    scheduleId: insertedSchedules[2].id,
    vendorId: vendor.id,
    amountPaise: insertedSchedules[2].totalDuePaise,
    paymentDate: daysAgo(0),
    paymentMode: 'UPI',
    referenceNumber: 'UTR-SK-880355',
    status: 'VENDOR_REPORTED',
    reconciliationNote: 'Vendor self-entry awaiting signed provider confirmation.',
  });

  // 9. Loan Application in UNDER_REVIEW with a real Private Vault sample document
  const [app1] = await db
    .insert(loanApplications)
    .values({
      id: demoUuid('app-1'),
      applicationCode: 'APP-2026-409',
      vendorId: vendor.id,
      businessId: bizMain.id,
      institutionId: inst.id,
      productId: prodEquip.id,
      requestedAmountPaise: rupeesToPaise(35000),
      tenureMonths: 12,
      purpose: 'Industrial overlock sewing machine & winter wool stock',
      useOfFunds: {
        equipmentPaise: rupeesToPaise(22000),
        inventoryPaise: rupeesToPaise(9000),
        workingCapitalPaise: rupeesToPaise(4000),
      },
      status: 'UNDER_REVIEW',
    })
    .returning();

  const savedDoc = await savePrivateObject({
    folder: 'loan-documents',
    fileName: 'ananya-shop-license-2026.txt',
    contentBuffer: Buffer.from(
      'SAMRIDDHI VERIFIED SHOP LICENSE SUMMARY\nBusiness: Ananya Textiles & Tailoring\nLocation: Johari Bazaar, Jaipur\nRegistration: RJ-JPR-SHP-2022-88412\nStatus: Active & Renewed\n',
      'utf8'
    ),
  });

  await db.insert(loanDocuments).values({
    applicationId: app1.id,
    uploadedByUserId: vendorUser.id,
    documentType: 'SHOP_LICENSE',
    fileName: 'ananya-shop-license-2026.txt',
    mimeType: 'text/plain',
    sizeBytes: savedDoc.sizeBytes,
    privateObjectKey: savedDoc.privateObjectKey,
    reviewStatus: 'VERIFIED',
    reviewNote: 'Verified against Jaipur municipal registry.',
  });

  await db.insert(loanStateHistory).values([
    {
      applicationId: app1.id,
      fromStatus: 'DRAFT',
      toStatus: 'SUBMITTED',
      actorUserId: vendorUser.id,
      actorRole: 'VENDOR',
      note: 'Vendor submitted application with itemized use of funds.',
    },
    {
      applicationId: app1.id,
      fromStatus: 'SUBMITTED',
      toStatus: 'UNDER_REVIEW',
      actorUserId: lenderUser.id,
      actorRole: 'LENDER_OFFICER',
      note: 'Assigned to Vikram Rathore for cashflow readiness underwriting.',
    },
  ]);

  // 10. Active Consent (Household Withdrawals EXCLUDED by default!) + Access Log
  const [consent] = await db
    .insert(consents)
    .values({
      vendorId: vendor.id,
      businessId: bizMain.id,
      institutionId: inst.id,
      purpose: 'LOAN_UNDERWRITING',
      allowedScopes: [
        'AGGREGATED_REVENUE',
        'OPERATING_EXPENSES',
        'REPAYMENT_HISTORY',
        'READINESS_STATUS',
      ],
      includeHouseholdWithdrawals: false,
      periodDays: 90,
      expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    })
    .returning();

  await db.insert(consentAccessEvents).values({
    consentId: consent.id,
    vendorId: vendor.id,
    businessId: bizMain.id,
    institutionId: inst.id,
    actorUserId: lenderUser.id,
    actorName: lenderUser.fullName,
    purpose: 'LOAN_UNDERWRITING',
    requestedFields: [
      'AGGREGATED_REVENUE',
      'OPERATING_EXPENSES',
      'REPAYMENT_HISTORY',
      'READINESS_STATUS',
      'HOUSEHOLD_DRAWS',
    ],
    returnedFields: [
      'AGGREGATED_REVENUE',
      'OPERATING_EXPENSES',
      'REPAYMENT_HISTORY',
      'READINESS_STATUS',
    ],
    blockedFields: ['HOUSEHOLD_DRAWS'],
    outcome: 'ALLOW',
  });

  // 11. Support Ticket, Notifications & Audit Log
  await db.insert(supportTickets).values({
    reporterUserId: vendorUser.id,
    reporterName: vendorUser.fullName,
    subject: 'Clarification on UTR-SK-880219 partial provider confirmation',
    category: 'RECONCILIATION',
    status: 'OPEN',
    priority: 'HIGH',
  });

  await db.insert(notifications).values([
    {
      userId: vendorUser.id,
      businessId: bizMain.id,
      channel: 'IN_APP',
      severity: 'warning',
      title: 'Payment UTR-SK-880219 Under Officer Review',
      message:
        'Your lender received ₹250 less than reported. Officer Vikram Rathore is reconciling the discrepancy.',
      status: 'DELIVERED',
      actionRoute: '/app/loans',
    },
    {
      userId: lenderUser.id,
      channel: 'IN_APP',
      severity: 'info',
      title: '1 Payment Exception in Reconciliation Queue',
      message: 'Installment #2 for LN-SK-2026-01 (Ananya Textiles) is marked NEEDS_REVIEW.',
      status: 'DELIVERED',
      actionRoute: '/lender/reconciliation',
    },
  ]);

  await db.insert(auditLogs).values({
    actorUserId: adminUser.id,
    actorName: adminUser.fullName,
    actorRole: 'PLATFORM_ADMIN',
    action: 'DEMO_ENVIRONMENT_SEEDED',
    entityType: 'SYSTEM',
    entityId: inst.id,
    isPrivilegedAccess: false,
    metadata: { businessesSeeded: 2, institution: inst.name },
  });

  // 12. Compute initial Financial Summaries, Forecast Snapshots, Risk Assessments & Recommendations
  await recomputeBusinessIntelligence(bizMain.id, { emitAlerts: false });
  await recomputeBusinessIntelligence(bizWholesale.id, { emitAlerts: false });

  // 13. Enrich with 5 additional diverse micro-entrepreneurs across risk & consent tiers
  await ensureExpandedLenderCohortSeeded();
}

/**
 * Idempotently seeds 5 additional micro-entrepreneurs (totaling 6 borrowers under Sankalp MFI)
 * spanning ON_TRACK, ATTENTION, POTENTIAL_SHORTFALL, and CONSENT_REVOKED tiers.
 * Safe to run on already-seeded databases without altering Ananya Devi's existing data.
 */
async function ensureExpandedLenderCohortSeeded(): Promise<void> {
  const COHORT_SENTINEL_MOBILE = '+91 98201 55101';
  const alreadySeeded = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.mobile, COHORT_SENTINEL_MOBILE))
    .limit(1);
  if (alreadySeeded.length > 0) return;

  const [inst] = await db
    .select()
    .from(institutions)
    .where(eq(institutions.registrationCode, 'NBFC-MFI-2026-SK01'))
    .limit(1);
  const [lenderUser] = await db
    .select()
    .from(users)
    .where(eq(users.mobile, DEMO_MOBILES.LENDER))
    .limit(1);
  if (!inst || !lenderUser) return;

  const instProds = await db
    .select()
    .from(loanProducts)
    .where(eq(loanProducts.institutionId, inst.id));
  const prodMicro = instProds.find((p) => p.loanStructure === 'MICROLOAN') || instProds[0];
  const prodEquip = instProds.find((p) => p.loanStructure === 'TERM_LOAN') || instProds[0];
  if (!prodMicro || !prodEquip) return;

  interface CohortSpec {
    mobile: string;
    email: string;
    fullName: string;
    badgeCode: string;
    businessName: string;
    businessType: string;
    location: string;
    operatingYears: number;
    operatingDays: string[];
    openingCash: number;
    openingBank: number;
    cashReserved: number;
    txs: Array<{
      d: number;
      type: 'INCOME' | 'BUSINESS_EXPENSE' | 'HOUSEHOLD_DRAW';
      mode: 'UPI' | 'CASH';
      cat: string;
      desc: string;
      amt: number;
      prov: 'CONFIRMED' | 'DAILY_CLOSE' | 'MANUAL';
    }>;
    planFloor: number;
    planReceipts: number;
    planEssential: number;
    planCommitted: number;
    planHousehold: number;
    loan: {
      code: string;
      purpose: string;
      principal: number;
      rate: number;
      tenure: number;
      structure: 'MICROLOAN' | 'TERM_LOAN';
      disbursedDaysAgo: number;
      confirmedCount: number;
      nextDueInDays: number;
      exception?: {
        type: 'NEEDS_REVIEW' | 'VENDOR_REPORTED';
        daysAgoDue: number;
        shortfallRupees?: number;
        utr: string;
        note: string;
      };
    };
    application?: {
      code: string;
      amount: number;
      tenure: number;
      purpose: string;
      status: 'SUBMITTED' | 'APPROVED' | 'DOCUMENTS_REQUIRED';
      useOfFunds: { equipmentPaise: number; inventoryPaise: number; workingCapitalPaise: number };
      docName: string;
      docType: string;
      docStatus: 'VERIFIED' | 'PENDING';
    };
    consentRevoked?: boolean;
  }

  const specs: CohortSpec[] = [
    {
      mobile: '+91 98201 55101',
      email: 'ramesh.dairy@samriddhi.demo',
      fullName: 'Ramesh Choudhary',
      badgeCode: 'VND-102',
      businessName: 'Ramesh Dairy & Sweets',
      businessType: 'Dairy & Sweets',
      location: 'Sanganer, Jaipur',
      operatingYears: 6,
      operatingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      openingCash: 6800,
      openingBank: 11200,
      cashReserved: 7500,
      txs: [
        { d: 11, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Morning milk & paneer counter', amt: 5200, prov: 'CONFIRMED' },
        { d: 11, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Stock/Raw Materials', desc: 'Farm milk supply delivery', amt: 2800, prov: 'MANUAL' },
        { d: 9, type: 'INCOME', mode: 'UPI', cat: 'Bulk Order', desc: 'Wedding mithai box order', amt: 7400, prov: 'CONFIRMED' },
        { d: 9, type: 'BUSINESS_EXPENSE', mode: 'UPI', cat: 'Stock/Raw Materials', desc: 'Ghee, khoya & packaging trays', amt: 3900, prov: 'CONFIRMED' },
        { d: 7, type: 'INCOME', mode: 'CASH', cat: 'Daily Sales', desc: 'Walk-in sweets counter', amt: 4800, prov: 'DAILY_CLOSE' },
        { d: 6, type: 'HOUSEHOLD_DRAW', mode: 'CASH', cat: 'Household Groceries', desc: 'Family groceries (private)', amt: 1400, prov: 'MANUAL' },
        { d: 5, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'UPI QR dairy & curd sales', amt: 5600, prov: 'CONFIRMED' },
        { d: 4, type: 'BUSINESS_EXPENSE', mode: 'UPI', cat: 'Electricity & Utilities', desc: 'Cold-storage chiller power bill', amt: 3200, prov: 'CONFIRMED' },
        { d: 3, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Weekend festive counter', amt: 6900, prov: 'CONFIRMED' },
        { d: 2, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Stock/Raw Materials', desc: 'Daily fresh milk procurement', amt: 3100, prov: 'MANUAL' },
        { d: 1, type: 'INCOME', mode: 'CASH', cat: 'Daily Sales', desc: 'Counter cash receipts', amt: 4400, prov: 'DAILY_CLOSE' },
        { d: 0, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Morning QR batch', amt: 4100, prov: 'CONFIRMED' },
      ],
      planFloor: 5000,
      planReceipts: 42000,
      planEssential: 21000,
      planCommitted: 4500,
      planHousehold: 3500,
      loan: {
        code: 'LN-SK-2026-02',
        purpose: 'Stainless steel milk chiller & display counter',
        principal: 40000,
        rate: 18,
        tenure: 6,
        structure: 'MICROLOAN',
        disbursedDaysAgo: 70,
        confirmedCount: 2,
        nextDueInDays: 4,
      },
    },
    {
      mobile: '+91 98201 55102',
      email: 'kavita.kirana@samriddhi.demo',
      fullName: 'Kavita Sharma',
      badgeCode: 'VND-103',
      businessName: 'Kavita General & Kirana',
      businessType: 'Kirana & Grocery',
      location: 'Mansarovar, Jaipur',
      operatingYears: 3,
      operatingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      openingCash: 2800,
      openingBank: 2400,
      cashReserved: 2200,
      txs: [
        { d: 10, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Grocery QR receipts', amt: 2300, prov: 'CONFIRMED' },
        { d: 10, type: 'BUSINESS_EXPENSE', mode: 'UPI', cat: 'Stock/Raw Materials', desc: 'Atta, pulses & oil wholesale', amt: 3400, prov: 'CONFIRMED' },
        { d: 8, type: 'INCOME', mode: 'CASH', cat: 'Daily Sales', desc: 'Neighborhood counter cash', amt: 2100, prov: 'DAILY_CLOSE' },
        { d: 7, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Shop Rent', desc: 'Monthly kirana shop rent', amt: 3200, prov: 'MANUAL' },
        { d: 5, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Evening UPI sales', amt: 2650, prov: 'CONFIRMED' },
        { d: 4, type: 'HOUSEHOLD_DRAW', mode: 'CASH', cat: 'School Fees', desc: 'Children tuition fee (private)', amt: 1500, prov: 'MANUAL' },
        { d: 3, type: 'INCOME', mode: 'CASH', cat: 'Daily Sales', desc: 'Daily counter cash', amt: 2450, prov: 'DAILY_CLOSE' },
        { d: 2, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Stock/Raw Materials', desc: 'FMCG & snacks replenishment', amt: 2900, prov: 'MANUAL' },
        { d: 1, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Morning & evening QR batch', amt: 2700, prov: 'CONFIRMED' },
        { d: 0, type: 'INCOME', mode: 'CASH', cat: 'Daily Sales', desc: 'Walk-in counter sales', amt: 1950, prov: 'DAILY_CLOSE' },
      ],
      planFloor: 3500,
      planReceipts: 21000,
      planEssential: 13500,
      planCommitted: 4200,
      planHousehold: 2800,
      loan: {
        code: 'LN-SK-2026-03',
        purpose: 'Festive staples & cooking oil bulk inventory',
        principal: 30000,
        rate: 18,
        tenure: 6,
        structure: 'MICROLOAN',
        disbursedDaysAgo: 62,
        confirmedCount: 1,
        nextDueInDays: 2,
        exception: {
          type: 'VENDOR_REPORTED',
          daysAgoDue: -2,
          utr: 'UTR-KV-441022',
          note: 'Vendor logged UPI repayment ahead of due date; awaiting bank settlement webhook.',
        },
      },
      application: {
        code: 'APP-2026-415',
        amount: 20000,
        tenure: 6,
        purpose: 'Winter dry fruits & packaged grain inventory expansion',
        status: 'SUBMITTED',
        useOfFunds: {
          equipmentPaise: rupeesToPaise(2000),
          inventoryPaise: rupeesToPaise(15000),
          workingCapitalPaise: rupeesToPaise(3000),
        },
        docName: 'kavita-udyam-certificate.txt',
        docType: 'UDYAM_REGISTRATION',
        docStatus: 'VERIFIED',
      },
    },
    {
      mobile: '+91 98201 55103',
      email: 'imran.handloom@samriddhi.demo',
      fullName: 'Imran Qureshi',
      badgeCode: 'VND-104',
      businessName: 'Imran Brass & Handloom Craft',
      businessType: 'Handloom Artisan',
      location: 'Bapu Bazaar, Jaipur',
      operatingYears: 5,
      operatingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      openingCash: 1600,
      openingBank: 1200,
      cashReserved: 900,
      txs: [
        { d: 11, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Hand-engraved brass lamps', amt: 2100, prov: 'CONFIRMED' },
        { d: 10, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Stock/Raw Materials', desc: 'Raw brass sheets & polish', amt: 3100, prov: 'MANUAL' },
        { d: 8, type: 'INCOME', mode: 'CASH', cat: 'Daily Sales', desc: 'Export trader sample lot', amt: 2600, prov: 'DAILY_CLOSE' },
        { d: 7, type: 'BUSINESS_EXPENSE', mode: 'UPI', cat: 'Shop Rent', desc: 'Workshop & loom shed rent', amt: 3500, prov: 'CONFIRMED' },
        { d: 5, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Bazaar tourist counter', amt: 1800, prov: 'CONFIRMED' },
        { d: 4, type: 'HOUSEHOLD_DRAW', mode: 'CASH', cat: 'Medical & Health', desc: 'Clinic & pharmacy visit (private)', amt: 1250, prov: 'MANUAL' },
        { d: 3, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Electricity & Utilities', desc: 'Buffing motor power bill', amt: 1650, prov: 'MANUAL' },
        { d: 2, type: 'INCOME', mode: 'CASH', cat: 'Daily Sales', desc: 'Local craft stall sales', amt: 1950, prov: 'DAILY_CLOSE' },
        { d: 1, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Transport & Delivery', desc: 'Metal foundry cartage', amt: 850, prov: 'MANUAL' },
        { d: 0, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Online artisan order', amt: 1400, prov: 'CONFIRMED' },
      ],
      planFloor: 3000,
      planReceipts: 11000,
      planEssential: 8800,
      planCommitted: 3200,
      planHousehold: 2400,
      loan: {
        code: 'LN-SK-2026-04',
        purpose: 'Motorized brass lathe & handloom yarn stock',
        principal: 45000,
        rate: 16.5,
        tenure: 12,
        structure: 'TERM_LOAN',
        disbursedDaysAgo: 72,
        confirmedCount: 1,
        nextDueInDays: 18,
        exception: {
          type: 'NEEDS_REVIEW',
          daysAgoDue: 12,
          shortfallRupees: 600,
          utr: 'UTR-IM-772190',
          note: 'Overdue installment #2 settled ₹600 short due to seasonal wholesale delay. Candidate for proactive restructuring.',
        },
      },
    },
    {
      mobile: '+91 98201 55104',
      email: 'suresh.hardware@samriddhi.demo',
      fullName: 'Suresh Agarwal',
      badgeCode: 'VND-105',
      businessName: 'Suresh Electricals & Hardware',
      businessType: 'Hardware & Electrical',
      location: 'Vaishali Nagar, Jaipur',
      operatingYears: 7,
      operatingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      openingCash: 8400,
      openingBank: 16500,
      cashReserved: 11000,
      txs: [
        { d: 12, type: 'INCOME', mode: 'UPI', cat: 'Bulk Order', desc: 'Contractor wiring & MCB bundle', amt: 11500, prov: 'CONFIRMED' },
        { d: 11, type: 'BUSINESS_EXPENSE', mode: 'UPI', cat: 'Stock/Raw Materials', desc: 'Havells & Polycab cable coils', amt: 7800, prov: 'CONFIRMED' },
        { d: 9, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'LED fixtures & switchboards', amt: 8400, prov: 'CONFIRMED' },
        { d: 8, type: 'BUSINESS_EXPENSE', mode: 'UPI', cat: 'Shop Rent', desc: 'Showroom & godown rent', amt: 6200, prov: 'CONFIRMED' },
        { d: 6, type: 'INCOME', mode: 'CASH', cat: 'Daily Sales', desc: 'Electrician walk-in counter', amt: 6200, prov: 'DAILY_CLOSE' },
        { d: 5, type: 'HOUSEHOLD_DRAW', mode: 'UPI', cat: 'Household Groceries', desc: 'Home monthly expenses (private)', amt: 2500, prov: 'MANUAL' },
        { d: 4, type: 'INCOME', mode: 'UPI', cat: 'Bulk Order', desc: 'Apartment inverter supply', amt: 12800, prov: 'CONFIRMED' },
        { d: 3, type: 'BUSINESS_EXPENSE', mode: 'UPI', cat: 'Stock/Raw Materials', desc: 'Inverter batteries wholesale', amt: 8900, prov: 'CONFIRMED' },
        { d: 2, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Retail QR receipts', amt: 7600, prov: 'CONFIRMED' },
        { d: 1, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Transport & Delivery', desc: 'Tempo delivery charges', amt: 1400, prov: 'MANUAL' },
        { d: 0, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Morning contractor pickup', amt: 6900, prov: 'CONFIRMED' },
      ],
      planFloor: 8000,
      planReceipts: 58000,
      planEssential: 29000,
      planCommitted: 6500,
      planHousehold: 4000,
      loan: {
        code: 'LN-SK-2026-05',
        purpose: 'Inverter & solar battery showroom stock line',
        principal: 60000,
        rate: 16.5,
        tenure: 12,
        structure: 'TERM_LOAN',
        disbursedDaysAgo: 98,
        confirmedCount: 3,
        nextDueInDays: 9,
      },
      application: {
        code: 'APP-2026-421',
        amount: 50000,
        tenure: 12,
        purpose: 'Copper wiring & smart meter wholesale inventory expansion',
        status: 'APPROVED',
        useOfFunds: {
          equipmentPaise: rupeesToPaise(8000),
          inventoryPaise: rupeesToPaise(36000),
          workingCapitalPaise: rupeesToPaise(6000),
        },
        docName: 'suresh-gst-filing-q3.txt',
        docType: 'GST_RETURN',
        docStatus: 'VERIFIED',
      },
    },
    {
      mobile: '+91 98201 55105',
      email: 'deepa.kitchen@samriddhi.demo',
      fullName: 'Deepa Verma',
      badgeCode: 'VND-106',
      businessName: 'Deepa Street Kitchen & Tiffin',
      businessType: 'Food & Catering',
      location: 'Malviya Nagar, Jaipur',
      operatingYears: 2,
      operatingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      openingCash: 2400,
      openingBank: 1900,
      cashReserved: 1800,
      txs: [
        { d: 9, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'Student & office tiffin subscriptions', amt: 3100, prov: 'CONFIRMED' },
        { d: 8, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Stock/Raw Materials', desc: 'Fresh vegetables & LPG refill', amt: 1750, prov: 'MANUAL' },
        { d: 5, type: 'INCOME', mode: 'CASH', cat: 'Daily Sales', desc: 'Evening snacks stall counter', amt: 2400, prov: 'DAILY_CLOSE' },
        { d: 3, type: 'BUSINESS_EXPENSE', mode: 'CASH', cat: 'Stock/Raw Materials', desc: 'Spices, flour & tiffin boxes', amt: 1350, prov: 'MANUAL' },
        { d: 1, type: 'INCOME', mode: 'UPI', cat: 'Daily Sales', desc: 'UPI lunch box renewals', amt: 2900, prov: 'CONFIRMED' },
      ],
      planFloor: 2500,
      planReceipts: 18500,
      planEssential: 9800,
      planCommitted: 2200,
      planHousehold: 2000,
      loan: {
        code: 'LN-SK-2026-06',
        purpose: 'Commercial twin-burner gas range & insulated carriers',
        principal: 18000,
        rate: 18,
        tenure: 6,
        structure: 'MICROLOAN',
        disbursedDaysAgo: 45,
        confirmedCount: 1,
        nextDueInDays: 11,
      },
      application: {
        code: 'APP-2026-428',
        amount: 15000,
        tenure: 6,
        purpose: 'FSSAI kitchen upgrade & stainless tiffin fleet',
        status: 'DOCUMENTS_REQUIRED',
        useOfFunds: {
          equipmentPaise: rupeesToPaise(10000),
          inventoryPaise: rupeesToPaise(3500),
          workingCapitalPaise: rupeesToPaise(1500),
        },
        docName: 'deepa-fssai-renewal-draft.txt',
        docType: 'FSSAI_LICENSE',
        docStatus: 'PENDING',
      },
      consentRevoked: true,
    },
  ];

  for (const spec of specs) {
    const [u] = await db
      .insert(users)
      .values({
        mobile: spec.mobile,
        email: spec.email,
        fullName: spec.fullName,
        role: 'VENDOR',
        status: 'ACTIVE',
        language: 'en',
        accessibilityPrefs: { highContrast: false, largeText: false, simplifiedMode: false },
        isDemo: true,
      })
      .returning();

    const [v] = await db
      .insert(vendors)
      .values({
        userId: u.id,
        onboardingStatus: 'COMPLETED',
        householdTrackingOptIn: true,
        badgeCode: spec.badgeCode,
        isDemo: true,
      })
      .returning();

    const [biz] = await db
      .insert(businesses)
      .values({
        vendorId: v.id,
        businessName: spec.businessName,
        businessType: spec.businessType,
        location: spec.location,
        operatingDaysPerWeek: spec.operatingDays.length,
        operatingDays: spec.operatingDays,
        operatingYears: spec.operatingYears,
        openingCashPaise: rupeesToPaise(spec.openingCash),
        openingBankPaise: rupeesToPaise(spec.openingBank),
        openingDate: daysAgo(14),
        cashReservedPaise: rupeesToPaise(spec.cashReserved),
        isDemo: true,
      })
      .returning();

    await db.insert(businessMemberships).values({
      businessId: biz.id,
      userId: u.id,
      memberRole: 'OWNER',
    });

    await db.insert(transactions).values(
      spec.txs.map((t) => ({
        businessId: biz.id,
        vendorId: v.id,
        entryDate: daysAgo(t.d),
        type: t.type,
        paymentMode: t.mode,
        categoryName: t.cat,
        description: t.desc,
        amountPaise: rupeesToPaise(t.amt),
        isHouseholdDraw: t.type === 'HOUSEHOLD_DRAW',
        provenance: t.prov,
        status: 'POSTED',
        isDemo: true,
      }))
    );

    const [plan] = await db
      .insert(cashPlans)
      .values({
        businessId: biz.id,
        title: `30-Day Operating Cash Plan — ${spec.businessName}`,
        startDate: daysAgo(0),
        endDate: daysFromNow(30),
        reserveFloorPaise: rupeesToPaise(spec.planFloor),
        assumptions: {
          conservativeHaircutPct: 25,
          optimisticLiftPct: 15,
          notes: 'Standard 3-scenario micro-enterprise liquidity plan.',
        },
        status: 'ACTIVE',
      })
      .returning();

    await db.insert(cashPlanLines).values([
      {
        planId: plan.id,
        lineDate: daysFromNow(10),
        lineType: 'EXPECTED_RECEIPT',
        label: 'Projected 30-Day Shop & UPI Sales',
        estimateAmountPaise: rupeesToPaise(spec.planReceipts),
        confidenceLabel: 'HISTORICAL_BENCHMARK',
      },
      {
        planId: plan.id,
        lineDate: daysFromNow(6),
        lineType: 'ESSENTIAL_OUTFLOW',
        label: 'Core Stock & Shop Rent',
        estimateAmountPaise: rupeesToPaise(spec.planEssential),
        confidenceLabel: 'CONFIRMED_EVENT',
      },
      {
        planId: plan.id,
        lineDate: daysFromNow(8),
        lineType: 'COMMITTED_OUTFLOW',
        label: 'Supplier & Helper Commitments',
        estimateAmountPaise: rupeesToPaise(spec.planCommitted),
        confidenceLabel: 'CONFIRMED_EVENT',
      },
      {
        planId: plan.id,
        lineDate: daysFromNow(15),
        lineType: 'PLANNED_HOUSEHOLD',
        label: 'Private Household Draw Allocation',
        estimateAmountPaise: rupeesToPaise(spec.planHousehold),
        confidenceLabel: 'ESTIMATE',
      },
    ]);

    // Loan + Amortization Schedule
    const { termsSnapshot, schedule } = generateAmortizationSchedulePaise({
      sanctionedPrincipalPaise: rupeesToPaise(spec.loan.principal),
      annualInterestRatePct: spec.loan.rate,
      tenureMonths: spec.loan.tenure,
      processingFeePct: 2,
      interestMethod: 'REDUCING_BALANCE',
      frequency: 'MONTHLY',
      startDate: daysAgo(spec.loan.disbursedDaysAgo),
    });

    const repaidPrincipal = schedule
      .slice(0, spec.loan.confirmedCount)
      .reduce((sum, s) => sum + s.principalDuePaise, 0);

    const [loanRow] = await db
      .insert(loans)
      .values({
        loanCode: spec.loan.code,
        vendorId: v.id,
        businessId: biz.id,
        institutionId: inst.id,
        productId: spec.loan.structure === 'TERM_LOAN' ? prodEquip.id : prodMicro.id,
        lenderName: inst.name,
        loanPurpose: spec.loan.purpose,
        loanStructure: spec.loan.structure,
        interestMethod: 'REDUCING_BALANCE',
        sanctionedPrincipalPaise: termsSnapshot.sanctionedPrincipalPaise,
        processingFeePaise: termsSnapshot.processingFeePaise,
        disbursedAmountPaise: termsSnapshot.disbursedAmountPaise,
        outstandingPrincipalPaise: Math.max(
          0,
          termsSnapshot.sanctionedPrincipalPaise - repaidPrincipal
        ),
        annualInterestRatePct: spec.loan.rate.toFixed(2),
        tenureMonths: spec.loan.tenure,
        frequency: 'MONTHLY',
        status: 'DISBURSED',
        sourceType: 'LENDER_VERIFIED',
        disbursedDate: daysAgo(spec.loan.disbursedDaysAgo),
        isDemo: true,
      })
      .returning();

    const [termsRow] = await db
      .insert(loanTermsVersions)
      .values({
        loanId: loanRow.id,
        versionNumber: 1,
        termsSnapshot,
        effectiveFrom: daysAgo(spec.loan.disbursedDaysAgo),
      })
      .returning();

    // Strict liability disbursal log (never income)
    await db.insert(transactions).values({
      businessId: biz.id,
      vendorId: v.id,
      entryDate: daysAgo(spec.loan.disbursedDaysAgo),
      type: 'LOAN_DISBURSAL',
      paymentMode: 'BANK_TRANSFER',
      categoryName: 'Loan Disbursal Reserve',
      description: `Net loan disbursal ${spec.loan.code} (upfront fee deducted)`,
      amountPaise: termsSnapshot.disbursedAmountPaise,
      isHouseholdDraw: false,
      provenance: 'CONFIRMED',
      status: 'POSTED',
      referenceId: spec.loan.code,
      isDemo: true,
    });

    const insertedScheds = await db
      .insert(repaymentSchedules)
      .values(
        schedule.map((s, idx) => {
          const isConfirmed = idx < spec.loan.confirmedCount;
          const isExceptionSlot = Boolean(spec.loan.exception) && idx === spec.loan.confirmedCount;
          let dueDate: string;
          if (isConfirmed) {
            dueDate = daysAgo((spec.loan.confirmedCount - idx) * 30 + 4);
          } else if (isExceptionSlot && spec.loan.exception) {
            dueDate =
              spec.loan.exception.daysAgoDue >= 0
                ? daysAgo(spec.loan.exception.daysAgoDue)
                : daysFromNow(Math.abs(spec.loan.exception.daysAgoDue));
          } else {
            const offset =
              idx - spec.loan.confirmedCount - (spec.loan.exception ? 1 : 0);
            dueDate = daysFromNow(spec.loan.nextDueInDays + Math.max(0, offset) * 30);
          }

          return {
            loanId: loanRow.id,
            termsVersionId: termsRow.id,
            installmentNumber: s.installmentNumber,
            dueDate,
            frequency: 'MONTHLY',
            principalDuePaise: s.principalDuePaise,
            interestDuePaise: s.interestDuePaise,
            feesDuePaise: 0,
            totalDuePaise: s.totalDuePaise,
            paidPrincipalPaise: isConfirmed ? s.principalDuePaise : 0,
            paidInterestPaise: isConfirmed ? s.interestDuePaise : 0,
            paidFeesPaise: 0,
            paidTotalPaise: isConfirmed ? s.totalDuePaise : 0,
            status: isConfirmed
              ? 'CONFIRMED'
              : isExceptionSlot && spec.loan.exception
                ? spec.loan.exception.type
                : 'SCHEDULED',
          };
        })
      )
      .returning();

    // Confirmed payments
    for (let i = 0; i < spec.loan.confirmedCount; i += 1) {
      const sch = insertedScheds[i];
      if (!sch) continue;
      const [pmt] = await db
        .insert(payments)
        .values({
          loanId: loanRow.id,
          scheduleId: sch.id,
          vendorId: v.id,
          amountPaise: sch.totalDuePaise,
          confirmedAmountPaise: sch.totalDuePaise,
          paymentDate: sch.dueDate,
          paymentMode: 'UPI',
          referenceNumber: `UTR-${spec.loan.code.slice(-2)}-00${i + 1}`,
          status: 'CONFIRMED',
          providerCallbackId: `CB-${spec.loan.code}-00${i + 1}`,
          reconciliationNote: 'Auto-matched exact UPI settlement.',
          reconciledByUserId: lenderUser.id,
          reconciledAt: new Date(Date.now() - (spec.loan.confirmedCount - i) * 28 * 86400000),
        })
        .returning();

      await db.insert(paymentAllocations).values({
        paymentId: pmt.id,
        scheduleId: sch.id,
        allocatedPrincipalPaise: sch.principalDuePaise,
        allocatedInterestPaise: sch.interestDuePaise,
        allocatedFeesPaise: 0,
        allocatedTotalPaise: sch.totalDuePaise,
      });
    }

    // Optional exception or vendor-reported payment
    if (spec.loan.exception) {
      const exSch = insertedScheds[spec.loan.confirmedCount];
      if (exSch) {
        await db.insert(payments).values({
          loanId: loanRow.id,
          scheduleId: exSch.id,
          vendorId: v.id,
          amountPaise: exSch.totalDuePaise,
          confirmedAmountPaise:
            spec.loan.exception.type === 'NEEDS_REVIEW' && spec.loan.exception.shortfallRupees
              ? Math.max(10000, exSch.totalDuePaise - rupeesToPaise(spec.loan.exception.shortfallRupees))
              : null,
          paymentDate: daysAgo(Math.max(0, spec.loan.exception.daysAgoDue - 1)),
          paymentMode: 'UPI',
          referenceNumber: spec.loan.exception.utr,
          status: spec.loan.exception.type,
          reconciliationNote: spec.loan.exception.note,
        });
      }
    }

    // Optional Loan Application + Vault Doc
    if (spec.application) {
      const [appRow] = await db
        .insert(loanApplications)
        .values({
          applicationCode: spec.application.code,
          vendorId: v.id,
          businessId: biz.id,
          institutionId: inst.id,
          productId: spec.application.amount >= 40000 ? prodEquip.id : prodMicro.id,
          requestedAmountPaise: rupeesToPaise(spec.application.amount),
          tenureMonths: spec.application.tenure,
          purpose: spec.application.purpose,
          useOfFunds: spec.application.useOfFunds,
          status: spec.application.status,
          decisionReason:
            spec.application.status === 'APPROVED'
              ? 'Strong 14-day UPI cashflow coverage (>3.5x EMI) and 100% confirmed repayment record.'
              : spec.application.status === 'DOCUMENTS_REQUIRED'
                ? 'Awaiting renewed FSSAI certificate and renewed consent grant.'
                : null,
        })
        .returning();

      const vaultFile = await savePrivateObject({
        folder: 'loan-documents',
        fileName: spec.application.docName,
        contentBuffer: Buffer.from(
          `SAMRIDDHI VERIFIED DOCUMENT\nBusiness: ${spec.businessName}\nLocation: ${spec.location}\nDocument: ${spec.application.docType}\nApplication: ${spec.application.code}\n`,
          'utf8'
        ),
      });

      await db.insert(loanDocuments).values({
        applicationId: appRow.id,
        uploadedByUserId: u.id,
        documentType: spec.application.docType,
        fileName: spec.application.docName,
        mimeType: 'text/plain',
        sizeBytes: vaultFile.sizeBytes,
        privateObjectKey: vaultFile.privateObjectKey,
        reviewStatus: spec.application.docStatus,
      });

      await db.insert(loanStateHistory).values({
        applicationId: appRow.id,
        fromStatus: 'DRAFT',
        toStatus: spec.application.status,
        actorUserId: lenderUser.id,
        actorRole: 'LENDER_OFFICER',
        note: `Application ${spec.application.code} currently in ${spec.application.status}.`,
      });
    }

    // Consent + Access Audit Event
    const [consentRow] = await db
      .insert(consents)
      .values({
        vendorId: v.id,
        businessId: biz.id,
        institutionId: inst.id,
        purpose: 'LOAN_UNDERWRITING',
        allowedScopes: [
          'AGGREGATED_REVENUE',
          'OPERATING_EXPENSES',
          'REPAYMENT_HISTORY',
          'READINESS_STATUS',
        ],
        includeHouseholdWithdrawals: false,
        periodDays: 90,
        expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
        revokedAt: spec.consentRevoked ? new Date(Date.now() - 2 * 86400000) : null,
      })
      .returning();

    await db.insert(consentAccessEvents).values({
      consentId: consentRow.id,
      vendorId: v.id,
      businessId: biz.id,
      institutionId: inst.id,
      actorUserId: lenderUser.id,
      actorName: lenderUser.fullName,
      purpose: 'LOAN_UNDERWRITING',
      requestedFields: [
        'AGGREGATED_REVENUE',
        'OPERATING_EXPENSES',
        'REPAYMENT_HISTORY',
        'READINESS_STATUS',
        'HOUSEHOLD_DRAWS',
      ],
      returnedFields: spec.consentRevoked
        ? []
        : ['AGGREGATED_REVENUE', 'OPERATING_EXPENSES', 'REPAYMENT_HISTORY', 'READINESS_STATUS'],
      blockedFields: spec.consentRevoked
        ? [
            'AGGREGATED_REVENUE',
            'OPERATING_EXPENSES',
            'REPAYMENT_HISTORY',
            'READINESS_STATUS',
            'HOUSEHOLD_DRAWS',
          ]
        : ['HOUSEHOLD_DRAWS'],
      outcome: spec.consentRevoked ? 'DENY' : 'ALLOW',
      denyReason: spec.consentRevoked ? 'CONSENT_REVOKED_OR_NOT_GRANTED' : null,
    });

    await recomputeBusinessIntelligence(biz.id, { emitAlerts: false });
  }
}

import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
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

export async function ensureDemoDataSeeded(): Promise<{ seeded: boolean }> {
  const existingDemoUser = await db
    .select()
    .from(users)
    .where(eq(users.mobile, DEMO_MOBILES.VENDOR))
    .limit(1);

  if (existingDemoUser.length > 0) {
    return { seeded: false };
  }

  await seedDemoDataInternal();
  return { seeded: true };
}

export async function resetDemoData(): Promise<void> {
  // Delete only isDemo records (cascade cleans up dependent demo rows cleanly while preserving real user accounts)
  await db.delete(users).where(eq(users.isDemo, true));
  await db.delete(institutions).where(eq(institutions.isDemo, true));
  await seedDemoDataInternal();
}

async function seedDemoDataInternal(): Promise<void> {
  // 1. Ensure default expense categories exist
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

  // 2. Demo Users (Vendor, Lender Officer, Platform Admin)
  const [vendorUser] = await db
    .insert(users)
    .values({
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
        businessId: bizMain.id,
        sourceType: 'MANUAL_ENTRY',
        label: 'Vendor Cashbook Entry',
        verifiedStatus: 'SELF_DECLARED',
      },
      {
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
    seededTxs.map((t) => ({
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
      businessId: bizMain.id,
      customerName: 'Meenakshi Boutique',
      invoiceRef: 'INV-2026-104',
      amountPaise: rupeesToPaise(3400),
      expectedDate: daysFromNow(4),
      status: 'PENDING',
    },
    {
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
      businessId: bizMain.id,
      supplierName: 'Shree Ganesh Textile Mills',
      categoryName: 'Stock/Raw Materials',
      amountPaise: rupeesToPaise(2800),
      dueDate: daysFromNow(6),
      isEssential: true,
      status: 'OPEN',
    },
    {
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

  const savedDoc = savePrivateObject({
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
}

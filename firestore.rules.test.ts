import test, { after, before, beforeEach } from 'node:test';
import fs from 'node:fs';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  limit,
  getDocs,
  serverTimestamp,
  setLogLevel,
} from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

const PROJECT_ID = 'effective-transmitter-zbcxw';
const VENDOR_UID = 'vendor_user_1';
const VENDOR2_UID = 'vendor_user_2';
const OFFICER_UID = 'officer_user_1';
const UNVERIFIED_UID = 'unverified_user_1';
const PHONE_UID = 'phone_user_1';

function getEmulatorHostPort(): { host: string; port: number } {
  const raw = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const [host, portStr] = raw.split(':');
  return { host: host || '127.0.0.1', port: Number(portStr) || 8080 };
}

before(async () => {
  setLogLevel('error');
  const { host, port } = getEmulatorHostPort();
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync('./firestore.rules', 'utf8'),
      host,
      port,
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  await testEnv?.cleanup();
});

async function seedBasePersonas() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = serverTimestamp();

    await setDoc(doc(db, 'users', VENDOR_UID), {
      userId: VENDOR_UID,
      fullName: 'Ananya Sharma',
      mobileNumber: '+919876543210',
      email: 'ananya@example.com',
      accountType: 'VENDOR',
      createdAt: now,
      updatedAt: now,
    });

    await setDoc(doc(db, 'users', VENDOR2_UID), {
      userId: VENDOR2_UID,
      fullName: 'Ramesh Verma',
      mobileNumber: '+919876543211',
      email: 'ramesh@example.com',
      accountType: 'VENDOR',
      createdAt: now,
      updatedAt: now,
    });

    await setDoc(doc(db, 'users', OFFICER_UID), {
      userId: OFFICER_UID,
      fullName: 'Priya Menon',
      mobileNumber: '+919876500001',
      email: 'priya@mfi.org',
      accountType: 'LENDER_OFFICER',
      createdAt: now,
      updatedAt: now,
    });

    await setDoc(doc(db, 'vendors', VENDOR_UID), {
      userId: VENDOR_UID,
      onboardingStatus: 'COMPLETED',
      badgeCode: 'VND-001',
      createdAt: now,
      updatedAt: now,
    });

    await setDoc(doc(db, 'vendors', VENDOR2_UID), {
      userId: VENDOR2_UID,
      onboardingStatus: 'COMPLETED',
      badgeCode: 'VND-002',
      createdAt: now,
      updatedAt: now,
    });

    await setDoc(doc(db, 'businesses', 'biz_1'), {
      userId: VENDOR_UID,
      vendorId: VENDOR_UID,
      businessName: 'Sharma Kirana Store',
      businessType: 'Kirana & Provision',
      location: 'Jaipur',
      operatingYears: 4,
      initialWorkingCapital: 15000,
      createdAt: now,
      updatedAt: now,
    });

    await setDoc(doc(db, 'businesses', 'biz_2'), {
      userId: VENDOR2_UID,
      vendorId: VENDOR2_UID,
      businessName: 'Verma Tailoring',
      businessType: 'Textiles',
      location: 'Kota',
      operatingYears: 2,
      initialWorkingCapital: 5000,
      createdAt: now,
      updatedAt: now,
    });

    await setDoc(doc(db, 'institutions', 'inst_1'), {
      userId: OFFICER_UID,
      institutionName: 'Janakalyan Sahakari MFI',
      registrationCode: 'MFI-RJ-101',
      location: 'Jaipur',
      createdAt: now,
      updatedAt: now,
    });

    await setDoc(doc(db, 'consents', VENDOR_UID), {
      userId: VENDOR_UID,
      vendorId: VENDOR_UID,
      share30DayAggregatedRevenue: true,
      shareBusinessExpenseBreakdown: false,
      shareHouseholdWithdrawalDetails: false,
      shareRepaymentHistory: true,
      allowAutomatedEarlyWarningAlerts: true,
      createdAt: now,
      updatedAt: now,
    });
  });
}

test('1. Users onboarding & Auth guards (Email/Password unverified onboarding, Phone OTP, PII isolation)', async () => {
  // Unauthenticated cannot read or write users
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(unauthDb, 'users', VENDOR_UID)));

  // Newly signed-up Email/Password user (email_verified: false) CAN create initial /users/{uid} doc + pre-existence getDoc succeeds
  const pwCtx = testEnv.authenticatedContext(UNVERIFIED_UID, {
    email_verified: false,
    firebase: { sign_in_provider: 'password' },
  });
  const pwDb = pwCtx.firestore();
  await assertSucceeds(getDoc(doc(pwDb, 'users', UNVERIFIED_UID)));
  await assertSucceeds(
    setDoc(doc(pwDb, 'users', UNVERIFIED_UID), {
      userId: UNVERIFIED_UID,
      fullName: 'Fresh User',
      mobileNumber: '+919900112233',
      email: 'fresh@example.com',
      accountType: 'VENDOR',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Unverified password user CANNOT write domain collections like transactions without verification
  await assertFails(
    setDoc(doc(pwDb, 'vendors', UNVERIFIED_UID), {
      userId: UNVERIFIED_UID,
      onboardingStatus: 'PENDING',
      badgeCode: 'VND-NEW',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Phone/OTP user (phone_number claim, email_verified absent) CAN create /users/{uid} and /vendors/{uid}
  const phoneCtx = testEnv.authenticatedContext(PHONE_UID, {
    phone_number: '+919911223344',
  });
  const phoneDb = phoneCtx.firestore();
  await assertSucceeds(
    setDoc(doc(phoneDb, 'users', PHONE_UID), {
      userId: PHONE_UID,
      fullName: 'OTP Vendor',
      mobileNumber: '+919911223344',
      email: '',
      accountType: 'VENDOR',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(phoneDb, 'vendors', PHONE_UID), {
      userId: PHONE_UID,
      onboardingStatus: 'PENDING',
      badgeCode: 'VND-OTP',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Role escalation on /users update (VENDOR -> LENDER_OFFICER) denied
  await seedBasePersonas();
  const vendorDb = testEnv.authenticatedContext(VENDOR_UID, { email_verified: true }).firestore();
  await assertFails(
    updateDoc(doc(vendorDb, 'users', VENDOR_UID), {
      accountType: 'LENDER_OFFICER',
      updatedAt: serverTimestamp(),
    })
  );
  // Reading another user's PII doc denied
  await assertFails(getDoc(doc(vendorDb, 'users', VENDOR2_UID)));
});

test('2. Multi-role RBAC & cross-tenant IDOR prevention across Vendors, Businesses, Institutions, InstitutionMembers', async () => {
  await seedBasePersonas();
  const vendorDb = testEnv.authenticatedContext(VENDOR_UID, { email_verified: true }).firestore();
  const officerDb = testEnv.authenticatedContext(OFFICER_UID, { email_verified: true }).firestore();

  // VENDOR cannot create /institutions or /institution_members
  await assertFails(
    setDoc(doc(vendorDb, 'institutions', 'inst_rogue'), {
      userId: VENDOR_UID,
      institutionName: 'Fake Bank',
      registrationCode: 'FAKE-1',
      location: 'Delhi',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(vendorDb, 'institution_members', 'mem_rogue'), {
      userId: VENDOR_UID,
      institutionId: 'inst_1',
      designation: 'Chief Officer',
      badgeCode: 'OFF-9',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Authorized LENDER_OFFICER can create own institution member linked to own institution
  await assertSucceeds(
    setDoc(doc(officerDb, 'institution_members', 'mem_1'), {
      userId: OFFICER_UID,
      institutionId: 'inst_1',
      designation: 'Senior Field Officer',
      badgeCode: 'OFF-01',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Cross-tenant IDOR: VENDOR_1 cannot attach a business to VENDOR_2's vendorId
  await assertFails(
    setDoc(doc(vendorDb, 'businesses', 'biz_idor'), {
      userId: VENDOR_UID,
      vendorId: VENDOR2_UID,
      businessName: 'Hijacked Shop',
      businessType: 'Retail',
      location: 'Jaipur',
      operatingYears: 1,
      initialWorkingCapital: 1000,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Non-singleton vendorId denied
  await assertFails(
    setDoc(doc(vendorDb, 'vendors', 'arbitrary_vendor_id'), {
      userId: VENDOR_UID,
      onboardingStatus: 'COMPLETED',
      badgeCode: 'VND-ARB',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
});

test('3. Transactions firewall, household consent gating, shadow fields & query pagination limits', async () => {
  await seedBasePersonas();
  const vendorDb = testEnv.authenticatedContext(VENDOR_UID, { email_verified: true }).firestore();
  const officerDb = testEnv.authenticatedContext(OFFICER_UID, { email_verified: true }).firestore();

  // Cross-tenant businessId IDOR on transactions denied
  await assertFails(
    setDoc(doc(vendorDb, 'transactions', 'tx_idor'), {
      userId: VENDOR_UID,
      vendorId: VENDOR_UID,
      businessId: 'biz_2',
      date: '2026-12-09',
      description: 'IDOR attempt',
      amount: 500,
      type: 'INCOME',
      category: 'Sales',
      paymentMode: 'UPI',
      isHouseholdDraw: false,
      createdAt: serverTimestamp(),
    })
  );

  // Mismatched household flag denied
  await assertFails(
    setDoc(doc(vendorDb, 'transactions', 'tx_bad_flag'), {
      userId: VENDOR_UID,
      vendorId: VENDOR_UID,
      businessId: 'biz_1',
      date: '2026-12-09',
      description: 'Home draw disguised',
      amount: 500,
      type: 'HOUSEHOLD_DRAW',
      category: 'Home',
      paymentMode: 'CASH',
      isHouseholdDraw: false,
      createdAt: serverTimestamp(),
    })
  );

  // Valid INCOME + HOUSEHOLD_DRAW created by owner vendor
  await assertSucceeds(
    setDoc(doc(vendorDb, 'transactions', 'tx_income_1'), {
      userId: VENDOR_UID,
      vendorId: VENDOR_UID,
      businessId: 'biz_1',
      date: '2026-12-09',
      description: 'Morning UPI sales',
      amount: 2400,
      type: 'INCOME',
      category: 'Daily Sales',
      paymentMode: 'UPI',
      isHouseholdDraw: false,
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(vendorDb, 'transactions', 'tx_house_1'), {
      userId: VENDOR_UID,
      vendorId: VENDOR_UID,
      businessId: 'biz_1',
      date: '2026-12-09',
      description: 'Private kitchen expense',
      amount: 400,
      type: 'HOUSEHOLD_DRAW',
      category: 'Household',
      paymentMode: 'CASH',
      isHouseholdDraw: true,
      createdAt: serverTimestamp(),
    })
  );

  // Officer CAN read INCOME (share30DayAggregatedRevenue: true), CANNOT read HOUSEHOLD_DRAW (shareHouseholdWithdrawalDetails: false)
  await assertSucceeds(getDoc(doc(officerDb, 'transactions', 'tx_income_1')));
  await assertFails(getDoc(doc(officerDb, 'transactions', 'tx_house_1')));

  // Unbounded list query (no limit / limit > 100) denied; limit <= 100 succeeds
  await assertFails(
    getDocs(query(collection(vendorDb, 'transactions'), where('userId', '==', VENDOR_UID)))
  );
  await assertSucceeds(
    getDocs(query(collection(vendorDb, 'transactions'), where('userId', '==', VENDOR_UID), limit(50)))
  );
});

test('4. Loans & Repayment Schedules RBAC, state-machine guards, and financial invariants', async () => {
  await seedBasePersonas();
  const vendorDb = testEnv.authenticatedContext(VENDOR_UID, { email_verified: true }).firestore();
  const officerDb = testEnv.authenticatedContext(OFFICER_UID, { email_verified: true }).firestore();

  // Vendor cannot create pre-DISBURSED loan
  await assertFails(
    setDoc(doc(vendorDb, 'loans', 'loan_self_disburse'), {
      userId: VENDOR_UID,
      vendorId: VENDOR_UID,
      businessId: 'biz_1',
      vendorName: 'Ananya Sharma',
      businessName: 'Sharma Kirana Store',
      businessType: 'Kirana',
      lenderName: 'Janakalyan Sahakari MFI',
      loanPurpose: 'Inventory',
      principalAmount: 20000,
      disbursedAmount: 20000,
      remainingPrincipal: 0,
      interestRateAnnual: 18,
      tenureMonths: 6,
      status: 'DISBURSED',
      appliedDate: '2026-12-09',
      nextDueDate: '',
      nextInstallmentAmount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Vendor creates valid DRAFT loan
  await assertSucceeds(
    setDoc(doc(vendorDb, 'loans', 'loan_1'), {
      userId: VENDOR_UID,
      vendorId: VENDOR_UID,
      businessId: 'biz_1',
      vendorName: 'Ananya Sharma',
      businessName: 'Sharma Kirana Store',
      businessType: 'Kirana',
      lenderName: 'Janakalyan Sahakari MFI',
      loanPurpose: 'Festive Stock Expansion',
      principalAmount: 10000,
      disbursedAmount: 0,
      remainingPrincipal: 10000,
      interestRateAnnual: 18,
      tenureMonths: 5,
      status: 'DRAFT',
      appliedDate: '2026-12-09',
      nextDueDate: '',
      nextInstallmentAmount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Vendor cannot self-approve or zero remainingPrincipal
  await assertFails(
    updateDoc(doc(vendorDb, 'loans', 'loan_1'), {
      status: 'APPROVED',
      remainingPrincipal: 0,
      updatedAt: serverTimestamp(),
    })
  );

  // Vendor submits DRAFT -> SUBMITTED
  await assertSucceeds(
    updateDoc(doc(vendorDb, 'loans', 'loan_1'), {
      status: 'SUBMITTED',
      updatedAt: serverTimestamp(),
    })
  );

  // Officer transitions SUBMITTED -> APPROVED -> DISBURSED (skipping directly to CLOSED with non-zero balance fails)
  await assertFails(
    updateDoc(doc(officerDb, 'loans', 'loan_1'), {
      status: 'CLOSED',
      remainingPrincipal: 5000,
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(officerDb, 'loans', 'loan_1'), {
      status: 'APPROVED',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(officerDb, 'loans', 'loan_1'), {
      status: 'DISBURSED',
      disbursedAmount: 10000,
      nextDueDate: '2027-01-05',
      nextInstallmentAmount: 2150,
      updatedAt: serverTimestamp(),
    })
  );

  // Officer creates repayment schedule installment (Vendor denied)
  await assertFails(
    setDoc(doc(vendorDb, 'repayment_schedules', 'sched_1'), {
      userId: VENDOR_UID,
      vendorId: VENDOR_UID,
      loanId: 'loan_1',
      installmentNumber: 1,
      dueDate: '2027-01-05',
      principalAmount: 2000,
      interestAmount: 150,
      totalAmount: 2150,
      paidAmount: 0,
      status: 'UPCOMING',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(officerDb, 'repayment_schedules', 'sched_1'), {
      userId: VENDOR_UID,
      vendorId: VENDOR_UID,
      loanId: 'loan_1',
      installmentNumber: 1,
      dueDate: '2027-01-05',
      principalAmount: 2000,
      interestAmount: 150,
      totalAmount: 2150,
      paidAmount: 0,
      status: 'UPCOMING',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Vendor cannot mark schedule PAID or alter dueDate; CAN report AWAITING_CONFIRMATION
  await assertFails(
    updateDoc(doc(vendorDb, 'repayment_schedules', 'sched_1'), {
      status: 'PAID',
      paidAmount: 2150,
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(vendorDb, 'repayment_schedules', 'sched_1'), {
      status: 'AWAITING_CONFIRMATION',
      updatedAt: serverTimestamp(),
    })
  );

  // Officer reconciles schedule -> PAID
  await assertSucceeds(
    updateDoc(doc(officerDb, 'repayment_schedules', 'sched_1'), {
      paidAmount: 2150,
      status: 'PAID',
      updatedAt: serverTimestamp(),
    })
  );
});

test('5. Consents deterministic singleton & Audit Logs server-only write lock', async () => {
  await seedBasePersonas();
  const vendorDb = testEnv.authenticatedContext(VENDOR_UID, { email_verified: true }).firestore();
  const officerDb = testEnv.authenticatedContext(OFFICER_UID, { email_verified: true }).firestore();

  // Client create/update/delete on /audit_logs is strictly blocked (server firebase-admin only)
  await assertFails(
    setDoc(doc(vendorDb, 'audit_logs', 'log_forged'), {
      userId: VENDOR_UID,
      vendorId: VENDOR_UID,
      viewerName: 'Forged',
      viewerInstitution: 'Fake',
      action: 'FORGED',
      timestampDisplay: 'now',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(officerDb, 'audit_logs', 'log_forged_off'), {
      userId: VENDOR_UID,
      vendorId: VENDOR_UID,
      viewerName: 'Priya',
      viewerInstitution: 'MFI',
      action: 'VIEWED',
      timestampDisplay: 'now',
      createdAt: serverTimestamp(),
    })
  );

  // Vendor cannot delete consent doc, CAN update own /consents/{uid}
  await assertFails(deleteDoc(doc(vendorDb, 'consents', VENDOR_UID)));
  await assertSucceeds(
    updateDoc(doc(vendorDb, 'consents', VENDOR_UID), {
      shareBusinessExpenseBreakdown: true,
      updatedAt: serverTimestamp(),
    })
  );
  // Non-singleton consent ID fails
  await assertFails(
    setDoc(doc(vendorDb, 'consents', 'arbitrary_consent_id'), {
      userId: VENDOR_UID,
      vendorId: VENDOR_UID,
      share30DayAggregatedRevenue: true,
      shareBusinessExpenseBreakdown: false,
      shareHouseholdWithdrawalDetails: false,
      shareRepaymentHistory: true,
      allowAutomatedEarlyWarningAlerts: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
});

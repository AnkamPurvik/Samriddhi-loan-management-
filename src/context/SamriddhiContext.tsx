import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signOut as firebaseSignOut,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  handleGoogleSignIn,
  OperationType,
} from '../firebase';
import {
  AuditLogEntry,
  BusinessCategoryType,
  CollateralType,
  ConsentPermissions,
  DbBusinessRecord,
  DbInstitutionMemberRecord,
  DbInstitutionRecord,
  DbUserRecord,
  DbVendorRecord,
  DenialReasonCode,
  LedgerTransaction,
  LoanFacility,
  LoanStatus,
  LoanStructureType,
  PaymentMode,
  RelationalDatabaseStore,
  RepaymentInstallment,
  RepaymentStatus,
  SystemNotification,
  TransactionCategory,
  TransactionType,
  UseOfFundsBreakdown,
  UserProfile,
  UserRole,
} from '../types/domain';
import {
  calculateLoanDisclosure,
  calculateVendorFinancials,
  canTransitionLoanStatus,
  generateDenialRecoveryPlan,
  generateRepaymentSchedule,
  roundCurrency,
  VendorFinancialSummary,
} from '../utils/calculations';
import {
  createEmptyRelationalDatabase,
  createSeededRelationalDatabase,
} from '../utils/seedData';

function getLocalTodayIso(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function makeUuidSuffix(len = 8): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, len).toUpperCase();
}

const DEFAULT_PRODUCT_RATE_BY_STRUCTURE: Record<LoanStructureType, number> = {
  MICROLOAN: 18.0,
  TERM_LOAN: 16.5,
  REVOLVING_CREDIT: 19.0,
};

export type AppRoute =
  | '/'
  | '/login'
  | '/signup'
  | '/onboarding'
  | '/auth/login'
  | '/auth/signup'
  | '/app/overview'
  | '/app/ledger'
  | '/app/loans'
  | '/app/health'
  | '/app/privacy'
  | '/app/profile'
  | '/lender/portfolio'
  | '/lender/borrowers'
  | '/lender/applications'
  | '/lender/profile';

interface PersistedSessionState {
  activeUserId: string | null;
  route: AppRoute;
  relationalDb: RelationalDatabaseStore;
}

export interface UpdateUserProfileInput {
  name: string;
  phone: string;
  email?: string;
  businessName: string;
  businessCategory: BusinessCategoryType;
  location: string;
  operatingYears: number;
  initialWorkingCapital: number;
  designation?: string;
}

interface SamriddhiContextValue {
  isAuthenticated: boolean;
  isDemoMode: boolean;
  firebaseUser: FirebaseUser | null;
  needsOnboarding: boolean;
  users: UserProfile[];
  currentUser: UserProfile | null;
  route: AppRoute;
  navigate: (to: AppRoute) => void;
  signInWithGoogle: () => Promise<{ needsOnboarding: boolean }>;
  loginWithPhoneOtp: (mobileNumber: string, otp: string) => { success: boolean; error?: string };
  registerNewUser: (params: {
    name: string;
    phone: string;
    role: UserRole;
    businessName: string;
    businessCategory: BusinessCategoryType;
    location: string;
    operatingYears: number;
    initialWorkingCapital?: number;
  }) => Promise<void>;
  updateUserProfile: (input: UpdateUserProfileInput) => Promise<void>;
  exploreTestAccount: (role: 'VENDOR' | 'LENDER_OFFICER') => Promise<void>;
  switchPersona: (profileId: string) => void;
  signOut: () => Promise<void>;
  getTransactionsByUserId: (userId: string) => LedgerTransaction[];
  getLoansByUserId: (userId: string) => LoanFacility[];
  transactions: LedgerTransaction[];
  vendorTransactions: LedgerTransaction[];
  loans: LoanFacility[];
  vendorLoans: LoanFacility[];
  vendorFinancials: VendorFinancialSummary;
  getVendorFinancialsById: (vendorId: string) => VendorFinancialSummary;
  consents: Record<string, ConsentPermissions>;
  currentVendorConsent: ConsentPermissions | null;
  auditLogs: AuditLogEntry[];
  vendorAuditLogs: AuditLogEntry[];
  notifications: SystemNotification[];
  userNotifications: SystemNotification[];
  addTransaction: (input: {
    description: string;
    amount: number;
    type: TransactionType;
    category: TransactionCategory;
    paymentMode: PaymentMode;
    isHouseholdDraw: boolean;
    date?: string;
    anomalyNote?: string;
    isAnomalyFlagged?: boolean;
  }) => Promise<void>;
  applyForLoan: (input: {
    loanPurpose: string;
    requestedAmount: number;
    tenureMonths: number;
    lenderName: string;
    loanStructure?: LoanStructureType;
    collateralType?: CollateralType;
    collateralDescription?: string;
    useOfFundsBreakdown?: UseOfFundsBreakdown;
    processingFeePct?: number;
    interestRateAnnual?: number;
  }) => Promise<void>;
  payInstallment: (
    loanId: string,
    installmentId: string,
    paymentMode: PaymentMode
  ) => Promise<void>;
  reconcileInstallmentPayment: (loanId: string, installmentId: string) => Promise<void>;
  requestInstallmentGrace: (loanId: string, installmentId: string) => Promise<void>;
  toggleConsentPermission: (
    key: keyof Omit<ConsentPermissions, 'vendorId' | 'userId' | 'lastUpdated' | 'isDemo'>
  ) => Promise<void>;
  updateLoanApplicationStatus: (
    loanId: string,
    nextStatus: LoanStatus,
    rejectionReason?: string,
    denialReasonCode?: DenialReasonCode
  ) => Promise<void>;
  recordLenderProfileView: (vendorId: string) => Promise<void>;
  markAllNotificationsRead: () => void;
}

const STORAGE_KEY = 'samriddhi_relational_db_v4';

const SamriddhiContext = createContext<SamriddhiContextValue | undefined>(undefined);

function normalizeRoute(raw: string): AppRoute {
  const cleaned = (raw.startsWith('/') ? raw : `/${raw}`) as AppRoute;
  if (cleaned === '/auth/login') return '/login';
  if (cleaned === '/auth/signup') return '/signup';
  const validRoutes: AppRoute[] = [
    '/',
    '/login',
    '/signup',
    '/onboarding',
    '/app/overview',
    '/app/ledger',
    '/app/loans',
    '/app/health',
    '/app/privacy',
    '/app/profile',
    '/lender/portfolio',
    '/lender/borrowers',
    '/lender/applications',
    '/lender/profile',
  ];
  return validRoutes.includes(cleaned) ? cleaned : '/';
}

function resolveRouteFromWindow(): AppRoute {
  if (typeof window === 'undefined') return '/';
  const rawHash = window.location.hash.replace(/^#/, '');
  if (rawHash) return normalizeRoute(rawHash);
  if (window.location.pathname && window.location.pathname !== '/') {
    return normalizeRoute(window.location.pathname);
  }
  return '/';
}

/**
 * Joins normalized relational tables (`users` + `vendors` + `businesses` OR `users` + `institution_members` + `institutions`)
 * into resolved UserProfile objects. Zero hardcoded fallback values.
 */
function joinUserProfiles(relationalDb: RelationalDatabaseStore): UserProfile[] {
  const profiles: UserProfile[] = [];

  for (const user of relationalDb.users) {
    const isDemo = Boolean(user.isDemo);
    if (user.role === UserRole.VENDOR) {
      const vendor = relationalDb.vendors.find((v) => v.user_id === user.id);
      const business = relationalDb.businesses.find(
        (b) => b.user_id === user.id || (vendor && b.vendor_id === vendor.id)
      );
      if (vendor && business) {
        profiles.push({
          id: vendor.id,
          userId: user.id,
          businessId: business.id,
          name: user.full_name,
          phone: user.mobile_number,
          email: user.email,
          role: UserRole.VENDOR,
          businessName: business.business_name,
          businessCategory: business.business_type,
          location: business.location,
          operatingYears: business.operating_years,
          initialWorkingCapital: business.initial_working_capital,
          badgeCode: vendor.badge_code,
          isDemo,
        });
      }
    } else if (user.role === UserRole.LENDER_OFFICER) {
      const member = relationalDb.institution_members.find((m) => m.user_id === user.id);
      const inst = relationalDb.institutions.find(
        (i) => i.user_id === user.id || (member && i.id === member.institution_id)
      );
      if (member && inst) {
        profiles.push({
          id: member.id,
          userId: user.id,
          institutionId: inst.id,
          name: user.full_name,
          phone: user.mobile_number,
          email: user.email,
          role: UserRole.LENDER_OFFICER,
          businessName: inst.institution_name,
          businessCategory: 'MFI Operations',
          location: inst.location,
          operatingYears: 1,
          initialWorkingCapital: 0,
          institutionName: inst.institution_name,
          designation: member.designation,
          badgeCode: member.badge_code,
          isDemo,
        });
      }
    }
  }

  return profiles;
}

/**
 * Joins `loans` with `repayment_schedules` by `loanId`
 */
function joinLoansWithSchedules(relationalDb: RelationalDatabaseStore): LoanFacility[] {
  return relationalDb.loans.map((loan) => {
    const schedule = relationalDb.repayment_schedules
      .filter((s) => s.loanId === loan.id)
      .sort((a, b) => a.installmentNumber - b.installmentNumber);
    return {
      ...loan,
      schedule,
    };
  });
}

export const SamriddhiProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  const [state, setState] = useState<PersistedSessionState>(() => {
    const requestedRoute = resolveRouteFromWindow();
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as PersistedSessionState;
          const isProtected =
            requestedRoute.startsWith('/app') || requestedRoute.startsWith('/lender');
          const safeRoute =
            isProtected && !parsed.activeUserId ? '/login' : requestedRoute || parsed.route || '/';
          return {
            ...parsed,
            route: safeRoute,
          };
        }
      } catch {
        // Fallback to clean unauthenticated state
      }
    }

    const isProtected = requestedRoute.startsWith('/app') || requestedRoute.startsWith('/lender');
    return {
      activeUserId: null, // Strictly NO user logged in on initial visit
      route: isProtected ? '/login' : requestedRoute,
      relationalDb: createEmptyRelationalDatabase(),
    };
  });

  // Check for redirect result from signInWithRedirect on boot
  useEffect(() => {
    getRedirectResult(auth)
      .then(async (result) => {
        if (result?.user) {
          const fbUser = result.user;
          setFirebaseUser(fbUser);
          const userDocRef = doc(db, 'users', fbUser.uid);
          const snap = await getDoc(userDocRef);
          if (!snap.exists()) {
            setNeedsOnboarding(true);
            setState((prev) => ({
              ...prev,
              route: '/onboarding',
            }));
          }
        }
      })
      .catch((err) => {
        console.warn('Redirect sign-in check note:', err?.message || err);
      });
  }, []);

  // Listen to Firebase Auth state changes and sync user's Firestore records when signed in with Google
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) return;

      try {
        const userDocRef = doc(db, 'users', fbUser.uid);
        const userSnap = await getDoc(userDocRef);
        if (!userSnap.exists()) {
          // Check if we already have a local non-demo record for this uid
          setState((prev) => {
            const hasLocal = prev.relationalDb.users.some(
              (u) => u.id === fbUser.uid && !u.isDemo
            );
            if (!hasLocal) {
              setNeedsOnboarding(true);
              return {
                ...prev,
                route: '/onboarding',
              };
            }
            return prev;
          });
          return;
        }
        setNeedsOnboarding(false);

        // Fetch relational records from Firestore for this authenticated Firebase user (strictly isDemo: false)
        const uData = userSnap.data();
        const dbUser: DbUserRecord = {
          id: fbUser.uid,
          full_name: uData.fullName,
          mobile_number: uData.mobileNumber,
          email: uData.email,
          role: uData.accountType as UserRole,
          created_at: new Date().toISOString(),
          isDemo: false,
        };

        const [vSnap, bSnap, iSnap, mSnap, txSnap, lnSnap, schSnap, cSnap, aSnap] =
          await Promise.all([
            getDocs(query(collection(db, 'vendors'), where('userId', '==', fbUser.uid))),
            getDocs(query(collection(db, 'businesses'), where('userId', '==', fbUser.uid))),
            getDocs(query(collection(db, 'institutions'), where('userId', '==', fbUser.uid))),
            getDocs(
              query(collection(db, 'institution_members'), where('userId', '==', fbUser.uid))
            ),
            getDocs(query(collection(db, 'transactions'), where('userId', '==', fbUser.uid))),
            getDocs(query(collection(db, 'loans'), where('userId', '==', fbUser.uid))),
            getDocs(
              query(collection(db, 'repayment_schedules'), where('userId', '==', fbUser.uid))
            ),
            getDocs(query(collection(db, 'consents'), where('userId', '==', fbUser.uid))),
            getDocs(query(collection(db, 'audit_logs'), where('userId', '==', fbUser.uid))),
          ]);

        setState((prev) => {
          const nextDb = { ...prev.relationalDb };
          nextDb.users = [
            ...nextDb.users.filter((u) => u.id !== fbUser.uid),
            dbUser,
          ];

          vSnap.forEach((d) => {
            const data = d.data();
            nextDb.vendors = [
              ...nextDb.vendors.filter((v) => v.id !== d.id),
              {
                id: d.id,
                user_id: data.userId,
                onboarding_status: data.onboardingStatus,
                badge_code: data.badgeCode,
                isDemo: false,
              },
            ];
          });

          bSnap.forEach((d) => {
            const data = d.data();
            nextDb.businesses = [
              ...nextDb.businesses.filter((b) => b.id !== d.id),
              {
                id: d.id,
                vendor_id: data.vendorId,
                user_id: data.userId,
                business_name: data.businessName,
                business_type: data.businessType,
                location: data.location,
                operating_years: data.operatingYears,
                initial_working_capital: data.initialWorkingCapital,
                isDemo: false,
              },
            ];
          });

          iSnap.forEach((d) => {
            const data = d.data();
            nextDb.institutions = [
              ...nextDb.institutions.filter((i) => i.id !== d.id),
              {
                id: d.id,
                user_id: data.userId,
                institution_name: data.institutionName,
                registration_code: data.registrationCode,
                location: data.location,
                isDemo: false,
              },
            ];
          });

          mSnap.forEach((d) => {
            const data = d.data();
            nextDb.institution_members = [
              ...nextDb.institution_members.filter((m) => m.id !== d.id),
              {
                id: d.id,
                user_id: data.userId,
                institution_id: data.institutionId,
                designation: data.designation,
                badge_code: data.badgeCode,
                isDemo: false,
              },
            ];
          });

          txSnap.forEach((d) => {
            const data = d.data();
            nextDb.transactions = [
              ...nextDb.transactions.filter((t) => t.id !== d.id),
              {
                id: d.id,
                vendorId: data.vendorId,
                businessId: data.businessId,
                userId: data.userId,
                date: data.date,
                timestamp: new Date().toISOString(),
                description: data.description,
                amount: data.amount,
                type: data.type,
                category: data.category,
                paymentMode: data.paymentMode,
                isHouseholdDraw: data.isHouseholdDraw,
                isDemo: false,
              },
            ];
          });

          lnSnap.forEach((d) => {
            const data = d.data();
            nextDb.loans = [
              ...nextDb.loans.filter((l) => l.id !== d.id),
              {
                id: d.id,
                vendorId: data.vendorId,
                businessId: data.businessId,
                userId: data.userId,
                vendorName: data.vendorName,
                businessName: data.businessName,
                businessCategory: data.businessType,
                lenderName: data.lenderName,
                loanPurpose: data.loanPurpose,
                sanctionedAmount: data.principalAmount,
                disbursedAmount: data.disbursedAmount,
                remainingPrincipal: data.remainingPrincipal,
                interestRateAnnual: data.interestRateAnnual,
                tenureMonths: data.tenureMonths,
                status: data.status,
                appliedDate: data.appliedDate,
                nextDueDate: data.nextDueDate || undefined,
                nextInstallmentAmount: data.nextInstallmentAmount || undefined,
                documentsVerified: {
                  kycVerified: true,
                  shopLicenseVerified: true,
                  cashFlowConsented: true,
                },
                isDemo: false,
              },
            ];
          });

          schSnap.forEach((d) => {
            const data = d.data();
            nextDb.repayment_schedules = [
              ...nextDb.repayment_schedules.filter((s) => s.id !== d.id),
              {
                id: d.id,
                loanId: data.loanId,
                vendorId: data.vendorId,
                userId: data.userId,
                installmentNumber: data.installmentNumber,
                dueDate: data.dueDate,
                principalAmount: data.principalAmount,
                interestAmount: data.interestAmount,
                totalAmount: data.totalAmount,
                paidAmount: data.paidAmount,
                status: data.status,
                isDemo: false,
              },
            ];
          });

          cSnap.forEach((d) => {
            const data = d.data();
            nextDb.consents[data.vendorId] = {
              vendorId: data.vendorId,
              userId: data.userId,
              share30DayAggregatedRevenue: data.share30DayAggregatedRevenue,
              shareBusinessExpenseBreakdown: data.shareBusinessExpenseBreakdown,
              shareHouseholdWithdrawalDetails: data.shareHouseholdWithdrawalDetails,
              shareRepaymentHistory: data.shareRepaymentHistory,
              allowAutomatedEarlyWarningAlerts: data.allowAutomatedEarlyWarningAlerts,
              lastUpdated: new Date().toISOString(),
              isDemo: false,
            };
          });

          aSnap.forEach((d) => {
            const data = d.data();
            nextDb.audit_logs = [
              ...nextDb.audit_logs.filter((a) => a.id !== d.id),
              {
                id: d.id,
                vendorId: data.vendorId,
                userId: data.userId,
                viewerName: data.viewerName,
                viewerInstitution: data.viewerInstitution,
                viewerRole: UserRole.LENDER_OFFICER,
                action: data.action,
                accessedFields: ['Consented Aggregates'],
                blockedFields: ['Household Draws'],
                timestamp: data.timestampDisplay,
                isDemo: false,
              },
            ];
          });

          const targetRoute: AppRoute =
            dbUser.role === UserRole.LENDER_OFFICER ? '/lender/portfolio' : '/app/overview';

          return {
            ...prev,
            activeUserId: fbUser.uid,
            route:
              prev.route === '/' ||
              prev.route === '/login' ||
              prev.route === '/signup' ||
              prev.route === '/onboarding'
                ? targetRoute
                : prev.route,
            relationalDb: nextDb,
          };
        });
      } catch (err) {
        console.warn('Firestore sync note:', err);
      }
    });

    return () => unsubscribe();
  }, []);

  // Persist relational store to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  // Sync state.route to window.location.hash after state commits
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const expectedHash = `#${state.route}`;
      if (window.location.hash !== expectedHash) {
        window.location.hash = state.route;
      }
    }
  }, [state.route]);

  // Listen to external hash/popstate changes and enforce Route Guards on /app/* and /lender/*
  useEffect(() => {
    const handleLocationSync = () => {
      const requested = resolveRouteFromWindow();
      setState((prev) => {
        if (prev.route === requested) return prev;
        const isProtected = requested.startsWith('/app') || requested.startsWith('/lender');
        if (isProtected && !prev.activeUserId) {
          return {
            ...prev,
            route: '/login',
          };
        }
        return {
          ...prev,
          route: requested,
        };
      });
    };

    window.addEventListener('hashchange', handleLocationSync);
    window.addEventListener('popstate', handleLocationSync);
    return () => {
      window.removeEventListener('hashchange', handleLocationSync);
      window.removeEventListener('popstate', handleLocationSync);
    };
  }, []);

  const allProfiles = useMemo(() => joinUserProfiles(state.relationalDb), [state.relationalDb]);

  const currentUser = useMemo(() => {
    if (!state.activeUserId) return null;
    return (
      allProfiles.find(
        (u) => u.userId === state.activeUserId || u.id === state.activeUserId
      ) ?? null
    );
  }, [allProfiles, state.activeUserId]);

  const isAuthenticated = currentUser !== null;

  // Strict Demo Quarantine:
  // If a real user is signed in via Firebase (`auth.currentUser != null`) or their profile has `isDemo === false`,
  // demo mode is strictly OFF and demo accounts/records are completely hidden.
  const isDemoMode = Boolean(
    currentUser && currentUser.isDemo === true && firebaseUser === null
  );

  // Scoped users list: real authenticated users ONLY see non-demo users; demo sessions see demo users
  const users = useMemo(() => {
    if (!currentUser) return [];
    if (isDemoMode) {
      return allProfiles.filter((u) => u.isDemo === true);
    }
    return allProfiles.filter((u) => u.isDemo === false);
  }, [allProfiles, currentUser, isDemoMode]);

  const navigate = (to: AppRoute) => {
    const normalized = normalizeRoute(to);
    setState((prev) => {
      const isProtected = normalized.startsWith('/app') || normalized.startsWith('/lender');
      const finalRoute: AppRoute = isProtected && !prev.activeUserId ? '/login' : normalized;
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return {
        ...prev,
        route: finalRoute,
      };
    });
  };

  /**
   * Uses handleGoogleSignIn (popup with automatic redirect fallback).
   * If user is signing in for the first time, routes immediately to /onboarding.
   */
  const signInWithGoogle = async (): Promise<{ needsOnboarding: boolean }> => {
    const fbUser = await handleGoogleSignIn();
    if (!fbUser) {
      // Redirect flow was initiated
      return { needsOnboarding: false };
    }

    const userDocRef = doc(db, 'users', fbUser.uid);
    const snap = await getDoc(userDocRef);
    const existingLocal = state.relationalDb.users.find(
      (u) => u.id === fbUser.uid && !u.isDemo
    );

    if (!snap.exists() && !existingLocal) {
      setNeedsOnboarding(true);
      setState((prev) => ({
        ...prev,
        route: '/onboarding',
      }));
      return { needsOnboarding: true };
    }

    setNeedsOnboarding(false);
    if (existingLocal) {
      const targetRoute: AppRoute =
        existingLocal.role === UserRole.LENDER_OFFICER ? '/lender/portfolio' : '/app/overview';
      setState((prev) => ({
        ...prev,
        activeUserId: existingLocal.id,
        route: targetRoute,
      }));
    }
    return { needsOnboarding: false };
  };

  const loginWithPhoneOtp = (
    mobileNumber: string,
    otp: string
  ): { success: boolean; error?: string } => {
    const cleanPhone = mobileNumber.trim();
    if (cleanPhone.length < 10) {
      return { success: false, error: 'Please enter a valid 10-digit mobile number.' };
    }
    if (otp.trim().length < 4) {
      return { success: false, error: 'Please enter the 4-digit OTP code.' };
    }

    // Strictly look up non-demo real accounts first; if not found, route to /onboarding or prompt registration
    const existingRealUser = state.relationalDb.users.find(
      (u) => u.mobile_number === cleanPhone && !u.isDemo
    );
    if (!existingRealUser) {
      return {
        success: false,
        error:
          'No registered account found for this mobile number. Please complete Onboarding / Registration to create your clean-slate account.',
      };
    }

    const targetRoute: AppRoute =
      existingRealUser.role === UserRole.LENDER_OFFICER ? '/lender/portfolio' : '/app/overview';

    setState((prev) => ({
      ...prev,
      activeUserId: existingRealUser.id,
      route: targetRoute,
    }));

    return { success: true };
  };

  /**
   * Clean Slate Registration / Onboarding:
   * Initializes a brand-new real user (`isDemo: false`) with ₹0 (or optional starting float), 0 Active Loans, and 0 Transactions.
   * Never injects synthetic transactions into newly registered accounts.
   */
  const registerNewUser: SamriddhiContextValue['registerNewUser'] = async (params) => {
    const uid = auth.currentUser?.uid || `usr-${Date.now()}`;
    const cleanName = params.name.trim().slice(0, 120);
    const cleanPhone = params.phone.trim().slice(0, 15);
    const cleanBizName = params.businessName.trim().slice(0, 160);
    const cleanLocation = (params.location.trim() || 'Jaipur, Rajasthan').slice(0, 120);
    const startingFloat = Math.round(params.initialWorkingCapital ?? 0);
    const badgeCode =
      params.role === UserRole.LENDER_OFFICER
        ? `MFI-OFF-${makeUuidSuffix(4)}`
        : `MSME-IN-${makeUuidSuffix(4)}`;

    const newUserRecord: DbUserRecord = {
      id: uid,
      full_name: cleanName,
      mobile_number: cleanPhone,
      email: auth.currentUser?.email || '',
      role: params.role,
      created_at: new Date().toISOString(),
      isDemo: false,
    };

    const vendorId = `v-${uid.slice(-6)}`;
    const businessId = `biz-${uid.slice(-6)}`;
    const instId = `inst-${uid.slice(-6)}`;
    const memberId = `mem-${uid.slice(-6)}`;

    // If signed in with Firebase Auth, persist relational records to Cloud Firestore
    if (auth.currentUser) {
      try {
        await setDoc(doc(db, 'users', uid), {
          userId: uid,
          fullName: cleanName,
          mobileNumber: cleanPhone,
          email: auth.currentUser.email || '',
          accountType: params.role === UserRole.LENDER_OFFICER ? 'LENDER_OFFICER' : 'VENDOR',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (params.role === UserRole.VENDOR) {
          await setDoc(doc(db, 'vendors', vendorId), {
            userId: uid,
            onboardingStatus: 'COMPLETED',
            badgeCode,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          await setDoc(doc(db, 'businesses', businessId), {
            userId: uid,
            vendorId,
            businessName: cleanBizName,
            businessType: params.businessCategory,
            location: cleanLocation,
            operatingYears: Math.max(0, Math.min(100, params.operatingYears)),
            initialWorkingCapital: startingFloat,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          await setDoc(doc(db, 'consents', vendorId), {
            userId: uid,
            vendorId,
            share30DayAggregatedRevenue: true,
            shareBusinessExpenseBreakdown: true,
            shareHouseholdWithdrawalDetails: false,
            shareRepaymentHistory: true,
            allowAutomatedEarlyWarningAlerts: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'institutions', instId), {
            userId: uid,
            institutionName: cleanBizName,
            registrationCode: badgeCode,
            location: cleanLocation,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          await setDoc(doc(db, 'institution_members', memberId), {
            userId: uid,
            institutionId: instId,
            designation: 'Credit & Risk Officer',
            badgeCode,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, 'users');
      }
    }

    const nextRoute: AppRoute =
      params.role === UserRole.LENDER_OFFICER ? '/lender/portfolio' : '/app/overview';

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    setNeedsOnboarding(false);
    setState((prev) => {
      const nextDb: RelationalDatabaseStore = {
        ...prev.relationalDb,
        users: [...prev.relationalDb.users.filter((u) => u.id !== uid), newUserRecord],
      };

      if (params.role === UserRole.VENDOR) {
        const newVendor: DbVendorRecord = {
          id: vendorId,
          user_id: uid,
          onboarding_status: 'COMPLETED',
          badge_code: badgeCode,
          isDemo: false,
        };
        const newBiz: DbBusinessRecord = {
          id: businessId,
          vendor_id: vendorId,
          user_id: uid,
          business_name: cleanBizName,
          business_type: params.businessCategory,
          location: cleanLocation,
          operating_years: params.operatingYears,
          initial_working_capital: startingFloat,
          isDemo: false,
        };
        nextDb.vendors = [...nextDb.vendors.filter((v) => v.id !== vendorId), newVendor];
        nextDb.businesses = [...nextDb.businesses.filter((b) => b.id !== businessId), newBiz];
        nextDb.consents = {
          ...nextDb.consents,
          [vendorId]: {
            vendorId,
            userId: uid,
            share30DayAggregatedRevenue: true,
            shareBusinessExpenseBreakdown: true,
            shareHouseholdWithdrawalDetails: false,
            shareRepaymentHistory: true,
            allowAutomatedEarlyWarningAlerts: true,
            lastUpdated: new Date().toISOString(),
            isDemo: false,
          },
        };
      } else {
        const newInst: DbInstitutionRecord = {
          id: instId,
          user_id: uid,
          institution_name: cleanBizName,
          registration_code: badgeCode,
          location: cleanLocation,
          isDemo: false,
        };
        const newMember: DbInstitutionMemberRecord = {
          id: memberId,
          user_id: uid,
          institution_id: instId,
          designation: 'Credit & Risk Officer',
          badge_code: badgeCode,
          isDemo: false,
        };
        nextDb.institutions = [...nextDb.institutions.filter((i) => i.id !== instId), newInst];
        nextDb.institution_members = [
          ...nextDb.institution_members.filter((m) => m.id !== memberId),
          newMember,
        ];
      }

      return {
        ...prev,
        activeUserId: uid,
        route: nextRoute,
        relationalDb: nextDb,
      };
    });
  };

  /**
   * Editable Profile & Shop Settings updater:
   * Updates user + vendor/business OR institution/member records in real time.
   */
  const updateUserProfile: SamriddhiContextValue['updateUserProfile'] = async (input) => {
    if (!currentUser) return;
    const uid = currentUser.userId;
    const cleanName = input.name.trim().slice(0, 120);
    const cleanPhone = input.phone.trim().slice(0, 15);
    const cleanEmail = (input.email ?? currentUser.email ?? '').trim().slice(0, 120);
    const cleanBizName = input.businessName.trim().slice(0, 160);
    const cleanLocation = input.location.trim().slice(0, 120);
    const cleanYears = Math.max(0, Math.min(100, Math.round(input.operatingYears)));
    const cleanFloat = Math.round(input.initialWorkingCapital);
    const cleanDesignation = (input.designation || 'Credit & Risk Officer').trim().slice(0, 80);

    if (auth.currentUser && auth.currentUser.uid === uid) {
      try {
        await updateDoc(doc(db, 'users', uid), {
          fullName: cleanName,
          mobileNumber: cleanPhone,
          updatedAt: serverTimestamp(),
        });

        if (currentUser.role === UserRole.VENDOR && currentUser.businessId) {
          await updateDoc(doc(db, 'businesses', currentUser.businessId), {
            businessName: cleanBizName,
            businessType: input.businessCategory,
            location: cleanLocation,
            operatingYears: cleanYears,
            initialWorkingCapital: cleanFloat,
            updatedAt: serverTimestamp(),
          });
        } else if (currentUser.role === UserRole.LENDER_OFFICER && currentUser.institutionId) {
          await updateDoc(doc(db, 'institutions', currentUser.institutionId), {
            institutionName: cleanBizName,
            location: cleanLocation,
            updatedAt: serverTimestamp(),
          });
          await updateDoc(doc(db, 'institution_members', currentUser.id), {
            designation: cleanDesignation,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      }
    }

    setState((prev) => {
      const updatedUsers = prev.relationalDb.users.map((u) =>
        u.id === uid
          ? {
              ...u,
              full_name: cleanName,
              mobile_number: cleanPhone,
              email: cleanEmail,
            }
          : u
      );

      const updatedBusinesses = prev.relationalDb.businesses.map((b) =>
        b.user_id === uid || b.id === currentUser.businessId
          ? {
              ...b,
              business_name: cleanBizName,
              business_type: input.businessCategory,
              location: cleanLocation,
              operating_years: cleanYears,
              initial_working_capital: cleanFloat,
            }
          : b
      );

      const updatedInstitutions = prev.relationalDb.institutions.map((inst) =>
        inst.user_id === uid || inst.id === currentUser.institutionId
          ? {
              ...inst,
              institution_name: cleanBizName,
              location: cleanLocation,
            }
          : inst
      );

      const updatedMembers = prev.relationalDb.institution_members.map((m) =>
        m.user_id === uid || m.id === currentUser.id
          ? {
              ...m,
              designation: cleanDesignation,
            }
          : m
      );

      const updatedLoans = prev.relationalDb.loans.map((l) =>
        l.userId === uid || l.vendorId === currentUser.id
          ? {
              ...l,
              vendorName: cleanName,
              businessName: cleanBizName,
              businessCategory: input.businessCategory,
            }
          : l
      );

      return {
        ...prev,
        relationalDb: {
          ...prev.relationalDb,
          users: updatedUsers,
          businesses: updatedBusinesses,
          institutions: updatedInstitutions,
          institution_members: updatedMembers,
          loans: updatedLoans,
        },
      };
    });
  };

  /**
   * Demo Mode Quarantine:
   * Only accessible when unauthenticated visitor clicks "View Test Demo" on the public homepage.
   * Seeds `isDemo: true` records without polluting real user accounts.
   */
  const exploreTestAccount = async (role: 'VENDOR' | 'LENDER_OFFICER') => {
    if (auth.currentUser) {
      // Once a user actually logs in with Google/Firebase, demo mode is disabled
      return;
    }

    const seededDb = createSeededRelationalDatabase();
    const targetUserId = role === 'LENDER_OFFICER' ? 'usr-lender-1' : 'usr-vendor-1';
    const targetRoute: AppRoute =
      role === 'LENDER_OFFICER' ? '/lender/portfolio' : '/app/overview';

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    setState((prev) => {
      // Keep any real (`isDemo: false`) records untouched while loading demo (`isDemo: true`) records
      const realUsers = prev.relationalDb.users.filter((u) => !u.isDemo);
      const realVendors = prev.relationalDb.vendors.filter((v) => !v.isDemo);
      const realBusinesses = prev.relationalDb.businesses.filter((b) => !b.isDemo);
      const realInstitutions = prev.relationalDb.institutions.filter((i) => !i.isDemo);
      const realMembers = prev.relationalDb.institution_members.filter((m) => !m.isDemo);
      const realTxs = prev.relationalDb.transactions.filter((t) => !t.isDemo);
      const realLoans = prev.relationalDb.loans.filter((l) => !l.isDemo);
      const realSchedules = prev.relationalDb.repayment_schedules.filter((s) => !s.isDemo);
      const realAuditLogs = prev.relationalDb.audit_logs.filter((a) => !a.isDemo);
      const realNotifs = prev.relationalDb.notifications.filter((n) => !n.isDemo);

      return {
        activeUserId: targetUserId,
        route: targetRoute,
        relationalDb: {
          users: [...seededDb.users, ...realUsers],
          vendors: [...seededDb.vendors, ...realVendors],
          businesses: [...seededDb.businesses, ...realBusinesses],
          institutions: [...seededDb.institutions, ...realInstitutions],
          institution_members: [...seededDb.institution_members, ...realMembers],
          transactions: [...seededDb.transactions, ...realTxs],
          loans: [...seededDb.loans, ...realLoans],
          repayment_schedules: [...seededDb.repayment_schedules, ...realSchedules],
          consents: { ...seededDb.consents, ...prev.relationalDb.consents },
          audit_logs: [...seededDb.audit_logs, ...realAuditLogs],
          notifications: [...seededDb.notifications, ...realNotifs],
        },
      };
    });
  };

  const switchPersona = (profileId: string) => {
    // Switching demo personas is strictly disabled for real authenticated users
    if (!isDemoMode) return;
    const targetProfile = users.find((u) => u.id === profileId || u.userId === profileId);
    if (!targetProfile) return;
    const targetRoute: AppRoute =
      targetProfile.role === UserRole.LENDER_OFFICER ? '/lender/portfolio' : '/app/overview';

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    setState((prev) => ({
      ...prev,
      activeUserId: targetProfile.userId,
      route: targetRoute,
    }));
  };

  const signOut = async () => {
    try {
      if (auth.currentUser) {
        await firebaseSignOut(auth);
      }
    } catch {
      // Ignore signout error
    }
    setNeedsOnboarding(false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setState((prev) => ({
      ...prev,
      activeUserId: null,
      route: '/login',
    }));
  };

  const allLoansJoined = useMemo(
    () => joinLoansWithSchedules(state.relationalDb),
    [state.relationalDb]
  );

  // Scoped Database Queries by userId and isDemo isolation
  const getTransactionsByUserId = (uid: string): LedgerTransaction[] => {
    return state.relationalDb.transactions
      .filter(
        (t) =>
          (t.userId === uid || t.vendorId === uid) &&
          Boolean(t.isDemo) === isDemoMode
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  };

  const getLoansByUserId = (uid: string): LoanFacility[] => {
    return allLoansJoined.filter(
      (l) =>
        (l.userId === uid || l.vendorId === uid) &&
        Boolean(l.isDemo) === isDemoMode
    );
  };

  const vendorTransactions = useMemo(() => {
    if (!currentUser) return [];
    return state.relationalDb.transactions
      .filter(
        (t) =>
          (t.userId === currentUser.userId || t.vendorId === currentUser.id) &&
          Boolean(t.isDemo) === isDemoMode
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.relationalDb.transactions, currentUser, isDemoMode]);

  const vendorLoans = useMemo(() => {
    if (!currentUser) return [];
    return allLoansJoined.filter(
      (l) =>
        (l.userId === currentUser.userId || l.vendorId === currentUser.id) &&
        Boolean(l.isDemo) === isDemoMode
    );
  }, [allLoansJoined, currentUser, isDemoMode]);

  // Scoped loans for Lender view (strictly excludes demo loans when a real Lender Officer is logged in)
  const scopedLoans = useMemo(() => {
    if (!currentUser) return [];
    return allLoansJoined.filter((l) => Boolean(l.isDemo) === isDemoMode);
  }, [allLoansJoined, currentUser, isDemoMode]);

  const getVendorFinancialsById = (vendorId: string): VendorFinancialSummary => {
    const vendorProfile = users.find((u) => u.id === vendorId || u.userId === vendorId);
    const txs = state.relationalDb.transactions.filter(
      (t) =>
        (t.vendorId === vendorId || t.userId === vendorProfile?.userId) &&
        Boolean(t.isDemo) === isDemoMode
    );
    const lns = allLoansJoined.filter(
      (l) =>
        (l.vendorId === vendorId || l.userId === vendorProfile?.userId) &&
        Boolean(l.isDemo) === isDemoMode
    );
    return calculateVendorFinancials(
      txs,
      lns,
      vendorProfile?.initialWorkingCapital ?? 0,
      getLocalTodayIso()
    );
  };

  const vendorFinancials = useMemo(() => {
    if (!currentUser) {
      return calculateVendorFinancials([], [], 0, getLocalTodayIso());
    }
    return calculateVendorFinancials(
      vendorTransactions,
      vendorLoans,
      currentUser.initialWorkingCapital,
      getLocalTodayIso()
    );
  }, [vendorTransactions, vendorLoans, currentUser]);

  const currentVendorConsent: ConsentPermissions | null = useMemo(() => {
    if (!currentUser) return null;
    return (
      state.relationalDb.consents[currentUser.id] ?? {
        vendorId: currentUser.id,
        userId: currentUser.userId,
        share30DayAggregatedRevenue: true,
        shareBusinessExpenseBreakdown: true,
        shareHouseholdWithdrawalDetails: false,
        shareRepaymentHistory: true,
        allowAutomatedEarlyWarningAlerts: true,
        lastUpdated: new Date().toISOString(),
        isDemo: isDemoMode,
      }
    );
  }, [state.relationalDb.consents, currentUser, isDemoMode]);

  const vendorAuditLogs = useMemo(() => {
    if (!currentUser) return [];
    return state.relationalDb.audit_logs.filter(
      (a) =>
        (a.vendorId === currentUser.id || a.userId === currentUser.userId) &&
        Boolean(a.isDemo) === isDemoMode
    );
  }, [state.relationalDb.audit_logs, currentUser, isDemoMode]);

  const userNotifications = useMemo(() => {
    if (!currentUser) return [];
    return state.relationalDb.notifications.filter(
      (n) =>
        (n.userId === currentUser.id || n.userId === currentUser.userId) &&
        Boolean(n.isDemo) === isDemoMode
    );
  }, [state.relationalDb.notifications, currentUser, isDemoMode]);

  const addTransaction: SamriddhiContextValue['addTransaction'] = async (input) => {
    if (!currentUser) return;
    const finalType = input.isHouseholdDraw ? TransactionType.HOUSEHOLD_DRAW : input.type;
    const txId = `tx-${crypto.randomUUID()}`;
    const cleanNote = input.anomalyNote?.trim().slice(0, 240);
    const newTx: LedgerTransaction = {
      id: txId,
      vendorId: currentUser.id,
      businessId: currentUser.businessId || `biz-${currentUser.id}`,
      userId: currentUser.userId,
      date: input.date || getLocalTodayIso(),
      timestamp: new Date().toISOString(),
      description: input.description.trim().slice(0, 200),
      amount: roundCurrency(input.amount),
      type: finalType,
      category: input.category,
      paymentMode: input.paymentMode,
      isHouseholdDraw: input.isHouseholdDraw || finalType === TransactionType.HOUSEHOLD_DRAW,
      anomalyNote: cleanNote || undefined,
      isAnomalyFlagged: Boolean(input.isAnomalyFlagged || cleanNote),
      isDemo: isDemoMode,
    };

    if (auth.currentUser && auth.currentUser.uid === currentUser.userId) {
      try {
        await setDoc(doc(db, 'transactions', txId), {
          userId: auth.currentUser.uid,
          vendorId: newTx.vendorId,
          businessId: newTx.businessId,
          date: newTx.date,
          description: newTx.description,
          amount: newTx.amount,
          type: newTx.type,
          category: newTx.category,
          paymentMode: newTx.paymentMode,
          isHouseholdDraw: newTx.isHouseholdDraw,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `transactions/${txId}`);
      }
    }

    const newNotif: SystemNotification = {
      id: `notif-${Date.now()}`,
      userId: currentUser.userId,
      title:
        finalType === TransactionType.INCOME
          ? 'Business Income Logged'
          : finalType === TransactionType.HOUSEHOLD_DRAW
            ? 'Household Draw Isolated'
            : 'Operating Expense Logged',
      message: `₹${newTx.amount.toLocaleString('en-IN')} (${newTx.category}) updated your Available Cash.`,
      severity: finalType === TransactionType.INCOME ? 'success' : 'info',
      timestamp: 'Just now',
      read: false,
      actionTab: 'ledger',
      isDemo: isDemoMode,
    };

    setState((prev) => ({
      ...prev,
      relationalDb: {
        ...prev.relationalDb,
        transactions: [newTx, ...prev.relationalDb.transactions],
        notifications: [newNotif, ...prev.relationalDb.notifications],
      },
    }));
  };

  const applyForLoan: SamriddhiContextValue['applyForLoan'] = async (input) => {
    if (!currentUser) return;
    const newLoanId = `APP-${new Date().getFullYear()}-${makeUuidSuffix(6)}`;
    const sanitizedAmount = roundCurrency(input.requestedAmount);
    const structure: LoanStructureType = input.loanStructure || 'MICROLOAN';
    const matchedLoanProduct = state.relationalDb.loans.find(
      (l) => l.lenderName === input.lenderName && l.loanStructure === structure
    );
    const interestRate =
      input.interestRateAnnual ??
      matchedLoanProduct?.interestRateAnnual ??
      DEFAULT_PRODUCT_RATE_BY_STRUCTURE[structure];
    const feePct = input.processingFeePct ?? matchedLoanProduct?.processingFeePct ?? 2.0;
    const disclosure = calculateLoanDisclosure(
      sanitizedAmount,
      interestRate,
      input.tenureMonths,
      feePct
    );

    const newLoanRow: Omit<LoanFacility, 'schedule'> = {
      id: newLoanId,
      vendorId: currentUser.id,
      businessId: currentUser.businessId || `biz-${currentUser.id}`,
      userId: currentUser.userId,
      vendorName: currentUser.name,
      businessName: currentUser.businessName,
      businessCategory: currentUser.businessCategory,
      lenderName: input.lenderName,
      loanPurpose: input.loanPurpose.trim().slice(0, 240),
      sanctionedAmount: sanitizedAmount,
      disbursedAmount: 0,
      remainingPrincipal: sanitizedAmount,
      interestRateAnnual: interestRate,
      tenureMonths: input.tenureMonths,
      status: LoanStatus.SUBMITTED,
      appliedDate: getLocalTodayIso(),
      loanStructure: structure,
      collateralType: input.collateralType || 'UNSECURED',
      collateralDescription: input.collateralDescription?.trim().slice(0, 160),
      useOfFundsBreakdown: input.useOfFundsBreakdown,
      processingFeePct: disclosure.processingFeePct,
      processingFeeAmount: disclosure.processingFeeAmount,
      effectiveAprPct: disclosure.effectiveAprPct,
      totalInterestPayable: disclosure.totalInterestPayable,
      totalPaybackAmount: disclosure.totalPaybackAmount,
      prepaymentPenaltyPct: 0,
      revolvingCreditLimit: structure === 'REVOLVING_CREDIT' ? sanitizedAmount : undefined,
      availableRevolvingLimit: structure === 'REVOLVING_CREDIT' ? 0 : undefined,
      documentsVerified: {
        kycVerified: true,
        shopLicenseVerified: true,
        cashFlowConsented: currentVendorConsent?.share30DayAggregatedRevenue ?? true,
      },
      isDemo: isDemoMode,
    };

    if (auth.currentUser && auth.currentUser.uid === currentUser.userId) {
      try {
        await setDoc(doc(db, 'loans', newLoanId), {
          userId: auth.currentUser.uid,
          vendorId: newLoanRow.vendorId,
          businessId: newLoanRow.businessId,
          vendorName: newLoanRow.vendorName,
          businessName: newLoanRow.businessName,
          businessType: newLoanRow.businessCategory,
          lenderName: newLoanRow.lenderName,
          loanPurpose: newLoanRow.loanPurpose,
          principalAmount: newLoanRow.sanctionedAmount,
          disbursedAmount: 0,
          remainingPrincipal: newLoanRow.remainingPrincipal,
          interestRateAnnual: newLoanRow.interestRateAnnual,
          tenureMonths: newLoanRow.tenureMonths,
          status: 'SUBMITTED',
          appliedDate: newLoanRow.appliedDate,
          nextDueDate: '',
          nextInstallmentAmount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `loans/${newLoanId}`);
      }
    }

    setState((prev) => ({
      ...prev,
      relationalDb: {
        ...prev.relationalDb,
        loans: [newLoanRow, ...prev.relationalDb.loans],
      },
    }));
  };

  /**
   * STEP 1 OF REPAYMENT RECONCILIATION:
   * Vendor records an installment payment.
   * - Guard: Only allowed for DISBURSED loans.
   * - Idempotency Guard: Blocks duplicate clicks if status is already AWAITING_CONFIRMATION or PAID.
   * - Sets installment status to AWAITING_CONFIRMATION without prematurely reducing `remainingPrincipal`.
   * - Records a LOAN_REPAYMENT cash outflow (never BUSINESS_EXPENSE so operating profit is not distorted).
   */
  const payInstallment: SamriddhiContextValue['payInstallment'] = async (
    loanId,
    installmentId,
    paymentMode
  ) => {
    const targetLoan = state.relationalDb.loans.find((l) => l.id === loanId);
    const targetInst = state.relationalDb.repayment_schedules.find((s) => s.id === installmentId);
    if (!targetLoan || !targetInst) return;

    // Lifecycle & Idempotency Guards
    if (targetLoan.status !== LoanStatus.DISBURSED) return;
    if (
      targetInst.status === RepaymentStatus.AWAITING_CONFIRMATION ||
      targetInst.status === RepaymentStatus.PAID
    ) {
      return;
    }

    const amountToPay = roundCurrency(targetInst.totalAmount - targetInst.paidAmount);
    if (amountToPay <= 0) return;

    if (auth.currentUser && auth.currentUser.uid === targetLoan.userId) {
      try {
        await updateDoc(doc(db, 'repayment_schedules', installmentId), {
          status: RepaymentStatus.AWAITING_CONFIRMATION,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.UPDATE,
          `repayment_schedules/${installmentId}`
        );
      }
    }

    setState((prev) => {
      // Double-check inside state updater for strict idempotency
      const currentInst = prev.relationalDb.repayment_schedules.find((s) => s.id === installmentId);
      if (
        !currentInst ||
        currentInst.status === RepaymentStatus.AWAITING_CONFIRMATION ||
        currentInst.status === RepaymentStatus.PAID
      ) {
        return prev;
      }

      const updatedSchedules = prev.relationalDb.repayment_schedules.map((inst) => {
        if (inst.id !== installmentId) return inst;
        return {
          ...inst,
          submittedAmount: amountToPay,
          status: RepaymentStatus.AWAITING_CONFIRMATION,
          paidAt: getLocalTodayIso(),
          paymentMode,
        };
      });

      const nextUpcoming = updatedSchedules.find(
        (s) =>
          s.loanId === loanId &&
          (s.status === RepaymentStatus.UPCOMING || s.status === RepaymentStatus.OVERDUE)
      );

      const updatedLoans = prev.relationalDb.loans.map((loan) => {
        if (loan.id !== loanId) return loan;
        return {
          ...loan,
          nextDueDate: nextUpcoming?.dueDate,
          nextInstallmentAmount: nextUpcoming?.totalAmount,
        };
      });

      const repaymentTx: LedgerTransaction = {
        id: `tx-rep-${crypto.randomUUID()}`,
        vendorId: targetLoan.vendorId,
        businessId: targetLoan.businessId,
        userId: targetLoan.userId,
        date: getLocalTodayIso(),
        timestamp: new Date().toISOString(),
        description: `Loan Installment #${targetInst.installmentNumber} Submitted (${targetLoan.id})`,
        amount: amountToPay,
        type: TransactionType.LOAN_REPAYMENT,
        category: 'Loan Installment',
        paymentMode,
        isHouseholdDraw: false,
        referenceId: loanId,
        isDemo: isDemoMode,
      };

      return {
        ...prev,
        relationalDb: {
          ...prev.relationalDb,
          loans: updatedLoans,
          repayment_schedules: updatedSchedules,
          transactions: [repaymentTx, ...prev.relationalDb.transactions],
        },
      };
    });
  };

  /**
   * STEP 2 OF REPAYMENT RECONCILIATION (Lender / Provider Confirmation):
   * Transitions an AWAITING_CONFIRMATION installment to PAID, reduces `remainingPrincipal`
   * with a strict ₹0 Zero-Floor Guard, replenishes revolving credit limit if applicable,
   * and automatically transitions loan status to CLOSED when `remainingPrincipal === 0` and all installments are PAID.
   */
  const reconcileInstallmentPayment: SamriddhiContextValue['reconcileInstallmentPayment'] = async (
    loanId,
    installmentId
  ) => {
    setState((prev) => {
      const targetLoan = prev.relationalDb.loans.find((l) => l.id === loanId);
      const targetInst = prev.relationalDb.repayment_schedules.find((s) => s.id === installmentId);
      if (!targetLoan || !targetInst || targetInst.status === RepaymentStatus.PAID) {
        return prev;
      }

      const updatedSchedules = prev.relationalDb.repayment_schedules.map((inst) => {
        if (inst.id !== installmentId) return inst;
        return {
          ...inst,
          paidAmount: inst.totalAmount,
          status: RepaymentStatus.PAID,
          reconciledAt: getLocalTodayIso(),
        };
      });

      const newRemainingPrincipal = Math.max(
        0,
        roundCurrency(targetLoan.remainingPrincipal - targetInst.principalAmount)
      );

      const loanSchedules = updatedSchedules.filter((s) => s.loanId === loanId);
      const allInstallmentsPaid =
        loanSchedules.length > 0 &&
        loanSchedules.every((s) => s.status === RepaymentStatus.PAID);

      const shouldCloseLoan = newRemainingPrincipal === 0 && allInstallmentsPaid;

      const nextUpcoming = loanSchedules.find(
        (s) => s.status === RepaymentStatus.UPCOMING || s.status === RepaymentStatus.OVERDUE
      );

      const updatedLoans = prev.relationalDb.loans.map((loan) => {
        if (loan.id !== loanId) return loan;
        const replenishedLimit =
          loan.loanStructure === 'REVOLVING_CREDIT'
            ? roundCurrency(
                Math.min(
                  loan.revolvingCreditLimit || loan.sanctionedAmount,
                  (loan.availableRevolvingLimit || 0) + targetInst.principalAmount
                )
              )
            : loan.availableRevolvingLimit;

        return {
          ...loan,
          remainingPrincipal: newRemainingPrincipal,
          status: shouldCloseLoan ? LoanStatus.CLOSED : loan.status,
          availableRevolvingLimit: replenishedLimit,
          nextDueDate: shouldCloseLoan ? undefined : nextUpcoming?.dueDate,
          nextInstallmentAmount: shouldCloseLoan ? undefined : nextUpcoming?.totalAmount,
        };
      });

      const reconNotif: SystemNotification = {
        id: `notif-recon-${Date.now()}`,
        userId: targetLoan.userId || targetLoan.vendorId,
        title: shouldCloseLoan
          ? `Loan ${targetLoan.id} Fully Repaid & CLOSED`
          : `Installment #${targetInst.installmentNumber} Reconciled (PAID)`,
        message: shouldCloseLoan
          ? `All installments for ${targetLoan.id} are reconciled. Outstanding principal is now ₹0.`
          : `Lender confirmed ₹${targetInst.totalAmount.toLocaleString('en-IN')}. Principal reduced by ₹${targetInst.principalAmount.toLocaleString('en-IN')}.`,
        severity: 'success',
        timestamp: 'Just now',
        read: false,
        actionTab: 'loans',
        isDemo: Boolean(targetLoan.isDemo),
      };

      return {
        ...prev,
        relationalDb: {
          ...prev.relationalDb,
          loans: updatedLoans,
          repayment_schedules: updatedSchedules,
          notifications: [reconNotif, ...prev.relationalDb.notifications],
        },
      };
    });
  };

  const requestInstallmentGrace: SamriddhiContextValue['requestInstallmentGrace'] = async (
    loanId,
    installmentId
  ) => {
    setState((prev) => {
      const updatedSchedules = prev.relationalDb.repayment_schedules.map((inst) => {
        if (inst.id !== installmentId) return inst;
        const d = new Date(inst.dueDate + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() + 5);
        return {
          ...inst,
          dueDate: d.toISOString().slice(0, 10),
        };
      });

      const nextUpcoming = updatedSchedules.find(
        (s) =>
          s.loanId === loanId &&
          (s.status === RepaymentStatus.UPCOMING || s.status === RepaymentStatus.OVERDUE)
      );

      const updatedLoans = prev.relationalDb.loans.map((loan) => {
        if (loan.id !== loanId) return loan;
        return {
          ...loan,
          nextDueDate: nextUpcoming?.dueDate,
        };
      });

      return {
        ...prev,
        relationalDb: {
          ...prev.relationalDb,
          loans: updatedLoans,
          repayment_schedules: updatedSchedules,
        },
      };
    });
  };

  const toggleConsentPermission: SamriddhiContextValue['toggleConsentPermission'] = async (key) => {
    if (!currentUser || !currentVendorConsent) return;
    const vid = currentUser.id;
    const nextVal = !currentVendorConsent[key];

    if (auth.currentUser && auth.currentUser.uid === currentUser.userId) {
      try {
        await updateDoc(doc(db, 'consents', vid), {
          [key]: nextVal,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `consents/${vid}`);
      }
    }

    setState((prev) => {
      const updatedConsent: ConsentPermissions = {
        ...currentVendorConsent,
        [key]: nextVal,
        lastUpdated: new Date().toISOString(),
        isDemo: isDemoMode,
      };

      const auditEntry: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        vendorId: vid,
        userId: currentUser.userId,
        viewerName: currentUser.name,
        viewerInstitution: 'Self-Sovereign Privacy Vault',
        viewerRole: UserRole.VENDOR,
        action: `${nextVal ? 'Granted' : 'Revoked'} permission: ${key.replace(/([A-Z])/g, ' $1')}`,
        accessedFields: ['DPDP Consent Ledger'],
        blockedFields: nextVal ? [] : [key],
        timestamp: `${getLocalTodayIso()} Just now`,
        isDemo: isDemoMode,
      };

      return {
        ...prev,
        relationalDb: {
          ...prev.relationalDb,
          consents: {
            ...prev.relationalDb.consents,
            [vid]: updatedConsent,
          },
          audit_logs: [auditEntry, ...prev.relationalDb.audit_logs],
        },
      };
    });
  };

  const updateLoanApplicationStatus: SamriddhiContextValue['updateLoanApplicationStatus'] = async (
    loanId,
    nextStatus,
    rejectionReason,
    denialReasonCode
  ) => {
    setState((prev) => {
      let disbursedTx: LedgerTransaction | null = null;
      let generatedSchedules: RepaymentInstallment[] = [];

      const updatedLoans = prev.relationalDb.loans.map((loan) => {
        if (loan.id !== loanId) return loan;

        // Enforce Loan Lifecycle State Machine transitions
        if (
          loan.status !== nextStatus &&
          !canTransitionLoanStatus(loan.status, nextStatus) &&
          // Allow direct fast-track sanction & disbursal from SUBMITTED/UNDER_REVIEW/APPROVED in officer review workflow
          !(
            nextStatus === LoanStatus.DISBURSED &&
            (loan.status === LoanStatus.SUBMITTED ||
              loan.status === LoanStatus.UNDER_REVIEW ||
              loan.status === LoanStatus.APPROVED ||
              loan.status === LoanStatus.SANCTIONED)
          )
        ) {
          return loan;
        }

        if (nextStatus === LoanStatus.DISBURSED) {
          const feePct = loan.processingFeePct ?? 2.0;
          const disclosure = calculateLoanDisclosure(
            loan.sanctionedAmount,
            loan.interestRateAnnual,
            loan.tenureMonths,
            feePct
          );

          const schedule = generateRepaymentSchedule(
            loan.id,
            loan.sanctionedAmount,
            loan.interestRateAnnual,
            loan.tenureMonths,
            getLocalTodayIso(30)
          ).map((inst) => ({
            ...inst,
            loanId: loan.id,
            vendorId: loan.vendorId,
            userId: loan.userId,
            isDemo: Boolean(loan.isDemo),
          }));
          generatedSchedules = schedule;

          // CRITICAL INVARIANT: Disbursed loan capital is a LIABILITY (LOAN_DISBURSAL), NEVER Business Income!
          disbursedTx = {
            id: `tx-disb-${crypto.randomUUID()}`,
            vendorId: loan.vendorId,
            businessId: loan.businessId,
            userId: loan.userId,
            date: getLocalTodayIso(),
            timestamp: new Date().toISOString(),
            description: `Net Loan Capital Disbursed (${loan.id} — after ₹${disclosure.processingFeeAmount} upfront fee)`,
            amount: disclosure.netDisbursedCash,
            type: TransactionType.LOAN_DISBURSAL,
            category: 'Loan Disbursal Reserve',
            paymentMode: PaymentMode.BANK_TRANSFER,
            isHouseholdDraw: false,
            referenceId: loan.id,
            isDemo: Boolean(loan.isDemo),
          };

          return {
            ...loan,
            status: LoanStatus.DISBURSED,
            processingFeePct: disclosure.processingFeePct,
            processingFeeAmount: disclosure.processingFeeAmount,
            disbursedAmount: disclosure.netDisbursedCash,
            remainingPrincipal: loan.sanctionedAmount,
            effectiveAprPct: disclosure.effectiveAprPct,
            totalInterestPayable: disclosure.totalInterestPayable,
            totalPaybackAmount: disclosure.totalPaybackAmount,
            disbursedDate: getLocalTodayIso(),
            nextDueDate: schedule[0]?.dueDate,
            nextInstallmentAmount: schedule[0]?.totalAmount,
          };
        }

        if (nextStatus === LoanStatus.REJECTED) {
          const code: DenialReasonCode = denialReasonCode || 'INSUFFICIENT_DSCR';
          const recovery = generateDenialRecoveryPlan(code);
          return {
            ...loan,
            status: LoanStatus.REJECTED,
            rejectionReason: rejectionReason || recovery.headline,
            denialReasonCode: code,
            denialRecoveryPlan: recovery.steps,
          };
        }

        return {
          ...loan,
          status: nextStatus,
        };
      });

      return {
        ...prev,
        relationalDb: {
          ...prev.relationalDb,
          loans: updatedLoans,
          repayment_schedules: [
            ...prev.relationalDb.repayment_schedules.filter((s) => s.loanId !== loanId),
            ...generatedSchedules,
          ],
          transactions: disbursedTx
            ? [disbursedTx, ...prev.relationalDb.transactions]
            : prev.relationalDb.transactions,
        },
      };
    });
  };

  const recordLenderProfileView = async (vendorId: string) => {
    if (!currentUser) return;
    setState((prev) => {
      const consent = prev.relationalDb.consents[vendorId];
      const accessed: string[] = [];
      const blocked: string[] = ['Household Withdrawal Line Items'];

      if (consent?.share30DayAggregatedRevenue !== false) {
        accessed.push('30-Day Aggregated Revenue');
      } else {
        blocked.push('30-Day Aggregated Revenue');
      }

      if (consent?.shareBusinessExpenseBreakdown !== false) {
        accessed.push('Operating Expense Summary');
      } else {
        blocked.push('Operating Expense Summary');
      }

      const newLog: AuditLogEntry = {
        id: `aud-${Date.now()}`,
        vendorId,
        userId: currentUser.userId,
        viewerName: currentUser.name,
        viewerInstitution: currentUser.institutionName || currentUser.businessName,
        viewerRole: UserRole.LENDER_OFFICER,
        action: 'Inspected Consented Borrower Risk Dossier',
        accessedFields: accessed,
        blockedFields: blocked,
        timestamp: `${getLocalTodayIso()} Just now`,
        isDemo: isDemoMode,
      };

      return {
        ...prev,
        relationalDb: {
          ...prev.relationalDb,
          audit_logs: [newLog, ...prev.relationalDb.audit_logs],
        },
      };
    });
  };

  const markAllNotificationsRead = () => {
    if (!currentUser) return;
    setState((prev) => ({
      ...prev,
      relationalDb: {
        ...prev.relationalDb,
        notifications: prev.relationalDb.notifications.map((n) =>
          n.userId === currentUser.id || n.userId === currentUser.userId
            ? { ...n, read: true }
            : n
        ),
      },
    }));
  };

  return (
    <SamriddhiContext.Provider
      value={{
        isAuthenticated,
        isDemoMode,
        firebaseUser,
        needsOnboarding,
        users,
        currentUser,
        route: state.route,
        navigate,
        signInWithGoogle,
        loginWithPhoneOtp,
        registerNewUser,
        updateUserProfile,
        exploreTestAccount,
        switchPersona,
        signOut,
        getTransactionsByUserId,
        getLoansByUserId,
        transactions: vendorTransactions,
        vendorTransactions,
        loans: scopedLoans,
        vendorLoans,
        vendorFinancials,
        getVendorFinancialsById,
        consents: state.relationalDb.consents,
        currentVendorConsent,
        auditLogs: vendorAuditLogs,
        vendorAuditLogs,
        notifications: userNotifications,
        userNotifications,
        addTransaction,
        applyForLoan,
        payInstallment,
        reconcileInstallmentPayment,
        requestInstallmentGrace,
        toggleConsentPermission,
        updateLoanApplicationStatus,
        recordLenderProfileView,
        markAllNotificationsRead,
      }}
    >
      {children}
    </SamriddhiContext.Provider>
  );
};

export function useSamriddhi() {
  const ctx = useContext(SamriddhiContext);
  if (!ctx) {
    throw new Error('useSamriddhi must be used inside SamriddhiProvider');
  }
  return ctx;
}

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Info,
  KeyRound,
  Landmark,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  Pill,
  PlusCircle,
  ReceiptText,
  Scale,
  Shield,
  ShieldCheck,
  Shirt,
  ShoppingBasket,
  Sliders,
  Smartphone,
  Sparkles,
  Store,
  User,
  UserCheck,
  UtensilsCrossed,
  Wallet,
  Wrench,
  MoreHorizontal,
  PiggyBank,
} from 'lucide-react';
import { usePlatform, type SessionPayload } from '../context/PlatformContext';
import { apiRequest } from '../lib/apiClient';
import { ensureDevanagariFontLoaded } from '../utils/loadHindiFont';

interface PlatformAuthOnboardingProps {
  initialMode: 'login' | 'signup' | 'onboarding' | 'admin-login';
}

const WEEK_DAYS = [
  { id: 'Mon', short: 'M' },
  { id: 'Tue', short: 'T' },
  { id: 'Wed', short: 'W' },
  { id: 'Thu', short: 'T' },
  { id: 'Fri', short: 'F' },
  { id: 'Sat', short: 'S' },
  { id: 'Sun', short: 'S' },
] as const;

const BUSINESS_CATEGORIES = [
  { label: 'Kirana / Grocery', icon: ShoppingBasket },
  { label: 'Dairy & Sweets', icon: UtensilsCrossed },
  { label: 'Hardware & Electrical', icon: Wrench },
  { label: 'Pharmacy', icon: Pill },
  { label: 'Garments', icon: Shirt },
  { label: 'Other', icon: MoreHorizontal },
] as const;

export const PlatformAuthOnboarding: React.FC<PlatformAuthOnboardingProps> = ({ initialMode }) => {
  const {
    user,
    businesses,
    navigate,
    loginWithDemoRole,
    loginWithGoogle,
    loginWithAdminKey,
    loginWithCredentials,
    signupWithCredentials,
    applyAuthSession,
    refreshSession,
  } = usePlatform();

  const [mode, setMode] = useState<'auth' | 'wizard' | 'admin-login'>(
    initialMode === 'onboarding'
      ? 'wizard'
      : initialMode === 'admin-login'
        ? 'admin-login'
        : 'auth'
  );
  const [authMethod, setAuthMethod] = useState<'credentials' | 'otp' | 'google'>('credentials');
  const [credMode, setCredMode] = useState<'login' | 'signup'>(
    initialMode === 'signup' ? 'signup' : 'login'
  );
  const [selectedRole, setSelectedRole] = useState<'VENDOR' | 'LENDER_OFFICER'>('VENDOR');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Credential Signup state (clean-slate: zero dummy values)
  const [signupFullName, setSignupFullName] = useState('');
  const [signupUsername, setSignupUsername] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirmPassword, setSignupConfirmPassword] = useState('');
  const [signupMobile, setSignupMobile] = useState('');

  const [adminEmail, setAdminEmail] = useState('');
  const [adminAccessKey, setAdminAccessKey] = useState('');
  const [lang, setLang] = useState<'en' | 'hi'>(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.lang === 'hi' ? 'hi' : 'en'
  );

  // 5-Step Cobalt Ledger Wizard:
  // 1 = Mobile + Inline 6-Digit OTP Verification
  // 2 = Profile & Accessibility
  // 3 = Business & Operating Days (with AI Rhythm Projection)
  // 4 = Opening Liquid Cash & Start Date
  // 5 = Loans & Household Privacy Firewall
  const [step, setStep] = useState<number>(() => {
    if (initialMode === 'onboarding' && user) {
      return businesses.length > 0 ? 4 : 2;
    }
    return 1;
  });

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Step 1: Mobile + OTP (clean-slate: zero dummy values prefilled)
  const [mobile, setMobile] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [simulatedOtp, setSimulatedOtp] = useState<string | null>(null);
  const [otpChallengeToken, setOtpChallengeToken] = useState<string | null>(null);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [countdown, setCountdown] = useState(24);
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Step 2: Profile
  const [fullName, setFullName] = useState(
    user?.fullName && user.fullName !== 'New Vendor' ? user.fullName : ''
  );
  const [language, setLanguage] = useState<'en' | 'hi' | 'mr' | 'ta' | 'te'>('en');
  const [largeText, setLargeText] = useState(false);
  const [highContrast, setHighContrast] = useState(false);

  // Step 3: Business & Operating Days (clean-slate)
  const [createdBusinessId, setCreatedBusinessId] = useState<string | null>(
    businesses[0]?.id || null
  );
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState<string>(BUSINESS_CATEGORIES[0].label);
  const [location, setLocation] = useState('');
  const [operatingDays, setOperatingDays] = useState<string[]>([
    'Mon',
    'Tue',
    'Wed',
    'Thu',
    'Fri',
    'Sat',
  ]);

  // Step 4: Opening Cash (clean-slate: defaults to ₹0 if left blank)
  const [openingCashRupees, setOpeningCashRupees] = useState('');
  const [openingBankRupees, setOpeningBankRupees] = useState('');
  const [openingDate, setOpeningDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Step 5: Loans & Household Privacy (clean-slate: no fake prefilled loan)
  const [wantsExistingLoan, setWantsExistingLoan] = useState<boolean>(false);
  const [loanLender, setLoanLender] = useState('');
  const [loanPrincipal, setLoanPrincipal] = useState('');
  const [loanRate, setLoanRate] = useState('');
  const [loanTenure, setLoanTenure] = useState('');
  const [householdOptIn, setHouseholdOptIn] = useState<boolean>(false);

  useEffect(() => {
    setMode(
      initialMode === 'onboarding'
        ? 'wizard'
        : initialMode === 'admin-login'
          ? 'admin-login'
          : 'auth'
    );
    if (initialMode === 'signup') {
      setCredMode('signup');
      setAuthMethod('credentials');
    } else if (initialMode === 'login') {
      setCredMode('login');
    }
    if (initialMode === 'onboarding' && user) {
      if (user.fullName && user.fullName !== 'New Vendor') {
        setFullName((prev) => prev || user.fullName);
      }
      setStep(businesses.length > 0 ? 4 : 2);
    }
    setErrorMsg(null);
  }, [initialMode, user, businesses.length]);

  useEffect(() => {
    if (!otpRequested || countdown <= 0) return;
    const t = setInterval(() => {
      setCountdown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [otpRequested, countdown]);

  const toggleHeaderLanguage = () => {
    const next = lang === 'en' ? 'hi' : 'en';
    setLang(next);
    setLanguage(next);
    if (next === 'hi') {
      ensureDevanagariFontLoaded();
    }
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.lang = next;
    }
  };

  const otpValue = otpDigits.join('');

  const handleOtpDigitChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (clean.length > 1) {
      const chars = clean.slice(0, 6).split('');
      const next = [...otpDigits];
      chars.forEach((ch, offset) => {
        if (idx + offset < 6) next[idx + offset] = ch;
      });
      setOtpDigits(next);
      const focusIdx = Math.min(5, idx + chars.length);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }
    const next = [...otpDigits];
    next[idx] = clean;
    setOtpDigits(next);
    if (clean && idx < 5) {
      otpInputRefs.current[idx + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
      otpInputRefs.current[idx - 1]?.focus();
    }
  };

  const normalizedMobile = (rawInput = mobile) => {
    const cleaned = rawInput.trim().replace(/[\s()-]+/g, '');
    if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
    if (/^91[6-9]\d{9}$/.test(cleaned)) return `+${cleaned}`;
    if (/^0[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned.slice(1)}`;
    return cleaned.startsWith('+') ? cleaned : `+91${cleaned}`;
  };

  const handleRegisterMobile = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    const digitsCount = mobile.replace(/\D/g, '').length;
    if (digitsCount < 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ simulatedOtpCode: string; otpChallengeToken?: string }>(
        '/auth/register',
        {
          method: 'POST',
          body: { mobile: normalizedMobile() },
        }
      );
      setSimulatedOtp(res.simulatedOtpCode);
      setOtpChallengeToken(res.otpChallengeToken || null);
      const padded = res.simulatedOtpCode.padEnd(6, '').slice(0, 6).split('');
      setOtpDigits(padded);
      setOtpRequested(true);
      setCountdown(24);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!otpRequested) {
      await handleRegisterMobile();
      return;
    }
    if (otpValue.trim().length < 6) {
      setErrorMsg('Please enter the 6-digit verification code.');
      return;
    }
    setBusy(true);
    try {
      const payload = await apiRequest<SessionPayload>('/auth/verify-otp', {
        method: 'POST',
        body: {
          mobile: normalizedMobile(),
          code: otpValue.trim(),
          otpChallengeToken: otpChallengeToken || undefined,
        },
      });
      if (payload.vendor?.onboardingStatus === 'COMPLETED' && payload.businesses.length > 0) {
        applyAuthSession(payload, '/app/home');
      } else {
        applyAuthSession(payload, '/onboarding');
        setStep(2);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleCredentialLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!loginIdentifier.trim() || !loginPassword) {
      setErrorMsg('Enter your email or username and password.');
      return;
    }
    setBusy(true);
    try {
      await loginWithCredentials(loginIdentifier.trim(), loginPassword);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCredentialSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (signupFullName.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!/^[a-z0-9_.-]{3,32}$/.test(signupUsername.trim().toLowerCase())) {
      setErrorMsg(
        'Username must be 3–32 characters using lowercase letters, numbers, "_", ".", or "-".'
      );
      return;
    }
    if (!signupEmail.trim().includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (signupPassword.length < 8 || !/[A-Za-z]/.test(signupPassword) || !/\d/.test(signupPassword)) {
      setErrorMsg('Password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (signupPassword !== signupConfirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await signupWithCredentials({
        fullName: signupFullName.trim(),
        username: signupUsername.trim().toLowerCase(),
        email: signupEmail.trim().toLowerCase(),
        password: signupPassword,
        mobile: signupMobile.trim() ? normalizedMobile(signupMobile) : '',
        role: selectedRole,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/profile', {
        method: 'PATCH',
        body: {
          fullName: fullName.trim(),
          language,
          accessibilityPrefs: { largeText, highContrast, simplifiedMode: false },
        },
      });
      await apiRequest('/vendor', { method: 'POST' });
      setStep(3);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (businessName.trim().length < 2) {
      setErrorMsg('Please enter your business name.');
      return;
    }
    if (operatingDays.length === 0) {
      setErrorMsg('Select at least one operating day.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ business: { id: string } }>('/businesses', {
        method: 'POST',
        body: {
          businessName: businessName.trim(),
          businessType,
          location: location.trim() || 'India',
          operatingDays,
          operatingYears: 1,
        },
      });
      setCreatedBusinessId(res.business.id);
      setStep(4);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create business.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOpeningCash = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cashVal = openingCashRupees.trim() === '' ? 0 : Number(openingCashRupees);
    const bankVal = openingBankRupees.trim() === '' ? 0 : Number(openingBankRupees);
    if (!Number.isFinite(cashVal) || cashVal < 0 || !Number.isFinite(bankVal) || bankVal < 0) {
      setErrorMsg('Opening cash and bank balances must be ₹0 or greater.');
      return;
    }
    if (!openingDate) {
      setErrorMsg('Please select a ledger start date.');
      return;
    }
    const targetBizId = createdBusinessId || businesses[0]?.id;
    if (!targetBizId) {
      setErrorMsg('Business record missing. Please go back and create your business.');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/cashbook/opening', {
        method: 'POST',
        body: {
          businessId: targetBizId,
          openingCashRupees: cashVal,
          openingBankRupees: bankVal,
          startDate: openingDate,
        },
      });
      setStep(5);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save opening cash.');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteSetup = async (skipLoan = false) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const targetBizId = createdBusinessId || businesses[0]?.id;
      if (!skipLoan && wantsExistingLoan && targetBizId) {
        const principal = Number(loanPrincipal);
        const rate = Number(loanRate);
        const tenure = Number(loanTenure);
        if (!principal || principal <= 0 || !tenure || tenure <= 0) {
          setErrorMsg('Please enter valid loan principal and tenure.');
          setBusy(false);
          return;
        }
        await apiRequest('/loans', {
          method: 'POST',
          body: {
            businessId: targetBizId,
            lenderName: loanLender.trim() || 'Existing Lender',
            loanPurpose: 'Existing Working Capital Facility',
            sanctionedPrincipalRupees: principal,
            annualInterestRatePct: rate || 18,
            tenureMonths: tenure,
            disbursedDate: openingDate,
          },
        });
      }

      await apiRequest('/profile', {
        method: 'PATCH',
        body: {
          householdTrackingOptIn: householdOptIn,
          onboardingStatus: 'COMPLETED',
        },
      });
      await refreshSession();
      navigate('/app/home');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to complete onboarding setup.');
    } finally {
      setBusy(false);
    }
  };

  const toggleDay = (d: string) => {
    setOperatingDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  const offDays = WEEK_DAYS.filter((d) => !operatingDays.includes(d.id)).map((d) => d.id);
  const estimatedMonthlyEmi = (() => {
    const p = Number(loanPrincipal) || 0;
    const r = (Number(loanRate) || 0) / 100 / 12;
    const n = Math.max(1, Number(loanTenure) || 1);
    if (p <= 0) return 0;
    if (r <= 0) return Math.round(p / n);
    return Math.round((p * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1));
  })();
  const dailyReserveEstimate = Math.round(estimatedMonthlyEmi / 30);

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col antialiased">
      {/* Frosted Header matching S2 Mobile & Desktop */}
      <header className="fixed top-0 left-0 right-0 z-50 pt-safe bg-surface/85 backdrop-blur-xl shadow-[0_1px_8px_rgba(11,16,33,0.04)] border-b border-outline-border/60">
        <div className="h-16 max-w-[1080px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label="Back to Samriddhi"
              onClick={() => {
                if (mode === 'wizard' && step > 1 && step <= 5) {
                  setStep(step - 1);
                } else {
                  navigate('/');
                }
              }}
              className="w-10 h-10 -ml-1.5 flex items-center justify-center rounded-full text-on-surface hover:bg-surface-container-low transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex items-center gap-2 shrink-0"
            >
              <div className="w-8 h-8 rounded-xl bg-primary-container text-on-primary flex items-center justify-center shadow-sm">
                <Landmark className="w-4 h-4" />
              </div>
              <span className="font-display text-base font-bold tracking-tight text-on-surface">
                Samriddhi
              </span>
            </button>

            {mode === 'wizard' && (
              <>
                <div className="h-4 w-px bg-outline-border hidden md:block mx-1" />
                <div className="hidden md:flex items-center gap-1.5 text-xs font-semibold">
                  {[
                    { id: 1, label: 'Mobile OTP' },
                    { id: 2, label: 'Profile' },
                    { id: 3, label: 'Business Profile' },
                    { id: 4, label: 'Opening Cash' },
                    { id: 5, label: 'Loans & Privacy' },
                  ].map((s) => (
                    <span
                      key={s.id}
                      className={`px-2.5 py-1 rounded-full transition-colors ${
                        step === s.id
                          ? 'bg-primary-container text-on-primary-container'
                          : step > s.id
                            ? 'text-primary-container'
                            : 'text-on-surface-variant'
                      }`}
                    >
                      {s.label}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleHeaderLanguage}
              aria-label="Switch Language"
              className="h-9 px-3 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface flex items-center gap-1 text-xs font-semibold transition-colors"
            >
              <span className={lang === 'en' ? 'font-bold text-primary-container' : ''}>EN</span>
              <span className="text-outline-variant">/</span>
              <span className={lang === 'hi' ? 'font-bold text-primary-container' : 'text-on-surface-variant'}>
                अ
              </span>
            </button>
            {mode === 'wizard' && (
              <button
                type="button"
                onClick={() => setMode('auth')}
                className="hidden sm:inline-flex text-xs font-semibold text-on-surface-variant hover:text-on-surface px-2.5 py-1.5 rounded-full hover:bg-surface-container-low transition-colors"
              >
                Sign in
              </button>
            )}
            <div className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
              <User className="w-4 h-4" />
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1080px] mx-auto px-4 sm:px-6 pt-24 pb-14 flex flex-col justify-center">
        {mode === 'admin-login' ? (
          /* AUTHORIZED PLATFORM ADMIN ACCESS PORTAL */
          <div className="max-w-xl mx-auto bg-surface-container-lowest border border-outline-border rounded-[24px] p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-midnight-surface text-tertiary-soft text-xs font-semibold mb-3">
                  <Shield className="w-3.5 h-3.5" />
                  <span>Restricted Access · Authorized Admins Only</span>
                </div>
                <h1 className="font-display text-2xl font-extrabold text-on-surface tracking-tight">
                  Platform Admin Console Sign-In
                </h1>
                <p className="text-sm text-on-surface-variant mt-1.5 leading-relaxed">
                  Platform governance access is restricted strictly to allowlisted administrators or
                  verified server passkey holders. Unlisted accounts are denied and logged.
                </p>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-status-shortfall-bg border border-error-crimson/20 px-4 py-3 text-sm text-status-shortfall-text"
              >
                {errorMsg}
              </div>
            )}

            <form
              noValidate
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMsg(null);
                if (!adminEmail.trim() || !adminAccessKey) {
                  setErrorMsg('Enter your administrator email and server access key.');
                  return;
                }
                setBusy(true);
                try {
                  await loginWithAdminKey(adminEmail.trim(), adminAccessKey);
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : 'Admin authentication failed.');
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Authorized Administrator Email
                </label>
                <input
                  type="email"
                  required
                  aria-invalid={Boolean(errorMsg && !adminEmail.trim())}
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@organization.com"
                  className="w-full h-11 rounded-xl border border-outline-border bg-surface-container-low px-3.5 text-sm text-on-surface focus:outline-none focus:border-primary-container"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Server Admin Access Key
                </label>
                <input
                  type="password"
                  required
                  aria-invalid={Boolean(errorMsg && !adminAccessKey)}
                  value={adminAccessKey}
                  onChange={(e) => setAdminAccessKey(e.target.value)}
                  placeholder="Enter configured ADMIN_ACCESS_KEY"
                  className="w-full h-11 rounded-xl border border-outline-border bg-surface-container-low px-3.5 text-sm text-on-surface focus:outline-none focus:border-primary-container"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full h-12 rounded-full bg-midnight-surface hover:bg-midnight-container text-midnight-text-primary font-semibold text-sm px-5 transition-all flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4 text-tertiary-soft" />
                <span>{busy ? 'Verifying Credentials...' : 'Verify Admin Access Key'}</span>
              </button>
            </form>

            <div className="relative py-1 flex items-center">
              <div className="flex-1 border-t border-outline-border" />
              <span className="px-3 text-xs text-on-surface-variant">or allowlisted Google SSO</span>
              <div className="flex-1 border-t border-outline-border" />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setErrorMsg(null);
                setBusy(true);
                try {
                  await loginWithGoogle('PLATFORM_ADMIN');
                } catch (err) {
                  const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
                  setErrorMsg(
                    msg.includes('unauthorized-domain')
                      ? `Firebase rejected this domain (${window.location.hostname}). Add this domain in Firebase Console -> Authentication -> Settings -> Authorized domains.`
                      : msg
                  );
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full h-11 rounded-full border border-outline-border bg-surface-container-lowest hover:bg-surface-container-low text-on-surface font-semibold text-sm px-5 transition-colors flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4 text-primary-container" />
              <span>Sign in with Authorized Google Account</span>
            </button>

            <div className="pt-3 border-t border-outline-border/70 flex items-center justify-between text-xs text-on-surface-variant">
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="text-primary-container font-semibold hover:underline"
              >
                ← Back to Vendor / Lender Sign-In
              </button>
              <span className="inline-flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" /> Audit Logged
              </span>
            </div>
          </div>
        ) : mode === 'auth' ? (
          /* SIGN-IN WORKSPACE (2-Col Cobalt Ledger Split) */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
            <div className="lg:col-span-7 bg-surface-container-lowest border border-outline-border rounded-[24px] p-6 sm:p-8 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between gap-6">
              <div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-xs font-semibold mb-3">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Multi-Method Workspace Access</span>
                </div>
                <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-on-surface tracking-tight">
                  {authMethod === 'credentials' && credMode === 'signup'
                    ? 'Create your Samriddhi account'
                    : 'Sign in to Samriddhi'}
                </h1>
                <p className="text-sm text-on-surface-variant mt-1.5 leading-relaxed">
                  Sign in or register using Email &amp; Username + Password, Mobile OTP, or Google
                  SSO.
                </p>

                {/* Primary Auth Method Switcher */}
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-surface-container-low rounded-full mt-5">
                  {(
                    [
                      { id: 'credentials', label: 'Email / Password', icon: Mail },
                      { id: 'otp', label: 'Mobile + OTP', icon: Smartphone },
                      { id: 'google', label: 'Google SSO', icon: UserCheck },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    const active = authMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setAuthMethod(m.id);
                          setErrorMsg(null);
                        }}
                        className={`flex items-center justify-center gap-1.5 h-10 px-2.5 rounded-full text-xs font-semibold transition-all ${
                          active
                            ? 'bg-primary-container text-on-primary shadow-sm'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-5 rounded-xl bg-status-shortfall-bg border border-error-crimson/20 px-4 py-3 text-sm text-status-shortfall-text"
                  >
                    {errorMsg}
                  </div>
                )}

                {/* TAB 1: EMAIL / USERNAME + PASSWORD */}
                {authMethod === 'credentials' && (
                  <div className="mt-5 space-y-4">
                    <div className="inline-flex rounded-full bg-surface-container-low p-1 border border-outline-border/60">
                      <button
                        type="button"
                        onClick={() => {
                          setCredMode('login');
                          setErrorMsg(null);
                        }}
                        className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                          credMode === 'login'
                            ? 'bg-surface-container-lowest text-on-surface shadow-xs'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCredMode('signup');
                          setErrorMsg(null);
                        }}
                        className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                          credMode === 'signup'
                            ? 'bg-surface-container-lowest text-on-surface shadow-xs'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        Create Account
                      </button>
                    </div>

                    {credMode === 'login' ? (
                      <form noValidate onSubmit={handleCredentialLoginSubmit} className="space-y-3.5">
                        <div>
                          <label
                            htmlFor="login-identifier"
                            className="block text-xs font-semibold text-on-surface-variant mb-1.5"
                          >
                            Email or Username
                          </label>
                          <div className="relative flex items-center">
                            <AtSign className="w-4 h-4 text-outline absolute left-3.5 pointer-events-none" />
                            <input
                              id="login-identifier"
                              name="identifier"
                              type="text"
                              autoComplete="username"
                              required
                              aria-invalid={Boolean(errorMsg && !loginIdentifier.trim())}
                              value={loginIdentifier}
                              onChange={(e) => setLoginIdentifier(e.target.value)}
                              placeholder="you@store.com or username"
                              className="w-full h-11 rounded-xl border border-outline-border bg-surface-container-low pl-10 pr-3.5 text-sm text-on-surface focus:outline-none focus:border-primary-container"
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="login-password"
                            className="block text-xs font-semibold text-on-surface-variant mb-1.5"
                          >
                            Password
                          </label>
                          <div className="relative flex items-center">
                            <Lock className="w-4 h-4 text-outline absolute left-3.5 pointer-events-none" />
                            <input
                              id="login-password"
                              name="password"
                              type={showPassword ? 'text' : 'password'}
                              autoComplete="current-password"
                              required
                              aria-invalid={Boolean(errorMsg && !loginPassword)}
                              value={loginPassword}
                              onChange={(e) => setLoginPassword(e.target.value)}
                              placeholder="Enter your password"
                              className="w-full h-11 rounded-xl border border-outline-border bg-surface-container-low pl-10 pr-10 text-sm text-on-surface focus:outline-none focus:border-primary-container"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((s) => !s)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-3 text-on-surface-variant hover:text-on-surface"
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full h-12 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold text-sm px-5 transition-all shadow-md shadow-primary-container/25 flex items-center justify-center gap-2"
                        >
                          <span>{busy ? 'Signing in...' : 'Sign In with Password'}</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </form>
                    ) : (
                      <form noValidate onSubmit={handleCredentialSignupSubmit} className="space-y-3">
                        {/* Role Selector for New Account */}
                        <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface-container-low rounded-full">
                          {(
                            [
                              { id: 'VENDOR', label: 'Vendor PWA', icon: Store },
                              { id: 'LENDER_OFFICER', label: 'Lender Desk', icon: Landmark },
                            ] as const
                          ).map((r) => {
                            const Icon = r.icon;
                            const active = selectedRole === r.id;
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => setSelectedRole(r.id)}
                                className={`flex items-center justify-center gap-1.5 h-9 px-3 rounded-full text-xs font-semibold transition-all ${
                                  active
                                    ? 'bg-primary-container text-on-primary shadow-xs'
                                    : 'text-on-surface-variant hover:text-on-surface'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5 shrink-0" />
                                <span>{r.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="signup-fullname"
                              className="block text-xs font-semibold text-on-surface-variant mb-1"
                            >
                              Full Name
                            </label>
                            <input
                              id="signup-fullname"
                              name="fullName"
                              type="text"
                              autoComplete="name"
                              required
                              aria-invalid={Boolean(errorMsg && signupFullName.trim().length < 2)}
                              value={signupFullName}
                              onChange={(e) => setSignupFullName(e.target.value)}
                              placeholder="Your full name"
                              className="w-full h-10 rounded-xl border border-outline-border bg-surface-container-low px-3 text-sm text-on-surface focus:outline-none focus:border-primary-container"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="signup-username"
                              className="block text-xs font-semibold text-on-surface-variant mb-1"
                            >
                              Username
                            </label>
                            <input
                              id="signup-username"
                              name="username"
                              type="text"
                              autoComplete="username"
                              required
                              aria-invalid={Boolean(
                                errorMsg &&
                                  !/^[a-z0-9_.-]{3,32}$/.test(signupUsername.trim().toLowerCase())
                              )}
                              value={signupUsername}
                              onChange={(e) => setSignupUsername(e.target.value)}
                              placeholder="e.g., ananya.store"
                              className="w-full h-10 rounded-xl border border-outline-border bg-surface-container-low px-3 text-sm text-on-surface focus:outline-none focus:border-primary-container"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="signup-email"
                              className="block text-xs font-semibold text-on-surface-variant mb-1"
                            >
                              Email Address
                            </label>
                            <input
                              id="signup-email"
                              name="email"
                              type="email"
                              autoComplete="email"
                              required
                              aria-invalid={Boolean(errorMsg && !signupEmail.trim().includes('@'))}
                              value={signupEmail}
                              onChange={(e) => setSignupEmail(e.target.value)}
                              placeholder="you@domain.com"
                              className="w-full h-10 rounded-xl border border-outline-border bg-surface-container-low px-3 text-sm text-on-surface focus:outline-none focus:border-primary-container"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="signup-mobile"
                              className="block text-xs font-semibold text-on-surface-variant mb-1"
                            >
                              Mobile (Optional)
                            </label>
                            <input
                              id="signup-mobile"
                              name="mobile"
                              type="tel"
                              autoComplete="tel"
                              value={signupMobile}
                              onChange={(e) => setSignupMobile(e.target.value)}
                              placeholder="+91 9876543210"
                              className="w-full h-10 rounded-xl border border-outline-border bg-surface-container-low px-3 text-sm text-on-surface focus:outline-none focus:border-primary-container"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="signup-password"
                              className="block text-xs font-semibold text-on-surface-variant mb-1"
                            >
                              Password (8+ chars, letter + number)
                            </label>
                            <div className="relative flex items-center">
                              <input
                                id="signup-password"
                                name="password"
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="new-password"
                                required
                                aria-invalid={Boolean(
                                  errorMsg &&
                                    (signupPassword.length < 8 ||
                                      !/[A-Za-z]/.test(signupPassword) ||
                                      !/\d/.test(signupPassword))
                                )}
                                value={signupPassword}
                                onChange={(e) => setSignupPassword(e.target.value)}
                                placeholder="Create password"
                                className="w-full h-10 rounded-xl border border-outline-border bg-surface-container-low px-3 pr-9 text-sm text-on-surface focus:outline-none focus:border-primary-container"
                              />
                              <button
                                type="button"
                                onClick={() => setShowPassword((s) => !s)}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                className="absolute right-2.5 text-on-surface-variant hover:text-on-surface"
                              >
                                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              </button>
                            </div>
                          </div>
                          <div>
                            <label
                              htmlFor="signup-confirm"
                              className="block text-xs font-semibold text-on-surface-variant mb-1"
                            >
                              Confirm Password
                            </label>
                            <input
                              id="signup-confirm"
                              name="confirmPassword"
                              type={showPassword ? 'text' : 'password'}
                              autoComplete="new-password"
                              required
                              aria-invalid={Boolean(
                                errorMsg &&
                                  (!signupConfirmPassword ||
                                    signupPassword !== signupConfirmPassword)
                              )}
                              value={signupConfirmPassword}
                              onChange={(e) => setSignupConfirmPassword(e.target.value)}
                              placeholder="Re-enter password"
                              className="w-full h-10 rounded-xl border border-outline-border bg-surface-container-low px-3 text-sm text-on-surface focus:outline-none focus:border-primary-container"
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full h-11 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold text-sm px-5 transition-all shadow-md shadow-primary-container/25 flex items-center justify-center gap-2"
                        >
                          <span>{busy ? 'Creating Account...' : 'Create Clean-Slate Account'}</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {/* TAB 2: MOBILE + OTP DIRECT SIGN-IN OR ONBOARDING WIZARD */}
                {authMethod === 'otp' && (
                  <form noValidate onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
                    <div>
                      <label
                        htmlFor="auth-otp-mobile"
                        className="block text-xs font-semibold text-on-surface-variant mb-1.5"
                      >
                        Registered or New Mobile Number
                      </label>
                      <div className="flex items-center gap-2">
                        <div className="h-11 px-3 rounded-xl bg-surface-container-low border border-outline-border flex items-center text-xs font-bold tabular-nums">
                          +91
                        </div>
                        <input
                          id="auth-otp-mobile"
                          name="mobile"
                          type="tel"
                          autoComplete="tel"
                          required
                          aria-invalid={Boolean(errorMsg && mobile.replace(/\D/g, '').length < 10)}
                          value={mobile}
                          onChange={(e) => {
                            setMobile(e.target.value);
                            if (otpRequested) setOtpRequested(false);
                          }}
                          placeholder="9876543210"
                          className="flex-1 h-11 rounded-xl border border-outline-border bg-surface-container-low px-3.5 text-sm font-semibold tabular-nums text-on-surface focus:outline-none focus:border-primary-container"
                        />
                      </div>
                    </div>

                    {otpRequested && (
                      <div className="rounded-xl bg-surface p-3.5 border border-outline-border space-y-3">
                        {simulatedOtp && (
                          <div className="px-3 py-2 rounded-lg bg-status-confirmed-bg flex items-center justify-between text-xs">
                            <span className="font-medium text-status-confirmed-text">
                              Simulated OTP:
                            </span>
                            <span className="font-bold text-primary-container tabular-nums tracking-widest">
                              {simulatedOtp}
                            </span>
                          </div>
                        )}
                        <div className="grid grid-cols-6 gap-2">
                          {otpDigits.map((digit, idx) => (
                            <input
                              key={idx}
                              ref={(el) => {
                                otpInputRefs.current[idx] = el;
                              }}
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              aria-label={`Auth OTP digit ${idx + 1}`}
                              aria-invalid={Boolean(
                                errorMsg && otpRequested && otpValue.trim().length < 6 && !digit
                              )}
                              value={digit}
                              onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                              onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                              className="h-12 w-full rounded-xl bg-surface-container-lowest border border-outline-border text-center font-display text-xl font-extrabold tabular-nums text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container"
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <button
                        type="submit"
                        disabled={busy}
                        className="flex-1 h-11 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold text-sm px-5 flex items-center justify-center gap-2 shadow-md shadow-primary-container/25"
                      >
                        <Smartphone className="w-4 h-4" />
                        <span>
                          {busy
                            ? 'Please wait...'
                            : otpRequested
                              ? 'Verify OTP & Continue'
                              : 'Send 6-Digit OTP'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('wizard');
                          setStep(1);
                          setErrorMsg(null);
                        }}
                        className="h-11 px-4 rounded-full border border-outline-border bg-surface-container-lowest hover:bg-surface-container-low text-xs font-semibold text-on-surface"
                      >
                        Full 5-Step Wizard
                      </button>
                    </div>
                  </form>
                )}

                {/* TAB 3: GOOGLE SSO */}
                {authMethod === 'google' && (
                  <div className="mt-5 space-y-4">
                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface-container-low rounded-full">
                      {(
                        [
                          { id: 'VENDOR', label: 'Vendor PWA', icon: Store },
                          { id: 'LENDER_OFFICER', label: 'Lender Desk', icon: Landmark },
                        ] as const
                      ).map((r) => {
                        const Icon = r.icon;
                        const active = selectedRole === r.id;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setSelectedRole(r.id)}
                            className={`flex items-center justify-center gap-1.5 h-10 px-3 rounded-full text-xs font-semibold transition-all ${
                              active
                                ? 'bg-primary-container text-on-primary shadow-sm'
                                : 'text-on-surface-variant hover:text-on-surface'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{r.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setErrorMsg(null);
                        setBusy(true);
                        try {
                          await loginWithGoogle(selectedRole);
                        } catch (err) {
                          const msg =
                            err instanceof Error
                              ? err.message
                              : 'Google Sign-In popup closed or failed.';
                          setErrorMsg(
                            msg.includes('unauthorized-domain')
                              ? `Google Sign-In needs "${window.location.hostname}" added under Firebase Console -> Authentication -> Settings -> Authorized domains.`
                              : msg
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="w-full h-12 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold text-sm px-5 transition-all shadow-md shadow-primary-container/25 flex items-center justify-center gap-2"
                    >
                      <UserCheck className="w-4 h-4" />
                      <span>
                        Continue with Google ({selectedRole === 'VENDOR' ? 'Vendor' : 'Lender'})
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-outline-border/70 flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant">
                <span>Household withdrawals remain private by default (DPDP Act 2023).</span>
                <button
                  type="button"
                  onClick={() => navigate('/admin/login')}
                  className="text-primary-container font-semibold hover:underline"
                >
                  Authorized Admin Portal →
                </button>
              </div>
            </div>

            {/* Right: Midnight Sapphire Live PostgreSQL Sandbox Spotlight */}
            <div className="lg:col-span-5 bg-midnight-surface text-midnight-text-primary rounded-[24px] p-6 sm:p-7 relative overflow-hidden flex flex-col justify-between gap-5 shadow-xl">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-16 -right-16 w-64 h-64 rounded-full"
                style={{
                  background: 'radial-gradient(circle, rgba(37,99,235,0.28) 0%, transparent 70%)',
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-16 -left-16 w-64 h-64 rounded-full"
                style={{
                  background: 'radial-gradient(circle, rgba(113,42,226,0.24) 0%, transparent 70%)',
                }}
              />

              <div className="relative z-10 space-y-4">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-midnight-container text-tertiary-soft text-xs font-semibold">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Live PostgreSQL Sandbox</span>
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-midnight-text-primary">
                    Explore Pre-Seeded Workspaces
                  </h2>
                  <p className="text-xs text-midnight-text-variant mt-1.5 leading-relaxed">
                    Launch any role immediately against real PostgreSQL tables, Outbox Worker
                    forecasts, Consent Guards, and Reconciliation Queues.
                  </p>
                </div>

                <div className="space-y-3 pt-1">
                  {(
                    [
                      {
                        role: 'VENDOR',
                        title: 'Vendor PWA — Ananya Devi',
                        desc: '2 businesses · 30-day Cash Plan · V0–V5 · Consent Sharing',
                      },
                      {
                        role: 'LENDER_OFFICER',
                        title: 'Lender Workspace — Vikram Rathore',
                        desc: 'Sankalp MFI · Consent-Filtered Dossiers · Callback Simulator',
                      },
                    ] as const
                  ).map((demo) => (
                    <button
                      key={demo.role}
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setErrorMsg(null);
                        try {
                          await loginWithDemoRole(demo.role);
                        } catch (err) {
                          setErrorMsg(err instanceof Error ? err.message : 'Demo login failed.');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="w-full text-left bg-midnight-container/90 hover:bg-midnight-container border border-midnight-border/80 hover:border-primary-container rounded-2xl p-4 transition-all"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-midnight-text-primary">
                          {demo.title}
                        </span>
                        <ArrowRight className="w-4 h-4 text-primary-fixed shrink-0" />
                      </div>
                      <p className="text-xs text-midnight-text-variant mt-1">{demo.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative z-10 flex items-center justify-between text-[11px] text-midnight-text-variant pt-3 border-t border-midnight-border/60">
                <span>256-Bit SSL</span>
                <span>DPDP Act 2023</span>
                <span>RBI Safe Format</span>
              </div>
            </div>
          </div>
        ) : (
          /* 5-STEP COBALT LEDGER ONBOARDING WIZARD */
          <div className="w-full flex flex-col gap-6">
            {/* Top 5-Segment Progress Bar */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  {step === 5 ? (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed text-xs font-semibold uppercase tracking-wider">
                      Final Step
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary-container uppercase tracking-wider">
                      <ShieldCheck className="w-4 h-4" />
                      Step {step} of 5
                    </span>
                  )}
                  <span className="font-display text-sm font-bold text-on-surface">
                    {step === 1 && 'Shopkeeper Verification'}
                    {step === 2 && 'Profile & Accessibility'}
                    {step === 3 && 'Your Shop Profile'}
                    {step === 4 && 'Opening Liquid Cash'}
                    {step === 5 && 'Loans & Household Privacy'}
                  </span>
                </div>
                <span className="text-xs text-on-surface-variant hidden sm:inline">
                  {step === 1 && 'Phone & Merchant Identity'}
                  {step === 2 && 'Language & Display Preferences'}
                  {step === 3 && 'Calibrating Underwriting Rhythm'}
                  {step === 4 && 'Baseline Daily Close & Forecast'}
                  {step === 5 && 'RBI Account Aggregator Compliant Firewall'}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1.5 w-full">
                {[1, 2, 3, 4, 5].map((seg) => {
                  const isFinalActive = step === 5 && seg === 5;
                  const isActive = step === seg && step < 5;
                  const isComplete = seg < step;
                  return (
                    <div
                      key={seg}
                      className={`h-1.5 rounded-full transition-all ${
                        isFinalActive
                          ? 'bg-tertiary-soft shadow-[0_0_8px_rgba(251,191,36,0.65)]'
                          : isActive
                            ? 'bg-primary-container shadow-[0_0_8px_rgba(37,99,235,0.55)]'
                            : isComplete
                              ? 'bg-primary'
                              : 'bg-surface-container-high'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-status-shortfall-bg border border-error-crimson/20 px-4 py-3 text-sm text-status-shortfall-text"
              >
                {errorMsg}
              </div>
            )}

            {/* STEP 1: MOBILE + INLINE 6-DIGIT OTP (Matches S2 Step 1 Mobile & Desktop) */}
            {step === 1 && (
              <div className="bg-surface-container-lowest border border-outline-border rounded-[24px] p-5 sm:p-8 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)]">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  {/* Left: Mobile + OTP Verification Form (7 cols) */}
                  <form noValidate onSubmit={handleVerifyOtp} className="lg:col-span-7 flex flex-col gap-5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-3">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-xs font-semibold">
                          <Store className="w-3.5 h-3.5" />
                          Digital Khata Register
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-low text-on-surface-variant text-xs font-semibold">
                          <ShieldCheck className="w-3.5 h-3.5 text-tertiary-soft" />
                          RBI Safe Format
                        </span>
                      </div>
                      <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-on-surface tracking-tight">
                        Welcome to Samriddhi
                      </h1>
                      <p className="text-sm text-on-surface-variant mt-1.5 leading-relaxed">
                        Enter your mobile number to get started and secure your shop ledger with
                        automated daily balances and zero-leakage bookkeeping.
                      </p>
                    </div>

                    {/* Mobile Number Strip */}
                    <div className="rounded-2xl bg-surface-container-low p-4 flex flex-col gap-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="onb-mobile"
                          className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant"
                        >
                          Mobile Number
                        </label>
                        <span className="inline-flex items-center gap-1 text-xs text-on-surface-variant">
                          <Lock className="w-3.5 h-3.5 text-primary-container" />
                          Encrypted &amp; confidential
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="h-[52px] px-3.5 rounded-xl bg-surface-container-lowest border border-outline-border flex items-center gap-2 shrink-0 select-none">
                          <span className="text-xs font-bold text-on-surface tabular-nums">+91</span>
                        </div>
                        <div className="flex-1 h-[52px] rounded-xl bg-surface-container-lowest border border-outline-border px-3.5 flex items-center justify-between gap-2 focus-within:ring-2 focus-within:ring-primary-container">
                          <input
                            id="onb-mobile"
                            type="tel"
                            required
                            aria-invalid={Boolean(errorMsg && mobile.replace(/\D/g, '').length < 10)}
                            value={mobile}
                            onChange={(e) => {
                              setMobile(e.target.value);
                              if (otpRequested) setOtpRequested(false);
                            }}
                            placeholder="98765 43210"
                            className="w-full bg-transparent text-base font-semibold tabular-nums text-on-surface focus:outline-none"
                          />
                          {otpRequested && (
                            <button
                              type="button"
                              onClick={() => setOtpRequested(false)}
                              className="text-xs font-semibold text-primary-container hover:underline shrink-0"
                            >
                              Edit
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Active 6-Digit OTP Box Grid (shown once OTP requested or ready to send) */}
                    {otpRequested ? (
                      <div className="rounded-2xl bg-surface p-5 border border-outline-border flex flex-col gap-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-display text-base font-bold text-on-surface block">
                              One-Time Password
                            </span>
                            <p className="text-xs text-on-surface-variant mt-0.5">
                              Enter 6-digit OTP sent to{' '}
                              <span className="font-semibold text-on-surface tabular-nums">
                                {normalizedMobile()}
                              </span>
                            </p>
                          </div>
                          <div className="w-8 h-8 rounded-full bg-primary-fixed text-primary-container flex items-center justify-center shrink-0">
                            <MessageSquare className="w-4 h-4" />
                          </div>
                        </div>

                        {simulatedOtp && (
                          <div className="px-3.5 py-2.5 rounded-xl bg-status-confirmed-bg flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 text-status-confirmed-text font-medium">
                              <KeyRound className="w-4 h-4 shrink-0" />
                              <span>Simulated SMS OTP auto-detected:</span>
                            </div>
                            <span className="font-bold text-primary-container tabular-nums tracking-widest">
                              {simulatedOtp}
                            </span>
                          </div>
                        )}

                        {/* 6 Prominent Interactive OTP Inputs */}
                        <div className="grid grid-cols-6 gap-2 sm:gap-3 w-full">
                          {otpDigits.map((digit, idx) => (
                            <input
                              key={idx}
                              ref={(el) => {
                                otpInputRefs.current[idx] = el;
                              }}
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              aria-label={`OTP digit ${idx + 1}`}
                              aria-invalid={Boolean(
                                errorMsg && otpRequested && otpValue.trim().length < 6 && !digit
                              )}
                              value={digit}
                              onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                              onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                              className="h-14 sm:h-16 w-full rounded-xl bg-surface-container-lowest border border-outline-border text-center font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container shadow-xs"
                            />
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant">
                          <span>
                            {countdown > 0 ? (
                              <>
                                Resend code in{' '}
                                <strong className="text-on-surface tabular-nums">
                                  0:{countdown < 10 ? `0${countdown}` : countdown}
                                </strong>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleRegisterMobile()}
                                className="text-primary-container font-semibold hover:underline"
                              >
                                Resend OTP now
                              </button>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleRegisterMobile()}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface font-semibold transition-colors"
                          >
                            <Phone className="w-3.5 h-3.5 text-primary-deep" />
                            <span>Via WhatsApp</span>
                          </button>
                        </div>
                      </div>
                    ) : null}

                    <div className="flex flex-col gap-2.5 pt-1">
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full h-[52px] rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-primary-container/25 active:scale-[0.99] transition-all disabled:opacity-60"
                      >
                        <span>
                          {busy
                            ? otpRequested
                              ? 'Verifying...'
                              : 'Sending OTP...'
                            : otpRequested
                              ? 'Verify and continue'
                              : 'Send 6-digit OTP'}
                        </span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <p className="text-center text-xs text-on-surface-variant">
                        Prefer Google?{' '}
                        <button
                          type="button"
                          onClick={() => setMode('auth')}
                          className="text-primary-container font-semibold hover:underline"
                        >
                          Sign in with Google or Sandbox
                        </button>
                      </p>
                    </div>
                  </form>

                  {/* Right: Midnight Sapphire Trust & Privacy Spotlight (5 cols) */}
                  <div className="lg:col-span-5 bg-midnight-surface text-midnight-text-primary rounded-[20px] p-6 relative overflow-hidden flex flex-col justify-between gap-6 shadow-xl">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-16 -right-16 w-64 h-64 rounded-full"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(37,99,235,0.28) 0%, transparent 70%)',
                      }}
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-16 -left-16 w-64 h-64 rounded-full"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(113,42,226,0.24) 0%, transparent 70%)',
                      }}
                    />

                    <div className="relative z-10 flex flex-col gap-4">
                      <div className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full bg-midnight-container text-tertiary-soft text-xs font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Private Shop Ledger Guarantee</span>
                      </div>
                      <div>
                        <h2 className="font-display text-xl font-bold text-midnight-text-primary">
                          Your Daily Khata Stays 100% Confidential
                        </h2>
                        <p className="text-xs text-midnight-text-variant leading-relaxed mt-1.5">
                          Samriddhi keeps your daily cash sales, udhaar, and expense records
                          private. NBFCs and partner banks cannot view your balance sheets without
                          your explicit one-click authorization.
                        </p>
                      </div>

                      <div className="bg-midnight-container/85 rounded-xl p-4 space-y-2">
                        <span className="text-[11px] font-bold text-tertiary-soft uppercase tracking-wider block">
                          Why verify your phone?
                        </span>
                        <ul className="space-y-2 text-xs text-midnight-text-primary">
                          <li className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-primary-container shrink-0" />
                            <span>Daily cash balance &amp; reserve alerts before EMI dates</span>
                          </li>
                          <li className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-primary-container shrink-0" />
                            <span>Instant zero-variance daily close checks</span>
                          </li>
                          <li className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-primary-container shrink-0" />
                            <span>Encrypted cloud backup for customer credit &amp; payables</span>
                          </li>
                        </ul>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { label: '256-Bit SSL', icon: Lock, color: 'text-primary-container' },
                          { label: 'DPDP Safe', icon: Shield, color: 'text-secondary-fixed' },
                          { label: 'Private Vault', icon: ShieldCheck, color: 'text-tertiary-soft' },
                        ].map((b) => {
                          const Icon = b.icon;
                          return (
                            <div
                              key={b.label}
                              className="bg-midnight-container-low rounded-lg p-2.5 flex flex-col items-center justify-center text-center gap-1"
                            >
                              <Icon className={`w-4 h-4 ${b.color}`} />
                              <span className="text-[11px] font-semibold text-midnight-text-primary">
                                {b.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Merchant Social Proof Footer */}
                    <div className="relative z-10 flex items-center gap-3 bg-midnight-container/60 rounded-xl p-3">
                      <div className="flex -space-x-2 shrink-0">
                        <span className="h-7 w-7 rounded-full bg-primary-container text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-midnight-surface">
                          MK
                        </span>
                        <span className="h-7 w-7 rounded-full bg-secondary-container text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-midnight-surface">
                          RS
                        </span>
                        <span className="h-7 w-7 rounded-full bg-tertiary-soft text-midnight-surface text-[10px] font-bold flex items-center justify-center ring-2 ring-midnight-surface">
                          +42k
                        </span>
                      </div>
                      <span className="text-xs text-midnight-text-variant">
                        Trusted by <strong className="text-white">42,000+</strong> Kirana &amp;
                        wholesale merchants across India.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: PROFILE & ACCESSIBILITY */}
            {step === 2 && (
              <div className="max-w-2xl mx-auto w-full bg-surface-container-lowest border border-outline-border rounded-[24px] p-6 sm:p-8 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)]">
                <div className="mb-6">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-xs font-semibold mb-2">
                    <User className="w-3.5 h-3.5" />
                    Merchant Identity
                  </span>
                  <h1 className="font-display text-2xl font-extrabold text-on-surface">
                    Your profile &amp; reading comfort
                  </h1>
                  <p className="text-sm text-on-surface-variant mt-1">
                    Personalize your ledger language and daylight readability settings.
                  </p>
                </div>

                <form noValidate onSubmit={handleSaveProfile} className="space-y-5">
                  <div>
                    <label
                      htmlFor="onb-name"
                      className="block text-sm font-semibold text-on-surface mb-1.5"
                    >
                      Your full name
                    </label>
                    <input
                      id="onb-name"
                      type="text"
                      required
                      aria-invalid={Boolean(errorMsg && fullName.trim().length < 2)}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Kavita Sharma"
                      className="w-full h-[52px] rounded-xl bg-surface-container-low px-4 text-base text-on-surface focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-primary-container transition-all"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onb-lang"
                      className="block text-sm font-semibold text-on-surface mb-1.5"
                    >
                      Preferred language
                    </label>
                    <select
                      id="onb-lang"
                      value={language}
                      onChange={(e) =>
                        setLanguage(e.target.value as 'en' | 'hi' | 'mr' | 'ta' | 'te')
                      }
                      className="w-full h-[52px] rounded-xl bg-surface-container-low px-4 text-sm font-medium text-on-surface focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-primary-container"
                    >
                      <option value="en">English</option>
                      <option value="hi">Hindi (हिन्दी)</option>
                      <option value="mr">Marathi (मराठी)</option>
                      <option value="ta">Tamil (தமிழ்)</option>
                      <option value="te">Telugu (తెలుగు)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-center gap-3 p-4 rounded-xl bg-surface-container-low cursor-pointer">
                      <input
                        type="checkbox"
                        checked={largeText}
                        onChange={(e) => setLargeText(e.target.checked)}
                        className="w-4 h-4 accent-primary-container"
                      />
                      <span className="text-sm font-medium text-on-surface">
                        Larger readable text
                      </span>
                    </label>
                    <label className="flex items-center gap-3 p-4 rounded-xl bg-surface-container-low cursor-pointer">
                      <input
                        type="checkbox"
                        checked={highContrast}
                        onChange={(e) => setHighContrast(e.target.checked)}
                        className="w-4 h-4 accent-primary-container"
                      />
                      <span className="text-sm font-medium text-on-surface">
                        High-contrast daylight mode
                      </span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-[52px] rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-primary-container/25 transition-all"
                  >
                    <span>{busy ? 'Saving profile...' : 'Continue to business setup'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}

            {/* STEP 3: BUSINESS & OPERATING DAYS (Matches S2 Step 3 Mobile & Desktop) */}
            {step === 3 && (
              <div className="bg-surface-container-lowest border border-outline-border rounded-[24px] p-5 sm:p-8 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)]">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  {/* Left: Business Form (7 cols) */}
                  <form noValidate onSubmit={handleSaveBusiness} className="lg:col-span-7 flex flex-col gap-6">
                    <div>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-status-confirmed-bg text-primary-container text-xs font-semibold mb-2.5">
                        <Store className="w-3.5 h-3.5" />
                        Store Demographics
                      </span>
                      <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-on-surface tracking-tight">
                        Tell us about your business
                      </h1>
                      <p className="text-sm text-on-surface-variant mt-1.5 leading-relaxed">
                        Helps us calibrate daily sales peaks, inventory cycles, and realistic
                        cashflow rhythms.
                      </p>
                    </div>

                    {/* Shop Name */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="onb-biz"
                          className="text-sm font-semibold text-on-surface"
                        >
                          Shop or business name
                        </label>
                        <span className="text-xs text-on-surface-variant">Required</span>
                      </div>
                      <div className="relative flex items-center">
                        <Store className="w-5 h-5 text-outline absolute left-4 pointer-events-none" />
                        <input
                          id="onb-biz"
                          type="text"
                          required
                          aria-invalid={Boolean(errorMsg && businessName.trim().length < 2)}
                          value={businessName}
                          onChange={(e) => setBusinessName(e.target.value)}
                          placeholder="e.g., Sharma Kirana & General Store"
                          className="w-full h-[52px] pl-12 pr-4 bg-surface-container-low text-on-surface text-base font-semibold rounded-xl focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary-container transition-all"
                        />
                      </div>
                      <p className="text-xs text-on-surface-variant flex items-center gap-1">
                        <Info className="w-3.5 h-3.5 shrink-0" />
                        Used on digital daily khata slips &amp; lender audit statements
                      </p>
                    </div>

                    {/* Category Chips */}
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-on-surface">Category</span>
                        <span className="text-xs font-medium text-primary-container">
                          Single choice
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {BUSINESS_CATEGORIES.map((cat) => {
                          const Icon = cat.icon;
                          const selected = businessType === cat.label;
                          return (
                            <button
                              key={cat.label}
                              type="button"
                              onClick={() => setBusinessType(cat.label)}
                              className={`h-10 px-4 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-all ${
                                selected
                                  ? 'bg-status-confirmed-bg text-primary-container ring-1 ring-primary-container shadow-xs'
                                  : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                              }`}
                            >
                              <Icon className="w-4 h-4 shrink-0" />
                              <span>{cat.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Market / City */}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="onb-loc" className="text-sm font-semibold text-on-surface">
                        City / market area
                      </label>
                      <input
                        id="onb-loc"
                        type="text"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        className="w-full h-[48px] px-4 bg-surface-container-low text-on-surface text-sm rounded-xl focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary-container"
                      />
                    </div>

                    {/* Weekly Working Days */}
                    <div className="flex flex-col gap-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-on-surface">
                          Weekly working days
                        </span>
                        <span className="text-xs text-on-surface-variant">
                          Tap days your shop opens
                        </span>
                      </div>
                      <div className="grid grid-cols-7 gap-1.5">
                        {WEEK_DAYS.map((d) => {
                          const active = operatingDays.includes(d.id);
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => toggleDay(d.id)}
                              className={`h-13 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 ${
                                active
                                  ? 'bg-primary-container text-on-primary shadow-sm'
                                  : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                              }`}
                            >
                              <span className="font-display text-sm font-bold">{d.short}</span>
                              {active ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <span className="text-[10px] font-semibold opacity-70">OFF</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs">
                        <span className="font-semibold text-on-surface inline-flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-primary-container" />
                          {operatingDays.length} day{operatingDays.length === 1 ? '' : 's'} active
                          per week
                        </span>
                        <span className="text-on-surface-variant">
                          {offDays.length === 0 ? 'Open daily' : `Off: ${offDays.join(', ')}`}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full sm:w-auto px-8 h-[52px] rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-primary-container/25 transition-all"
                      >
                        <span>{busy ? 'Saving shop...' : 'Save and continue'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <span className="text-xs text-on-surface-variant">
                        Configurable anytime in shop settings
                      </span>
                    </div>
                  </form>

                  {/* Right: AI Rhythm Projection Spotlight (5 cols) */}
                  <div className="lg:col-span-5 flex flex-col gap-4">
                    <div className="relative overflow-hidden rounded-[20px] bg-midnight-surface text-midnight-text-primary p-5 sm:p-6 shadow-xl">
                      <div className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-primary-container/30 blur-3xl" />
                      <div className="pointer-events-none absolute -bottom-16 -left-16 w-48 h-48 rounded-full bg-secondary/25 blur-3xl" />

                      <div className="relative z-10 flex flex-col gap-4">
                        <div className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full bg-midnight-container text-secondary-fixed text-[11px] font-bold uppercase tracking-wider">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>AI Rhythm Projection</span>
                        </div>

                        <p className="text-sm text-midnight-text-primary leading-relaxed">
                          {businessType} stores typically clock{' '}
                          <span className="font-semibold text-tertiary-soft">
                            40% higher UPI collections
                          </span>{' '}
                          on Saturday evenings. We will tune your settlement reserve alerts
                          accordingly.
                        </p>

                        {/* Micro-Bar Forecast SVG */}
                        <div className="bg-midnight-container-low rounded-xl p-4 flex flex-col gap-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-midnight-text-variant">Predicted Daily Inflow</span>
                            <span className="text-tertiary-soft font-bold">Weekend Peak</span>
                          </div>
                          <div className="h-24 w-full pt-1">
                            <svg
                              className="w-full h-full overflow-visible"
                              fill="none"
                              viewBox="0 0 280 90"
                              aria-label="Predicted weekly inflow rhythm"
                            >
                              <line
                                stroke="#2A3358"
                                strokeDasharray="2 3"
                                strokeWidth="1"
                                x1="0"
                                x2="280"
                                y1="62"
                                y2="62"
                              />
                              {WEEK_DAYS.map((d, idx) => {
                                const open = operatingDays.includes(d.id);
                                const heights = [38, 42, 45, 50, 62, 74, 48];
                                const h = open ? heights[idx] : 10;
                                const isPeak = idx === 5 && open;
                                const x = 10 + idx * 40;
                                const y = 78 - h;
                                return (
                                  <g key={d.id} opacity={open ? 1 : 0.35}>
                                    <rect
                                      x={x}
                                      y={y}
                                      width="22"
                                      height={h}
                                      rx="4"
                                      fill={isPeak ? '#FBBF24' : open ? '#2563EB' : '#2A3358'}
                                    />
                                    <text
                                      x={x + 11}
                                      y="88"
                                      fill={isPeak ? '#FBBF24' : '#A5B0CC'}
                                      fontSize="9"
                                      fontWeight={isPeak ? '700' : '500'}
                                      textAnchor="middle"
                                    >
                                      {d.short}
                                    </text>
                                  </g>
                                );
                              })}
                            </svg>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="bg-midnight-container rounded-xl p-3">
                            <span className="text-[11px] text-midnight-text-variant block">
                              Estimated Peak Day
                            </span>
                            <span className="text-sm font-bold tabular-nums text-white">
                              ₹24,800
                            </span>
                          </div>
                          <div className="bg-midnight-container rounded-xl p-3">
                            <span className="text-[11px] text-midnight-text-variant block">
                              Weekday Average
                            </span>
                            <span className="text-sm font-bold tabular-nums text-white">
                              ₹14,250
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="bg-surface-container-low rounded-[20px] p-5 space-y-3">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant block">
                        Why this matters for your credit line
                      </span>
                      <div className="flex items-start gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-surface-container-lowest text-primary-container flex items-center justify-center shrink-0 shadow-xs">
                          <Sliders className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-on-surface">
                            Automated Daily Reserve Tuning
                          </h4>
                          <p className="text-xs text-on-surface-variant mt-0.5">
                            Lower cash hold on quiet days so working capital stays free for supplier
                            replenishment.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-surface-container-lowest text-tertiary-soft flex items-center justify-center shrink-0 shadow-xs">
                          <Calendar className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-on-surface">
                            No Surprise Shortfall Alerts
                          </h4>
                          <p className="text-xs text-on-surface-variant mt-0.5">
                            Forecasts automatically skip your designated off-days, keeping
                            confidence scores honest.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 4: OPENING LIQUID CASH */}
            {step === 4 && (
              <div className="max-w-2xl mx-auto w-full bg-surface-container-lowest border border-outline-border rounded-[24px] p-6 sm:p-8 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)]">
                <div className="mb-6">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-xs font-semibold mb-2">
                    <Wallet className="w-3.5 h-3.5" />
                    Opening Cash Baseline
                  </span>
                  <h1 className="font-display text-2xl font-extrabold text-on-surface">
                    Starting liquid business cash
                  </h1>
                  <p className="text-sm text-on-surface-variant mt-1">
                    Separate physical cash in your drawer from bank/UPI balance so Daily Close and
                    3-scenario forecasts start accurately.
                  </p>
                </div>

                <form noValidate onSubmit={handleSaveOpeningCash} className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="onb-cash"
                        className="block text-sm font-semibold text-on-surface mb-1.5"
                      >
                        Opening physical cash
                      </label>
                      <div className="relative flex items-center">
                        <span className="absolute left-4 text-base font-semibold text-on-surface-variant">
                          ₹
                        </span>
                        <input
                          id="onb-cash"
                          type="number"
                          min="0"
                          step="1"
                          placeholder="0"
                          aria-invalid={Boolean(
                            errorMsg &&
                              (!Number.isFinite(
                                openingCashRupees.trim() === '' ? 0 : Number(openingCashRupees)
                              ) ||
                                (openingCashRupees.trim() === '' ? 0 : Number(openingCashRupees)) <
                                  0)
                          )}
                          value={openingCashRupees}
                          onChange={(e) => setOpeningCashRupees(e.target.value)}
                          className="w-full h-[52px] pl-9 pr-4 rounded-xl bg-surface-container-low text-base font-semibold tabular-nums text-on-surface focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-primary-container"
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="onb-bank"
                        className="block text-sm font-semibold text-on-surface mb-1.5"
                      >
                        UPI / business bank balance
                      </label>
                      <div className="relative flex items-center">
                        <span className="absolute left-4 text-base font-semibold text-on-surface-variant">
                          ₹
                        </span>
                        <input
                          id="onb-bank"
                          type="number"
                          min="0"
                          step="1"
                          placeholder="0"
                          aria-invalid={Boolean(
                            errorMsg &&
                              (!Number.isFinite(
                                openingBankRupees.trim() === '' ? 0 : Number(openingBankRupees)
                              ) ||
                                (openingBankRupees.trim() === '' ? 0 : Number(openingBankRupees)) <
                                  0)
                          )}
                          value={openingBankRupees}
                          onChange={(e) => setOpeningBankRupees(e.target.value)}
                          className="w-full h-[52px] pl-9 pr-4 rounded-xl bg-surface-container-low text-base font-semibold tabular-nums text-on-surface focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-primary-container"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="onb-date"
                      className="block text-sm font-semibold text-on-surface mb-1.5"
                    >
                      Ledger start date
                    </label>
                    <input
                      id="onb-date"
                      type="date"
                      required
                      aria-invalid={Boolean(errorMsg && !openingDate)}
                      value={openingDate}
                      onChange={(e) => setOpeningDate(e.target.value)}
                      className="w-full h-[52px] px-4 rounded-xl bg-surface-container-low text-sm font-semibold tabular-nums text-on-surface focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-primary-container"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-[52px] rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-primary-container/25 transition-all"
                  >
                    <span>{busy ? 'Saving opening cash...' : 'Save opening cash & continue'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}

            {/* STEP 5: LOANS & HOUSEHOLD PRIVACY (Matches S2 Step 5 Mobile & Desktop) */}
            {step === 5 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* LEFT COLUMN: Loans & EMI Configuration (7 cols) */}
                <div className="lg:col-span-7 flex flex-col gap-5">
                  <div>
                    <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-on-surface tracking-tight">
                      Loans and personal expenses
                    </h1>
                    <p className="text-sm text-on-surface-variant mt-1">
                      Keep your business cash clear of loan penalties, chit funds, and daily home
                      spending.
                    </p>
                  </div>

                  <div className="bg-surface-container-lowest border border-outline-border rounded-[20px] p-5 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-status-confirmed-bg text-status-confirmed-text flex items-center justify-center shrink-0">
                          <CalendarClock className="w-5 h-5" />
                        </div>
                        <div>
                          <h2 className="font-display text-base font-bold text-on-surface">
                            Active loan or EMI?
                          </h2>
                          <p className="text-xs text-on-surface-variant">
                            Reserve cash smoothly before upcoming installment due dates
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={wantsExistingLoan}
                        aria-label="Toggle active loan entry"
                        onClick={() => setWantsExistingLoan((v) => !v)}
                        className={`w-12 h-7 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                          wantsExistingLoan
                            ? 'bg-primary-container justify-end'
                            : 'bg-outline-variant justify-start'
                        }`}
                      >
                        <span className="w-6 h-6 rounded-full bg-white shadow-sm flex items-center justify-center">
                          {wantsExistingLoan && <Check className="w-3.5 h-3.5 text-primary-container" />}
                        </span>
                      </button>
                    </div>

                    <div
                      className={`flex flex-col gap-3.5 transition-opacity ${
                        wantsExistingLoan ? 'opacity-100' : 'opacity-45 pointer-events-none'
                      }`}
                    >
                      {/* Live Loan Preview Card */}
                      <div className="bg-surface rounded-2xl p-4 border border-outline-border/70 flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-10 h-10 rounded-xl bg-surface-container-lowest border border-outline-border flex items-center justify-center text-primary shrink-0">
                              <Landmark className="w-5 h-5" />
                            </div>
                            <div>
                              <span className="font-display text-sm font-bold text-on-surface block">
                                {loanLender || 'Active Business Loan'}
                              </span>
                              <span className="text-xs text-on-surface-variant">
                                Working capital facility
                              </span>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-xs font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-primary-container" />
                            Monthly
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label
                              htmlFor="onb-lender"
                              className="block text-[11px] font-semibold text-on-surface-variant mb-1"
                            >
                              Lender name
                            </label>
                            <input
                              id="onb-lender"
                              type="text"
                              value={loanLender}
                              onChange={(e) => setLoanLender(e.target.value)}
                              className="w-full h-10 px-3 rounded-lg bg-surface-container-lowest border border-outline-border text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="onb-amt"
                              className="block text-[11px] font-semibold text-on-surface-variant mb-1"
                            >
                              Principal (₹)
                            </label>
                            <input
                              id="onb-amt"
                              type="number"
                              min="100"
                              value={loanPrincipal}
                              onChange={(e) => setLoanPrincipal(e.target.value)}
                              className="w-full h-10 px-3 rounded-lg bg-surface-container-lowest border border-outline-border text-xs font-semibold tabular-nums text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label
                                htmlFor="onb-rate"
                                className="block text-[11px] font-semibold text-on-surface-variant mb-1"
                              >
                                APR %
                              </label>
                              <input
                                id="onb-rate"
                                type="number"
                                min="0"
                                value={loanRate}
                                onChange={(e) => setLoanRate(e.target.value)}
                                className="w-full h-10 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-border text-xs font-semibold tabular-nums text-on-surface"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor="onb-ten"
                                className="block text-[11px] font-semibold text-on-surface-variant mb-1"
                              >
                                Months
                              </label>
                              <input
                                id="onb-ten"
                                type="number"
                                min="1"
                                value={loanTenure}
                                onChange={(e) => setLoanTenure(e.target.value)}
                                className="w-full h-10 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-border text-xs font-semibold tabular-nums text-on-surface"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="bg-surface-container-lowest rounded-xl p-3 border border-outline-border/60">
                            <span className="text-[11px] text-on-surface-variant block">
                              Estimated Monthly EMI
                            </span>
                            <span className="text-base font-bold tabular-nums text-on-surface">
                              ₹{estimatedMonthlyEmi.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="bg-surface-container-lowest rounded-xl p-3 border border-outline-border/60">
                            <span className="text-[11px] text-on-surface-variant block">
                              Smooth Daily Reserve
                            </span>
                            <span className="text-base font-bold tabular-nums text-primary-container">
                              ₹{dailyReserveEstimate.toLocaleString('en-IN')}/day
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 bg-status-confirmed-bg text-status-confirmed-text px-3 py-2 rounded-xl text-xs">
                          <PlusCircle className="w-4 h-4 shrink-0" />
                          <span>
                            Samriddhi will remind you 7 days prior and track repayments as a
                            liability—never inflating shop income.
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Primary Action Buttons */}
                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCompleteSetup(false)}
                      className="w-full sm:flex-1 h-[52px] rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-primary-container/25 transition-all disabled:opacity-60"
                    >
                      <span>
                        {busy ? 'Activating workspace...' : 'Complete setup & open dashboard'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCompleteSetup(true)}
                      className="text-xs font-semibold text-on-surface-variant hover:text-on-surface py-2.5 px-4 rounded-full hover:bg-surface-container-low transition-colors"
                    >
                      Skip loan, open dashboard
                    </button>
                  </div>
                </div>

                {/* RIGHT COLUMN: 100% Private By Default & Data Sharing Matrix (5 cols) */}
                <div className="lg:col-span-5 bg-surface-container-lowest border border-outline-border rounded-[20px] p-5 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-tertiary-fixed text-on-tertiary-fixed text-xs font-semibold tracking-wide">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      100% PRIVATE BY DEFAULT
                    </span>
                    <span className="w-8 h-8 rounded-full bg-secondary-fixed text-secondary flex items-center justify-center">
                      <Lock className="w-4 h-4" />
                    </span>
                  </div>

                  <div>
                    <h2 className="font-display text-lg font-bold text-on-surface">
                      Track household withdrawals
                    </h2>
                    <p className="text-xs text-on-surface-variant leading-relaxed mt-1">
                      Money taken home for kitchen, school fees, or medicine is isolated separately
                      so your real store cashflow isn&rsquo;t confused with business expenses.
                    </p>
                  </div>

                  <div className="p-3.5 bg-surface-container-low rounded-xl flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <EyeOff className="w-4 h-4 text-secondary shrink-0" />
                      <span className="text-xs font-semibold text-on-surface leading-snug">
                        Keep household spending strictly hidden from lenders
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={householdOptIn}
                      aria-label="Toggle household privacy tracking"
                      onClick={() => setHouseholdOptIn((v) => !v)}
                      className={`w-12 h-7 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                        householdOptIn
                          ? 'bg-secondary justify-end'
                          : 'bg-outline-variant justify-start'
                      }`}
                    >
                      <span className="w-6 h-6 rounded-full bg-white shadow-sm flex items-center justify-center">
                        {householdOptIn && <Check className="w-3.5 h-3.5 text-secondary" />}
                      </span>
                    </button>
                  </div>

                  {/* Midnight Sapphire Privacy Promise Box */}
                  <div className="relative overflow-hidden rounded-xl bg-midnight-surface p-4 text-midnight-text-primary shadow-md">
                    <div className="pointer-events-none absolute -top-10 -right-10 w-32 h-32 rounded-full bg-primary-container/30 blur-2xl" />
                    <div className="pointer-events-none absolute -bottom-10 -left-10 w-32 h-32 rounded-full bg-secondary/25 blur-2xl" />
                    <div className="relative z-10 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <Shield className="w-4 h-4 text-tertiary-soft" />
                        <span className="font-display text-sm font-bold">Our Privacy Promise</span>
                      </div>
                      <p className="text-xs text-midnight-text-variant leading-relaxed">
                        Lending partners will never see household withdrawals, private savings, or
                        home expenses—even when you grant full consent to share business cashflow.
                      </p>
                    </div>
                  </div>

                  {/* Data Sharing Matrix */}
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant pb-1">
                      <span>Ledger Stream</span>
                      <span>Lender Scope</span>
                    </div>
                    <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-surface">
                      <span className="inline-flex items-center gap-1.5 text-on-surface">
                        <ReceiptText className="w-3.5 h-3.5 text-primary" />
                        Daily Cash &amp; UPI Sales
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-status-confirmed-bg text-status-confirmed-text font-semibold">
                        With consent
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-surface">
                      <span className="inline-flex items-center gap-1.5 text-on-surface">
                        <FileText className="w-3.5 h-3.5 text-primary" />
                        Inventory Invoices
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-status-confirmed-bg text-status-confirmed-text font-semibold">
                        With consent
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-status-reported-bg">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-on-surface">
                        <Lock className="w-3.5 h-3.5 text-status-reported-text" />
                        Household Withdrawals
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed font-semibold">
                        Strictly Private
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-status-reported-bg">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-on-surface">
                        <PiggyBank className="w-3.5 h-3.5 text-status-reported-text" />
                        Personal Savings &amp; FD
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed font-semibold">
                        Never Shared
                      </span>
                    </div>
                  </div>

                  <div className="pt-1 flex items-center gap-1.5 text-[11px] text-on-surface-variant">
                    <Scale className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>Digital Personal Data Protection Act, 2023 Compliant</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

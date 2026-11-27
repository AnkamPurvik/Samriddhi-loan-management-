import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  KeyRound,
  Landmark,
  Shield,
  Smartphone,
  Store,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { usePlatform, type SessionPayload } from '../context/PlatformContext';
import { apiRequest } from '../lib/apiClient';

interface PlatformAuthOnboardingProps {
  initialMode: 'login' | 'signup' | 'onboarding';
}

const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const BUSINESS_TYPES = [
  'Tailor & Apparel',
  'Kirana & Provision',
  'Street Food & Tea',
  'Handloom Artisan',
  'Hardware & Repair',
  'Beauty & Wellness',
];

export const PlatformAuthOnboarding: React.FC<PlatformAuthOnboardingProps> = ({ initialMode }) => {
  const {
    user,
    businesses,
    navigate,
    loginWithDemoRole,
    loginWithGoogle,
    applyAuthSession,
    refreshSession,
  } = usePlatform();

  const [mode, setMode] = useState<'auth' | 'wizard'>(
    initialMode === 'onboarding' || initialMode === 'signup' ? 'wizard' : 'auth'
  );
  const [selectedRole, setSelectedRole] = useState<'VENDOR' | 'LENDER_OFFICER' | 'PLATFORM_ADMIN'>(
    'VENDOR'
  );

  // Wizard Step State (1=Welcome Mobile, 2=OTP, 3=Profile, 4=Business, 5=Opening Cash, 6=Existing Loan?, 7=Household Tracking?)
  const [step, setStep] = useState<number>(() => {
    if (initialMode === 'onboarding' && user) {
      return businesses.length > 0 ? 5 : 3;
    }
    return 1;
  });

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Step 1 & 2: Mobile + OTP
  const [mobile, setMobile] = useState('+91 98765 43210');
  const [simulatedOtp, setSimulatedOtp] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState('');

  // Step 3: Profile
  const [fullName, setFullName] = useState(user?.fullName && user.fullName !== 'New Vendor' ? user.fullName : '');
  const [language, setLanguage] = useState<'en' | 'hi' | 'mr' | 'ta' | 'te'>('en');
  const [largeText, setLargeText] = useState(false);
  const [highContrast, setHighContrast] = useState(false);

  // Step 4: Business
  const [createdBusinessId, setCreatedBusinessId] = useState<string | null>(
    businesses[0]?.id || null
  );
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState(BUSINESS_TYPES[0]);
  const [location, setLocation] = useState('Jaipur, Rajasthan');
  const [operatingDays, setOperatingDays] = useState<string[]>([
    'Mon',
    'Tue',
    'Wed',
    'Thu',
    'Fri',
    'Sat',
  ]);

  // Step 5: Opening Cash
  const [openingCashRupees, setOpeningCashRupees] = useState('2500');
  const [openingBankRupees, setOpeningBankRupees] = useState('1500');
  const [openingDate, setOpeningDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Step 6: Optional Existing Loan
  const [wantsExistingLoan, setWantsExistingLoan] = useState<boolean>(false);
  const [loanLender, setLoanLender] = useState('Local Cooperative Bank');
  const [loanPrincipal, setLoanPrincipal] = useState('15000');
  const [loanRate, setLoanRate] = useState('18');
  const [loanTenure, setLoanTenure] = useState('6');

  // Step 7: Optional Household Tracking
  const [householdOptIn, setHouseholdOptIn] = useState(false);

  const handleRegisterMobile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (mobile.trim().length < 8) {
      setErrorMsg('Please enter a valid mobile number.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ simulatedOtpCode: string }>('/auth/register', {
        method: 'POST',
        body: { mobile: mobile.trim() },
      });
      setSimulatedOtp(res.simulatedOtpCode);
      setOtpInput(res.simulatedOtpCode);
      setStep(2);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const payload = await apiRequest<SessionPayload>('/auth/verify-otp', {
        method: 'POST',
        body: { mobile: mobile.trim(), code: otpInput.trim() },
      });
      if (payload.vendor?.onboardingStatus === 'COMPLETED' && payload.businesses.length > 0) {
        applyAuthSession(payload, '/app/home');
      } else {
        applyAuthSession(payload, '/onboarding');
        setStep(3);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid verification code.');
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
      setStep(4);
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
      setStep(5);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create business.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOpeningCash = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cashVal = Number(openingCashRupees);
    const bankVal = Number(openingBankRupees || '0');
    if (!Number.isFinite(cashVal) || cashVal < 0 || !Number.isFinite(bankVal) || bankVal < 0) {
      setErrorMsg('Opening cash and bank balances must be ₹0 or greater.');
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
      setStep(6);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save opening cash.');
    } finally {
      setBusy(false);
    }
  };

  const handleStep6Continue = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const targetBizId = createdBusinessId || businesses[0]?.id;
    if (wantsExistingLoan && targetBizId) {
      const principal = Number(loanPrincipal);
      const rate = Number(loanRate);
      const tenure = Number(loanTenure);
      if (!principal || principal <= 0 || !tenure || tenure <= 0) {
        setErrorMsg('Please enter valid loan amount and tenure.');
        return;
      }
      setBusy(true);
      try {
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
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not capture existing loan.');
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    setStep(7);
  };

  const handleActivateDashboard = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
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
      setErrorMsg(err instanceof Error ? err.message : 'Failed to activate workspace.');
    } finally {
      setBusy(false);
    }
  };

  const toggleDay = (d: string) => {
    setOperatingDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  return (
    <div className="min-h-screen bg-[#FBFBF9] text-[#17211C] flex flex-col">
      <header className="border-b border-[#E5E3DC] bg-white px-6 py-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#4A5550] hover:text-[#0F4C3A] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Samriddhi</span>
        </button>
        <span className="font-editorial text-xl font-semibold text-[#0F4C3A]">Samriddhi</span>
        <div className="w-24" />
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {mode === 'auth' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Hybrid Sign-In + Role Selector */}
            <div className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-2xl p-6 sm:p-8">
              <div className="mb-6">
                <p className="text-xs font-medium text-[#5A655E]">Role-Based Workspace Access</p>
                <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#17211C] mt-1">
                  Sign in to Samriddhi
                </h1>
                <p className="text-sm text-[#4A5550] mt-2">
                  Choose your workspace role and authenticate with Google Sign-In or Mobile OTP.
                </p>
              </div>

              {/* Role Segmented Control */}
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F4F3EE] rounded-xl mb-6">
                {(
                  [
                    { id: 'VENDOR', label: 'Vendor PWA', icon: Store },
                    { id: 'LENDER_OFFICER', label: 'Lender Desk', icon: Landmark },
                    { id: 'PLATFORM_ADMIN', label: 'Admin Console', icon: Shield },
                  ] as const
                ).map((r) => {
                  const Icon = r.icon;
                  const active = selectedRole === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedRole(r.id)}
                      className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors min-h-[44px] ${
                        active
                          ? 'bg-white text-[#0F4C3A] shadow-sm'
                          : 'text-[#5A655E] hover:text-[#17211C]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span className="truncate">{r.label}</span>
                    </button>
                  );
                })}
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="mb-5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
                >
                  {errorMsg}
                </div>
              )}

              <div className="space-y-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setErrorMsg(null);
                    setBusy(true);
                    try {
                      await loginWithGoogle(selectedRole);
                    } catch (err) {
                      setErrorMsg(
                        err instanceof Error
                          ? err.message
                          : 'Google Sign-In popup closed or failed.'
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full min-h-[48px] rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm px-4 py-3 hover:bg-[#0B3B2D] transition-colors flex items-center justify-center gap-2"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>
                    Continue with Google ({selectedRole.replace('_', ' ').toLowerCase()})
                  </span>
                </button>

                <div className="relative py-2 flex items-center">
                  <div className="flex-1 border-t border-[#E5E3DC]" />
                  <span className="px-3 text-xs text-[#5A655E]">or Vendor Mobile Registration</span>
                  <div className="flex-1 border-t border-[#E5E3DC]" />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMode('wizard');
                    setStep(1);
                    setErrorMsg(null);
                  }}
                  className="w-full min-h-[48px] rounded-xl border border-[#E5E3DC] bg-[#FBFBF9] text-[#17211C] font-semibold text-sm px-4 py-3 hover:bg-[#F4F3EE] transition-colors flex items-center justify-center gap-2"
                >
                  <Smartphone className="w-4 h-4 text-[#0F4C3A]" />
                  <span>Register / Sign In with Mobile + OTP Wizard</span>
                </button>
              </div>
            </div>

            {/* Right: Instant PostgreSQL-Backed Demo Workspaces */}
            <div className="lg:col-span-5 bg-[#F4F3EE] border border-[#E5E3DC] rounded-2xl p-6 sm:p-8 space-y-5">
              <div>
                <p className="text-xs font-medium text-[#5A655E]">Live PostgreSQL Sandbox</p>
                <h2 className="font-editorial text-xl font-semibold text-[#17211C] mt-1">
                  Explore Pre-Seeded Workspaces
                </h2>
                <p className="text-xs text-[#4A5550] mt-1.5 leading-relaxed">
                  Launch any role immediately against real PostgreSQL tables, Outbox Worker
                  forecasts, Consent Guards, and Reconciliation Queues.
                </p>
              </div>

              <div className="space-y-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setErrorMsg(null);
                    try {
                      await loginWithDemoRole('VENDOR');
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Demo login failed.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full text-left bg-white border border-[#E5E3DC] rounded-xl p-4 hover:border-[#0F4C3A] transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-[#17211C]">
                      Vendor PWA — Ananya Devi
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#0F4C3A]" />
                  </div>
                  <p className="text-xs text-[#5A655E] mt-1">
                    2 businesses · 30-day Cash Plan · V0–V5 · Consent Sharing
                  </p>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setErrorMsg(null);
                    try {
                      await loginWithDemoRole('LENDER_OFFICER');
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Demo login failed.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full text-left bg-white border border-[#E5E3DC] rounded-xl p-4 hover:border-[#0F4C3A] transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-[#17211C]">
                      Lender Workspace — Vikram Rathore
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#0F4C3A]" />
                  </div>
                  <p className="text-xs text-[#5A655E] mt-1">
                    Sankalp MFI · Consent-Filtered Dossiers · Payment Callback Simulator
                  </p>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setErrorMsg(null);
                    try {
                      await loginWithDemoRole('PLATFORM_ADMIN');
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Demo login failed.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full text-left bg-white border border-[#E5E3DC] rounded-xl p-4 hover:border-[#0F4C3A] transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-[#17211C]">
                      Platform Admin — Meera Iyer
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#0F4C3A]" />
                  </div>
                  <p className="text-xs text-[#5A655E] mt-1">
                    Institutions · Users &amp; Roles · Audited Privileged Access · Demo Reset
                  </p>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* 7-Step Vendor Onboarding Wizard matching DiagramPro.pdf Page 1 */
          <div className="max-w-2xl mx-auto bg-white border border-[#E5E3DC] rounded-2xl p-6 sm:p-8">
            <div className="flex items-center justify-between mb-6">
              <div>
                <p className="text-xs font-medium text-[#5A655E]">
                  Vendor Onboarding · Step {step} of 7
                </p>
                <h1 className="font-editorial text-2xl font-semibold text-[#17211C] mt-0.5">
                  {step === 1 && 'Welcome — Enter Mobile Number'}
                  {step === 2 && 'Verify One-Time Passcode'}
                  {step === 3 && 'Your Profile & Accessibility'}
                  {step === 4 && 'Set Up Your Business'}
                  {step === 5 && 'Opening Liquid Cash & Start Date'}
                  {step === 6 && 'Capture an Existing Loan (Optional)'}
                  {step === 7 && 'Private Household Tracking (Optional)'}
                </h1>
              </div>
              {step <= 2 && (
                <button
                  type="button"
                  onClick={() => setMode('auth')}
                  className="text-xs font-medium text-[#0F4C3A] hover:underline"
                >
                  Back to Sign In
                </button>
              )}
            </div>

            {/* Progress Bar */}
            <div className="w-full h-1.5 bg-[#F4F3EE] rounded-full overflow-hidden mb-6">
              <div
                className="h-full bg-[#0F4C3A] transition-all duration-200"
                style={{ width: `${Math.round((step / 7) * 100)}%` }}
              />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
              >
                {errorMsg}
              </div>
            )}

            {step === 1 && (
              <form onSubmit={handleRegisterMobile} className="space-y-4">
                <div>
                  <label htmlFor="onb-mobile" className="block text-sm font-medium text-[#17211C] mb-1.5">
                    Mobile Number
                  </label>
                  <input
                    id="onb-mobile"
                    type="tel"
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-xl border border-[#E5E3DC] px-4 py-3 text-sm font-mono-num focus:outline-none focus:border-[#0F4C3A]"
                  />
                  <p className="text-xs text-[#5A655E] mt-1.5">
                    Creates a pending verification session and dispatches a 6-digit OTP via the MVP provider adapter.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm hover:bg-[#0B3B2D] transition-colors"
                >
                  {busy ? 'Sending OTP...' : 'Continue to OTP Verification'}
                </button>
              </form>
            )}

            {step === 2 && (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                {simulatedOtp && (
                  <div className="rounded-xl bg-[#F4F3EE] border border-[#E5E3DC] p-4 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs text-[#4A5550]">
                      <KeyRound className="w-4 h-4 text-[#0F4C3A]" />
                      <span>Simulated SMS Provider Code:</span>
                    </div>
                    <span className="font-mono-num text-base font-bold text-[#0F4C3A]">
                      {simulatedOtp}
                    </span>
                  </div>
                )}
                <div>
                  <label htmlFor="onb-otp" className="block text-sm font-medium text-[#17211C] mb-1.5">
                    Enter 6-Digit Verification Code
                  </label>
                  <input
                    id="onb-otp"
                    type="text"
                    required
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value)}
                    className="w-full rounded-xl border border-[#E5E3DC] px-4 py-3 text-base font-mono-num tracking-widest focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm hover:bg-[#0B3B2D] transition-colors"
                >
                  {busy ? 'Verifying...' : 'Verify Code & Create Session'}
                </button>
              </form>
            )}

            {step === 3 && (
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <label htmlFor="onb-name" className="block text-sm font-medium text-[#17211C] mb-1.5">
                    Your Full Name
                  </label>
                  <input
                    id="onb-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Kavita Sharma"
                    className="w-full rounded-xl border border-[#E5E3DC] px-4 py-3 text-sm focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>
                <div>
                  <label htmlFor="onb-lang" className="block text-sm font-medium text-[#17211C] mb-1.5">
                    Preferred Language
                  </label>
                  <select
                    id="onb-lang"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'mr' | 'ta' | 'te')}
                    className="w-full rounded-xl border border-[#E5E3DC] px-4 py-3 text-sm bg-white focus:outline-none focus:border-[#0F4C3A]"
                  >
                    <option value="en">English</option>
                    <option value="hi">Hindi (हिन्दी)</option>
                    <option value="mr">Marathi (मराठी)</option>
                    <option value="ta">Tamil (தமிழ்)</option>
                    <option value="te">Telugu (తెలుగు)</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <label className="flex items-center gap-3 p-3.5 rounded-xl border border-[#E5E3DC] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={largeText}
                      onChange={(e) => setLargeText(e.target.checked)}
                      className="w-4 h-4 accent-[#0F4C3A]"
                    />
                    <span className="text-sm text-[#17211C]">Larger readable text</span>
                  </label>
                  <label className="flex items-center gap-3 p-3.5 rounded-xl border border-[#E5E3DC] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={highContrast}
                      onChange={(e) => setHighContrast(e.target.checked)}
                      className="w-4 h-4 accent-[#0F4C3A]"
                    />
                    <span className="text-sm text-[#17211C]">High-contrast daylight mode</span>
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm hover:bg-[#0B3B2D] transition-colors"
                >
                  {busy ? 'Saving Profile...' : 'Continue to Business Setup'}
                </button>
              </form>
            )}

            {step === 4 && (
              <form onSubmit={handleSaveBusiness} className="space-y-4">
                <div>
                  <label htmlFor="onb-biz" className="block text-sm font-medium text-[#17211C] mb-1.5">
                    Business / Shop Name
                  </label>
                  <input
                    id="onb-biz"
                    type="text"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g., Kavita Kirana & Provisions"
                    className="w-full rounded-xl border border-[#E5E3DC] px-4 py-3 text-sm focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="onb-type" className="block text-sm font-medium text-[#17211C] mb-1.5">
                      Business Category
                    </label>
                    <select
                      id="onb-type"
                      value={businessType}
                      onChange={(e) => setBusinessType(e.target.value)}
                      className="w-full rounded-xl border border-[#E5E3DC] px-4 py-3 text-sm bg-white focus:outline-none focus:border-[#0F4C3A]"
                    >
                      {BUSINESS_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="onb-loc" className="block text-sm font-medium text-[#17211C] mb-1.5">
                      City / Market Area
                    </label>
                    <input
                      id="onb-loc"
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="w-full rounded-xl border border-[#E5E3DC] px-4 py-3 text-sm focus:outline-none focus:border-[#0F4C3A]"
                    />
                  </div>
                </div>
                <div>
                  <span className="block text-sm font-medium text-[#17211C] mb-2">
                    Operating Days ({operatingDays.length} days/week)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {WEEK_DAYS.map((d) => {
                      const active = operatingDays.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => toggleDay(d)}
                          className={`px-3.5 py-2 rounded-lg text-xs font-semibold border min-h-[40px] transition-colors ${
                            active
                              ? 'bg-[#0F4C3A] text-white border-[#0F4C3A]'
                              : 'bg-white text-[#4A5550] border-[#E5E3DC] hover:bg-[#F4F3EE]'
                          }`}
                        >
                          {d}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm hover:bg-[#0B3B2D] transition-colors flex items-center justify-center gap-2"
                >
                  <Building2 className="w-4 h-4" />
                  <span>{busy ? 'Creating Business...' : 'Save Business & Continue'}</span>
                </button>
              </form>
            )}

            {step === 5 && (
              <form onSubmit={handleSaveOpeningCash} className="space-y-4">
                <p className="text-sm text-[#4A5550]">
                  Record how much liquid business cash you are starting with today so Daily Close
                  and 3-scenario forecasts stay accurate.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="onb-cash" className="block text-sm font-medium text-[#17211C] mb-1.5">
                      Opening Physical Cash (₹)
                    </label>
                    <input
                      id="onb-cash"
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={openingCashRupees}
                      onChange={(e) => setOpeningCashRupees(e.target.value)}
                      className="w-full rounded-xl border border-[#E5E3DC] px-4 py-3 text-sm font-mono-num focus:outline-none focus:border-[#0F4C3A]"
                    />
                  </div>
                  <div>
                    <label htmlFor="onb-bank" className="block text-sm font-medium text-[#17211C] mb-1.5">
                      Optional UPI / Bank Balance (₹)
                    </label>
                    <input
                      id="onb-bank"
                      type="number"
                      min="0"
                      step="1"
                      value={openingBankRupees}
                      onChange={(e) => setOpeningBankRupees(e.target.value)}
                      className="w-full rounded-xl border border-[#E5E3DC] px-4 py-3 text-sm font-mono-num focus:outline-none focus:border-[#0F4C3A]"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="onb-date" className="block text-sm font-medium text-[#17211C] mb-1.5">
                    Ledger Start Date
                  </label>
                  <input
                    id="onb-date"
                    type="date"
                    required
                    value={openingDate}
                    onChange={(e) => setOpeningDate(e.target.value)}
                    className="w-full rounded-xl border border-[#E5E3DC] px-4 py-3 text-sm font-mono-num focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm hover:bg-[#0B3B2D] transition-colors flex items-center justify-center gap-2"
                >
                  <Wallet className="w-4 h-4" />
                  <span>{busy ? 'Saving Opening Balance...' : 'Save Opening Cash & Continue'}</span>
                </button>
              </form>
            )}

            {step === 6 && (
              <form onSubmit={handleStep6Continue} className="space-y-5">
                <p className="text-sm text-[#4A5550]">
                  Do you already have an active business loan or MFI facility? Capturing it now lets
                  Samriddhi compute your upcoming repayment schedule and reserve target.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setWantsExistingLoan(true)}
                    className={`p-4 rounded-xl border text-left transition-colors ${
                      wantsExistingLoan
                        ? 'border-[#0F4C3A] bg-[#0F4C3A]/5'
                        : 'border-[#E5E3DC] bg-white'
                    }`}
                  >
                    <p className="font-semibold text-sm text-[#17211C]">Yes, capture first loan</p>
                    <p className="text-xs text-[#5A655E] mt-0.5">Generate schedule &amp; alerts</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWantsExistingLoan(false)}
                    className={`p-4 rounded-xl border text-left transition-colors ${
                      !wantsExistingLoan
                        ? 'border-[#0F4C3A] bg-[#0F4C3A]/5'
                        : 'border-[#E5E3DC] bg-white'
                    }`}
                  >
                    <p className="font-semibold text-sm text-[#17211C]">No, skip for now</p>
                    <p className="text-xs text-[#5A655E] mt-0.5">Add loans later in V2 Loans</p>
                  </button>
                </div>

                {wantsExistingLoan && (
                  <div className="space-y-3 p-4 rounded-xl bg-[#F4F3EE] border border-[#E5E3DC]">
                    <div>
                      <label htmlFor="onb-lender" className="block text-xs font-medium text-[#17211C] mb-1">
                        Lender / MFI Name
                      </label>
                      <input
                        id="onb-lender"
                        type="text"
                        value={loanLender}
                        onChange={(e) => setLoanLender(e.target.value)}
                        className="w-full rounded-lg border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label htmlFor="onb-amt" className="block text-xs font-medium text-[#17211C] mb-1">
                          Principal (₹)
                        </label>
                        <input
                          id="onb-amt"
                          type="number"
                          value={loanPrincipal}
                          onChange={(e) => setLoanPrincipal(e.target.value)}
                          className="w-full rounded-lg border border-[#E5E3DC] bg-white px-3 py-2 text-sm font-mono-num"
                        />
                      </div>
                      <div>
                        <label htmlFor="onb-rate" className="block text-xs font-medium text-[#17211C] mb-1">
                          Interest % p.a.
                        </label>
                        <input
                          id="onb-rate"
                          type="number"
                          value={loanRate}
                          onChange={(e) => setLoanRate(e.target.value)}
                          className="w-full rounded-lg border border-[#E5E3DC] bg-white px-3 py-2 text-sm font-mono-num"
                        />
                      </div>
                      <div>
                        <label htmlFor="onb-ten" className="block text-xs font-medium text-[#17211C] mb-1">
                          Tenure (Months)
                        </label>
                        <input
                          id="onb-ten"
                          type="number"
                          value={loanTenure}
                          onChange={(e) => setLoanTenure(e.target.value)}
                          className="w-full rounded-lg border border-[#E5E3DC] bg-white px-3 py-2 text-sm font-mono-num"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm hover:bg-[#0B3B2D] transition-colors"
                >
                  {busy ? 'Saving Loan...' : 'Continue to Privacy Preference'}
                </button>
              </form>
            )}

            {step === 7 && (
              <div className="space-y-5">
                <p className="text-sm text-[#4A5550] leading-relaxed">
                  Would you like to track personal or family drawings separately so they never warp
                  your business profit? Household draws remain <strong>private by default</strong>{' '}
                  and are excluded from lender consent summaries unless you explicitly opt in.
                </p>

                <label className="flex items-start gap-3 p-4 rounded-xl border border-[#E5E3DC] bg-[#FBFBF9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={householdOptIn}
                    onChange={(e) => setHouseholdOptIn(e.target.checked)}
                    className="mt-1 w-4 h-4 accent-[#0F4C3A]"
                  />
                  <div>
                    <span className="font-semibold text-sm text-[#17211C] block">
                      Enable Private Household Withdrawal Firewall
                    </span>
                    <span className="text-xs text-[#5A655E]">
                      Log groceries, medical, and school fees separately from shop expenses. Hidden
                      from lenders by default.
                    </span>
                  </div>
                </label>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleActivateDashboard()}
                  className="w-full min-h-[48px] rounded-xl bg-[#0F4C3A] text-white font-semibold text-sm hover:bg-[#0B3B2D] transition-colors flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{busy ? 'Activating Workspace...' : 'Activate V0 Dashboard'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

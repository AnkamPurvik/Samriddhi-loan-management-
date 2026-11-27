import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  LogIn,
  ShieldCheck,
  Store,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { useSamriddhi } from '../context/SamriddhiContext';
import { BusinessCategoryType, UserRole } from '../types/domain';
import { HELP_TOOLTIPS, HelpTooltip } from './HelpTooltip';

interface AuthPageProps {
  initialMode: 'login' | 'signup' | 'onboarding';
}

export const AuthPage: React.FC<AuthPageProps> = ({ initialMode }) => {
  const {
    navigate,
    firebaseUser,
    needsOnboarding,
    signInWithGoogle,
    loginWithPhoneOtp,
    registerNewUser,
  } = useSamriddhi();

  const isOnboardingRoute = initialMode === 'onboarding' || needsOnboarding;
  const [mode, setMode] = useState<'login' | 'signup'>(
    isOnboardingRoute || initialMode === 'signup' ? 'signup' : 'login'
  );

  useEffect(() => {
    if (initialMode === 'onboarding' || needsOnboarding) {
      setMode('signup');
    } else {
      setMode(initialMode === 'signup' ? 'signup' : 'login');
    }
  }, [initialMode, needsOnboarding]);

  // Login state (Strictly clean inputs—no pre-selected persona)
  const [loginPhone, setLoginPhone] = useState('');
  const [loginOtp, setLoginOtp] = useState('');
  const [loginError, setLoginError] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);

  // Signup / Onboarding state
  const [role, setRole] = useState<UserRole>(UserRole.VENDOR);
  const [fullName, setFullName] = useState(firebaseUser?.displayName || '');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessCategory, setBusinessCategory] =
    useState<BusinessCategoryType>('Tailor & Apparel');
  const [location, setLocation] = useState('');
  const [operatingYears, setOperatingYears] = useState('3');
  const [startingFloat, setStartingFloat] = useState('0');
  const [signupError, setSignupError] = useState('');

  useEffect(() => {
    if (firebaseUser?.displayName && !fullName) {
      setFullName(firebaseUser.displayName);
    }
  }, [firebaseUser, fullName]);

  const onGoogleSignInClick = async () => {
    setLoginError('');
    setSignupError('');
    setGoogleBusy(true);
    try {
      const res = await signInWithGoogle();
      if (res.needsOnboarding) {
        setMode('signup');
        navigate('/onboarding');
      }
    } catch (err: any) {
      const code = err?.code || '';
      const msg =
        code === 'auth/unauthorized-domain'
          ? 'This preview domain is not yet authorized in Firebase Console -> Authentication -> Settings -> Authorized domains. You can also sign in or register below using Mobile Number + OTP.'
          : err instanceof Error
            ? err.message
            : 'Google Sign-In could not complete in this window.';
      setLoginError(msg);
      setSignupError(msg);
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    const result = loginWithPhoneOtp(loginPhone, loginOtp);
    if (!result.success && result.error) {
      setLoginError(result.error);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignupError('');

    if (!fullName.trim()) {
      setSignupError('Please enter your full name.');
      return;
    }
    if (!phone.trim() || phone.trim().length < 10) {
      setSignupError('Please enter a valid 10-digit mobile number.');
      return;
    }
    // If not already verified via Google Auth, verify 4-digit OTP
    if (!firebaseUser && (!otp.trim() || otp.trim().length < 4)) {
      setSignupError('Please enter the 4-digit OTP (or click Auto-Fill OTP).');
      return;
    }
    if (!businessName.trim()) {
      setSignupError(
        role === UserRole.VENDOR
          ? 'Please enter your business or shop name.'
          : 'Please enter your lending institution name.'
      );
      return;
    }
    if (!location.trim()) {
      setSignupError('Please enter your city or operating cluster location.');
      return;
    }

    await registerNewUser({
      name: fullName,
      phone,
      role,
      businessName,
      businessCategory: role === UserRole.LENDER_OFFICER ? 'MFI Operations' : businessCategory,
      location,
      operatingYears: Math.max(1, Number(operatingYears) || 1),
      initialWorkingCapital:
        role === UserRole.VENDOR ? Math.max(0, Number(startingFloat) || 0) : 0,
    });
  };

  return (
    <div className="min-h-screen bg-[#FBFBF9] text-[#17211C] flex flex-col">
      <header className="border-b border-[#E5E3DC] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#4A5550] hover:text-[#0F4C3A] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Samriddhi Home</span>
          </button>
          <span className="text-lg font-bold text-[#0F4C3A] font-editorial">Samriddhi</span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center py-10 px-4 sm:px-6">
        <div className="w-full max-w-xl bg-white border border-[#E5E3DC] rounded-xl p-6 sm:p-8">
          {/* Mode Switcher (Hidden when completing /onboarding after Google login) */}
          {!isOnboardingRoute && (
            <div className="flex items-center gap-1 p-1 bg-[#F4F3EE] rounded-lg mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  navigate('/login');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-[#0F4C3A] shadow-xs'
                    : 'text-[#5A655E] hover:text-[#17211C]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  navigate('/signup');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'signup'
                    ? 'bg-white text-[#0F4C3A] shadow-xs'
                    : 'text-[#5A655E] hover:text-[#17211C]'
                }`}
              >
                Register New Account
              </button>
            </div>
          )}

          {/* Firebase Google Sign-In Button */}
          {!firebaseUser && (
            <div className="mb-6">
              <button
                type="button"
                disabled={googleBusy}
                onClick={onGoogleSignInClick}
                className="w-full py-2.5 px-4 text-xs font-semibold text-[#17211C] bg-[#FBFBF9] border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-lg transition-colors flex items-center justify-center gap-2.5"
              >
                <LogIn className="w-4 h-4 text-[#0F4C3A]" />
                <span>
                  {googleBusy
                    ? 'Connecting to Google Sign-In...'
                    : 'Continue with Google (Firebase Auth)'}
                </span>
              </button>
            </div>
          )}

          {mode === 'login' && !isOnboardingRoute ? (
            <div>
              <h1 className="text-2xl font-semibold text-[#17211C]">
                Sign In to Your Account
              </h1>
              <p className="text-sm text-[#4A5550] mt-1">
                Sign in with Google above or enter your registered mobile number and 4-digit OTP.
              </p>

              <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="login-phone"
                    className="block text-xs font-medium text-[#17211C] mb-1"
                  >
                    Registered Mobile Number (+91)
                  </label>
                  <input
                    id="login-phone"
                    type="tel"
                    value={loginPhone}
                    onChange={(e) => setLoginPhone(e.target.value)}
                    placeholder="Enter 10-digit mobile number"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A] font-mono-num"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="login-otp"
                      className="block text-xs font-medium text-[#17211C]"
                    >
                      4-Digit Mobile OTP
                    </label>
                    <button
                      type="button"
                      onClick={() => setLoginOtp('4829')}
                      className="text-xs font-semibold text-[#0F4C3A] hover:underline"
                    >
                      Auto-Fill OTP (4829)
                    </button>
                  </div>
                  <input
                    id="login-otp"
                    type="text"
                    maxLength={4}
                    value={loginOtp}
                    onChange={(e) => setLoginOtp(e.target.value)}
                    placeholder="Enter 4-digit OTP"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A] font-mono-num tracking-widest"
                  />
                </div>

                {loginError && (
                  <p role="alert" className="text-xs text-[#C62828] font-medium">
                    {loginError}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full py-3 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors"
                >
                  Verify OTP &amp; Sign In
                </button>
              </form>
            </div>
          ) : (
            <form onSubmit={handleSignupSubmit} className="space-y-4">
              <div>
                <h1 className="text-2xl font-semibold text-[#17211C]">
                  {isOnboardingRoute
                    ? 'Complete Your Business Onboarding'
                    : 'Register New Clean-Slate Account'}
                </h1>
                <p className="text-sm text-[#4A5550] mt-1">
                  New accounts start with a clean slate—0 active loans and 0 synthetic transactions.
                </p>
              </div>

              {/* Role Selection */}
              <div>
                <span className="block text-xs font-medium text-[#17211C] mb-2">
                  Select Account Role
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setRole(UserRole.VENDOR)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      role === UserRole.VENDOR
                        ? 'border-[#0F4C3A] bg-[#0F4C3A]/5'
                        : 'border-[#E5E3DC] bg-[#FBFBF9]'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-sm text-[#17211C]">
                      <Store className="w-4 h-4 text-[#0F4C3A]" />
                      <span>Vendor</span>
                    </div>
                    <p className="text-xs text-[#5A655E] mt-1">
                      Tailor, Kirana, Street Vendor, Artisan
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRole(UserRole.LENDER_OFFICER)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      role === UserRole.LENDER_OFFICER
                        ? 'border-[#0F4C3A] bg-[#0F4C3A]/5'
                        : 'border-[#E5E3DC] bg-[#FBFBF9]'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-sm text-[#17211C]">
                      <UserCheck className="w-4 h-4 text-[#D9822B]" />
                      <span>Lender Officer</span>
                    </div>
                    <p className="text-xs text-[#5A655E] mt-1">
                      MFI Field Officer, Cooperative Bank
                    </p>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="signup-name"
                    className="block text-xs font-medium text-[#17211C] mb-1"
                  >
                    Full Name
                  </label>
                  <input
                    id="signup-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full px-3.5 py-2 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="signup-phone"
                    className="block text-xs font-medium text-[#17211C] mb-1"
                  >
                    Mobile Number (+91)
                  </label>
                  <input
                    id="signup-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full px-3.5 py-2 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A] font-mono-num"
                  />
                </div>
              </div>

              {!firebaseUser && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="signup-otp"
                      className="block text-xs font-medium text-[#17211C]"
                    >
                      4-Digit Verification OTP
                    </label>
                    <button
                      type="button"
                      onClick={() => setOtp('7391')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F4C3A] hover:underline"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Auto-Fill OTP (7391)</span>
                    </button>
                  </div>
                  <input
                    id="signup-otp"
                    type="text"
                    maxLength={4}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="Enter 4-digit OTP"
                    className="w-full px-3.5 py-2 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A] font-mono-num tracking-widest"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="signup-business"
                    className="block text-xs font-medium text-[#17211C] mb-1"
                  >
                    {role === UserRole.VENDOR ? 'Business / Shop Name' : 'Institution Name'}
                  </label>
                  <input
                    id="signup-business"
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder={
                      role === UserRole.VENDOR
                        ? 'Enter your shop or enterprise name'
                        : 'Enter your bank or MFI name'
                    }
                    className="w-full px-3.5 py-2 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="signup-category"
                    className="block text-xs font-medium text-[#17211C] mb-1"
                  >
                    Business Category
                  </label>
                  <select
                    id="signup-category"
                    value={businessCategory}
                    onChange={(e) =>
                      setBusinessCategory(e.target.value as BusinessCategoryType)
                    }
                    className="w-full px-3.5 py-2 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                  >
                    <option value="Tailor & Apparel">Tailor & Apparel</option>
                    <option value="Kirana & Provision">Kirana & Provision</option>
                    <option value="Street Food & Tea">Street Food & Tea</option>
                    <option value="Handloom Artisan">Handloom Artisan</option>
                    <option value="MFI Operations">MFI Operations</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="signup-location"
                    className="block text-xs font-medium text-[#17211C] mb-1"
                  >
                    Location / City
                  </label>
                  <input
                    id="signup-location"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Jaipur, Rajasthan"
                    className="w-full px-3.5 py-2 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="signup-years"
                    className="block text-xs font-medium text-[#17211C] mb-1"
                  >
                    Operating Years
                  </label>
                  <input
                    id="signup-years"
                    type="number"
                    min={1}
                    max={50}
                    value={operatingYears}
                    onChange={(e) => setOperatingYears(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A] font-mono-num"
                  />
                </div>
              </div>

              {role === UserRole.VENDOR && (
                <div className="p-3.5 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC]">
                  <label
                    htmlFor="signup-starting-float"
                    className="text-xs font-medium text-[#17211C] flex items-center mb-1.5"
                  >
                    <Wallet className="w-3.5 h-3.5 text-[#0F4C3A] mr-1.5" />
                    <span>Optional Starting Cash Float (₹)</span>
                    <HelpTooltip
                      label="Starting Cash Float"
                      content={HELP_TOOLTIPS.startingCashFloat}
                    />
                  </label>
                  <input
                    id="signup-starting-float"
                    type="number"
                    min={0}
                    step={100}
                    value={startingFloat}
                    onChange={(e) => setStartingFloat(e.target.value)}
                    placeholder="0"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A] font-mono-num"
                  />
                  <p className="text-[11px] text-[#5A655E] mt-1">
                    Defaults to ₹0. You can also update this anytime in Profile &amp; Shop Settings.
                  </p>
                </div>
              )}

              {signupError && (
                <p role="alert" className="text-xs text-[#C62828] font-medium">
                  {signupError}
                </p>
              )}

              <button
                type="submit"
                className="w-full py-3 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isOnboardingRoute
                    ? 'Complete Onboarding & Open Dashboard'
                    : 'Create Clean-Slate Account'}
                </span>
              </button>

              <div className="pt-3 flex items-center gap-2 text-xs text-[#5A655E]">
                <ShieldCheck className="w-4 h-4 text-[#0F4C3A] shrink-0" />
                <span>
                  Initialized with 0 active loans and 0 synthetic transactions.
                </span>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};

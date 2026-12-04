import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowRight,
  BarChart3,
  BellRing,
  Check,
  CheckCircle2,
  EyeOff,
  FileCheck2,
  Fingerprint,
  GitBranch,
  Info,
  Landmark,
  Lock,
  ReceiptText,
  Scale,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Split,
  Store,
  User,
  Wallet,
  XCircle,
  AlertTriangle,
  History,
  RefreshCw,
  Workflow,
  Sparkles,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { HELP_TOOLTIPS, HelpTooltip } from './HelpTooltip';
import { ensureDevanagariFontLoaded } from '../utils/loadHindiFont';

type DemoRoleKey = 'VENDOR' | 'LENDER_OFFICER';

export const LandingPage: React.FC = () => {
  const { navigate, loginWithDemoRole, isAuthenticated, user } = usePlatform();
  const [lang, setLang] = useState<'en' | 'hi'>(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.lang === 'hi' ? 'hi' : 'en'
  );
  const [activeDemoRole, setActiveDemoRole] = useState<DemoRoleKey>('VENDOR');
  const [launchingRole, setLaunchingRole] = useState<DemoRoleKey | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [shareSalesPreview, setShareSalesPreview] = useState(true);

  const cardRef = useRef<HTMLDivElement | null>(null);

  // Demo Mode Quarantine: Only accessible on the public homepage when no real user is authenticated
  const canLaunchTestDemo = !isAuthenticated || Boolean(user?.isDemo);

  useEffect(() => {
    if (lang === 'hi') {
      ensureDevanagariFontLoaded();
    }
  }, [lang]);

  const toggleLanguage = () => {
    const next = lang === 'en' ? 'hi' : 'en';
    setLang(next);
    if (next === 'hi') {
      ensureDevanagariFontLoaded();
    }
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.lang = next;
    }
  };

  const handleLaunchDemo = async (role: DemoRoleKey) => {
    setDemoError(null);
    setActiveDemoRole(role);
    setLaunchingRole(role);
    try {
      await loginWithDemoRole(role);
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Unable to start demo workspace.');
    } finally {
      setLaunchingRole(null);
    }
  };

  const handleCardMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const el = cardRef.current;
    if (!el) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const rotateX = ((centerY - y) / centerY) * 6.5;
    const rotateY = ((x - centerX) / centerX) * 7.5;
    el.style.transition = 'transform 0.1s ease-out';
    el.style.transform = `perspective(1100px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) scale3d(1.015, 1.015, 1.015)`;
  };

  const handleCardMouseLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.transition = 'transform 0.5s cubic-bezier(0.16, 1, 0.3, 1)';
    el.style.transform = 'perspective(1100px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)';
  };

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col antialiased selection:bg-primary-fixed selection:text-on-primary-fixed">
      {/* Top Frosted Header */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-surface/85 backdrop-blur-xl shadow-[0_1px_8px_rgba(11,16,33,0.04)] border-b border-outline-border/60">
        <div className="h-16 sm:h-20 max-w-7xl mx-auto px-3 sm:px-8 flex items-center justify-between gap-2 sm:gap-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0"
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-primary-container flex items-center justify-center text-on-primary shadow-sm shadow-primary-container/25 shrink-0">
              <Wallet className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-display text-lg sm:text-[20px] leading-tight font-bold tracking-tight text-on-surface">
                Samriddhi
              </span>
              <span className="hidden sm:block text-[11px] font-semibold tracking-wide text-on-surface-variant">
                {lang === 'hi' ? 'MSME कैश इंजन' : 'MSME Cash Engine'}
              </span>
            </div>
          </a>

          <nav
            aria-label="Primary Navigation"
            className="hidden lg:flex items-center gap-7 text-sm font-semibold text-on-surface-variant"
          >
            <a href="#problem" className="hover:text-on-surface transition-colors whitespace-nowrap">
              {lang === 'hi' ? 'समस्या' : 'Problem'}
            </a>
            <a
              href="#two-sided"
              className="hover:text-on-surface transition-colors whitespace-nowrap"
            >
              {lang === 'hi' ? 'यह कैसे काम करता है' : 'How it works'}
            </a>
            <a
              href="#bill-of-rights"
              className="hover:text-on-surface transition-colors whitespace-nowrap"
            >
              {lang === 'hi' ? 'उधारकर्ता अधिकार' : 'Borrower rights'}
            </a>
            <a
              href="#trust-privacy"
              className="hover:text-on-surface transition-colors whitespace-nowrap"
            >
              {lang === 'hi' ? 'गोपनीयता और नियम' : 'Privacy & compliance'}
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label="Switch Language"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:h-10 px-2.5 sm:px-3.5 rounded-full bg-surface-container-low text-on-surface-variant hover:bg-surface-container hover:text-on-surface text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <span className={lang === 'en' ? 'text-primary-container font-bold' : ''}>EN</span>
              <span className="mx-1 text-outline">/</span>
              <span className={lang === 'hi' ? 'text-primary-container font-bold' : ''}>अ</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="hidden sm:inline-flex items-center justify-center h-11 px-5 rounded-full bg-surface-container-lowest border border-outline-border text-on-surface hover:bg-surface-container-low text-sm font-semibold transition-colors whitespace-nowrap"
            >
              {lang === 'hi' ? 'साइन इन' : 'Sign in'}
            </button>
            <button
              type="button"
              onClick={() => navigate('/signup')}
              className="inline-flex items-center justify-center min-h-[44px] sm:h-11 px-3.5 sm:px-5 rounded-full bg-primary-container text-on-primary hover:bg-primary-deep text-xs sm:text-sm font-semibold shadow-sm shadow-primary-container/25 transition-all whitespace-nowrap"
            >
              {lang === 'hi' ? 'खाता बनाएँ' : 'Create account'}
            </button>
            <button
              type="button"
              onClick={() => navigate(isAuthenticated ? '/app/home' : '/login')}
              aria-label="Account Workspace"
              className="w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-primary flex items-center justify-center text-on-primary hover:bg-primary-deep transition-colors shrink-0"
            >
              <User className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1 w-full pt-20">
        {/* SECTION 1: HERO — Midnight Sapphire with Radial Glows & 3D Tilt Spotlight */}
        <section className="relative w-full overflow-hidden bg-midnight-surface py-14 sm:py-20">
          {/* Ambient Luminescent Radial Glows (GPU-light, zero blur filter repaint) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-40 right-0 w-[640px] h-[640px] rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(37,99,235,0.28) 0%, rgba(37,99,235,0.08) 42%, transparent 72%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-32 left-10 w-[520px] h-[520px] rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(113,42,226,0.22) 0%, rgba(113,42,226,0.06) 44%, transparent 72%)',
            }}
          />
          {/* Subtle Dot Grid Mask */}
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.06]"
            style={{
              backgroundImage: 'radial-gradient(#F7F8FC 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          />

          <div className="relative max-w-7xl mx-auto px-4 sm:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
              {/* Hero Left Column */}
              <div className="lg:col-span-7 flex flex-col gap-5">
                <div className="hero-animate-1 inline-flex items-center gap-2 self-start px-4 py-1.5 rounded-full bg-midnight-container border border-midnight-border/70">
                  <span className="w-2 h-2 rounded-full bg-primary-fixed shrink-0" />
                  <span className="text-xs font-semibold text-primary-fixed tracking-wide">
                    {lang === 'hi'
                      ? 'छोटे व्यापारियों और सामुदायिक ऋणदाताओं के लिए वित्तीय स्वास्थ्य साथी'
                      : 'Two-sided financial health partner for micro-entrepreneurs and community lenders'}
                  </span>
                </div>

                <h1
                  className="hero-animate-2 font-display text-[36px] sm:text-[46px] lg:text-[56px] leading-[1.08] font-extrabold tracking-[-0.03em] text-midnight-text-primary"
                  style={{ textWrap: 'balance' }}
                >
                  {lang === 'hi' ? (
                    <>
                      दुकानदारों के लिए स्पष्ट नकदी।
                      <br className="hidden sm:inline" />{' '}
                      <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary-fixed via-white to-secondary-fixed">
                        ऋणदाताओं के लिए समय पर संकेत।
                      </span>
                    </>
                  ) : (
                    <>
                      Cash clarity for vendors.
                      <br className="hidden sm:inline" />{' '}
                      <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary-fixed via-white to-secondary-fixed">
                        Early signals for lenders.
                      </span>
                    </>
                  )}
                </h1>

                <p className="hero-animate-3 text-base sm:text-[17px] text-midnight-text-variant max-w-2xl leading-relaxed">
                  {lang === 'hi'
                    ? 'समृद्धि दुकान की कमाई को घरेलू खर्च और ऋण की राशि से अलग रखती है, ताकि व्यापारी समय पर किश्त चुका सकें और ऋणदाता गोपनीयता भंग किए बिना जोखिम समझ सकें।'
                    : 'Samriddhi separates shop earnings from household spending and loan money, so vendors know if they can repay, and lenders see risk early without invading privacy.'}
                </p>

                <div className="hero-animate-4 flex flex-wrap items-center gap-4 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate('/signup')}
                    className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-full bg-primary-container text-on-primary hover:bg-primary-deep text-sm font-semibold shadow-lg shadow-primary-container/30 transition-all active:scale-[0.98] whitespace-nowrap"
                  >
                    <span>{lang === 'hi' ? 'खाता बनाएँ' : 'Create account'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    className="inline-flex items-center justify-center h-12 px-6 rounded-full bg-transparent text-midnight-text-primary hover:bg-midnight-container text-sm font-semibold transition-colors border border-midnight-border/80 hover:border-midnight-border whitespace-nowrap"
                  >
                    {lang === 'hi' ? 'वर्कस्पेस में साइन इन करें' : 'Sign in to workspace'}
                  </button>
                </div>

                {/* Quarantined Demo Segmented Control */}
                {canLaunchTestDemo && (
                  <div className="hero-animate-5 flex flex-col sm:flex-row sm:items-center gap-3 pt-4">
                    <span className="text-xs font-semibold text-midnight-text-variant uppercase tracking-wider">
                      Try a demo with sample data:
                    </span>
                    <div className="inline-flex flex-wrap p-1 rounded-full bg-midnight-container-low border border-midnight-border/60 gap-1">
                      {(
                        [
                          { id: 'VENDOR', label: 'Vendor' },
                          { id: 'LENDER_OFFICER', label: 'Lender officer' },
                        ] as const
                      ).map((item) => {
                        const isActive = activeDemoRole === item.id;
                        const isBusy = launchingRole === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={launchingRole !== null}
                            onClick={() => void handleLaunchDemo(item.id)}
                            className={`px-4 min-h-[44px] sm:min-h-[36px] py-2 sm:py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                              isActive
                                ? 'bg-primary-container text-on-primary shadow-sm'
                                : 'text-midnight-text-variant hover:text-midnight-text-primary hover:bg-midnight-container/60'
                            }`}
                          >
                            {isBusy ? 'Opening...' : item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {demoError && (
                  <p role="alert" className="text-xs text-rose-300 font-medium pt-1">
                    {demoError}
                  </p>
                )}
              </div>

              {/* Hero Right Column: Floating Spotlight Card with 3D Tilt & Flanking Badges */}
              <div
                className="lg:col-span-5 relative py-6 lg:py-4"
                style={{ perspective: '1100px' }}
                onMouseMove={handleCardMouseMove}
                onMouseLeave={handleCardMouseLeave}
              >
                <div className="floating-card-motion relative">
                  {/* Flanking Badge A: Champagne Gold 92% Data Confidence */}
                  <div className="glow-gold-pill absolute -top-4 -right-1 sm:-right-3 z-20 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-midnight-surface border border-tertiary-soft/50 text-tertiary-soft backdrop-blur-md shadow-xl select-none">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-tertiary-soft opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-tertiary-soft" />
                    </span>
                    <span className="text-xs font-bold tracking-tight text-white tabular-nums">
                      <span className="text-tertiary-soft">92%</span> Data Confidence
                    </span>
                    <BarChart3 className="w-3.5 h-3.5 text-tertiary-soft" />
                  </div>

                  {/* Flanking Badge B: Electric Cobalt Payment Confirmed */}
                  <div className="glow-cobalt-pill absolute -bottom-5 -left-1 sm:-left-4 z-20 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-midnight-surface border border-primary-container/60 text-primary-fixed backdrop-blur-md shadow-xl select-none">
                    <div className="w-4 h-4 rounded-full bg-primary-container flex items-center justify-center text-white">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </div>
                    <span className="text-xs font-bold tracking-tight text-white">
                      Payment Confirmed
                    </span>
                    <span className="text-[10px] text-primary-fixed px-1.5 py-0.5 rounded bg-midnight-container font-semibold tabular-nums">
                      T+0
                    </span>
                  </div>

                  {/* Midnight Sapphire Spotlight Card */}
                  <div
                    ref={cardRef}
                    id="distress-engine"
                    className="relative rounded-[28px] bg-midnight-container p-6 shadow-2xl overflow-hidden border border-midnight-border/80 will-change-transform"
                    style={{ transformStyle: 'preserve-3d' }}
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'radial-gradient(circle at 100% 0%, rgba(37,99,235,0.28) 0%, transparent 45%)',
                      }}
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'radial-gradient(circle at 0% 100%, rgba(113,42,226,0.24) 0%, transparent 45%)',
                      }}
                    />

                    <div className="relative flex flex-col gap-3.5">
                      <div className="flex items-center justify-between pb-3 border-b border-midnight-border/60">
                        <div className="flex items-center gap-2">
                          <GitBranch className="w-5 h-5 text-primary-fixed" />
                          <h2 className="font-display text-base font-bold text-midnight-text-primary">
                            How your money is counted
                          </h2>
                        </div>
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-midnight-container-low text-tertiary-fixed font-semibold tracking-wider uppercase border border-tertiary-soft/30">
                          Sample Data
                        </span>
                      </div>

                      {/* Self-Drawing Velocity Sparkline Strip */}
                      <div className="rounded-xl bg-midnight-container-low/80 border border-midnight-border/50 px-4 py-2.5 flex items-center justify-between gap-4">
                        <div className="flex flex-col">
                          <span className="text-[11px] font-semibold text-midnight-text-variant uppercase tracking-wider">
                            14-Day Velocity Trend
                          </span>
                          <span className="text-xs font-bold text-white flex items-center gap-1.5 mt-0.5">
                            Stable Cash Buffer
                            <span className="text-tertiary-soft text-[10px] bg-tertiary-container/30 px-1.5 py-0.5 rounded-full">
                              Healthy
                            </span>
                          </span>
                        </div>
                        <div className="w-28 h-7 flex items-center justify-end shrink-0">
                          <svg
                            className="w-28 h-6 overflow-visible"
                            preserveAspectRatio="none"
                            viewBox="0 0 100 24"
                            aria-hidden="true"
                          >
                            <line
                              stroke="rgba(42, 51, 88, 0.55)"
                              strokeDasharray="2,2"
                              strokeWidth="1"
                              x1="0"
                              x2="100"
                              y1="12"
                              y2="12"
                            />
                            <path
                              className="self-draw-sparkline"
                              d="M 0,18 Q 15,19 25,12 T 50,14 T 75,6 T 100,4"
                              fill="none"
                              stroke="#2563eb"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2.5"
                            />
                            <circle cx="100" cy="4" fill="#b4c5ff" r="2.7" />
                          </svg>
                        </div>
                      </div>

                      {/* Row 1: Net Business Cash Flow */}
                      <div className="rounded-xl bg-midnight-container-low p-3.5 flex flex-col gap-1.5 border border-midnight-border/40">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-sm font-semibold text-midnight-text-primary">
                            <ReceiptText className="w-4 h-4 text-primary-fixed shrink-0" />
                            <span>Loans are liabilities, never income</span>
                            <HelpTooltip
                              label="Disbursed Loan Capital"
                              content={HELP_TOOLTIPS.disbursedLoanCapital}
                            />
                          </div>
                          <span className="text-[11px] font-semibold text-midnight-text-variant shrink-0">
                            Shop Flow
                          </span>
                        </div>
                        <p className="text-xs text-midnight-text-variant">
                          Net business cash flow = Sales &minus; Expenses
                        </p>
                        <div className="px-3 py-1.5 rounded-lg bg-midnight-surface text-sm font-semibold text-primary-fixed tabular-nums border border-midnight-border/50">
                          ₹42,500 <span className="text-midnight-text-variant">&minus;</span> ₹28,000{' '}
                          <span className="text-midnight-text-variant">=</span>{' '}
                          <span className="text-white">₹14,500</span>
                        </div>
                      </div>

                      {/* Row 2: Household Firewall */}
                      <div className="rounded-xl bg-midnight-container-low p-3.5 flex flex-col gap-1.5 border border-midnight-border/40">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-sm font-semibold text-midnight-text-primary">
                            <span className="w-5 h-5 rounded-full bg-tertiary-container/30 flex items-center justify-center text-tertiary-soft shrink-0">
                              <Lock className="w-3 h-3" />
                            </span>
                            <span>Household firewall</span>
                            <HelpTooltip
                              label="Household Draw"
                              content={HELP_TOOLTIPS.householdDraw}
                            />
                          </div>
                          <span className="text-[11px] font-semibold text-tertiary-soft shrink-0">
                            Private Ledger
                          </span>
                        </div>
                        <p className="text-xs text-midnight-text-variant">
                          Available cash = Net business flow &minus; Household draws
                        </p>
                        <div className="px-3 py-1.5 rounded-lg bg-midnight-surface text-sm font-semibold text-midnight-text-primary tabular-nums border border-midnight-border/50">
                          ₹14,500 <span className="text-midnight-text-variant">&minus;</span> ₹6,500{' '}
                          <span className="text-midnight-text-variant">=</span>{' '}
                          <span className="text-white">₹8,000</span>
                        </div>
                      </div>

                      {/* Row 3: Repayment Gap Alert */}
                      <div className="rounded-xl bg-midnight-container-low p-3.5 flex flex-col gap-1.5 border border-midnight-border/40">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-sm font-semibold text-midnight-text-primary">
                            <BellRing className="w-4 h-4 text-error-crimson shrink-0" />
                            <span>Repayment gap alert</span>
                            <HelpTooltip label="DSCR" content={HELP_TOOLTIPS.dscr} />
                          </div>
                          <span className="text-[11px] font-semibold text-status-confirmed-text bg-status-confirmed-bg px-2.5 py-0.5 rounded-full shrink-0">
                            On Track
                          </span>
                        </div>
                        <p className="text-xs text-midnight-text-variant">
                          Repayment gap = max(0, Upcoming repayment &minus; Available cash)
                        </p>
                        <div className="px-3 py-1.5 rounded-lg bg-midnight-surface text-sm font-semibold text-midnight-text-primary tabular-nums flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border border-midnight-border/50">
                          <span className="text-xs sm:text-sm whitespace-normal">Upcoming ₹6,000 &rarr; Available ₹8,000</span>
                          <span className="text-primary-fixed shrink-0">Gap: ₹0</span>
                        </div>
                      </div>

                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-midnight-text-variant">
                        <div className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-primary-fixed" />
                          <span>DPDP Act 2023 consent gate</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-secondary-fixed" />
                          <span>Audited accounting engine</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: PROBLEM STRIP */}
        <section id="problem" className="w-full bg-surface py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col gap-10">
            <div className="max-w-3xl flex flex-col gap-2">
              <span className="text-xs font-semibold text-primary uppercase tracking-wider">
                The Root Asymmetry
              </span>
              <h2 className="font-display text-2xl sm:text-[28px] font-extrabold tracking-tight text-on-surface">
                The Broken Informal Credit Cycle
              </h2>
              <p className="text-base text-on-surface-variant leading-relaxed">
                When daily shop transactions are tracked on scrap paper and mental math, both
                borrowers and community lenders face compounding blind spots.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Card 1: Vendor's Cash Trap */}
              <div className="rounded-[20px] bg-surface-container-lowest border border-outline-border p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between gap-6">
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <div className="w-12 h-12 rounded-xl bg-status-shortfall-bg flex items-center justify-center text-status-shortfall-text">
                      <Split className="w-6 h-6" />
                    </div>
                    <span className="px-3 py-1 rounded-full bg-status-shortfall-bg text-status-shortfall-text text-xs font-semibold">
                      Vendor Friction
                    </span>
                  </div>
                  <div>
                    <h3 className="font-display text-xl font-bold text-on-surface">
                      The vendor&rsquo;s cash trap
                    </h3>
                    <p className="text-sm text-on-surface-variant leading-relaxed mt-1.5">
                      Household groceries, medicine, and school fees get mixed with shop cash, so a
                      vendor with good sales is surprised when an installment falls due.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-surface-container-low p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-on-surface-variant tracking-wide">
                      CASH TREATMENT IN PRACTICE
                    </span>
                    <span className="text-status-shortfall-text">Risk of Surprise</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-surface-container-lowest border border-outline-border/60 flex flex-col gap-1">
                      <span className="font-semibold text-status-shortfall-text inline-flex items-center gap-1">
                        <XCircle className="w-3.5 h-3.5" /> Commingled
                      </span>
                      <span className="text-on-surface-variant leading-relaxed">
                        Shop receipts used directly for home groceries without recording draws.
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-surface-container-lowest border border-outline-border/60 flex flex-col gap-1">
                      <span className="font-semibold text-primary inline-flex items-center gap-1">
                        <Shield className="w-3.5 h-3.5" /> Firewalled
                      </span>
                      <span className="text-on-surface-variant leading-relaxed">
                        Samriddhi seals household draws, isolating true liquid business surplus.
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Card 2: Lender's Blind Spot */}
              <div className="rounded-[20px] bg-surface-container-lowest border border-outline-border p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between gap-6">
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <div className="w-12 h-12 rounded-xl bg-status-confirmed-bg flex items-center justify-center text-status-confirmed-text">
                      <EyeOff className="w-6 h-6" />
                    </div>
                    <span className="px-3 py-1 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-xs font-semibold">
                      Lender Asymmetry
                    </span>
                  </div>
                  <div>
                    <h3 className="font-display text-xl font-bold text-on-surface">
                      The lender&rsquo;s blind spot
                    </h3>
                    <p className="text-sm text-on-surface-variant leading-relaxed mt-1.5">
                      Lenders learn about distress only after a missed repayment. Consented cash-flow
                      summaries allow early restructuring instead of penalties.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-surface-container-low p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-on-surface-variant tracking-wide">INTERVENTION MODEL</span>
                    <span className="text-primary">Early Signal Advantage</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-surface-container-lowest border border-outline-border/60 flex flex-col gap-1">
                      <span className="font-semibold text-status-shortfall-text inline-flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" /> Reactive
                      </span>
                      <span className="text-on-surface-variant leading-relaxed">
                        Missed repayment triggers harsh notices and compounding recovery charges.
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-surface-container-lowest border border-outline-border/60 flex flex-col gap-1">
                      <span className="font-semibold text-primary inline-flex items-center gap-1">
                        <SlidersHorizontal className="w-3.5 h-3.5" /> Proactive
                      </span>
                      <span className="text-on-surface-variant leading-relaxed">
                        Lender reviews 14-day cash trend with borrower note to reschedule safely.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: HOW IT WORKS */}
        <section id="two-sided" className="w-full bg-surface-container-low py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col gap-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="max-w-2xl flex flex-col gap-2">
                <span className="text-xs font-semibold text-secondary uppercase tracking-wider">
                  Synchronized Ecosystem
                </span>
                <h2 className="font-display text-2xl sm:text-[28px] font-extrabold tracking-tight text-on-surface">
                  Two linked interfaces, one audited engine
                </h2>
                <p className="text-base text-on-surface-variant leading-relaxed">
                  A frictionless shopkeeper ledger synced with an institutional underwriting
                  console, protected by cryptographic consent barriers.
                </p>
              </div>
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-surface-container-lowest border border-outline-border shadow-sm self-start md:self-auto">
                <Sparkles className="w-4 h-4 text-secondary" />
                <span className="text-xs font-semibold text-on-surface">
                  Single Source of Verifiable Truth
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Vendor Interface Card */}
              <div className="rounded-[24px] bg-surface-container-lowest border border-outline-border p-6 sm:p-8 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between gap-8">
                <div className="flex flex-col gap-6">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-bold text-primary uppercase tracking-wider">
                        Operational Ledger
                      </span>
                      <span className="px-3 py-1 rounded-full bg-surface-container-low text-on-surface-variant text-xs font-semibold">
                        Mobile First (Thumb-zone)
                      </span>
                    </div>
                    <h3 className="font-display text-2xl font-extrabold text-on-surface">
                      For the vendor
                    </h3>
                    <p className="text-sm text-on-surface-variant mt-1">
                      Kirana owners, artisans, tailors &amp; street vendors.
                    </p>
                  </div>

                  <div className="space-y-5">
                    <div className="flex gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-status-confirmed-bg text-primary shrink-0 flex items-center justify-center">
                        <Wallet className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-display text-sm font-bold text-on-surface">
                          Daily cash flow and household firewall
                        </h4>
                        <p className="text-sm text-on-surface-variant leading-relaxed mt-1">
                          Log UPI vs physical cash effortlessly. Track supplier expenses and keep
                          personal household draws locked away from lenders.
                        </p>
                      </div>
                    </div>

                    <div className="flex gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-status-confirmed-bg text-primary shrink-0 flex items-center justify-center">
                        <FileCheck2 className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-display text-sm font-bold text-on-surface">
                          Self-check before you apply
                        </h4>
                        <p className="text-sm text-on-surface-variant leading-relaxed mt-1">
                          See your repayment readiness score beforehand with full upfront fee
                          breakdowns and effective APR. No hit to credit standing if you choose to
                          wait.
                        </p>
                      </div>
                    </div>

                    <div className="flex gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-status-confirmed-bg text-primary shrink-0 flex items-center justify-center">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-display text-sm font-bold text-on-surface">
                          Privacy vault
                        </h4>
                        <p className="text-sm text-on-surface-variant leading-relaxed mt-1">
                          You choose exactly what lenders see. Inspect every institutional access
                          log in real-time and revoke permissions at any point.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => navigate('/signup')}
                    className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-full bg-primary-container text-on-primary hover:bg-primary-deep text-sm font-semibold shadow-md shadow-primary-container/20 transition-all"
                  >
                    <span>Register as vendor</span>
                    <Store className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Lender Interface Card */}
              <div className="rounded-[24px] bg-surface-container-lowest border border-outline-border p-6 sm:p-8 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between gap-8">
                <div className="flex flex-col gap-6">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-bold text-secondary uppercase tracking-wider">
                        Institutional Risk Portal
                      </span>
                      <span className="px-3 py-1 rounded-full bg-surface-container-low text-on-surface-variant text-xs font-semibold">
                        Desktop Underwriting Console
                      </span>
                    </div>
                    <h3 className="font-display text-2xl font-extrabold text-on-surface">
                      For the lender
                    </h3>
                    <p className="text-sm text-on-surface-variant mt-1">
                      Microfinance institutions, cooperative banks, credit officers.
                    </p>
                  </div>

                  <div className="space-y-5">
                    <div className="flex gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-secondary-fixed text-secondary shrink-0 flex items-center justify-center">
                        <BarChart3 className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-display text-sm font-bold text-on-surface">
                          Underwriting with the 5 C&rsquo;s
                        </h4>
                        <p className="text-sm text-on-surface-variant leading-relaxed mt-1">
                          Evaluate capacity, character, capital, collateral, and local market
                          conditions alongside context-rich borrower notes explaining temporary
                          seasonal dips.
                        </p>
                      </div>
                    </div>

                    <div className="flex gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-secondary-fixed text-secondary shrink-0 flex items-center justify-center">
                        <RefreshCw className="w-5 h-5" />
                      </div>
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="font-display text-sm font-bold text-on-surface">
                            Two-step repayment reconciliation
                          </h4>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-status-reported-bg text-status-reported-text font-semibold inline-flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-tertiary-soft" />
                              Vendor reported
                            </span>
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-status-confirmed-bg text-status-confirmed-text font-semibold inline-flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary-container" />
                              Confirmed
                            </span>
                          </div>
                        </div>
                        <p className="text-sm text-on-surface-variant leading-relaxed mt-1">
                          Vendor logs installment receipt with timestamp; branch officer reconciles
                          with one tap. Zero confusion over cash handling in the field.
                        </p>
                      </div>
                    </div>

                    <div className="flex gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-secondary-fixed text-secondary shrink-0 flex items-center justify-center">
                        <Workflow className="w-5 h-5" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-display text-sm font-bold text-on-surface">
                            Guarded disbursal pipeline
                          </h4>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-status-confirmed-bg text-status-confirmed-text font-semibold">
                            Disbursed
                          </span>
                        </div>
                        <p className="text-sm text-on-surface-variant leading-relaxed mt-1">
                          Clean state machine: Submitted &rarr; Disbursed &rarr; Closed. If
                          underwriting reveals distress, generate a tailored cash-recovery pathway
                          instead of punitive denial.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => navigate('/signup')}
                    className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-full bg-midnight-surface text-midnight-text-primary hover:bg-midnight-container text-sm font-semibold shadow-md transition-all"
                  >
                    <span>Register as lender officer</span>
                    <Landmark className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: BORROWERS' BILL OF RIGHTS + SMART DISCLOSURE MOCK */}
        <section id="bill-of-rights" className="w-full bg-surface py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col gap-10">
            <div className="max-w-3xl flex flex-col gap-2">
              <span className="text-xs font-semibold text-primary uppercase tracking-wider">
                Uncompromising Transparency
              </span>
              <h2 className="font-display text-2xl sm:text-[28px] font-extrabold tracking-tight text-on-surface">
                Borrowers&rsquo; Bill of Rights
              </h2>
              <p className="text-base text-on-surface-variant leading-relaxed">
                Fair, transparent micro-credit guarantees built into the core ledger architecture.
                Never obscured in fine print.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  num: '01',
                  label: 'Principle 1',
                  title: 'Net disbursed cash clarity',
                  body: 'All upfront charges, documentation processing, and statutory GST are displayed prior to application submission. Zero hidden deductions when funds hit your bank.',
                },
                {
                  num: '02',
                  label: 'Principle 2',
                  title: 'True cost in rupees and APR',
                  body: 'Every rupee of interest is calculated and shown as a total cumulative amount alongside standard annual percentage rates. Guaranteed ₹0 penalty for early repayment.',
                },
                {
                  num: '03',
                  label: 'Principle 3',
                  title: 'Turn a "No" into a path to "Yes"',
                  body: 'Silent credit rejections are prohibited. Applications needing review receive structured cash-flow guidance and a realistic 30-day timeline to re-qualify.',
                },
              ].map((item) => (
                <div
                  key={item.num}
                  className="rounded-[20px] bg-surface-container-lowest border border-outline-border p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col gap-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-full bg-tertiary-soft flex items-center justify-center text-midnight-surface font-display text-sm font-extrabold shadow-sm">
                      {item.num}
                    </div>
                    <span className="text-xs font-semibold text-on-surface-variant">
                      {item.label}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-bold text-on-surface">{item.title}</h3>
                    <p className="text-sm text-on-surface-variant leading-relaxed mt-1.5">
                      {item.body}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Smart Disclosure Box Mock */}
            <div className="rounded-[24px] bg-surface-container-lowest border border-outline-border p-6 sm:p-8 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col gap-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-outline-border">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-primary" />
                  <span className="font-display text-base font-bold text-on-surface">
                    Key Fact Statement (KFS) Smart Disclosure Mock
                  </span>
                </div>
                <span className="text-[11px] px-3 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-semibold self-start sm:self-auto">
                  Standard 90-Day Working Capital Loan (Sample)
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                {[
                  { label: 'Sanctioned', val: '₹50,000', highlight: false },
                  { label: 'Processing & GST', val: '₹1,180', highlight: false },
                  { label: 'Net Disbursed', val: '₹48,820', highlight: true },
                  { label: 'Total Interest', val: '₹4,200', highlight: false },
                  { label: 'Effective APR', val: '16.8%', accent: true },
                  { label: 'Total Payback', val: '₹54,200', highlight: false },
                  { label: 'Prepay Fee', val: '₹0', highlight: true },
                ].map((m) => (
                  <div
                    key={m.label}
                    className={`p-3.5 rounded-xl flex flex-col gap-1 ${
                      m.highlight ? 'bg-status-confirmed-bg' : 'bg-surface-container-low'
                    }`}
                  >
                    <span
                      className={`text-xs font-semibold ${
                        m.highlight ? 'text-status-confirmed-text' : 'text-on-surface-variant'
                      }`}
                    >
                      {m.label}
                    </span>
                    <span
                      className={`text-base font-bold tabular-nums ${
                        m.highlight
                          ? 'text-status-confirmed-text'
                          : m.accent
                            ? 'text-primary'
                            : 'text-on-surface'
                      }`}
                    >
                      {m.val}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                <Info className="w-4 h-4 text-primary shrink-0" />
                <span>
                  Borrowers see this exact breakdown with one-click PDF download before executing
                  digital OTP consent.
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 5: TRUST & PRIVACY */}
        <section id="trust-privacy" className="w-full bg-surface-container-low py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col gap-10">
            <div className="max-w-3xl flex flex-col gap-2">
              <span className="text-xs font-semibold text-secondary uppercase tracking-wider">
                Consent Architecture
              </span>
              <h2 className="font-display text-2xl sm:text-[28px] font-extrabold tracking-tight text-on-surface">
                Privacy by Architecture, Not Policy
              </h2>
              <p className="text-base text-on-surface-variant leading-relaxed">
                Privacy is not a footnote in a legal document. In Samriddhi, boundaries between
                business data and personal life are structurally enforced by code.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-6 rounded-[20px] bg-surface-container-lowest border border-outline-border shadow-sm flex flex-col gap-3">
                <div className="w-12 h-12 rounded-xl bg-secondary-fixed text-secondary flex items-center justify-center">
                  <Scale className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-bold text-on-surface">
                  DPDP Act 2023 alignment
                </h3>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Every query requires explicit, purpose-bound consent. Lenders access only
                  high-level revenue summaries, operating expense ratios, and repayment track
                  records.
                </p>
              </div>
              <div className="p-6 rounded-[20px] bg-surface-container-lowest border border-outline-border shadow-sm flex flex-col gap-3">
                <div className="w-12 h-12 rounded-xl bg-status-confirmed-bg text-primary flex items-center justify-center">
                  <Shield className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-bold text-on-surface">
                  RBI digital lending guidelines
                </h3>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Standardized Key Fact Statements (KFS), transparent APR disclosures, clear
                  principal-interest splits, and mandatory 48-hour cooling-off grace windows.
                </p>
              </div>
              <div className="p-6 rounded-[20px] bg-surface-container-lowest border border-outline-border shadow-sm flex flex-col gap-3">
                <div className="w-12 h-12 rounded-xl bg-surface-container-high text-on-surface flex items-center justify-center">
                  <History className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-bold text-on-surface">
                  Tamper-evident access logs
                </h3>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Every institutional touchpoint generates a cryptographic ledger entry. Borrowers
                  inspect who viewed their ledger, when, and under which sanctioned charter.
                </p>
              </div>
            </div>

            {/* Interactive Visual Mocks */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Live Ledger Access Log */}
              <div className="lg:col-span-7 p-6 rounded-[20px] bg-surface-container-lowest border border-outline-border shadow-sm flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Fingerprint className="w-5 h-5 text-primary" />
                    <span className="font-display text-base font-bold text-on-surface">
                      Live Ledger Access Log
                    </span>
                  </div>
                  <span className="text-[11px] px-2.5 py-1 rounded-full bg-status-confirmed-bg text-status-confirmed-text font-semibold">
                    Consented Session #4902
                  </span>
                </div>

                <div className="rounded-xl bg-surface-container-low p-4 flex flex-col gap-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-on-surface-variant">Timestamp:</span>
                    <span className="font-semibold text-on-surface tabular-nums">
                      27 Nov 2026, 14:22 IST
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-on-surface-variant">Auditing Officer:</span>
                    <span className="font-semibold text-on-surface">
                      Scheduled Commercial Bank SME Desk #402
                    </span>
                  </div>
                  <div className="w-full h-px bg-outline-border my-1" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-on-surface-variant">Shared Scope:</span>
                    <span className="text-status-confirmed-text bg-status-confirmed-bg px-2.5 py-0.5 rounded-full font-semibold">
                      Revenue summary: Shared (30-day aggregated)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-on-surface-variant">Confidential Shield:</span>
                    <span className="text-status-shortfall-text bg-status-shortfall-bg px-2.5 py-0.5 rounded-full font-semibold inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Household withdrawals: LOCKED &amp; MASKED
                    </span>
                  </div>
                </div>

                <p className="text-xs text-on-surface-variant">
                  Data cannot be leaked or scraped. The API delivers zero records outside explicitly
                  ticked fields.
                </p>
              </div>

              {/* Privacy Firewall Controls */}
              <div className="lg:col-span-5 p-6 rounded-[20px] bg-surface-container-lowest border border-outline-border shadow-sm flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between">
                  <span className="font-display text-base font-bold text-on-surface">
                    Data Sharing Controls
                  </span>
                  <span className="text-[11px] font-semibold text-on-surface-variant">
                    Vendor Settings
                  </span>
                </div>

                <div className="flex flex-col gap-3">
                  <div className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-3">
                    <div>
                      <span className="text-sm font-semibold text-on-surface block">
                        Business Cash Receipts
                      </span>
                      <span className="text-xs text-on-surface-variant">
                        Aggregated daily shop cash &amp; UPI
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={shareSalesPreview}
                      aria-label="Toggle business cash receipts preview"
                      onClick={() => setShareSalesPreview((v) => !v)}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                        shareSalesPreview
                          ? 'bg-primary-container justify-end'
                          : 'bg-outline-variant justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                    </button>
                  </div>

                  <div className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-on-surface">
                          Household Withdrawals
                        </span>
                        <span className="w-4 h-4 rounded-full bg-tertiary-fixed flex items-center justify-center text-tertiary">
                          <Lock className="w-2.5 h-2.5" />
                        </span>
                      </div>
                      <span className="text-xs text-on-surface-variant">
                        Personal, grocery &amp; school fee records
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-status-reported-bg text-status-reported-text">
                        Private
                      </span>
                      <div
                        aria-label="Household withdrawals locked off"
                        className="w-11 h-6 rounded-full bg-surface-container-highest p-0.5 flex items-center justify-start opacity-70"
                      >
                        <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Hardware-enforced zero-knowledge barrier</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 6: FINAL CTA BAND */}
        <section className="w-full bg-gradient-to-r from-primary-container to-primary-deep py-14 sm:py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-3xl sm:text-[38px] leading-tight font-extrabold text-on-primary">
                Start with a clear picture of your cash.
              </h2>
              <p className="text-base text-on-primary-container leading-relaxed mt-2">
                Join over 1,400 micro-entrepreneurs and community lenders building resilient local
                commerce across India.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/signup')}
                className="inline-flex items-center justify-center h-12 px-7 rounded-full bg-surface-container-lowest text-primary text-sm font-semibold hover:bg-surface transition-all shadow-lg"
              >
                Create account
              </button>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-on-primary hover:text-white transition-colors px-2 py-2"
              >
                <span>Sign in</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* MIDNIGHT SAPPHIRE FOOTER */}
      <footer className="w-full bg-midnight-surface text-midnight-text-primary">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12 flex flex-col gap-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-midnight-container flex items-center justify-center text-primary-fixed">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <span className="font-display text-base font-bold text-midnight-text-primary">
                Samriddhi Protocol
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-midnight-text-variant">
              <a href="#trust-privacy" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center sm:justify-start hover:text-midnight-text-primary transition-colors">
                Privacy Policy
              </a>
              <a href="#bill-of-rights" className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center sm:justify-start hover:text-midnight-text-primary transition-colors">
                Fair Lending Charter
              </a>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center sm:justify-start hover:text-midnight-text-primary transition-colors"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => navigate('/signup')}
                className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center sm:justify-start hover:text-midnight-text-primary transition-colors"
              >
                Create account
              </button>
              <button
                type="button"
                onClick={() => navigate('/admin/login')}
                className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center sm:justify-start hover:text-midnight-text-primary transition-colors"
              >
                Admin portal
              </button>
            </div>
          </div>

          <div className="w-full h-px bg-midnight-container" />

          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs text-midnight-text-variant">
            <p className="max-w-3xl leading-relaxed">
              Regulatory Disclosure: Samriddhi operates strictly as an underwriting facilitator and
              consent-driven digital credit liaison in collaboration with RBI-regulated Scheduled
              Commercial Banks and NBFCs. We never assess punitive liquidity penalties or disburse
              unconsented loans.
            </p>
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-tertiary-soft" />
              <span>Consented Ledger Architecture · © 2026</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

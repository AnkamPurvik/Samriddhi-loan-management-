import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import {
  Home,
  Store,
  Landmark,
  PiggyBank,
  BarChart3,
  User,
  Bell,
  HelpCircle,
  LogOut,
  Plus,
  X,
  ChevronDown,
  Wallet,
  Send,
  LifeBuoy,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/apiClient';
import { OfflineIndicator, PWAInstallButton } from './PWAControls';
import { VendorHomeV0 } from './vendor/VendorHomeV0';
import { ensureDevanagariFontLoaded } from '../utils/loadHindiFont';

const VendorBusinessV1 = lazy(() =>
  import('./vendor/VendorBusinessV1').then((m) => ({ default: m.VendorBusinessV1 }))
);
const VendorLoansV2 = lazy(() =>
  import('./vendor/VendorLoansV2').then((m) => ({ default: m.VendorLoansV2 }))
);
const VendorCashPlanV3 = lazy(() =>
  import('./vendor/VendorCashPlanV3').then((m) => ({ default: m.VendorCashPlanV3 }))
);
const VendorReportsV4 = lazy(() =>
  import('./vendor/VendorReportsV4').then((m) => ({ default: m.VendorReportsV4 }))
);
const VendorProfileV5 = lazy(() =>
  import('./vendor/VendorProfileV5').then((m) => ({ default: m.VendorProfileV5 }))
);

const VendorTabFallback: React.FC = () => (
  <div className="space-y-4 animate-pulse" aria-hidden="true">
    <div className="h-36 rounded-2xl bg-surface-container-lowest border border-outline-border" />
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="h-44 rounded-2xl bg-surface-container-lowest border border-outline-border" />
      <div className="h-44 rounded-2xl bg-surface-container-lowest border border-outline-border" />
    </div>
  </div>
);

const VENDOR_TABS = [
  { id: 'home', path: '/app/home', label: 'Home', hiLabel: 'होम', icon: Home },
  { id: 'business', path: '/app/business', label: 'Business', hiLabel: 'व्यापार', icon: Store },
  { id: 'loans', path: '/app/loans', label: 'Loans', hiLabel: 'ऋण', icon: Landmark },
  { id: 'cash-plan', path: '/app/cash-plan', label: 'Cash Plan', hiLabel: 'प्लान', icon: PiggyBank },
  { id: 'reports', path: '/app/reports', label: 'Reports', hiLabel: 'रिपोर्ट', icon: BarChart3 },
  { id: 'profile', path: '/app/profile', label: 'Profile', hiLabel: 'प्रोफ़ाइल', icon: User },
] as const;

export const VendorWorkspace: React.FC = () => {
  const {
    route,
    navigate,
    user,
    businesses,
    activeBusinessId,
    activeBusiness,
    setActiveBusinessId,
    notifications,
    markNotificationRead,
    lang,
    setLang,
    logout,
  } = usePlatform();

  const [showNotif, setShowNotif] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketDesc, setTicketDesc] = useState('');
  const [ticketCategory, setTicketCategory] = useState<'ACCOUNT' | 'RECONCILIATION' | 'CONSENT' | 'TECHNICAL'>('ACCOUNT');
  const [ticketBusy, setTicketBusy] = useState(false);
  const [ticketFeedback, setTicketFeedback] = useState<string | null>(null);
  const mainRef = useRef<HTMLElement>(null);

  const cleanRoute = route.split('?')[0];
  const activeTab =
    VENDOR_TABS.find((t) => cleanRoute === t.path || cleanRoute.startsWith(`${t.path}/`)) ||
    VENDOR_TABS[0];

  const unreadCount = notifications.filter((n) => !n.readAt).length;

  useEffect(() => {
    if (lang === 'hi') {
      ensureDevanagariFontLoaded();
    }
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.lang = lang;
    }
  }, [lang]);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [activeTab.id]);

  const toggleLanguage = () => {
    const next = lang === 'en' ? 'hi' : 'en';
    setLang(next);
  };

  return (
    <div className="h-[100dvh] lg:h-auto lg:min-h-screen bg-surface text-on-surface flex flex-col overflow-hidden lg:overflow-visible">
      <OfflineIndicator />

      {/* Desktop Left Navigation Rail (256px) */}
      <aside className="hidden lg:flex fixed left-0 top-0 h-full w-64 bg-[#f2f3f7] border-r border-outline-border/70 z-40 flex-col pt-6 pb-6 px-4">
        <button
          type="button"
          onClick={() => navigate('/app/home')}
          className="flex items-center gap-3 px-2 mb-9 text-left"
        >
          <div className="w-9 h-9 rounded-xl bg-primary-container text-on-primary flex items-center justify-center shadow-sm shadow-primary-container/25 shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <span className="font-display text-[20px] font-bold tracking-tight text-on-surface">
            Samriddhi
          </span>
        </button>

        <nav aria-label="Vendor Workspace Navigation" className="flex-1 flex flex-col gap-1.5">
          {VENDOR_TABS.map((t) => {
            const Icon = t.icon;
            const isActive = activeTab.id === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => navigate(t.path)}
                className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm transition-all ${
                  isActive
                    ? 'bg-primary-container text-on-primary-container font-bold shadow-sm shadow-primary-container/25'
                    : 'font-semibold text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span>{lang === 'hi' ? t.hiLabel : t.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="pt-4">
          <button
            type="button"
            onClick={() => navigate('/app/business?action=add')}
            className="w-full h-12 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold text-sm flex items-center justify-center gap-1.5 shadow-md shadow-primary-container/25 transition-colors"
          >
            <Plus className="w-5 h-5" />
            <span>{lang === 'hi' ? 'एंट्री जोड़ें' : 'Add entry'}</span>
          </button>
        </div>
      </aside>

      {/* Main Layout Column (offset by 256px on desktop) */}
      <div className="lg:pl-64 flex flex-col flex-1 min-w-0 min-h-0">
        {/* Top Header (Sticky in-flow on <lg, Fixed on desktop) */}
        <header className="sticky top-0 shrink-0 lg:fixed lg:top-0 lg:left-64 lg:right-0 z-30 pt-safe bg-surface/95 lg:bg-surface-container-lowest/95 backdrop-blur-xl shadow-[0_1px_8px_rgba(11,16,33,0.04)] border-b border-outline-border/60">
          <div className="h-16 px-4 lg:px-8 max-w-[1280px] mx-auto flex items-center justify-between gap-2 sm:gap-4">
            {/* Left: Mobile Brand + Business Switcher Pill */}
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 lg:flex-initial">
              <button
                type="button"
                onClick={() => navigate('/app/home')}
                aria-label="Samriddhi Home"
                className="lg:hidden w-11 h-11 sm:w-9 sm:h-9 rounded-lg bg-primary-container text-on-primary flex items-center justify-center shrink-0 shadow-sm"
              >
                <Wallet className="w-4 h-4" />
              </button>

              <div className="flex items-center min-w-0">
                {businesses.length > 0 ? (
                  <div className="relative inline-flex items-center min-w-0 max-w-[165px] sm:max-w-[260px]">
                    <select
                      aria-label="Switch active business"
                      value={activeBusinessId || ''}
                      onChange={(e) => setActiveBusinessId(e.target.value)}
                      className="appearance-none w-full min-h-[44px] sm:h-10 pl-3 pr-8 rounded-full bg-surface-container-low lg:bg-surface-container-lowest border border-outline-border/80 text-xs sm:text-sm font-semibold text-on-surface truncate hover:bg-surface-container transition-colors focus:outline-none focus:ring-2 focus:ring-primary-container"
                    >
                      {businesses.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.businessName}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-on-surface-variant pointer-events-none absolute right-2.5 shrink-0" />
                  </div>
                ) : (
                  <span className="font-display text-sm font-bold text-on-surface truncate">
                    Samriddhi
                  </span>
                )}
                {activeBusiness && (
                  <span className="hidden xl:inline-block ml-3 text-xs text-on-surface-variant whitespace-nowrap">
                    {activeBusiness.businessType} · {activeBusiness.location}
                  </span>
                )}
              </div>
            </div>

            {/* Right: Utility Controls */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <PWAInstallButton />

              <button
                type="button"
                onClick={toggleLanguage}
                aria-label="Switch language"
                className="min-h-[44px] min-w-[44px] sm:h-10 px-2.5 sm:px-3 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <span className={lang === 'en' ? 'text-primary-container font-bold' : ''}>EN</span>
                <span className="mx-1 text-outline">/</span>
                <span className={lang === 'hi' ? 'text-primary-container font-bold' : ''}>अ</span>
              </button>

              <button
                type="button"
                onClick={() => setShowNotif(true)}
                className="relative w-11 h-11 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors"
                aria-label="Open notifications"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-primary-container" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setTicketFeedback(null);
                  setShowHelp(true);
                }}
                className="flex w-11 h-11 sm:w-10 sm:h-10 rounded-full items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors"
                aria-label="Help & Support"
                title="Accounting Guide & Support Ticket"
              >
                <HelpCircle className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => navigate('/app/profile')}
                aria-label="Profile & Settings"
                title={user?.fullName || 'Vendor Profile'}
                className="hidden lg:flex w-9 h-9 rounded-full bg-primary text-on-primary items-center justify-center shrink-0 hover:bg-primary-deep transition-colors"
              >
                <User className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => void logout()}
                aria-label="Sign out"
                className="min-h-[44px] min-w-[44px] sm:h-10 px-2.5 sm:px-3 rounded-full text-xs font-semibold text-on-surface-variant hover:text-error-crimson hover:bg-status-shortfall-bg inline-flex items-center justify-center gap-1 transition-colors"
                title={`Sign out (${user?.fullName || 'Vendor'})`}
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden md:inline">Sign out</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Area */}
        <main
          ref={mainRef}
          className="flex-1 overflow-y-auto lg:overflow-visible w-full max-w-[1280px] mx-auto px-4 lg:px-8 pt-4 lg:pt-20 pb-6 lg:pb-12"
        >
          {activeTab.id !== 'business' && (
            <div className="lg:hidden flex items-center justify-between gap-3 mb-4 px-3.5 py-2.5 rounded-2xl bg-surface-container-lowest border border-outline-border/80 shadow-xs">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-on-surface truncate">
                  {lang === 'hi' ? 'आज की प्रविष्टि दर्ज करें' : 'Quick cashbook entry'}
                </p>
                <p className="text-[11px] text-on-surface-variant truncate">
                  {lang === 'hi'
                    ? 'बिक्री, खर्च या घरेलू निकासी जोड़ें'
                    : 'Record sale, expense, or household draw'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/app/business?action=add')}
                className="min-h-[44px] px-4 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold text-xs flex items-center gap-1.5 shadow-sm shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === 'hi' ? 'एंट्री जोड़ें' : 'Add entry'}</span>
              </button>
            </div>
          )}
          {activeTab.id === 'home' && <VendorHomeV0 />}
          <Suspense fallback={<VendorTabFallback />}>
            {activeTab.id === 'business' && <VendorBusinessV1 />}
            {activeTab.id === 'loans' && <VendorLoansV2 />}
            {activeTab.id === 'cash-plan' && <VendorCashPlanV3 />}
            {activeTab.id === 'reports' && <VendorReportsV4 />}
            {activeTab.id === 'profile' && <VendorProfileV5 />}
          </Suspense>
        </main>

        {/* Mobile Docked Bottom Navigation (6 Routes) */}
        <nav
          aria-label="Mobile Bottom Navigation"
          className="shrink-0 lg:hidden border-t border-outline-border bg-surface-container-lowest/95 backdrop-blur-xl pb-safe px-2 py-1.5"
        >
          <div className="max-w-lg mx-auto flex items-center justify-around">
            {VENDOR_TABS.map((t) => {
              const Icon = t.icon;
              const isActive = activeTab.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => navigate(t.path)}
                  className={`flex flex-col items-center justify-center gap-0.5 min-w-[46px] h-12 px-2 rounded-full transition-all ${
                    isActive
                      ? 'bg-primary-container text-on-primary-container font-semibold shadow-sm'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="text-[10px] leading-none font-semibold truncate max-w-[52px]">
                    {lang === 'hi' ? t.hiLabel : t.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Notifications Drawer */}
      {showNotif && (
        <div className="fixed inset-0 z-50 bg-midnight-surface/45 backdrop-blur-xs flex justify-end">
          <div className="bg-surface-container-lowest w-full max-w-md h-full flex flex-col border-l border-outline-border shadow-2xl">
            <div className="p-5 border-b border-outline-border flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-on-surface">
                Alerts &amp; notifications ({unreadCount} unread)
              </h2>
              <button
                type="button"
                onClick={() => setShowNotif(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                aria-label="Close notifications"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-outline-border p-4">
              {notifications.length === 0 ? (
                <p className="text-xs text-on-surface-variant py-8 text-center">
                  No notifications yet. You are all caught up.
                </p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`py-3.5 space-y-1.5 text-xs ${n.readAt ? 'opacity-65' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-on-surface">{n.title}</span>
                      <span className="text-[11px] text-on-surface-variant tabular-nums">
                        {new Date(n.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-on-surface-variant leading-relaxed">{n.message}</p>
                    <div className="flex items-center gap-3 pt-1">
                      {n.actionRoute && (
                        <button
                          type="button"
                          onClick={() => {
                            void markNotificationRead(n.id);
                            setShowNotif(false);
                            navigate(n.actionRoute!);
                          }}
                          className="text-xs font-semibold text-primary-container hover:underline"
                        >
                          Open
                        </button>
                      )}
                      {!n.readAt && (
                        <button
                          type="button"
                          onClick={() => void markNotificationRead(n.id)}
                          className="text-xs text-on-surface-variant hover:text-on-surface"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Help & Support Ticket Modal */}
      {showHelp && (
        <div className="fixed inset-0 z-50 bg-midnight-surface/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-border rounded-[20px] max-w-lg w-full p-6 space-y-4 text-xs shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-outline-border">
              <div className="flex items-center gap-2">
                <LifeBuoy className="w-4 h-4 text-primary-container" />
                <h3 className="font-display text-base font-bold text-on-surface">
                  Accounting Guardrails &amp; Platform Support
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container-low"
                aria-label="Close help dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 bg-surface-container-low rounded-xl p-3.5">
              <p className="text-on-surface-variant leading-relaxed">
                <strong className="text-on-surface">1. Loans Are Liabilities:</strong> Disbursed
                loan capital is tracked as reserved funds—never added to earned shop sales.
              </p>
              <p className="text-on-surface-variant leading-relaxed">
                <strong className="text-on-surface">2. Household Firewall:</strong> Family
                withdrawals reduce your personal buffer without inflating business expenses and stay
                private by default.
              </p>
              <p className="text-on-surface-variant leading-relaxed">
                <strong className="text-on-surface">3. Reversal-Safe Ledger:</strong> Mistakes are
                corrected via offsetting reversals so your cash audit trail remains tamper-evident.
              </p>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setTicketFeedback(null);
                setTicketBusy(true);
                try {
                  await apiRequest('/support-tickets', {
                    method: 'POST',
                    body: {
                      businessId: activeBusinessId || undefined,
                      subject: ticketSubject.trim(),
                      description: ticketDesc.trim(),
                      category: ticketCategory,
                      priority: 'MEDIUM',
                    },
                  });
                  setTicketSubject('');
                  setTicketDesc('');
                  setTicketFeedback('Support ticket submitted to Platform Operations.');
                } catch (err) {
                  setTicketFeedback(
                    err instanceof Error ? err.message : 'Unable to submit support ticket.'
                  );
                } finally {
                  setTicketBusy(false);
                }
              }}
              className="space-y-3 pt-1"
            >
              <p className="font-display text-sm font-bold text-on-surface">
                Raise a Support Ticket
              </p>
              {ticketFeedback && (
                <div className="rounded-xl bg-status-confirmed-bg text-status-confirmed-text px-3 py-2 text-xs font-medium">
                  {ticketFeedback}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={ticketCategory}
                  onChange={(e) => setTicketCategory(e.target.value as any)}
                  className="h-10 rounded-xl border border-outline-border bg-surface-container-low px-3 text-xs font-medium"
                >
                  <option value="ACCOUNT">Account / Onboarding</option>
                  <option value="RECONCILIATION">Payment Reconciliation</option>
                  <option value="CONSENT">Consent &amp; Sharing</option>
                  <option value="TECHNICAL">Technical Issue</option>
                </select>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  placeholder="Short summary (e.g., UTR mismatch)"
                  className="sm:col-span-2 h-10 rounded-xl border border-outline-border bg-surface-container-low px-3 text-xs"
                />
              </div>
              <textarea
                rows={3}
                required
                minLength={6}
                value={ticketDesc}
                onChange={(e) => setTicketDesc(e.target.value)}
                placeholder="Describe what happened so our operations desk can inspect..."
                className="w-full rounded-xl border border-outline-border bg-surface-container-low p-3 text-xs"
              />
              <button
                type="submit"
                disabled={ticketBusy}
                className="w-full h-10 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold text-xs flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{ticketBusy ? 'Submitting...' : 'Submit Ticket to Operations'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

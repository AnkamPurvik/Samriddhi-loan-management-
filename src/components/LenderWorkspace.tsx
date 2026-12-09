import React, { useEffect, useState, useCallback, useMemo, useRef, Suspense, lazy } from 'react';
import {
  LayoutDashboard,
  Users,
  FileCheck2,
  Scale,
  BarChart3,
  LogOut,
  X,
  Search,
  Landmark,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest, ApiError, paiseToInputRupees } from '../lib/apiClient';
import { OfflineIndicator } from './PWAControls';
import type { PathToYesTemplate } from '../utils/lenderAnalytics';
import {
  type LenderTab,
  type LenderOverviewPayload,
  type BorrowerQueueRow,
  type ConsentedSummaryPayload,
  type LenderAppRow,
  type ReconciliationRow,
  type PortfolioReportPayload,
} from './lender/lenderTypes';

const LenderOverviewTab = lazy(() =>
  import('./lender/LenderOverviewTab').then((m) => ({ default: m.LenderOverviewTab }))
);
const LenderBorrowersTab = lazy(() =>
  import('./lender/LenderBorrowersTab').then((m) => ({ default: m.LenderBorrowersTab }))
);
const LenderApplicationsTab = lazy(() =>
  import('./lender/LenderApplicationsTab').then((m) => ({ default: m.LenderApplicationsTab }))
);
const LenderReconciliationTab = lazy(() =>
  import('./lender/LenderReconciliationTab').then((m) => ({ default: m.LenderReconciliationTab }))
);
const LenderReportsTab = lazy(() =>
  import('./lender/LenderReportsTab').then((m) => ({ default: m.LenderReportsTab }))
);

const LenderTabSkeleton: React.FC = () => (
  <div className="space-y-5 animate-pulse" aria-hidden="true">
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
      <div className="h-32 rounded-2xl bg-midnight-surface/85" />
      <div className="h-32 rounded-2xl bg-surface-container-lowest border border-outline-border" />
      <div className="h-32 rounded-2xl bg-surface-container-lowest border border-outline-border" />
      <div className="h-32 rounded-2xl bg-surface-container-lowest border border-outline-border" />
    </div>
    <div className="h-64 rounded-2xl bg-surface-container-lowest border border-outline-border" />
  </div>
);

export const LenderWorkspace: React.FC = () => {
  const { route, navigate, user, institution, logout, applyAuthSession } = usePlatform();
  const cleanRoute = route.split('?')[0];
  const activeTab: LenderTab = cleanRoute.includes('/borrowers')
    ? 'borrowers'
    : cleanRoute.includes('/applications')
      ? 'applications'
      : cleanRoute.includes('/reconciliation')
        ? 'reconciliation'
        : cleanRoute.includes('/reports')
          ? 'reports'
          : 'overview';

  const [overview, setOverview] = useState<LenderOverviewPayload | null>(null);
  const [borrowers, setBorrowers] = useState<BorrowerQueueRow[]>([]);
  const [selectedBizId, setSelectedBizId] = useState<string | null>(null);
  const [borrowerSummary, setBorrowerSummary] = useState<ConsentedSummaryPayload | null>(null);
  const [consentDeniedMsg, setConsentDeniedMsg] = useState<string | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [applications, setApplications] = useState<LenderAppRow[]>([]);
  const [reconQueue, setReconQueue] = useState<ReconciliationRow[]>([]);
  const [selectedReconId, setSelectedReconId] = useState<string | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioReportPayload | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [setupInstName, setSetupInstName] = useState('');
  const [setupRegCode, setSetupRegCode] = useState('');
  const [setupLocation, setSetupLocation] = useState('');
  const [setupDesignation, setSetupDesignation] = useState('Credit Officer');
  const [setupBusy, setSetupBusy] = useState(false);

  // Payment Callback Simulator State
  const [simPaymentId, setSimPaymentId] = useState('');
  const [simScenario, setSimScenario] = useState<
    'EXACT_MATCH' | 'PARTIAL' | 'MISMATCH_NEEDS_REVIEW' | 'DUPLICATE'
  >('EXACT_MATCH');
  const [lastCallbackId, setLastCallbackId] = useState('');
  const [simRunning, setSimRunning] = useState(false);

  const loadedTabsRef = useRef<Set<LenderTab>>(new Set());
  const [loadingTab, setLoadingTab] = useState<LenderTab | null>(null);

  const triggerRefreshAll = useCallback(() => {
    loadedTabsRef.current.clear();
    setRefreshTick((t) => t + 1);
  }, []);

  const fetchTabEndpoint = useCallback(async (tab: LenderTab) => {
    if (tab === 'overview') {
      const ov = await apiRequest<LenderOverviewPayload>('/lender/overview');
      setOverview(ov);
    } else if (tab === 'borrowers') {
      const bor = await apiRequest<{ borrowers: BorrowerQueueRow[] }>('/lender/borrowers');
      setBorrowers(bor.borrowers);
      setSelectedBizId((prev) => prev || bor.borrowers[0]?.businessId || null);
    } else if (tab === 'applications') {
      const apps = await apiRequest<{ applications: LenderAppRow[] }>('/lender/applications');
      setApplications(apps.applications);
    } else if (tab === 'reconciliation') {
      const rec = await apiRequest<{ payments: ReconciliationRow[] }>(
        '/lender/reconciliation-queue'
      );
      setReconQueue(rec.payments);
      const actionable =
        rec.payments.find((p) => p.status === 'NEEDS_REVIEW' || p.status === 'VENDOR_REPORTED') ||
        rec.payments[0];
      if (actionable) {
        setSimPaymentId((prev) => prev || actionable.id);
        setSelectedReconId((prev) => prev || actionable.id);
      }
    } else if (tab === 'reports') {
      const rep = await apiRequest<PortfolioReportPayload>('/lender/portfolio-reports');
      setPortfolio(rep);
    }
    loadedTabsRef.current.add(tab);
  }, []);

  // On-demand tab data loading: fetch Overview (for KPIs + sidebar badges) and ONLY the active tab
  useEffect(() => {
    if (!institution) return;
    let cancelled = false;
    const tabsToLoad: LenderTab[] = [];
    if (!loadedTabsRef.current.has('overview')) {
      tabsToLoad.push('overview');
    }
    if (activeTab !== 'overview' && !loadedTabsRef.current.has(activeTab)) {
      tabsToLoad.push(activeTab);
    }
    if (tabsToLoad.length === 0) return;

    setLoadingTab(activeTab);
    void Promise.all(tabsToLoad.map((t) => fetchTabEndpoint(t)))
      .catch((err) => {
        if (!cancelled) {
          setBanner({
            tone: 'err',
            text: err instanceof Error ? err.message : 'Failed to load lender workspace.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingTab((prev) => (prev === activeTab ? null : prev));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, fetchTabEndpoint, refreshTick, institution]);

  // Consent-gated summary fetch whenever selectedBizId changes on borrowers tab
  const loadBorrowerSummary = useCallback(async (bizId: string) => {
    setIsLoadingSummary(true);
    setBorrowerSummary(null);
    setConsentDeniedMsg(null);
    try {
      const res = await apiRequest<ConsentedSummaryPayload>(
        `/lender/borrowers/${bizId}/summary`
      );
      setBorrowerSummary(res);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 403 || err.code === 'CONSENT_DENIED')) {
        setConsentDeniedMsg(err.message);
      } else {
        setConsentDeniedMsg(
          err instanceof Error ? err.message : 'Unable to load borrower dossier.'
        );
      }
    } finally {
      setIsLoadingSummary(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'borrowers' && selectedBizId) {
      void loadBorrowerSummary(selectedBizId);
    }
  }, [activeTab, selectedBizId, loadBorrowerSummary, refreshTick]);

  const handleInspectBorrower = useCallback(
    (businessId: string) => {
      setSelectedBizId(businessId);
      navigate('/lender/borrowers');
    },
    [navigate]
  );

  const handleUpdateAppStatus = async (
    appId: string,
    nextStatus:
      | 'UNDER_REVIEW'
      | 'DOCUMENTS_REQUIRED'
      | 'APPROVED'
      | 'SANCTIONED'
      | 'DISBURSED'
      | 'REJECTED',
    options?: {
      annualInterestRatePct?: number;
      processingFeePct?: number;
      decisionReason?: string;
      denialReasonCode?: PathToYesTemplate['code'];
    }
  ) => {
    setBanner(null);
    try {
      await apiRequest(`/lender/applications/${appId}/status`, {
        method: 'PATCH',
        body: {
          nextStatus,
          annualInterestRatePct: options?.annualInterestRatePct ?? 18,
          processingFeePct: options?.processingFeePct ?? 2,
          decisionReason:
            options?.decisionReason ||
            (nextStatus === 'DISBURSED'
              ? 'Sanctioned and net cash disbursed after processing fee deduction.'
              : nextStatus === 'REJECTED'
                ? 'Insufficient current DSCR coverage; build 14 days of cashbook records and reapply.'
                : `Moved to ${nextStatus.replace('_', ' ')} by ${user?.fullName || 'Credit Officer'}.`),
          denialReasonCode:
            nextStatus === 'REJECTED'
              ? options?.denialReasonCode || 'INSUFFICIENT_DSCR'
              : undefined,
        },
      });
      setBanner({ tone: 'ok', text: `Application transitioned to ${nextStatus.replace('_', ' ')}.` });
      triggerRefreshAll();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not update application status.',
      });
    }
  };

  const handleReviewDoc = async (docId: string, reviewStatus: 'VERIFIED' | 'REJECTED') => {
    try {
      await apiRequest(`/lender/documents/${docId}/review`, {
        method: 'PATCH',
        body: { reviewStatus, reviewNote: `Marked ${reviewStatus} by ${user?.fullName}` },
      });
      setBanner({ tone: 'ok', text: `Document marked ${reviewStatus}.` });
      triggerRefreshAll();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Document review failed.',
      });
    }
  };

  const handleDownloadDoc = async (docId: string) => {
    try {
      const signed = await apiRequest<{ signedUrl: string }>(
        `/vault/signed-url?documentId=${encodeURIComponent(docId)}`
      );
      const a = document.createElement('a');
      a.href = signed.signedUrl;
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to fetch signed document link.',
      });
    }
  };

  const handleOfficerResolve = async (
    payment: ReconciliationRow,
    action: 'CONFIRM_EXACT' | 'ALLOCATE_PARTIAL' | 'REVERSE_EXCEPTION'
  ) => {
    setBanner(null);
    try {
      const bankPaise = payment.confirmedAmountPaise;
      if (action !== 'REVERSE_EXCEPTION' && (bankPaise === null || bankPaise === undefined || bankPaise <= 0)) {
        setBanner({
          tone: 'err',
          text: 'No bank credit verified yet; run or wait for provider callback before confirming.',
        });
        return;
      }

      await apiRequest(`/lender/reconciliation/${payment.id}/resolve`, {
        method: 'POST',
        body: {
          action,
          verifiedAmountPaise: action === 'REVERSE_EXCEPTION' ? undefined : bankPaise,
          providerReference:
            action === 'REVERSE_EXCEPTION'
              ? undefined
              : payment.providerCallbackId
                ? payment.referenceNumber
                : undefined,
          officerNote:
            action === 'CONFIRM_EXACT'
              ? 'Bank UTR statement matched; full installment confirmed.'
              : action === 'ALLOCATE_PARTIAL'
                ? 'Partial bank credit verified and allocated fees -> interest -> principal.'
                : 'Reference unverified; reversed to scheduled pending resubmission.',
        },
      });
      setBanner({ tone: 'ok', text: `Officer resolution (${action}) committed and audited.` });
      triggerRefreshAll();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Officer resolution failed.',
      });
      triggerRefreshAll();
    }
  };

  const handleRunCallbackSimulator = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = reconQueue.find((p) => p.id === simPaymentId);
    if (!target) return;
    setSimRunning(true);
    setBanner(null);
    try {
      const cbId =
        simScenario === 'DUPLICATE' && lastCallbackId
          ? lastCallbackId
          : `CB-${Date.now().toString().slice(-6)}`;
      const providerRef =
        simScenario === 'MISMATCH_NEEDS_REVIEW'
          ? `MISMATCH-${target.referenceNumber}`
          : target.referenceNumber;
      const confirmedRupees =
        simScenario === 'PARTIAL'
          ? Math.max(100, Math.round(paiseToInputRupees(target.amountPaise) * 0.5))
          : paiseToInputRupees(target.amountPaise);

      const res = await apiRequest<{ outcome: string; reason: string }>(
        '/payments/provider-callback',
        {
          method: 'POST',
          body: {
            paymentId: target.id,
            providerCallbackId: cbId,
            providerReference: providerRef,
            confirmedAmountRupees: confirmedRupees,
          },
        }
      );
      setLastCallbackId(cbId);
      setBanner({
        tone: res.outcome === 'NEEDS_REVIEW' ? 'err' : 'ok',
        text: `Callback Outcome: ${res.outcome} — ${res.reason}`,
      });
      triggerRefreshAll();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Callback simulator failed.',
      });
    } finally {
      setSimRunning(false);
    }
  };

  const filteredBorrowers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return borrowers;
    return borrowers.filter(
      (b) =>
        b.businessName.toLowerCase().includes(q) ||
        b.vendorName.toLowerCase().includes(q) ||
        b.businessType.toLowerCase().includes(q) ||
        b.location.toLowerCase().includes(q)
    );
  }, [borrowers, searchQuery]);

  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return applications;
    return applications.filter(
      (a) =>
        a.applicationCode.toLowerCase().includes(q) ||
        a.businessName.toLowerCase().includes(q) ||
        (a.vendorName || '').toLowerCase().includes(q) ||
        a.purpose.toLowerCase().includes(q)
    );
  }, [applications, searchQuery]);

  const filteredRecon = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return reconQueue;
    return reconQueue.filter(
      (p) =>
        p.loanCode.toLowerCase().includes(q) ||
        p.businessName.toLowerCase().includes(q) ||
        p.referenceNumber.toLowerCase().includes(q)
    );
  }, [reconQueue, searchQuery]);

  const NAV_ITEMS: Array<{
    id: LenderTab;
    path: string;
    label: string;
    icon: React.ElementType;
    badge?: number;
  }> = [
    { id: 'overview', path: '/lender/overview', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'borrowers',
      path: '/lender/borrowers',
      label: 'Borrower Queue',
      icon: Users,
      badge: borrowers.length || overview?.metrics.totalBorrowersCount,
    },
    {
      id: 'applications',
      path: '/lender/applications',
      label: 'Applications',
      icon: FileCheck2,
      badge: overview?.metrics.pendingApplicationsCount,
    },
    {
      id: 'reconciliation',
      path: '/lender/reconciliation',
      label: 'Reconciliation',
      icon: Scale,
      badge: overview?.metrics.reconciliationExceptionsCount,
    },
    { id: 'reports', path: '/lender/reports', label: 'Portfolio Reports', icon: BarChart3 },
  ];

  const instName = institution?.name || overview?.institution.name || 'Partner Institution';

  if (!institution) {
    return (
      <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-surface-container-lowest border border-outline-border rounded-[24px] p-7 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-fixed/30 text-primary-deep text-xs font-semibold">
              <Landmark className="w-3.5 h-3.5" />
              <span>Fresh Lender Account Setup</span>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="text-xs font-semibold text-on-surface-variant hover:text-on-surface"
            >
              Sign out
            </button>
          </div>
          <div>
            <h1 className="font-display text-2xl font-extrabold text-on-surface">
              Register Your Lending Institution
            </h1>
            <p className="text-sm text-on-surface-variant mt-1.5 leading-relaxed">
              Your lender workspace starts clean with zero demo borrowers. Register your NBFC, MFI,
              or cooperative institution below—or ask a Platform Admin to assign you to an existing
              institution.
            </p>
          </div>
          {banner && (
            <div
              className={`rounded-xl px-4 py-3 text-sm border ${
                banner.tone === 'err'
                  ? 'bg-status-shortfall-bg border-error-crimson/20 text-status-shortfall-text'
                  : 'bg-status-ready-bg border-emerald-500/20 text-status-ready-text'
              }`}
            >
              {banner.text}
            </div>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBanner(null);
              setSetupBusy(true);
              try {
                const session = await apiRequest<any>('/lender/institution', {
                  method: 'POST',
                  body: {
                    name: setupInstName.trim(),
                    registrationCode: setupRegCode.trim(),
                    location: setupLocation.trim(),
                    designation: setupDesignation.trim() || 'Credit Officer',
                  },
                });
                applyAuthSession(session, '/lender/overview');
              } catch (err) {
                setBanner({
                  tone: 'err',
                  text: err instanceof Error ? err.message : 'Failed to register institution.',
                });
              } finally {
                setSetupBusy(false);
              }
            }}
            className="space-y-3.5"
          >
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Institution Name
              </label>
              <input
                type="text"
                required
                value={setupInstName}
                onChange={(e) => setSetupInstName(e.target.value)}
                placeholder="e.g., Sahayata Microfinance Pvt. Ltd."
                className="w-full h-11 rounded-xl border border-outline-border bg-surface-container-low px-3.5 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                  NBFC / MFI Registration Code
                </label>
                <input
                  type="text"
                  required
                  value={setupRegCode}
                  onChange={(e) => setSetupRegCode(e.target.value)}
                  placeholder="e.g., NBFC-MFI-2026-01"
                  className="w-full h-11 rounded-xl border border-outline-border bg-surface-container-low px-3.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                  City / State
                </label>
                <input
                  type="text"
                  required
                  value={setupLocation}
                  onChange={(e) => setSetupLocation(e.target.value)}
                  placeholder="e.g., Pune, Maharashtra"
                  className="w-full h-11 rounded-xl border border-outline-border bg-surface-container-low px-3.5 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Your Designation
              </label>
              <input
                type="text"
                required
                value={setupDesignation}
                onChange={(e) => setSetupDesignation(e.target.value)}
                placeholder="Credit Officer"
                className="w-full h-11 rounded-xl border border-outline-border bg-surface-container-low px-3.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={setupBusy}
              className="w-full h-12 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold text-sm transition-all shadow-md"
            >
              {setupBusy ? 'Creating Institution...' : 'Initialize Clean Lender Desk'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface flex overflow-x-hidden">
      <OfflineIndicator />

      {/* Persistent Midnight Sapphire Desktop Left Rail */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 bg-midnight-surface text-midnight-text-primary flex-col justify-between p-5 border-r border-midnight-border z-40">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-1">
            <div className="w-10 h-10 rounded-xl bg-primary-container text-on-primary flex items-center justify-center shadow-md shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-base font-extrabold text-midnight-text-primary tracking-tight leading-none">
                Samriddhi
              </p>
              <div className="flex items-center gap-1.5 mt-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary-fixed-dim">
                  Lender Console
                </span>
                <span className="px-1.5 py-0.5 rounded bg-midnight-container border border-midnight-border text-[9px] font-bold text-tertiary-soft">
                  DPDP
                </span>
              </div>
            </div>
          </div>

          <nav className="space-y-1" aria-label="Lender console navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-primary-container text-on-primary shadow-md'
                      : 'text-midnight-text-variant hover:bg-midnight-container hover:text-midnight-text-primary'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : item.id === 'reconciliation'
                            ? 'bg-error-crimson/25 text-status-shortfall-bg'
                            : 'bg-midnight-container text-midnight-text-variant'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Officer Profile Card */}
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-midnight-container border border-midnight-border space-y-1">
            <p className="text-xs font-bold text-midnight-text-primary truncate">
              {user?.fullName || 'Credit Officer'}
            </p>
            <p className="text-[11px] text-midnight-text-variant truncate">{instName}</p>
            <p className="text-[10px] text-primary-fixed-dim font-semibold">
              Tenant-Scoped · Audit Logged
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full min-h-[40px] px-3.5 py-2 rounded-xl bg-midnight-container hover:bg-error-crimson/20 text-midnight-text-variant hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors border border-midnight-border"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 min-w-0 flex flex-col">
        {/* Frosted Porcelain Top Bar */}
        <header className="sticky top-0 z-30 bg-surface/90 backdrop-blur-xl border-b border-outline-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 min-h-16 py-2 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="lg:hidden w-8 h-8 rounded-lg bg-midnight-surface text-on-primary flex items-center justify-center shrink-0">
                <Landmark className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-xs sm:text-base font-extrabold text-on-surface leading-snug break-words sm:truncate">
                  {instName}
                </p>
                <p className="text-[11px] text-outline truncate hidden sm:block">
                  {overview?.institution.registrationCode || 'NBFC-MFI'} ·{' '}
                  {overview?.institution.location || 'India'}
                </p>
              </div>
            </div>

            <div className="hidden md:block relative w-72">
              <Search className="w-4 h-4 text-outline absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search borrowers, loans, or UTR"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search borrower, loan code, UTR..."
                className="w-full h-9 pl-9 pr-3.5 bg-surface-container-lowest border border-outline-border rounded-full text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-primary-container"
              />
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={triggerRefreshAll}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-status-confirmed-bg hover:bg-primary-fixed/40 text-status-confirmed-text text-xs font-semibold whitespace-nowrap transition-colors"
                title="Refresh live portfolio data"
              >
                <span className="w-2 h-2 rounded-full bg-primary-container" />
                <span>Refresh Feed</span>
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="lg:hidden min-h-[44px] px-3 py-1.5 text-xs font-semibold text-on-surface-variant hover:text-error-crimson bg-surface-container-lowest border border-outline-border rounded-full inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          {/* Mobile Tab Strip */}
          <div className="lg:hidden flex flex-wrap items-center border-t border-outline-border px-3 py-2 gap-1.5 bg-surface-container-lowest">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.path)}
                className={`min-h-[44px] inline-flex items-center px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-colors ${
                  activeTab === item.id
                    ? 'bg-primary-container text-on-primary'
                    : 'bg-surface text-on-surface-variant'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {banner && (
            <div
              className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
                banner.tone === 'ok'
                  ? 'bg-status-confirmed-bg border-primary-fixed text-status-confirmed-text'
                  : 'bg-status-shortfall-bg border-error-crimson/25 text-status-shortfall-text'
              }`}
            >
              <span>{banner.text}</span>
              <button
                type="button"
                aria-label="Dismiss notification banner"
                onClick={() => setBanner(null)}
                className="p-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && !overview && (
            <div className="space-y-5">
              <LenderTabSkeleton />
              {banner?.tone === 'err' && (
                <button
                  type="button"
                  onClick={triggerRefreshAll}
                  className="px-4 py-2 rounded-full bg-primary-container text-on-primary text-xs font-semibold"
                >
                  Retry loading overview
                </button>
              )}
            </div>
          )}

          <Suspense fallback={<LenderTabSkeleton />}>
            {activeTab === 'overview' && overview && (
              <LenderOverviewTab
                overview={overview}
                onInspectBorrower={handleInspectBorrower}
                onNavigateTab={navigate}
              />
            )}

            {/* BORROWER QUEUE TAB */}
            {activeTab === 'borrowers' &&
              (loadingTab === 'borrowers' && borrowers.length === 0 ? (
                <LenderTabSkeleton />
              ) : (
                <LenderBorrowersTab
                  borrowers={filteredBorrowers}
                  selectedBizId={selectedBizId}
                  onSelectBiz={setSelectedBizId}
                  borrowerSummary={borrowerSummary}
                  consentDeniedMsg={consentDeniedMsg}
                  isLoadingSummary={isLoadingSummary}
                />
              ))}

            {/* APPLICATIONS TAB */}
            {activeTab === 'applications' &&
              (loadingTab === 'applications' && applications.length === 0 ? (
                <LenderTabSkeleton />
              ) : (
                <LenderApplicationsTab
                  applications={filteredApplications}
                  onInspectBorrower={handleInspectBorrower}
                  onUpdateAppStatus={handleUpdateAppStatus}
                  onReviewDoc={handleReviewDoc}
                  onDownloadDoc={handleDownloadDoc}
                />
              ))}

            {/* RECONCILIATION TAB */}
            {activeTab === 'reconciliation' &&
              (loadingTab === 'reconciliation' && reconQueue.length === 0 ? (
                <LenderTabSkeleton />
              ) : (
                <LenderReconciliationTab
                  reconQueue={filteredRecon}
                  selectedReconId={selectedReconId}
                  onSelectRecon={setSelectedReconId}
                  onOfficerResolve={handleOfficerResolve}
                  simPaymentId={simPaymentId}
                  onChangeSimPaymentId={setSimPaymentId}
                  simScenario={simScenario}
                  onChangeSimScenario={setSimScenario}
                  simRunning={simRunning}
                  onRunSimulator={handleRunCallbackSimulator}
                />
              ))}

            {/* PORTFOLIO REPORTS TAB */}
            {activeTab === 'reports' &&
              (!portfolio ? (
                <LenderTabSkeleton />
              ) : (
                <LenderReportsTab
                  portfolio={portfolio}
                  searchQuery={searchQuery}
                  onInspectBorrower={handleInspectBorrower}
                  onExportNotice={(msg) => setBanner({ tone: 'ok', text: msg })}
                />
              ))}
          </Suspense>
        </main>
      </div>
    </div>
  );
};

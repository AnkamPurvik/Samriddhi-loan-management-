import React, { useEffect, useState, useCallback } from 'react';
import {
  LayoutDashboard,
  Users,
  FileCheck2,
  Scale,
  BarChart3,
  LogOut,
  ShieldAlert,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  Play,
  Download,
  X,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest, ApiError, formatPaise, paiseToInputRupees } from '../lib/apiClient';
import { OfflineIndicator } from './PWAControls';

type LenderTab = 'overview' | 'borrowers' | 'applications' | 'reconciliation' | 'reports';

interface LenderOverviewPayload {
  institution: { id: string; name: string; registrationCode: string; location: string };
  metrics: {
    activeLoansCount: number;
    totalOutstandingPaise: number;
    pendingApplicationsCount: number;
    reconciliationExceptionsCount: number;
    awaitingConfirmationCount: number;
    activeConsentsCount: number;
  };
}

interface BorrowerQueueRow {
  businessId: string;
  vendorId: string;
  vendorName: string;
  mobile: string;
  businessName: string;
  businessType: string;
  location: string;
  operatingYears: number;
  hasActiveConsent: boolean;
  consentStatus: string;
  consentPurpose: string | null;
  activeLoansCount: number;
  outstandingPrincipalPaise: number;
  openApplicationsCount: number;
}

interface ConsentedSummaryPayload {
  consent: {
    id: string;
    purpose: string;
    expiresAt: string;
    returnedFields: string[];
    blockedFields: string[];
  };
  business: {
    id: string;
    businessName: string;
    businessType: string;
    location: string;
    operatingYears: number;
  };
  filteredSummary: {
    totalIncomePaise: number | null;
    upiIncomePaise: number | null;
    cashIncomePaise: number | null;
    totalOperatingExpensePaise: number | null;
    netBusinessCashFlowPaise: number | null;
    totalHouseholdDrawPaise: number | null;
    householdPrivacyRedacted: boolean;
    readiness: {
      level: string;
      label: string;
      reasonCodes: string[];
      dataConfidence: { recordedDays: number; windowDays: number; qualityGrade: string };
      conservativeRepaymentGapPaise: number;
      expectedRepaymentGapPaise: number;
    } | null;
    repaymentHistory: {
      loans: Array<{
        id: string;
        loanCode: string;
        sanctionedPrincipalPaise: number;
        outstandingPrincipalPaise: number;
        status: string;
      }>;
      payments: Array<{
        id: string;
        paymentDate: string;
        amountPaise: number;
        status: string;
        referenceNumber: string;
      }>;
    } | null;
  };
}

interface LenderAppRow {
  id: string;
  applicationCode: string;
  businessName: string;
  requestedAmountPaise: number;
  tenureMonths: number;
  purpose: string;
  status: string;
  decisionReason?: string | null;
  documents: Array<{
    id: string;
    documentType: string;
    fileName: string;
    reviewStatus: string;
  }>;
}

interface ReconciliationRow {
  id: string;
  loanId: string;
  loanCode: string;
  businessName: string;
  installmentNumber: number | null;
  scheduledDuePaise: number | null;
  amountPaise: number;
  confirmedAmountPaise?: number | null;
  paymentDate: string;
  paymentMode: string;
  referenceNumber: string;
  status: string;
  reconciliationNote?: string | null;
}

interface PortfolioReportPayload {
  generatedAt: string;
  totals: {
    loansCount: number;
    totalSanctionedPaise: number;
    totalDisbursedPaise: number;
    totalOutstandingPaise: number;
    totalCollectedPaise: number;
    repaymentCompletionPct: number;
    exceptionsOpenCount: number;
  };
  loans: Array<{
    id: string;
    loanCode: string;
    loanPurpose: string;
    sanctionedPrincipalPaise: number;
    disbursedAmountPaise: number;
    outstandingPrincipalPaise: number;
    status: string;
  }>;
}

export const LenderWorkspace: React.FC = () => {
  const { route, navigate, user, institution, logout } = usePlatform();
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
  const [applications, setApplications] = useState<LenderAppRow[]>([]);
  const [reconQueue, setReconQueue] = useState<ReconciliationRow[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioReportPayload | null>(null);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Payment Callback Simulator State
  const [simPaymentId, setSimPaymentId] = useState('');
  const [simScenario, setSimScenario] = useState<
    'EXACT_MATCH' | 'PARTIAL' | 'MISMATCH_NEEDS_REVIEW' | 'DUPLICATE'
  >('EXACT_MATCH');
  const [lastCallbackId, setLastCallbackId] = useState('');
  const [simRunning, setSimRunning] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [ov, bor, apps, rec, rep] = await Promise.all([
        apiRequest<LenderOverviewPayload>('/lender/overview'),
        apiRequest<{ borrowers: BorrowerQueueRow[] }>('/lender/borrowers'),
        apiRequest<{ applications: LenderAppRow[] }>('/lender/applications'),
        apiRequest<{ payments: ReconciliationRow[] }>('/lender/reconciliation-queue'),
        apiRequest<PortfolioReportPayload>('/lender/portfolio-reports'),
      ]);
      setOverview(ov);
      setBorrowers(bor.borrowers);
      setApplications(apps.applications);
      setReconQueue(rec.payments);
      setPortfolio(rep);

      if (!selectedBizId && bor.borrowers[0]) {
        setSelectedBizId(bor.borrowers[0].businessId);
      }
      if (!simPaymentId) {
        const actionable =
          rec.payments.find((p) => p.status === 'VENDOR_REPORTED' || p.status === 'NEEDS_REVIEW') ||
          rec.payments[0];
        if (actionable) setSimPaymentId(actionable.id);
      }
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to load lender workspace.',
      });
    }
  }, [selectedBizId, simPaymentId]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData, refreshTick]);

  // Consent-gated summary fetch whenever selectedBizId changes or on borrowers tab
  const loadBorrowerSummary = useCallback(async (bizId: string) => {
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
        setConsentDeniedMsg(err instanceof Error ? err.message : 'Unable to load borrower dossier.');
      }
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'borrowers' && selectedBizId) {
      void loadBorrowerSummary(selectedBizId);
    }
  }, [activeTab, selectedBizId, loadBorrowerSummary, refreshTick]);

  const handleUpdateAppStatus = async (
    appId: string,
    nextStatus: 'UNDER_REVIEW' | 'APPROVED' | 'SANCTIONED' | 'DISBURSED' | 'REJECTED'
  ) => {
    setBanner(null);
    try {
      await apiRequest(`/lender/applications/${appId}/status`, {
        method: 'PATCH',
        body: {
          nextStatus,
          decisionReason:
            nextStatus === 'DISBURSED'
              ? 'Sanctioned and net cash disbursed after processing fee deduction.'
              : nextStatus === 'REJECTED'
                ? 'Insufficient current DSCR coverage; build 14 days of cashbook records and reapply.'
                : `Moved to ${nextStatus.replace('_', ' ')} by ${user?.fullName || 'Credit Officer'}.`,
          denialReasonCode: nextStatus === 'REJECTED' ? 'INSUFFICIENT_DSCR' : undefined,
        },
      });
      setBanner({ tone: 'ok', text: `Application transitioned to ${nextStatus}.` });
      setRefreshTick((t) => t + 1);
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
      setRefreshTick((t) => t + 1);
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
      const verifiedRupees =
        action === 'ALLOCATE_PARTIAL'
          ? Math.max(100, Math.round(paiseToInputRupees(payment.amountPaise) * 0.6))
          : paiseToInputRupees(payment.amountPaise);

      await apiRequest(`/lender/reconciliation/${payment.id}/resolve`, {
        method: 'POST',
        body: {
          action,
          verifiedAmountRupees: action === 'REVERSE_EXCEPTION' ? undefined : verifiedRupees,
          officerNote:
            action === 'CONFIRM_EXACT'
              ? 'Bank UTR statement matched; full installment confirmed.'
              : action === 'ALLOCATE_PARTIAL'
                ? 'Partial bank credit verified and allocated fees -> interest -> principal.'
                : 'Reference unverified; reversed to scheduled pending resubmission.',
        },
      });
      setBanner({ tone: 'ok', text: `Officer action (${action}) committed and audited.` });
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Officer resolution failed.',
      });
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
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Callback simulator failed.',
      });
    } finally {
      setSimRunning(false);
    }
  };

  const NAV_ITEMS: Array<{ id: LenderTab; path: string; label: string; icon: React.ElementType }> =
    [
      { id: 'overview', path: '/lender/overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'borrowers', path: '/lender/borrowers', label: 'Borrower Queue', icon: Users },
      { id: 'applications', path: '/lender/applications', label: 'Applications', icon: FileCheck2 },
      {
        id: 'reconciliation',
        path: '/lender/reconciliation',
        label: 'Reconciliation',
        icon: Scale,
      },
      { id: 'reports', path: '/lender/reports', label: 'Portfolio Reports', icon: BarChart3 },
    ];

  return (
    <div className="min-h-screen bg-[#FBFBF9] text-[#17211C] flex flex-col">
      <OfflineIndicator />

      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FBFBF9]/95 backdrop-blur-sm border-b border-[#E5E3DC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-xl font-bold text-[#0F4C3A] font-editorial whitespace-nowrap">
              Samriddhi
            </span>
            <span className="text-xs text-[#5A655E] truncate">
              Lender Workspace · {institution?.name || overview?.institution.name || 'Institution'}
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.path)}
                className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  activeTab === item.id
                    ? 'bg-[#0F4C3A] text-white'
                    : 'text-[#4A5550] hover:bg-[#F4F3EE]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => void logout()}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-[#4A5550] hover:text-[#A63A1F] hover:bg-[#F4F3EE] rounded-lg inline-flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>

        {/* Mobile sub-nav strip */}
        <div className="md:hidden flex overflow-x-auto border-t border-[#E5E3DC] px-2 py-1.5 gap-1">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.path)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                activeTab === item.id ? 'bg-[#0F4C3A] text-white' : 'text-[#5A655E]'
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
            className={`p-3.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
              banner.tone === 'ok'
                ? 'bg-[#F0F7F4] border-[#C8E0D6] text-[#0F4C3A]'
                : 'bg-[#FDF2EF] border-[#F0C8BE] text-[#A63A1F]'
            }`}
          >
            <span>{banner.text}</span>
            <button type="button" onClick={() => setBanner(null)} className="p-1">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && overview && (
          <div className="space-y-6">
            <div>
              <p className="text-xs font-medium text-[#5A655E]">
                Institution-Scoped Dashboard · {overview.institution.registrationCode} ·{' '}
                {overview.institution.location}
              </p>
              <h1 className="text-2xl font-semibold text-[#17211C] font-editorial mt-0.5">
                {overview.institution.name}
              </h1>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
                <p className="text-xs text-[#5A655E]">Total Outstanding Principal</p>
                <p className="text-3xl font-semibold font-mono-num tabular-nums text-[#17211C] mt-1">
                  {formatPaise(overview.metrics.totalOutstandingPaise)}
                </p>
                <p className="text-xs text-[#5A655E] mt-2">
                  Across {overview.metrics.activeLoansCount} active disbursed loans
                </p>
              </div>
              <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
                <p className="text-xs text-[#5A655E]">Reconciliation Exceptions</p>
                <p className="text-3xl font-semibold font-mono-num tabular-nums text-[#A63A1F] mt-1">
                  {overview.metrics.reconciliationExceptionsCount}
                </p>
                <p className="text-xs text-[#5A655E] mt-2">
                  {overview.metrics.awaitingConfirmationCount} vendor-reported payments awaiting
                  confirmation
                </p>
              </div>
              <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
                <p className="text-xs text-[#5A655E]">Pending Applications &amp; Consents</p>
                <p className="text-3xl font-semibold font-mono-num tabular-nums text-[#0F4C3A] mt-1">
                  {overview.metrics.pendingApplicationsCount} apps ·{' '}
                  {overview.metrics.activeConsentsCount} consents
                </p>
                <p className="text-xs text-[#5A655E] mt-2">
                  All borrower dossiers strictly enforce DPDP consent checks
                </p>
              </div>
            </div>
          </div>
        )}

        {/* BORROWER QUEUE & CONSENT-GATED ACCOUNT */}
        {activeTab === 'borrowers' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 space-y-3">
              <h2 className="text-base font-semibold text-[#17211C]">
                Institution Borrowers ({borrowers.length})
              </h2>
              {borrowers.map((b) => (
                <button
                  key={b.businessId}
                  type="button"
                  onClick={() => setSelectedBizId(b.businessId)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors ${
                    selectedBizId === b.businessId
                      ? 'bg-[#F0F7F4] border-[#0F4C3A]'
                      : 'bg-white border-[#E5E3DC] hover:border-[#0F4C3A]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#17211C]">{b.businessName}</span>
                    <span
                      className={`font-semibold ${
                        b.hasActiveConsent ? 'text-[#0F4C3A]' : 'text-[#A63A1F]'
                      }`}
                    >
                      {b.hasActiveConsent ? 'Consented' : 'No Consent'}
                    </span>
                  </div>
                  <p className="text-xs text-[#5A655E] mt-1">
                    {b.vendorName} · {b.businessType} · {b.location}
                  </p>
                  <p className="text-xs font-mono-num text-[#4A5550] mt-2">
                    Outstanding: {formatPaise(b.outstandingPrincipalPaise)} ({b.activeLoansCount}{' '}
                    loans)
                  </p>
                </button>
              ))}
            </div>

            <div className="lg:col-span-8">
              {consentDeniedMsg ? (
                <div className="bg-[#FDF2EF] border border-[#F0C8BE] rounded-xl p-6 space-y-2">
                  <div className="flex items-center gap-2 text-[#A63A1F] font-semibold text-base">
                    <ShieldAlert className="w-5 h-5" />
                    <span>Access Blocked by Server Consent Guard (403)</span>
                  </div>
                  <p className="text-xs text-[#7C2D12] leading-relaxed">{consentDeniedMsg}</p>
                  <p className="text-xs text-[#7C2D12]">
                    This denied read attempt has been permanently logged in{' '}
                    <code>consent_access_events</code> and is visible to the vendor in V4 Reports.
                  </p>
                </div>
              ) : borrowerSummary ? (
                <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E5E3DC]">
                    <div>
                      <p className="text-xs text-[#0F4C3A] font-semibold">
                        Active Consent · {borrowerSummary.consent.purpose.replace(/_/g, ' ')} ·
                        Expires {new Date(borrowerSummary.consent.expiresAt).toLocaleDateString()}
                      </p>
                      <h2 className="text-xl font-semibold text-[#17211C] mt-0.5">
                        {borrowerSummary.business.businessName}
                      </h2>
                    </div>
                    <span className="text-xs text-[#5A655E]">
                      Returned: {borrowerSummary.consent.returnedFields.length} scopes
                    </span>
                  </div>

                  {borrowerSummary.filteredSummary.householdPrivacyRedacted && (
                    <div className="p-3.5 bg-[#FDF8EE] border border-[#EED8B5] rounded-lg text-xs text-[#9A5B13] flex items-center gap-2">
                      <EyeOff className="w-4 h-4 shrink-0" />
                      <span>
                        <strong>Household Privacy Firewall Active:</strong> Personal &amp; family
                        withdrawals are strictly excluded from this lender payload by vendor
                        consent.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3.5 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg">
                      <p className="text-[#5A655E]">Consented Earned Revenue</p>
                      <p className="text-lg font-semibold font-mono-num tabular-nums text-[#17211C] mt-1">
                        {formatPaise(borrowerSummary.filteredSummary.totalIncomePaise)}
                      </p>
                      <p className="text-[11px] text-[#5A655E]">
                        UPI {formatPaise(borrowerSummary.filteredSummary.upiIncomePaise)} · Cash{' '}
                        {formatPaise(borrowerSummary.filteredSummary.cashIncomePaise)}
                      </p>
                    </div>
                    <div className="p-3.5 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg">
                      <p className="text-[#5A655E]">Operating Expenses</p>
                      <p className="text-lg font-semibold font-mono-num tabular-nums text-[#17211C] mt-1">
                        {formatPaise(borrowerSummary.filteredSummary.totalOperatingExpensePaise)}
                      </p>
                    </div>
                    <div className="p-3.5 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg">
                      <p className="text-[#5A655E]">Net Business Cash Flow</p>
                      <p className="text-lg font-semibold font-mono-num tabular-nums text-[#0F4C3A] mt-1">
                        {formatPaise(borrowerSummary.filteredSummary.netBusinessCashFlowPaise)}
                      </p>
                    </div>
                  </div>

                  {borrowerSummary.filteredSummary.readiness && (
                    <div className="p-4 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#17211C]">
                          Repayment Readiness:{' '}
                          {borrowerSummary.filteredSummary.readiness.label}
                        </span>
                        <span className="font-mono-num text-[#5A655E]">
                          Data Grade:{' '}
                          {borrowerSummary.filteredSummary.readiness.dataConfidence.qualityGrade} (
                          {borrowerSummary.filteredSummary.readiness.dataConfidence.recordedDays}/
                          {borrowerSummary.filteredSummary.readiness.dataConfidence.windowDays}{' '}
                          days)
                        </span>
                      </div>
                      <p className="text-[#5A655E]">
                        Expected Gap:{' '}
                        {formatPaise(
                          borrowerSummary.filteredSummary.readiness.expectedRepaymentGapPaise
                        )}{' '}
                        · Conservative Gap:{' '}
                        {formatPaise(
                          borrowerSummary.filteredSummary.readiness.conservativeRepaymentGapPaise
                        )}
                      </p>
                    </div>
                  )}

                  {borrowerSummary.filteredSummary.repaymentHistory && (
                    <div className="pt-2 space-y-2.5 text-xs">
                      <p className="font-semibold text-[#17211C]">
                        Consented Repayment History (
                        {borrowerSummary.filteredSummary.repaymentHistory.loans.length} loans ·{' '}
                        {borrowerSummary.filteredSummary.repaymentHistory.payments.length} payments)
                      </p>
                      <div className="divide-y divide-[#E5E3DC] border border-[#E5E3DC] rounded-lg">
                        {borrowerSummary.filteredSummary.repaymentHistory.payments.map((p) => (
                          <div
                            key={p.id}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                          >
                            <span className="font-mono-num text-[#17211C]">
                              {p.paymentDate} · {p.referenceNumber}
                            </span>
                            <span className="font-mono-num tabular-nums font-semibold">
                              {formatPaise(p.amountPaise)} · {p.status.replace('_', ' ')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 text-xs text-[#5A655E]">
                  Select a borrower from the queue to inspect their consent-filtered account.
                </div>
              )}
            </div>
          </div>
        )}

        {/* APPLICATIONS PIPELINE */}
        {activeTab === 'applications' && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-[#17211C]">
              Loan Applications Pipeline ({applications.length})
            </h2>
            {applications.map((app) => (
              <div
                key={app.id}
                className="bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E3DC]">
                  <div>
                    <p className="text-xs text-[#5A655E]">
                      {app.applicationCode} · {app.businessName} · {app.tenureMonths} months ·
                      Status: <strong className="text-[#17211C]">{app.status}</strong>
                    </p>
                    <h3 className="text-base font-semibold text-[#17211C] mt-0.5">
                      {formatPaise(app.requestedAmountPaise)} — {app.purpose}
                    </h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {app.status !== 'DISBURSED' && app.status !== 'REJECTED' && (
                      <>
                        {app.status !== 'APPROVED' && app.status !== 'SANCTIONED' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateAppStatus(app.id, 'APPROVED')}
                            className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-[#0F4C3A] bg-[#F0F7F4] rounded-lg"
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleUpdateAppStatus(app.id, 'DISBURSED')}
                          className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-[#0F4C3A] rounded-lg"
                        >
                          Disburse Loan
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateAppStatus(app.id, 'REJECTED')}
                          className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-[#A63A1F] bg-[#FDF2EF] rounded-lg"
                        >
                          Decline
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#5A655E]">
                    Uploaded Documents ({app.documents.length})
                  </p>
                  <div className="divide-y divide-[#E5E3DC] border border-[#E5E3DC] rounded-lg">
                    {app.documents.map((d) => (
                      <div
                        key={d.id}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-medium text-[#17211C]">{d.fileName}</span>
                          <span className="text-[#5A655E]">
                            {' '}
                            · {d.documentType} · {d.reviewStatus}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleDownloadDoc(d.id)}
                            className="text-xs font-semibold text-[#0F4C3A] inline-flex items-center gap-1 hover:underline"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Signed View</span>
                          </button>
                          {d.reviewStatus === 'PENDING' && (
                            <button
                              type="button"
                              onClick={() => handleReviewDoc(d.id, 'VERIFIED')}
                              className="px-2.5 py-1 text-xs font-semibold text-[#0F4C3A] bg-[#F0F7F4] rounded"
                            >
                              Verify
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* RECONCILIATION QUEUE + PAYMENT CALLBACK SIMULATOR */}
        {activeTab === 'reconciliation' && (
          <div className="space-y-6">
            {/* Built-in Payment Callback Simulator */}
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-4">
              <div className="pb-3 border-b border-[#E5E3DC]">
                <h2 className="text-base font-semibold text-[#17211C] flex items-center gap-2">
                  <Play className="w-4 h-4 text-[#0F4C3A]" />
                  <span>Payment Provider Callback Simulator (3-Way Match Engine)</span>
                </h2>
                <p className="text-xs text-[#5A655E]">
                  Dispatch a signed provider callback to test Exact Confirmation, Partial Allocation
                  (Fees → Interest → Principal), Reference Mismatch Exception, or Duplicate
                  Idempotency.
                </p>
              </div>
              <form
                onSubmit={handleRunCallbackSimulator}
                className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs"
              >
                <div className="md:col-span-5">
                  <label className="block font-medium text-[#4A5550] mb-1">Target Payment</label>
                  <select
                    value={simPaymentId}
                    onChange={(e) => setSimPaymentId(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 border border-[#E5E3DC] rounded-lg bg-white"
                  >
                    {reconQueue.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.loanCode} · {p.referenceNumber} · {formatPaise(p.amountPaise)} (
                        {p.status})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-4">
                  <label className="block font-medium text-[#4A5550] mb-1">
                    Simulated Provider Outcome
                  </label>
                  <select
                    value={simScenario}
                    onChange={(e) =>
                      setSimScenario(
                        e.target.value as
                          | 'EXACT_MATCH'
                          | 'PARTIAL'
                          | 'MISMATCH_NEEDS_REVIEW'
                          | 'DUPLICATE'
                      )
                    }
                    className="w-full min-h-[42px] px-3 py-2 border border-[#E5E3DC] rounded-lg bg-white"
                  >
                    <option value="EXACT_MATCH">Exact Match → CONFIRMED</option>
                    <option value="PARTIAL">Short Settlement (50%) → PARTIAL</option>
                    <option value="MISMATCH_NEEDS_REVIEW">
                      UTR Mismatch → NEEDS_REVIEW Exception
                    </option>
                    <option value="DUPLICATE">
                      Replay Last Callback ID → DUPLICATE_IGNORED
                    </option>
                  </select>
                </div>
                <div className="md:col-span-3 flex items-end">
                  <button
                    type="submit"
                    disabled={simRunning || !simPaymentId}
                    className="w-full min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg disabled:opacity-60"
                  >
                    {simRunning ? 'Dispatching...' : 'Dispatch Callback'}
                  </button>
                </div>
              </form>
            </div>

            {/* Reconciliation Queue Table */}
            <div className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
              <div className="p-5 border-b border-[#E5E3DC]">
                <h2 className="text-base font-semibold text-[#17211C]">
                  Repayment Reconciliation Queue ({reconQueue.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#FBFBF9] border-b border-[#E5E3DC] text-[#5A655E]">
                      <th className="py-3 px-4 font-semibold">Loan &amp; Business</th>
                      <th className="py-3 px-4 font-semibold">Reference &amp; Note</th>
                      <th className="py-3 px-4 font-semibold text-right">Amount</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Officer Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E3DC]">
                    {reconQueue.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#17211C]">{p.loanCode}</p>
                          <p className="text-[11px] text-[#5A655E]">
                            {p.businessName} · {p.paymentDate}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-mono-num font-medium text-[#17211C]">
                            {p.referenceNumber} ({p.paymentMode})
                          </p>
                          {p.reconciliationNote && (
                            <p className="text-[11px] text-[#5A655E] mt-0.5">
                              {p.reconciliationNote}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num tabular-nums font-semibold">
                          {formatPaise(p.amountPaise)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-semibold">
                          <span
                            className={
                              p.status === 'CONFIRMED'
                                ? 'text-[#0F4C3A]'
                                : p.status === 'NEEDS_REVIEW'
                                  ? 'text-[#A63A1F]'
                                  : 'text-[#9A5B13]'
                            }
                          >
                            {p.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {(p.status === 'VENDOR_REPORTED' || p.status === 'NEEDS_REVIEW') && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOfficerResolve(p, 'CONFIRM_EXACT')}
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-[#0F4C3A] rounded"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOfficerResolve(p, 'ALLOCATE_PARTIAL')}
                                className="px-2.5 py-1 text-xs font-semibold text-[#9A5B13] bg-[#FDF8EE] border border-[#EED8B5] rounded"
                              >
                                Partial
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOfficerResolve(p, 'REVERSE_EXCEPTION')}
                                className="px-2.5 py-1 text-xs font-semibold text-[#A63A1F] bg-[#FDF2EF] rounded"
                              >
                                Reverse
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* PORTFOLIO REPORTS */}
        {activeTab === 'reports' && portfolio && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold text-[#17211C]">
              Institution Portfolio Performance Report
            </h2>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
                <p className="text-[#5A655E]">Total Sanctioned</p>
                <p className="text-2xl font-semibold font-mono-num tabular-nums mt-1">
                  {formatPaise(portfolio.totals.totalSanctionedPaise)}
                </p>
              </div>
              <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
                <p className="text-[#5A655E]">Net Disbursed</p>
                <p className="text-2xl font-semibold font-mono-num tabular-nums mt-1">
                  {formatPaise(portfolio.totals.totalDisbursedPaise)}
                </p>
              </div>
              <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
                <p className="text-[#5A655E]">Confirmed Collections</p>
                <p className="text-2xl font-semibold font-mono-num tabular-nums text-[#0F4C3A] mt-1">
                  {formatPaise(portfolio.totals.totalCollectedPaise)}
                </p>
              </div>
              <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
                <p className="text-[#5A655E]">Installment Completion</p>
                <p className="text-2xl font-semibold font-mono-num tabular-nums mt-1">
                  {portfolio.totals.repaymentCompletionPct}%
                </p>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

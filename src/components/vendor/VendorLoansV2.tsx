import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Landmark,
  Plus,
  FileUp,
  Download,
  CheckCircle2,
  Clock,
  AlertTriangle,
  X,
  ShieldCheck,
  Award,
  Wallet,
  Sparkles,
  FileText,
  ArrowRight,
} from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { apiRequest, formatPaise, paiseToInputRupees } from '../../lib/apiClient';
import { computeKfsPreview, PATH_TO_YES_TEMPLATES } from '../../utils/lenderAnalytics';

interface LoanScheduleRow {
  id: string;
  installmentNumber: number;
  dueDate: string;
  principalDuePaise: number;
  interestDuePaise: number;
  feesDuePaise: number;
  totalDuePaise: number;
  paidTotalPaise: number;
  status: string;
}

interface LoanPaymentRow {
  id: string;
  amountPaise: number;
  confirmedAmountPaise?: number | null;
  paymentDate: string;
  paymentMode: string;
  referenceNumber: string;
  status: string;
  reconciliationNote?: string | null;
  allocations: Array<{
    id: string;
    scheduleId: string;
    allocatedFeesPaise: number;
    allocatedInterestPaise: number;
    allocatedPrincipalPaise: number;
    allocatedTotalPaise: number;
  }>;
}

interface LoanRecord {
  id: string;
  loanCode: string;
  lenderName: string;
  loanPurpose: string;
  loanStructure: string;
  interestMethod: string;
  sanctionedPrincipalPaise: number;
  processingFeePaise: number;
  disbursedAmountPaise: number;
  outstandingPrincipalPaise: number;
  annualInterestRatePct: string;
  tenureMonths: number;
  frequency: string;
  status: string;
  sourceType: string;
  disbursedDate?: string | null;
  termsVersions: Array<{
    id: string;
    versionNumber: number;
    effectiveFrom: string;
    termsSnapshot: {
      effectiveAprPct: number;
      totalInterestPaise: number;
      totalPaybackPaise: number;
    };
  }>;
  schedule: LoanScheduleRow[];
  payments: LoanPaymentRow[];
  sourceEvidence: Array<{
    id: string;
    evidenceType: string;
    verificationSource: string;
    verifiedStatus: string;
  }>;
}

interface LoanAppRecord {
  id: string;
  applicationCode: string;
  institutionName: string;
  requestedAmountPaise: number;
  tenureMonths: number;
  purpose: string;
  status: string;
  decisionReason?: string | null;
  denialReasonCode?: string | null;
  documents: Array<{
    id: string;
    documentType: string;
    fileName: string;
    reviewStatus: string;
    sizeBytes: number;
  }>;
  stateHistory: Array<{
    id: string;
    toStatus: string;
    note?: string | null;
    createdAt: string;
  }>;
}

interface PublicInstitution {
  id: string;
  name: string;
  location: string;
  products: Array<{
    id: string;
    name: string;
    annualInterestRatePct: string;
    processingFeePct: string;
    minAmountPaise: number;
    maxAmountPaise: number;
  }>;
}

const APP_STAGES = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'SANCTIONED', 'DISBURSED'];

function getStageIndex(status: string): number {
  const idx = APP_STAGES.indexOf(status);
  return idx >= 0 ? idx : 1;
}

export const VendorLoansV2: React.FC = () => {
  const { activeBusinessId, dataRevision, bumpDataRevision } = usePlatform();
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);
  const [applications, setApplications] = useState<LoanAppRecord[]>([]);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [institutions, setInstitutions] = useState<PublicInstitution[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Add Existing Loan Modal
  const [showAddLoan, setShowAddLoan] = useState(false);
  const [lenderName, setLenderName] = useState('');
  const [loanPurpose, setLoanPurpose] = useState('Working Capital & Stock');
  const [principalRupees, setPrincipalRupees] = useState('25000');
  const [interestPct, setInterestPct] = useState('18');
  const [tenureMonths, setTenureMonths] = useState('6');
  const [feePct, setFeePct] = useState('2');
  const [disbursedDate, setDisbursedDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Record Payment Modal
  const [payTarget, setPayTarget] = useState<{ loan: LoanRecord; sched?: LoanScheduleRow } | null>(
    null
  );
  const [payAmountRupees, setPayAmountRupees] = useState('');
  const [payMode, setPayMode] = useState<'UPI' | 'CASH' | 'BANK_TRANSFER'>('UPI');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));

  // New Loan Application Modal
  const [showNewApp, setShowNewApp] = useState(false);
  const [appInstId, setAppInstId] = useState('');
  const [appProductId, setAppProductId] = useState('');
  const [appAmountRupees, setAppAmountRupees] = useState('35000');
  const [appTenure, setAppTenure] = useState('6');
  const [appPurpose, setAppPurpose] = useState('Festival inventory expansion');
  const [appEquipRupees, setAppEquipRupees] = useState('0');
  const [appInventoryRupees, setAppInventoryRupees] = useState('25000');
  const [appWorkingCapRupees, setAppWorkingCapRupees] = useState('10000');
  const [uploadDocType, setUploadDocType] = useState<
    'BANK_STATEMENT' | 'SHOP_LICENSE' | 'GST_RETURN' | 'INVOICE_BATCH' | 'KYC_ID'
  >('BANK_STATEMENT');

  const loadData = useCallback(async () => {
    if (!activeBusinessId) return;
    setLoading(true);
    try {
      const [loansRes, appsRes, instRes] = await Promise.all([
        apiRequest<{ loans: LoanRecord[] }>(`/businesses/${activeBusinessId}/loans`),
        apiRequest<{ applications: LoanAppRecord[] }>(
          `/businesses/${activeBusinessId}/loan-applications`
        ),
        apiRequest<{ institutions: PublicInstitution[] }>('/institutions/public'),
      ]);
      setLoans(loansRes.loans);
      setSelectedLoanId((prev) =>
        prev && loansRes.loans.some((l) => l.id === prev) ? prev : loansRes.loans[0]?.id || null
      );
      setApplications(appsRes.applications);
      setSelectedAppId((prev) =>
        prev && appsRes.applications.some((a) => a.id === prev)
          ? prev
          : appsRes.applications[0]?.id || null
      );
      setInstitutions(instRes.institutions);
      if (!appInstId && instRes.institutions[0]) {
        setAppInstId(instRes.institutions[0].id);
        setAppProductId(instRes.institutions[0].products[0]?.id || '');
      }
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to load loans.',
      });
    } finally {
      setLoading(false);
    }
  }, [activeBusinessId, appInstId]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataRevision]);

  const handleAddExistingLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId) return;
    setBanner(null);
    try {
      await apiRequest('/loans', {
        method: 'POST',
        body: {
          businessId: activeBusinessId,
          lenderName: lenderName.trim(),
          loanPurpose: loanPurpose.trim(),
          sanctionedPrincipalRupees: Number(principalRupees),
          processingFeePct: Number(feePct),
          annualInterestRatePct: Number(interestPct),
          tenureMonths: Number(tenureMonths),
          frequency: 'MONTHLY',
          disbursedDate,
        },
      });
      setShowAddLoan(false);
      setLenderName('');
      setBanner({
        tone: 'ok',
        text: 'Existing loan added with versioned terms snapshot and exact paise repayment schedule.',
      });
      bumpDataRevision();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not add existing loan.',
      });
    }
  };

  const handleReportPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setBanner(null);
    try {
      const res = await apiRequest<{ notice: string }>('/payments', {
        method: 'POST',
        body: {
          loanId: payTarget.loan.id,
          scheduleId: payTarget.sched?.id,
          amountRupees: Number(payAmountRupees),
          paymentDate: payDate,
          paymentMode: payMode,
          referenceNumber: payRef.trim() || `UTR-${Date.now().toString().slice(-6)}`,
          idempotencyKey: `pmt-${payTarget.loan.id.slice(0, 6)}-${Date.now()}`,
        },
      });
      setPayTarget(null);
      setBanner({ tone: 'ok', text: res.notice });
      bumpDataRevision();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to record payment.',
      });
    }
  };

  const handleCreateApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId || !appInstId) return;
    setBanner(null);
    try {
      await apiRequest('/loan-applications', {
        method: 'POST',
        body: {
          businessId: activeBusinessId,
          institutionId: appInstId,
          productId: appProductId || undefined,
          requestedAmountRupees: Number(appAmountRupees),
          tenureMonths: Number(appTenure),
          purpose: appPurpose.trim(),
          equipmentRupees: Math.max(0, Number(appEquipRupees) || 0),
          inventoryRupees: Math.max(0, Number(appInventoryRupees) || 0),
          workingCapitalRupees: Math.max(0, Number(appWorkingCapRupees) || 0),
          submitImmediately: true,
        },
      });
      setShowNewApp(false);
      setBanner({
        tone: 'ok',
        text: 'Loan application submitted to partner institution for review.',
      });
      bumpDataRevision();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not submit application.',
      });
    }
  };

  const handleUploadPrivateDoc = async (appId: string, file: File | null) => {
    if (!file) return;
    setBanner(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const contentBase64 = btoa(binary);
      const allowedMime = (
        ['application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'text/csv'].includes(file.type)
          ? file.type
          : 'text/plain'
      ) as 'application/pdf' | 'image/png' | 'image/jpeg' | 'text/plain' | 'text/csv';

      await apiRequest(`/loan-applications/${appId}/documents`, {
        method: 'POST',
        body: {
          documentType: uploadDocType,
          fileName: file.name,
          mimeType: allowedMime,
          contentBase64,
        },
      });
      setBanner({
        tone: 'ok',
        text: `Uploaded "${file.name}" into encrypted private vault (accessible only via short-lived signed URLs).`,
      });
      bumpDataRevision();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Document upload failed.',
      });
    }
  };

  const handleDownloadPrivateDoc = async (documentId: string) => {
    try {
      const signed = await apiRequest<{ signedUrl: string; expiresAt: string }>(
        `/vault/signed-url?documentId=${encodeURIComponent(documentId)}`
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
        text: err instanceof Error ? err.message : 'Could not mint signed download URL.',
      });
    }
  };

  const selectedLoan = loans.find((l) => l.id === selectedLoanId) || loans[0] || null;
  const selectedApp = applications.find((a) => a.id === selectedAppId) || applications[0] || null;
  const activeInstitution = institutions.find((i) => i.id === appInstId);
  const selectedProduct =
    activeInstitution?.products.find((p) => p.id === appProductId) || activeInstitution?.products[0];
  const kfsPreview = useMemo(() => {
    const amt = Math.max(0, Number(appAmountRupees) || 0);
    const tenure = Math.max(1, Number(appTenure) || 6);
    const apr = Number(selectedProduct?.annualInterestRatePct || 16);
    const feePct = Number(selectedProduct?.processingFeePct || 2);
    if (amt <= 0) return null;
    return computeKfsPreview({
      principalPaise: Math.round(amt * 100),
      annualInterestRatePct: apr,
      processingFeePct: feePct,
      tenureMonths: tenure,
    });
  }, [appAmountRupees, appTenure, selectedProduct]);

  const summary = useMemo(() => {
    const totalOutstandingPaise = loans.reduce((sum, l) => sum + l.outstandingPrincipalPaise, 0);
    const totalSanctionedPaise = loans.reduce((sum, l) => sum + l.sanctionedPrincipalPaise, 0);
    const weightedApr =
      totalOutstandingPaise > 0
        ? loans.reduce((sum, l) => {
            const apr =
              l.termsVersions[0]?.termsSnapshot.effectiveAprPct ?? Number(l.annualInterestRatePct);
            return sum + apr * l.outstandingPrincipalPaise;
          }, 0) / totalOutstandingPaise
        : loans[0]
          ? Number(loans[0].annualInterestRatePct)
          : 0;

    let confirmedCount = 0;
    let totalInstallments = 0;
    let nextDue: { dueDate: string; amountPaise: number; loanCode: string } | null = null;

    for (const loan of loans) {
      for (const s of loan.schedule) {
        totalInstallments += 1;
        if (s.status === 'CONFIRMED') {
          confirmedCount += 1;
        } else if (!nextDue || s.dueDate < nextDue.dueDate) {
          nextDue = {
            dueDate: s.dueDate,
            amountPaise: Math.max(0, s.totalDuePaise - s.paidTotalPaise),
            loanCode: loan.loanCode,
          };
        }
      }
    }

    const totalPipelinePaise = applications.reduce((sum, a) => sum + a.requestedAmountPaise, 0);

    return {
      totalOutstandingPaise,
      totalSanctionedPaise,
      weightedApr,
      confirmedCount,
      totalInstallments,
      nextDue,
      totalPipelinePaise,
    };
  }, [loans, applications]);

  const selectedLoanProgressPct = selectedLoan
    ? selectedLoan.sanctionedPrincipalPaise > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((selectedLoan.sanctionedPrincipalPaise - selectedLoan.outstandingPrincipalPaise) /
                selectedLoan.sanctionedPrincipalPaise) *
                100
            )
          )
        )
      : 0
    : 0;

  const selectedNextOpenInstallment = selectedLoan?.schedule.find((s) => s.status !== 'CONFIRMED');

  return (
    <div className="space-y-6 pb-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-on-surface tracking-tight leading-tight">
              Loan Wallet &amp; Application Tracker
            </h1>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-xs font-semibold whitespace-nowrap shrink-0">
              {loans.length} Active {loans.length === 1 ? 'Liability' : 'Liabilities'}
            </span>
          </div>
          <p className="text-sm text-on-surface-variant">
            Immutable principal &amp; fee disclosure register, installment reconciliation, and live
            credit pipeline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowAddLoan(true)}
            className="min-h-[44px] px-4 py-2.5 rounded-full bg-surface-container-lowest border border-outline-border hover:bg-surface-container-low text-on-surface text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-primary-container" />
            <span>Add Existing Loan</span>
          </button>
          <button
            type="button"
            onClick={() => setShowNewApp(true)}
            className="min-h-[44px] px-5 py-2.5 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap"
          >
            <Landmark className="w-4 h-4" />
            <span>Apply Working Capital</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            banner.tone === 'ok'
              ? 'bg-status-confirmed-bg border-primary-fixed text-status-confirmed-text'
              : 'bg-status-shortfall-bg border-error-crimson/25 text-status-shortfall-text'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3 Summary Metric Bento Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-border/80 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-outline">
              Total Outstanding Liabilities
            </span>
            <div className="w-8 h-8 rounded-xl bg-status-confirmed-bg text-status-confirmed-text flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <p className="font-display text-3xl font-extrabold text-on-surface tabular-nums tracking-tight">
            {formatPaise(summary.totalOutstandingPaise)}
          </p>
          <p className="text-xs text-on-surface-variant">
            {summary.nextDue
              ? `Next due ${summary.nextDue.dueDate} (${formatPaise(summary.nextDue.amountPaise)})`
              : 'No upcoming scheduled installments'}
          </p>
        </div>

        <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-border/80 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-outline">
              Weighted APR &amp; Track Record
            </span>
            <div className="w-8 h-8 rounded-xl bg-status-reported-bg text-status-reported-text flex items-center justify-center">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2.5">
            <p className="font-display text-3xl font-extrabold text-on-surface tabular-nums tracking-tight">
              {summary.weightedApr.toFixed(1)}%
            </p>
            <span className="px-2.5 py-0.5 rounded-full bg-status-reported-bg text-status-reported-text text-[11px] font-bold">
              {summary.confirmedCount}/{summary.totalInstallments} Confirmed
            </span>
          </div>
          <p className="text-xs text-on-surface-variant">
            Principal reduces only upon lender or provider confirmation.
          </p>
        </div>

        <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-border/80 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-outline">
              Active Credit Pipeline
            </span>
            <div className="w-8 h-8 rounded-xl bg-secondary-fixed text-secondary flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2.5">
            <p className="font-display text-3xl font-extrabold text-on-surface tabular-nums tracking-tight">
              {formatPaise(summary.totalPipelinePaise)}
            </p>
            <span className="text-xs font-semibold text-secondary">
              {applications.length} {applications.length === 1 ? 'app' : 'apps'}
            </span>
          </div>
          <p className="text-xs text-on-surface-variant">
            Supporting documents stored in short-lived signed vault.
          </p>
        </div>
      </div>

      {/* 12-Col Split Workspace: Left 7 Cols Active Loans + Right 5 Cols Live Application Tracker */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT 7 COLS: Active Contracts & Selected Loan Spotlight */}
        <div className="lg:col-span-7 space-y-5">
          {/* Loan Selector Pills */}
          {loans.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              {loans.map((loan) => {
                const active = selectedLoan?.id === loan.id;
                return (
                  <button
                    key={loan.id}
                    type="button"
                    onClick={() => setSelectedLoanId(loan.id)}
                    className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors inline-flex items-center gap-2 ${
                      active
                        ? 'bg-midnight-surface text-midnight-text-primary shadow-sm'
                        : 'bg-surface-container-lowest border border-outline-border text-on-surface-variant hover:border-primary-container'
                    }`}
                  >
                    <span>{loan.lenderName}</span>
                    <span className="tabular-nums opacity-80">
                      {formatPaise(loan.outstandingPrincipalPaise)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {loading ? (
            <div className="h-56 bg-surface-container-lowest border border-outline-border rounded-2xl animate-pulse" />
          ) : !selectedLoan ? (
            <div className="bg-surface-container-lowest border border-outline-border rounded-2xl p-6 text-xs text-on-surface-variant">
              No loans tracked for this business yet. Click &ldquo;Add Existing Loan&rdquo; to
              capture any current MFI, SHG, or bank credit line.
            </div>
          ) : (
            <>
              {/* Midnight Sapphire Spotlight Loan Card */}
              <div className="bg-midnight-surface text-midnight-text-primary rounded-2xl p-6 shadow-xl relative overflow-hidden space-y-5">
                <div className="absolute -top-14 -right-14 w-56 h-56 rounded-full bg-primary-container/25 blur-[95px] pointer-events-none" />
                <div className="absolute -bottom-16 -left-16 w-52 h-52 rounded-full bg-secondary-container/20 blur-[85px] pointer-events-none" />

                <div className="relative z-10 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-midnight-container border border-midnight-border text-primary-fixed-dim text-[11px] font-semibold">
                        {selectedLoan.loanCode}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-midnight-container border border-midnight-border text-tertiary-soft text-[11px] font-semibold">
                        {selectedLoan.status}
                      </span>
                      <span className="text-[11px] text-midnight-text-variant">
                        {selectedLoan.interestMethod.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <h2 className="font-display text-xl font-bold text-midnight-text-primary">
                      {selectedLoan.lenderName}
                    </h2>
                    <p className="text-xs text-midnight-text-variant">
                      {selectedLoan.loanPurpose} · {selectedLoan.tenureMonths} mo ·{' '}
                      {selectedLoan.frequency}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setPayTarget({ loan: selectedLoan, sched: selectedNextOpenInstallment });
                      setPayAmountRupees(
                        selectedNextOpenInstallment
                          ? String(
                              paiseToInputRupees(
                                Math.max(
                                  0,
                                  selectedNextOpenInstallment.totalDuePaise -
                                    selectedNextOpenInstallment.paidTotalPaise
                                )
                              )
                            )
                          : ''
                      );
                      setPayRef(`UTR-${Date.now().toString().slice(-6)}`);
                    }}
                    className="min-h-[42px] px-5 py-2 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 shadow-md transition-colors self-start whitespace-nowrap"
                  >
                    <span>Record Payment</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Principal Repayment Progress Bar */}
                <div className="relative z-10 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-midnight-text-variant">Principal Repaid Progress</span>
                    <span className="font-bold text-midnight-text-primary tabular-nums">
                      {selectedLoanProgressPct}% repaid
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-midnight-container overflow-hidden border border-midnight-border">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-primary-container to-secondary-container transition-all duration-500"
                      style={{ width: `${selectedLoanProgressPct}%` }}
                    />
                  </div>
                </div>

                {/* 4 Immutable Smart Disclosure Metrics */}
                <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-midnight-container border border-midnight-border">
                    <p className="text-[11px] text-midnight-text-variant">Sanctioned Principal</p>
                    <p className="font-display text-base font-bold text-midnight-text-primary tabular-nums mt-1">
                      {formatPaise(selectedLoan.sanctionedPrincipalPaise)}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-midnight-container border border-midnight-border">
                    <p className="text-[11px] text-midnight-text-variant">Net Disbursed Cash</p>
                    <p className="font-display text-base font-bold text-midnight-text-primary tabular-nums mt-1">
                      {formatPaise(selectedLoan.disbursedAmountPaise)}
                    </p>
                    <p className="text-[10px] text-midnight-text-variant mt-0.5">
                      Fee: {formatPaise(selectedLoan.processingFeePaise)}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-midnight-container border border-midnight-border">
                    <p className="text-[11px] text-midnight-text-variant">Outstanding Principal</p>
                    <p className="font-display text-base font-bold text-tertiary-soft tabular-nums mt-1">
                      {formatPaise(selectedLoan.outstandingPrincipalPaise)}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-midnight-container border border-midnight-border">
                    <p className="text-[11px] text-midnight-text-variant">Effective APR</p>
                    <p className="font-display text-base font-bold text-primary-fixed-dim tabular-nums mt-1">
                      {selectedLoan.termsVersions[0]?.termsSnapshot.effectiveAprPct ??
                        selectedLoan.annualInterestRatePct}
                      %
                    </p>
                    <p className="text-[10px] text-midnight-text-variant mt-0.5 truncate">
                      v{selectedLoan.termsVersions[0]?.versionNumber || 1} ·{' '}
                      {selectedLoan.sourceEvidence[0]?.verifiedStatus || 'SELF_DECLARED'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Repayment Schedule Table */}
              <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] overflow-hidden">
                <div className="p-5 border-b border-outline-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-on-surface">
                      Repayment Schedule &amp; Reconciliation Status
                    </h3>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Vendor self-entries appear as VENDOR REPORTED until lender or provider
                      confirmation.
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs min-w-[540px]">
                    <thead>
                      <tr className="bg-surface text-outline text-[11px] font-semibold uppercase tracking-wider border-b border-outline-border">
                        <th className="py-2.5 px-3.5">#</th>
                        <th className="py-2.5 px-3.5">Due Date</th>
                        <th className="py-2.5 px-3.5 text-right">Principal</th>
                        <th className="py-2.5 px-3.5 text-right">Interest</th>
                        <th className="py-2.5 px-3.5 text-right">Total Due</th>
                        <th className="py-2.5 px-3.5">Status</th>
                        <th className="py-2.5 px-3.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-border/70">
                      {selectedLoan.schedule.map((s) => (
                        <tr key={s.id} className="hover:bg-surface/70 transition-colors">
                          <td className="py-3 px-3.5 font-semibold tabular-nums text-on-surface">
                            {s.installmentNumber}
                          </td>
                          <td className="py-3 px-3.5 tabular-nums whitespace-nowrap text-on-surface-variant">
                            {s.dueDate}
                          </td>
                          <td className="py-3 px-3.5 text-right tabular-nums text-on-surface">
                            {formatPaise(s.principalDuePaise)}
                          </td>
                          <td className="py-3 px-3.5 text-right tabular-nums text-on-surface-variant">
                            {formatPaise(s.interestDuePaise)}
                          </td>
                          <td className="py-3 px-3.5 text-right tabular-nums font-bold text-on-surface">
                            {formatPaise(s.totalDuePaise)}
                          </td>
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                s.status === 'CONFIRMED'
                                  ? 'bg-status-confirmed-bg text-status-confirmed-text'
                                  : s.status === 'NEEDS_REVIEW'
                                    ? 'bg-status-shortfall-bg text-status-shortfall-text'
                                    : s.status === 'VENDOR_REPORTED' || s.status === 'PARTIAL'
                                      ? 'bg-status-reported-bg text-status-reported-text'
                                      : 'bg-status-draft-bg text-status-draft-text'
                              }`}
                            >
                              {s.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-right whitespace-nowrap">
                            {s.status !== 'CONFIRMED' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayTarget({ loan: selectedLoan, sched: s });
                                  setPayAmountRupees(
                                    String(
                                      paiseToInputRupees(
                                        Math.max(0, s.totalDuePaise - s.paidTotalPaise)
                                      )
                                    )
                                  );
                                  setPayRef(`UTR-${Date.now().toString().slice(-6)}`);
                                }}
                                className="px-3 py-1 rounded-full text-xs font-semibold text-status-confirmed-text bg-status-confirmed-bg hover:bg-primary-fixed transition-colors"
                              >
                                Pay
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Recorded Payments & Allocations */}
              <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)]">
                <h3 className="font-display text-sm font-bold text-on-surface pb-3 border-b border-outline-border">
                  Recorded Payments &amp; Allocations ({selectedLoan.payments.length})
                </h3>
                <div className="divide-y divide-outline-border mt-1">
                  {selectedLoan.payments.map((p) => (
                    <div key={p.id} className="py-3 space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-on-surface">
                          {p.paymentDate} · {p.paymentMode} · Ref {p.referenceNumber}
                        </span>
                        <span className="font-display font-bold tabular-nums text-on-surface">
                          {formatPaise(p.amountPaise)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-on-surface-variant">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            p.status === 'CONFIRMED'
                              ? 'bg-status-confirmed-bg text-status-confirmed-text'
                              : p.status === 'NEEDS_REVIEW'
                                ? 'bg-status-shortfall-bg text-status-shortfall-text'
                                : 'bg-status-reported-bg text-status-reported-text'
                          }`}
                        >
                          {p.status.replace(/_/g, ' ')}
                        </span>
                        {p.reconciliationNote && <span>{p.reconciliationNote}</span>}
                      </div>
                    </div>
                  ))}
                  {selectedLoan.payments.length === 0 && (
                    <p className="py-4 text-xs text-outline">No payments logged yet.</p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* RIGHT 5 COLS: Live Credit Application Tracker & Private Vault Documents */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 sm:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline-border">
              <div>
                <h2 className="font-display text-base font-bold text-on-surface">
                  Live Application Tracker
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Underwriting velocity &amp; encrypted supporting documents
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-secondary-fixed text-secondary text-[11px] font-bold whitespace-nowrap">
                {applications.length} {applications.length === 1 ? 'Active' : 'Total'}
              </span>
            </div>

            {applications.length === 0 ? (
              <div className="p-5 bg-surface rounded-xl border border-outline-border/60 text-xs text-on-surface-variant space-y-3">
                <p>
                  No loan applications yet. Submit a working capital application with a partner
                  institution to track underwriting stages here.
                </p>
                <button
                  type="button"
                  onClick={() => setShowNewApp(true)}
                  className="min-h-[40px] px-4 py-2 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Start Application</span>
                </button>
              </div>
            ) : (
              <>
                {applications.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {applications.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setSelectedAppId(a.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                          selectedApp?.id === a.id
                            ? 'bg-primary-container text-on-primary'
                            : 'bg-surface text-on-surface-variant hover:bg-surface-container-high'
                        }`}
                      >
                        {a.applicationCode}
                      </button>
                    ))}
                  </div>
                )}

                {selectedApp && (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-surface border border-outline-border space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-semibold text-outline uppercase tracking-wider">
                            {selectedApp.applicationCode} · {selectedApp.institutionName}
                          </p>
                          <h3 className="font-display text-lg font-extrabold text-on-surface tabular-nums mt-0.5">
                            {formatPaise(selectedApp.requestedAmountPaise)}
                          </h3>
                          <p className="text-xs text-on-surface-variant">
                            {selectedApp.purpose} · {selectedApp.tenureMonths} months
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap ${
                            selectedApp.status === 'DISBURSED' || selectedApp.status === 'APPROVED'
                              ? 'bg-status-confirmed-bg text-status-confirmed-text'
                              : selectedApp.status === 'REJECTED'
                                ? 'bg-status-shortfall-bg text-status-shortfall-text'
                                : 'bg-status-reported-bg text-status-reported-text'
                          }`}
                        >
                          {selectedApp.status === 'DISBURSED' ||
                          selectedApp.status === 'APPROVED' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : selectedApp.status === 'REJECTED' ? (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          <span>{selectedApp.status.replace(/_/g, ' ')}</span>
                        </span>
                      </div>

                      {/* 6-Stage Underwriting Pipeline Stepper */}
                      {selectedApp.status !== 'REJECTED' && (
                        <div className="pt-2">
                          <div className="grid grid-cols-6 gap-1">
                            {APP_STAGES.map((stage, i) => {
                              const currentIdx = getStageIndex(selectedApp.status);
                              const done = i <= currentIdx;
                              return (
                                <div key={stage} className="space-y-1.5">
                                  <div
                                    className={`h-1.5 rounded-full transition-colors ${
                                      done ? 'bg-primary-container' : 'bg-outline-border'
                                    }`}
                                  />
                                  <p
                                    className={`text-[9px] font-semibold uppercase tracking-tight ${
                                      done ? 'text-primary' : 'text-outline'
                                    }`}
                                  >
                                    {stage === 'SUBMITTED'
                                      ? 'Sent'
                                      : stage === 'UNDER_REVIEW'
                                        ? 'Review'
                                        : stage === 'APPROVED'
                                          ? 'Approve'
                                          : stage === 'SANCTIONED'
                                            ? 'Sanction'
                                            : stage === 'DISBURSED'
                                              ? 'Disburse'
                                              : 'Draft'}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {selectedApp.decisionReason && (
                        <p className="text-xs text-on-surface-variant bg-surface-container-lowest border border-outline-border rounded-lg p-3">
                          <strong className="text-on-surface">Lender Note:</strong>{' '}
                          {selectedApp.decisionReason}
                          {selectedApp.denialReasonCode ? ` (${selectedApp.denialReasonCode})` : ''}
                        </p>
                      )}

                      {selectedApp.status === 'REJECTED' && (() => {
                        const matchedTemplate = PATH_TO_YES_TEMPLATES.find(
                          (tpl) => tpl.code === selectedApp.denialReasonCode
                        );
                        const steps = matchedTemplate?.vendorRecoverySteps || [
                          'Log at least 14 consecutive active business days in your cashbook.',
                          'Verify physical cash drawer via Daily Close to boost data confidence.',
                          'Keep a 30-day active Consent Grant open with your partner lender.',
                        ];
                        return (
                          <div className="rounded-xl bg-status-reported-bg border border-tertiary-soft/40 p-3.5 space-y-2 text-xs">
                            <p className="font-bold text-on-surface flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-tertiary" />
                              <span>
                                {matchedTemplate?.label || '30-Day Path to Re-Apply Checklist'}
                              </span>
                            </p>
                            <ul className="space-y-1 text-on-surface-variant list-disc pl-4">
                              {steps.map((stepText, idx) => (
                                <li key={idx}>{stepText}</li>
                              ))}
                            </ul>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Private Vault Supporting Documents */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-primary-container" />
                          <span>Private Vault Documents</span>
                        </p>
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label="Document type"
                            value={uploadDocType}
                            onChange={(e) => setUploadDocType(e.target.value as any)}
                            className="h-8 rounded-full border border-outline-border bg-surface-container-low px-2.5 text-[11px] font-semibold text-on-surface"
                          >
                            <option value="BANK_STATEMENT">Bank Statement</option>
                            <option value="SHOP_LICENSE">Shop License</option>
                            <option value="GST_RETURN">GST Return</option>
                            <option value="INVOICE_BATCH">Supplier Invoices</option>
                            <option value="KYC_ID">KYC / Udyam ID</option>
                          </select>
                          <label className="min-h-[34px] px-3 py-1.5 text-xs font-semibold text-status-confirmed-text bg-status-confirmed-bg hover:bg-primary-fixed rounded-full cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                            <FileUp className="w-3.5 h-3.5" />
                            <span>Upload Doc</span>
                            <input
                              type="file"
                              className="sr-only"
                              accept=".pdf,.png,.jpg,.jpeg,.txt,.csv"
                              onChange={(e) => {
                                const file = e.target.files?.[0] || null;
                                void handleUploadPrivateDoc(selectedApp.id, file);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>
                      </div>

                      <div className="divide-y divide-outline-border border border-outline-border rounded-xl overflow-hidden bg-surface-container-lowest">
                        {selectedApp.documents.map((doc) => (
                          <div
                            key={doc.id}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <FileText className="w-4 h-4 text-primary-container shrink-0" />
                              <div className="min-w-0">
                                <p className="font-semibold text-on-surface truncate">
                                  {doc.fileName}
                                </p>
                                <p className="text-[11px] text-outline">
                                  {doc.documentType} · {doc.reviewStatus} ·{' '}
                                  {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDownloadPrivateDoc(doc.id)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-primary-container hover:underline shrink-0"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Signed</span>
                            </button>
                          </div>
                        ))}
                        {selectedApp.documents.length === 0 && (
                          <p className="p-3.5 text-xs text-outline">No documents attached yet.</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* ADD EXISTING LOAN MODAL */}
      {showAddLoan && (
        <div className="fixed inset-0 z-50 bg-midnight-surface/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-border rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-outline-border">
              <h3 className="font-display text-lg font-bold text-on-surface">Add Existing Loan</h3>
              <button
                type="button"
                onClick={() => setShowAddLoan(false)}
                className="p-1.5 rounded-full text-outline hover:bg-surface"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddExistingLoan} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                  Lender / SHG / Bank Name
                </label>
                <input
                  type="text"
                  required
                  value={lenderName}
                  onChange={(e) => setLenderName(e.target.value)}
                  placeholder="e.g., Jan Dhan Cooperative"
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-surface-container-lowest border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                  Purpose
                </label>
                <input
                  type="text"
                  required
                  value={loanPurpose}
                  onChange={(e) => setLoanPurpose(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-surface-container-lowest border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Sanctioned Principal (₹)
                  </label>
                  <input
                    type="number"
                    min={500}
                    required
                    value={principalRupees}
                    onChange={(e) => setPrincipalRupees(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Interest Rate (% p.a.)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    step="0.5"
                    required
                    value={interestPct}
                    onChange={(e) => setInterestPct(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Tenure (Mo)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    required
                    value={tenureMonths}
                    onChange={(e) => setTenureMonths(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Upfront Fee %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step="0.5"
                    value={feePct}
                    onChange={(e) => setFeePct(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Disbursed
                  </label>
                  <input
                    type="date"
                    required
                    value={disbursedDate}
                    onChange={(e) => setDisbursedDate(e.target.value)}
                    className="w-full min-h-[44px] px-2 py-2 text-xs tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full transition-colors"
              >
                Save Loan &amp; Generate Schedule
              </button>
            </form>
          </div>
        </div>
      )}

      {/* RECORD PAYMENT MODAL */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-midnight-surface/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-border rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-outline-border">
              <div>
                <h3 className="font-display text-lg font-bold text-on-surface">Record Repayment</h3>
                <p className="text-xs text-outline">
                  {payTarget.loan.loanCode}
                  {payTarget.sched ? ` · Installment #${payTarget.sched.installmentNumber}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1.5 rounded-full text-outline hover:bg-surface"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-status-reported-text bg-status-reported-bg border border-tertiary-soft/40 rounded-xl p-3">
              Your entry is saved as <strong>VENDOR REPORTED</strong>. Outstanding principal reduces
              only after lender or payment-provider confirmation.
            </p>
            <form onSubmit={handleReportPayment} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Amount Paid (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={payAmountRupees}
                    onChange={(e) => setPayAmountRupees(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Mode
                  </label>
                  <select
                    value={payMode}
                    onChange={(e) =>
                      setPayMode(e.target.value as 'UPI' | 'CASH' | 'BANK_TRANSFER')
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-outline-border rounded-xl bg-surface-container-lowest"
                  >
                    <option value="UPI">UPI</option>
                    <option value="CASH">Cash</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    UTR / Receipt Ref
                  </label>
                  <input
                    type="text"
                    required
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full transition-colors"
              >
                Submit Payment Report
              </button>
            </form>
          </div>
        </div>
      )}

      {/* NEW LOAN APPLICATION MODAL */}
      {showNewApp && (
        <div className="fixed inset-0 z-50 bg-midnight-surface/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-border rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-outline-border">
              <h3 className="font-display text-lg font-bold text-on-surface">
                New Loan Application
              </h3>
              <button
                type="button"
                onClick={() => setShowNewApp(false)}
                className="p-1.5 rounded-full text-outline hover:bg-surface"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateApp} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                  Partner Institution
                </label>
                <select
                  value={appInstId}
                  onChange={(e) => {
                    setAppInstId(e.target.value);
                    const found = institutions.find((i) => i.id === e.target.value);
                    setAppProductId(found?.products[0]?.id || '');
                  }}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-outline-border rounded-xl bg-surface-container-lowest"
                >
                  {institutions.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.location})
                    </option>
                  ))}
                </select>
              </div>
              {activeInstitution && activeInstitution.products.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Loan Product
                  </label>
                  <select
                    value={appProductId}
                    onChange={(e) => setAppProductId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-outline-border rounded-xl bg-surface-container-lowest"
                  >
                    {activeInstitution.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.annualInterestRatePct}% p.a., {p.processingFeePct}% fee)
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Amount Requested (₹)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    required
                    value={appAmountRupees}
                    onChange={(e) => setAppAmountRupees(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Tenure (Months)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={48}
                    required
                    value={appTenure}
                    onChange={(e) => setAppTenure(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                  Business Purpose
                </label>
                <input
                  type="text"
                  required
                  value={appPurpose}
                  onChange={(e) => setAppPurpose(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-surface-container-lowest border border-outline-border rounded-xl"
                />
              </div>
              <div>
                <p className="text-xs font-semibold text-on-surface-variant mb-1.5">
                  Use-of-Funds Breakdown (₹)
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-outline mb-0.5">Equipment</label>
                    <input
                      type="number"
                      min={0}
                      value={appEquipRupees}
                      onChange={(e) => setAppEquipRupees(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs tabular-nums border border-outline-border rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-outline mb-0.5">Inventory</label>
                    <input
                      type="number"
                      min={0}
                      value={appInventoryRupees}
                      onChange={(e) => setAppInventoryRupees(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs tabular-nums border border-outline-border rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-outline mb-0.5">Working Cap</label>
                    <input
                      type="number"
                      min={0}
                      value={appWorkingCapRupees}
                      onChange={(e) => setAppWorkingCapRupees(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs tabular-nums border border-outline-border rounded-lg"
                    />
                  </div>
                </div>
              </div>
              {kfsPreview && (
                <div className="rounded-xl bg-midnight-surface text-midnight-text-primary p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-primary-fixed">Live KFS Fact Sheet Preview</span>
                    <span className="text-[11px] text-tertiary-soft font-semibold">
                      {kfsPreview.effectiveAprPct}% Effective APR
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1 tabular-nums">
                    <div>
                      <p className="text-[10px] text-midnight-text-variant">Monthly EMI</p>
                      <p className="font-bold text-white">{formatPaise(kfsPreview.monthlyEmiPaise)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-midnight-text-variant">Net Disbursed</p>
                      <p className="font-bold text-emerald-300">{formatPaise(kfsPreview.netDisbursedPaise)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-midnight-text-variant">Total Interest</p>
                      <p className="font-bold text-midnight-text-primary">{formatPaise(kfsPreview.totalInterestPaise)}</p>
                    </div>
                  </div>
                </div>
              )}
              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full transition-colors"
              >
                Submit Loan Application
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

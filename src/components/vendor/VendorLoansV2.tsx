import React, { useEffect, useState, useCallback } from 'react';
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
} from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { apiRequest, formatPaise, paiseToInputRupees } from '../../lib/apiClient';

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

export const VendorLoansV2: React.FC = () => {
  const { activeBusinessId, dataRevision, bumpDataRevision } = usePlatform();
  const [subTab, setSubTab] = useState<'ACTIVE' | 'APPLICATIONS'>('ACTIVE');
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);
  const [applications, setApplications] = useState<LoanAppRecord[]>([]);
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
          workingCapitalRupees: Number(appAmountRupees),
          submitImmediately: true,
        },
      });
      setShowNewApp(false);
      setSubTab('APPLICATIONS');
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
          documentType: 'BANK_STATEMENT',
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
  const activeInstitution = institutions.find((i) => i.id === appInstId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5A655E]">
            V2 Loans · Liability Register &amp; Application Pipeline
          </p>
          <h1 className="text-2xl font-semibold text-[#17211C] font-editorial tracking-tight mt-0.5">
            Loans, Repayments &amp; Applications
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddLoan(true)}
            className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0F4C3A] bg-white border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-lg inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Add Existing Loan</span>
          </button>
          <button
            type="button"
            onClick={() => setShowNewApp(true)}
            className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg inline-flex items-center gap-1.5"
          >
            <Landmark className="w-4 h-4" />
            <span>New Loan Application</span>
          </button>
        </div>
      </div>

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

      {/* Sub-Tabs */}
      <div className="flex gap-1 border-b border-[#E5E3DC]">
        <button
          type="button"
          onClick={() => setSubTab('ACTIVE')}
          className={`min-h-[44px] px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            subTab === 'ACTIVE'
              ? 'border-[#0F4C3A] text-[#0F4C3A]'
              : 'border-transparent text-[#5A655E]'
          }`}
        >
          Active &amp; Existing Loans ({loans.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('APPLICATIONS')}
          className={`min-h-[44px] px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            subTab === 'APPLICATIONS'
              ? 'border-[#0F4C3A] text-[#0F4C3A]'
              : 'border-transparent text-[#5A655E]'
          }`}
        >
          Loan Applications ({applications.length})
        </button>
      </div>

      {subTab === 'ACTIVE' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Rail: Multi-Loan Register */}
          <div className="lg:col-span-4 space-y-3">
            {loading ? (
              <div className="h-32 bg-white border border-[#E5E3DC] rounded-xl animate-pulse" />
            ) : loans.length === 0 ? (
              <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 text-xs text-[#5A655E]">
                No loans tracked for this business yet. Click &ldquo;Add Existing Loan&rdquo; to
                capture any current MFI, SHG, or bank credit line.
              </div>
            ) : (
              loans.map((loan) => (
                <button
                  key={loan.id}
                  type="button"
                  onClick={() => setSelectedLoanId(loan.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors ${
                    selectedLoan?.id === loan.id
                      ? 'bg-[#F0F7F4] border-[#0F4C3A]'
                      : 'bg-white border-[#E5E3DC] hover:border-[#0F4C3A]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-[#5A655E]">
                    <span className="font-mono-num font-semibold text-[#0F4C3A]">
                      {loan.loanCode}
                    </span>
                    <span>{loan.status}</span>
                  </div>
                  <p className="text-sm font-semibold text-[#17211C] mt-1">{loan.lenderName}</p>
                  <p className="text-xs text-[#5A655E] mt-0.5">
                    {loan.loanPurpose} · {loan.annualInterestRatePct}% p.a. · {loan.frequency}
                  </p>
                  <div className="mt-3 pt-2.5 border-t border-[#E5E3DC] flex items-center justify-between text-xs">
                    <span className="text-[#5A655E]">Outstanding</span>
                    <span className="font-mono-num tabular-nums font-semibold text-[#17211C]">
                      {formatPaise(loan.outstandingPrincipalPaise)}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Right Panel: Selected Loan Detail, Schedule & Payment Allocations */}
          <div className="lg:col-span-8 space-y-5">
            {selectedLoan && (
              <>
                <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E5E3DC]">
                    <div>
                      <p className="text-xs text-[#5A655E]">
                        {selectedLoan.loanCode} · {selectedLoan.sourceType.replace(/_/g, ' ')} ·{' '}
                        {selectedLoan.interestMethod.replace('_', ' ')}
                      </p>
                      <h2 className="text-lg font-semibold text-[#17211C] mt-0.5">
                        {selectedLoan.lenderName} — {selectedLoan.loanPurpose}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const nextOpen = selectedLoan.schedule.find(
                          (s) => s.status !== 'CONFIRMED'
                        );
                        setPayTarget({ loan: selectedLoan, sched: nextOpen });
                        setPayAmountRupees(
                          nextOpen
                            ? String(
                                paiseToInputRupees(
                                  Math.max(0, nextOpen.totalDuePaise - nextOpen.paidTotalPaise)
                                )
                              )
                            : ''
                        );
                        setPayRef(`UTR-${Date.now().toString().slice(-6)}`);
                      }}
                      className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg"
                    >
                      Record Payment
                    </button>
                  </div>

                  {/* Immutable Principal vs Disbursed vs Outstanding */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg">
                      <p className="text-[#5A655E]">Sanctioned Principal</p>
                      <p className="text-base font-semibold font-mono-num tabular-nums text-[#17211C] mt-1">
                        {formatPaise(selectedLoan.sanctionedPrincipalPaise)}
                      </p>
                    </div>
                    <div className="p-3 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg">
                      <p className="text-[#5A655E]">Net Disbursed Cash</p>
                      <p className="text-base font-semibold font-mono-num tabular-nums text-[#17211C] mt-1">
                        {formatPaise(selectedLoan.disbursedAmountPaise)}
                      </p>
                      <p className="text-[11px] text-[#5A655E]">
                        Fee: {formatPaise(selectedLoan.processingFeePaise)}
                      </p>
                    </div>
                    <div className="p-3 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg">
                      <p className="text-[#5A655E]">Outstanding Principal</p>
                      <p className="text-base font-semibold font-mono-num tabular-nums text-[#0F4C3A] mt-1">
                        {formatPaise(selectedLoan.outstandingPrincipalPaise)}
                      </p>
                    </div>
                    <div className="p-3 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg">
                      <p className="text-[#5A655E]">Effective APR / Terms</p>
                      <p className="text-base font-semibold font-mono-num tabular-nums text-[#17211C] mt-1">
                        {selectedLoan.termsVersions[0]?.termsSnapshot.effectiveAprPct ??
                          selectedLoan.annualInterestRatePct}
                        %
                      </p>
                      <p className="text-[11px] text-[#5A655E]">
                        v{selectedLoan.termsVersions[0]?.versionNumber || 1} ·{' '}
                        {selectedLoan.sourceEvidence[0]?.verifiedStatus || 'SELF_DECLARED'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Repayment Schedule Table */}
                <div className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
                  <div className="p-4 border-b border-[#E5E3DC]">
                    <h3 className="text-sm font-semibold text-[#17211C]">
                      Repayment Schedule &amp; Reconciliation Status
                    </h3>
                    <p className="text-xs text-[#5A655E]">
                      Vendor self-entries appear as VENDOR_REPORTED until confirmed by lender or
                      provider callback.
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#FBFBF9] border-b border-[#E5E3DC] text-[#5A655E]">
                          <th className="py-2.5 px-3 font-semibold">#</th>
                          <th className="py-2.5 px-3 font-semibold">Due Date</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Principal</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Interest</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Total Due</th>
                          <th className="py-2.5 px-3 font-semibold">Status</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E3DC]">
                        {selectedLoan.schedule.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2.5 px-3 font-mono-num">{s.installmentNumber}</td>
                            <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                              {s.dueDate}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num tabular-nums">
                              {formatPaise(s.principalDuePaise)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num tabular-nums">
                              {formatPaise(s.interestDuePaise)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num tabular-nums font-semibold">
                              {formatPaise(s.totalDuePaise)}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`font-semibold ${
                                  s.status === 'CONFIRMED'
                                    ? 'text-[#0F4C3A]'
                                    : s.status === 'NEEDS_REVIEW'
                                      ? 'text-[#A63A1F]'
                                      : s.status === 'VENDOR_REPORTED' || s.status === 'PARTIAL'
                                        ? 'text-[#9A5B13]'
                                        : 'text-[#5A655E]'
                                }`}
                              >
                                {s.status.replace('_', ' ')}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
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
                                  className="text-xs font-semibold text-[#0F4C3A] hover:underline"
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

                {/* Payment History & Allocations */}
                <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
                  <h3 className="text-sm font-semibold text-[#17211C] pb-3 border-b border-[#E5E3DC]">
                    Recorded Payments &amp; Allocations ({selectedLoan.payments.length})
                  </h3>
                  <div className="divide-y divide-[#E5E3DC] mt-1">
                    {selectedLoan.payments.map((p) => (
                      <div key={p.id} className="py-3 space-y-1 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#17211C]">
                            {p.paymentDate} · {p.paymentMode} · Ref {p.referenceNumber}
                          </span>
                          <span className="font-mono-num tabular-nums font-semibold text-[#17211C]">
                            {formatPaise(p.amountPaise)}
                          </span>
                        </div>
                        <p className="text-[#5A655E]">
                          Status:{' '}
                          <strong className="text-[#17211C]">{p.status.replace('_', ' ')}</strong>
                          {p.reconciliationNote ? ` · ${p.reconciliationNote}` : ''}
                        </p>
                      </div>
                    ))}
                    {selectedLoan.payments.length === 0 && (
                      <p className="py-4 text-xs text-[#5A655E]">No payments logged yet.</p>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* APPLICATIONS TRACKER */}
      {subTab === 'APPLICATIONS' && (
        <div className="space-y-4">
          {applications.length === 0 ? (
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 text-xs text-[#5A655E]">
              No loan applications yet. Click &ldquo;New Loan Application&rdquo; to apply with an
              onboarded partner institution.
            </div>
          ) : (
            applications.map((app) => (
              <div
                key={app.id}
                className="bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E5E3DC]">
                  <div>
                    <p className="text-xs text-[#5A655E]">
                      {app.applicationCode} · {app.institutionName} · {app.tenureMonths} months
                    </p>
                    <h3 className="text-base font-semibold text-[#17211C] mt-0.5">
                      {formatPaise(app.requestedAmountPaise)} — {app.purpose}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    {app.status === 'DISBURSED' || app.status === 'APPROVED' ? (
                      <CheckCircle2 className="w-4 h-4 text-[#0F4C3A]" />
                    ) : app.status === 'REJECTED' ? (
                      <AlertTriangle className="w-4 h-4 text-[#A63A1F]" />
                    ) : (
                      <Clock className="w-4 h-4 text-[#D9822B]" />
                    )}
                    <span>{app.status.replace('_', ' ')}</span>
                  </div>
                </div>

                {app.decisionReason && (
                  <p className="text-xs text-[#4A5550] bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg p-3">
                    Lender Note: {app.decisionReason}
                    {app.denialReasonCode ? ` (${app.denialReasonCode})` : ''}
                  </p>
                )}

                {/* Private Vault Documents */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-[#17211C] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#0F4C3A]" />
                      <span>Private Vault Supporting Documents</span>
                    </p>
                    <label className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#0F4C3A] bg-[#F0F7F4] hover:bg-[#E1F0E9] rounded-md cursor-pointer inline-flex items-center gap-1.5">
                      <FileUp className="w-3.5 h-3.5" />
                      <span>Upload Document</span>
                      <input
                        type="file"
                        className="sr-only"
                        accept=".pdf,.png,.jpg,.jpeg,.txt,.csv"
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null;
                          void handleUploadPrivateDoc(app.id, file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  <div className="divide-y divide-[#E5E3DC] border border-[#E5E3DC] rounded-lg">
                    {app.documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="px-3.5 py-2.5 flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-medium text-[#17211C]">{doc.fileName}</p>
                          <p className="text-[11px] text-[#5A655E]">
                            {doc.documentType} · {doc.reviewStatus} ·{' '}
                            {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDownloadPrivateDoc(doc.id)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F4C3A] hover:underline"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Signed Download</span>
                        </button>
                      </div>
                    ))}
                    {app.documents.length === 0 && (
                      <p className="p-3 text-xs text-[#5A655E]">No documents attached yet.</p>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ADD EXISTING LOAN MODAL */}
      {showAddLoan && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E3DC] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#17211C]">Add Existing Loan</h3>
              <button type="button" onClick={() => setShowAddLoan(false)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddExistingLoan} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#4A5550] mb-1">
                  Lender / SHG / Bank Name
                </label>
                <input
                  type="text"
                  required
                  value={lenderName}
                  onChange={(e) => setLenderName(e.target.value)}
                  placeholder="e.g., Jan Dhan Cooperative"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4A5550] mb-1">Purpose</label>
                <input
                  type="text"
                  required
                  value={loanPurpose}
                  onChange={(e) => setLoanPurpose(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Sanctioned Principal (₹)
                  </label>
                  <input
                    type="number"
                    min={500}
                    required
                    value={principalRupees}
                    onChange={(e) => setPrincipalRupees(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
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
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Tenure (Mo)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    required
                    value={tenureMonths}
                    onChange={(e) => setTenureMonths(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Upfront Fee %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step="0.5"
                    value={feePct}
                    onChange={(e) => setFeePct(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">Disbursed</label>
                  <input
                    type="date"
                    required
                    value={disbursedDate}
                    onChange={(e) => setDisbursedDate(e.target.value)}
                    className="w-full min-h-[44px] px-2 py-2 text-xs font-mono-num border border-[#E5E3DC] rounded-lg"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg"
              >
                Save Loan &amp; Generate Schedule
              </button>
            </form>
          </div>
        </div>
      )}

      {/* RECORD PAYMENT MODAL */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E3DC] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-[#17211C]">Record Repayment</h3>
                <p className="text-xs text-[#5A655E]">
                  {payTarget.loan.loanCode}
                  {payTarget.sched ? ` · Installment #${payTarget.sched.installmentNumber}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => setPayTarget(null)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#9A5B13] bg-[#FDF8EE] border border-[#EED8B5] rounded-lg p-3">
              Your entry is saved as <strong>VENDOR_REPORTED</strong>. Outstanding principal reduces
              only after lender or payment-provider confirmation.
            </p>
            <form onSubmit={handleReportPayment} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Amount Paid (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={payAmountRupees}
                    onChange={(e) => setPayAmountRupees(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">Mode</label>
                  <select
                    value={payMode}
                    onChange={(e) =>
                      setPayMode(e.target.value as 'UPI' | 'CASH' | 'BANK_TRANSFER')
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg bg-white"
                  >
                    <option value="UPI">UPI</option>
                    <option value="CASH">Cash</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    UTR / Receipt Ref
                  </label>
                  <input
                    type="text"
                    required
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg"
              >
                Submit Payment Report
              </button>
            </form>
          </div>
        </div>
      )}

      {/* NEW LOAN APPLICATION MODAL */}
      {showNewApp && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E3DC] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#17211C]">New Loan Application</h3>
              <button type="button" onClick={() => setShowNewApp(false)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateApp} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#4A5550] mb-1">
                  Partner Institution
                </label>
                <select
                  value={appInstId}
                  onChange={(e) => {
                    setAppInstId(e.target.value);
                    const found = institutions.find((i) => i.id === e.target.value);
                    setAppProductId(found?.products[0]?.id || '');
                  }}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg bg-white"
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
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Loan Product
                  </label>
                  <select
                    value={appProductId}
                    onChange={(e) => setAppProductId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg bg-white"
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
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Amount Requested (₹)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    required
                    value={appAmountRupees}
                    onChange={(e) => setAppAmountRupees(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Tenure (Months)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={48}
                    required
                    value={appTenure}
                    onChange={(e) => setAppTenure(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4A5550] mb-1">
                  Business Purpose
                </label>
                <input
                  type="text"
                  required
                  value={appPurpose}
                  onChange={(e) => setAppPurpose(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg"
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

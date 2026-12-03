import React, { useEffect, useState, useCallback } from 'react';
import {
  Download,
  ShieldCheck,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  XCircle,
  X,
  FileSpreadsheet,
  Lock,
  Fingerprint,
  Sparkles,
  FileCheck2,
  Building2,
} from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { apiRequest, formatPaise } from '../../lib/apiClient';

interface ConsentRecord {
  id: string;
  businessId: string;
  businessName: string;
  institutionId: string;
  institutionName: string;
  purpose: string;
  allowedScopes: string[];
  includeHouseholdWithdrawals: boolean;
  periodDays: number;
  expiresAt: string;
  revokedAt?: string | null;
  createdAt: string;
}

interface ConsentAccessEvent {
  id: string;
  institutionName: string;
  actorName: string;
  purpose: string;
  returnedFields: string[];
  blockedFields: string[];
  outcome: 'ALLOW' | 'DENY';
  denyReason?: string | null;
  createdAt: string;
}

interface InstitutionOption {
  id: string;
  name: string;
  location: string;
}

interface DashboardSummarySnap {
  summary?: {
    totalIncomePaise: number;
    totalOperatingExpensePaise: number;
    netBusinessCashFlowPaise: number;
    totalHouseholdDrawPaise: number;
  };
  intelligence?: {
    readinessLevel?: string;
    readinessLabel?: string;
    dataConfidence?: {
      qualityGrade: string;
      recordedDays: number;
      windowDays: number;
    };
  };
}

const SCOPE_OPTIONS = [
  { id: 'AGGREGATED_REVENUE', label: 'Aggregated Business Sales (UPI + Cash Totals)' },
  { id: 'OPERATING_EXPENSES', label: 'Operating Expenses Summary' },
  { id: 'REPAYMENT_HISTORY', label: 'Loan Repayment History & Schedule Status' },
  { id: 'READINESS_STATUS', label: '30-Day Readiness Status & Data Confidence' },
] as const;

export const VendorReportsV4: React.FC = () => {
  const { activeBusinessId, activeBusiness, dataRevision, bumpDataRevision } = usePlatform();
  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [accessEvents, setAccessEvents] = useState<ConsentAccessEvent[]>([]);
  const [institutions, setInstitutions] = useState<InstitutionOption[]>([]);
  const [dashSnap, setDashSnap] = useState<DashboardSummarySnap | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Guided 4-step Consent Sharing Wizard (inline workbench matching S6)
  const [shareStep, setShareStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedInstId, setSelectedInstId] = useState('');
  const [purpose, setPurpose] = useState<
    'LOAN_UNDERWRITING' | 'REPAYMENT_MONITORING' | 'RENEWAL_REVIEW'
  >('REPAYMENT_MONITORING');
  const [selectedScopes, setSelectedScopes] = useState<string[]>([
    'AGGREGATED_REVENUE',
    'OPERATING_EXPENSES',
    'REPAYMENT_HISTORY',
    'READINESS_STATUS',
  ]);
  const [includeHousehold, setIncludeHousehold] = useState(false);
  const [periodDays, setPeriodDays] = useState('90');
  const [savingConsent, setSavingConsent] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [consentRes, instRes, snapRes] = await Promise.all([
        apiRequest<{ consents: ConsentRecord[]; accessEvents: ConsentAccessEvent[] }>('/consents'),
        apiRequest<{ institutions: InstitutionOption[] }>('/institutions/public'),
        activeBusinessId
          ? apiRequest<DashboardSummarySnap>(`/businesses/${activeBusinessId}/dashboard`).catch(
              () => null
            )
          : Promise.resolve(null),
      ]);
      setConsents(consentRes.consents);
      setAccessEvents(consentRes.accessEvents);
      setInstitutions(instRes.institutions);
      setDashSnap(snapRes);
      if (!selectedInstId && instRes.institutions[0]) {
        setSelectedInstId(instRes.institutions[0].id);
      }
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to load consent vault.',
      });
    } finally {
      setLoading(false);
    }
  }, [selectedInstId, activeBusinessId]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataRevision]);

  const handleExportCsv = async () => {
    if (!activeBusinessId) return;
    setExporting(true);
    setBanner(null);
    try {
      const res = await apiRequest<{
        fileName: string;
        signedUrl: string;
        expiresAt: string;
        rowsCount: number;
      }>(`/businesses/${activeBusinessId}/reports/export`);

      const a = document.createElement('a');
      a.href = res.signedUrl;
      a.download = res.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();

      setBanner({
        tone: 'ok',
        text: `Generated ${res.fileName} (${res.rowsCount} rows) via short-lived HMAC signed URL.`,
      });
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Export generation failed.',
      });
    } finally {
      setExporting(false);
    }
  };

  const toggleScope = (scopeId: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scopeId)
        ? prev.length > 1
          ? prev.filter((s) => s !== scopeId)
          : prev
        : [...prev, scopeId]
    );
  };

  const handleConfirmConsent = async () => {
    if (!activeBusinessId || !selectedInstId) return;
    setSavingConsent(true);
    setBanner(null);
    try {
      await apiRequest('/consents', {
        method: 'POST',
        body: {
          businessId: activeBusinessId,
          institutionId: selectedInstId,
          purpose,
          allowedScopes: selectedScopes,
          includeHouseholdWithdrawals: includeHousehold,
          periodDays: Number(periodDays) || 90,
        },
      });
      setShareStep(1);
      setBanner({
        tone: 'ok',
        text: 'Scoped consent granted and recorded in tamper-evident audit trail. Revocable anytime.',
      });
      bumpDataRevision();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to grant consent.',
      });
    } finally {
      setSavingConsent(false);
    }
  };

  const handleRevokeConsent = async (consentId: string) => {
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>(`/consents/${consentId}`, {
        method: 'DELETE',
      });
      setBanner({ tone: 'ok', text: res.message });
      bumpDataRevision();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to revoke consent.',
      });
    }
  };

  const selectedInstName =
    institutions.find((i) => i.id === selectedInstId)?.name || 'Selected Institution';
  const activeConsentsCount = consents.filter(
    (c) => !c.revokedAt && new Date(c.expiresAt).getTime() > Date.now()
  ).length;

  return (
    <div className="space-y-6 pb-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-on-surface tracking-tight leading-tight">
              Reports, Exports &amp; Consent Vault
            </h1>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-xs font-semibold whitespace-nowrap shrink-0">
              <ShieldCheck className="w-3.5 h-3.5" />
              DPDP Act 2023 Compliant
            </span>
          </div>
          <p className="text-sm text-on-surface-variant">
            Signed ledger bundles, purpose-bound lender consents, household redaction firewall, and
            access audit history.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="min-h-[44px] px-4 py-2.5 rounded-full bg-surface-container-lowest border border-outline-border hover:bg-surface-container-low text-on-surface text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-xs transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-primary-container" />
            <span>{exporting ? 'Preparing CSV...' : 'Export Ledger CSV'}</span>
          </button>
          <a
            href="#consent-wizard-workbench"
            onClick={() => setShareStep(1)}
            className="min-h-[44px] px-5 py-2.5 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>New Consent Grant</span>
          </a>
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

      {/* Top 3-Card Export Hub */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Card 1: Earned Revenue & Cash Flow Summary */}
        <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-border/80 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-outline">
                Earned Performance Statement
              </span>
              <FileSpreadsheet className="w-4 h-4 text-primary-container" />
            </div>
            <p className="font-display text-2xl font-extrabold text-on-surface tabular-nums">
              {dashSnap?.summary
                ? formatPaise(dashSnap.summary.totalIncomePaise)
                : 'Verified Ledger'}
            </p>
            <p className="text-xs text-on-surface-variant">
              Net Business Flow:{' '}
              <strong className="text-on-surface tabular-nums">
                {dashSnap?.summary
                  ? formatPaise(dashSnap.summary.netBusinessCashFlowPaise)
                  : 'Ready to export'}
              </strong>
            </p>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="w-full min-h-[38px] py-2 rounded-full bg-surface hover:bg-surface-container-high border border-outline-border text-xs font-semibold text-on-surface inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-primary-container" />
            <span>Download Signed CSV</span>
          </button>
        </div>

        {/* Card 2: Underwriting Readiness Dossier */}
        <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-border/80 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-outline">
                Underwriting Readiness Pack
              </span>
              <span className="px-2 py-0.5 rounded-full bg-status-reported-bg text-status-reported-text text-[10px] font-bold">
                Household Masked
              </span>
            </div>
            <p className="font-display text-2xl font-extrabold text-on-surface">
              {dashSnap?.intelligence?.readinessLabel || 'Insufficient Data'}
            </p>
            <p className="text-xs text-on-surface-variant">
              Data Confidence:{' '}
              <strong className="text-on-surface">
                Grade {dashSnap?.intelligence?.dataConfidence?.qualityGrade || 'LOW'}
              </strong>{' '}
              · {activeConsentsCount} active lender {activeConsentsCount === 1 ? 'grant' : 'grants'}
            </p>
          </div>
          <a
            href="#consent-wizard-workbench"
            className="w-full min-h-[38px] py-2 rounded-full bg-status-confirmed-bg hover:bg-primary-fixed text-xs font-semibold text-status-confirmed-text inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Configure Scoped Share</span>
          </a>
        </div>

        {/* Card 3: Midnight Sapphire Ledger Seal Spotlight */}
        <div className="bg-midnight-surface text-midnight-text-primary rounded-2xl p-5 shadow-xl relative overflow-hidden flex flex-col justify-between gap-4">
          <div className="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-primary-container/25 blur-[80px] pointer-events-none" />
          <div className="relative z-10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-fixed-dim inline-flex items-center gap-1.5">
                <Fingerprint className="w-3.5 h-3.5" />
                HMAC Ledger Seal
              </span>
              <span className="px-2 py-0.5 rounded-full bg-midnight-container border border-midnight-border text-tertiary-soft text-[10px] font-bold">
                Tamper-Evident
              </span>
            </div>
            <p className="font-display text-lg font-bold text-midnight-text-primary">
              Short-Lived Signed Exports
            </p>
            <p className="text-xs text-midnight-text-variant leading-relaxed">
              Every CSV bundle is served from the private server vault via expiring HMAC-SHA256
              signatures with zero public bucket exposure.
            </p>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="relative z-10 w-full min-h-[40px] py-2 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>{exporting ? 'Minting Signature...' : 'Export Audit Bundle CSV'}</span>
          </button>
        </div>
      </div>

      {/* Interactive 4-Step Consent Sharing Workbench (S6 centerpiece) */}
      <div
        id="consent-wizard-workbench"
        className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 sm:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-outline-border">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-primary-container">
              Guided 4-Step Consent Sharing Wizard
            </p>
            <h2 className="font-display text-lg font-bold text-on-surface mt-0.5">
              Purpose-Bound Institutional Data Sharing
            </h2>
          </div>

          {/* 4-Step Horizontal Stepper */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {(
              [
                { n: 1, label: 'Recipient' },
                { n: 2, label: 'Scopes' },
                { n: 3, label: 'Preview' },
                { n: 4, label: 'Sign' },
              ] as const
            ).map((s) => (
              <button
                key={s.n}
                type="button"
                onClick={() => setShareStep(s.n)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  shareStep === s.n
                    ? 'bg-primary-container text-on-primary shadow-xs'
                    : shareStep > s.n
                      ? 'bg-status-confirmed-bg text-status-confirmed-text'
                      : 'bg-surface text-outline'
                }`}
              >
                <span className="tabular-nums">{s.n}.</span>
                <span className="hidden sm:inline">{s.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Split Workbench Body: Left Controls + Right Live "Exactly What Underwriter Sees" Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 Cols: Active Step Form */}
          <div className="lg:col-span-7 space-y-4">
            {shareStep === 1 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                    Recipient Partner Institution
                  </label>
                  <select
                    value={selectedInstId}
                    onChange={(e) => setSelectedInstId(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-outline-border rounded-xl bg-surface focus:outline-none focus:border-primary-container"
                  >
                    {institutions.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.location})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                      Consent Purpose
                    </label>
                    <select
                      value={purpose}
                      onChange={(e) =>
                        setPurpose(
                          e.target.value as
                            | 'LOAN_UNDERWRITING'
                            | 'REPAYMENT_MONITORING'
                            | 'RENEWAL_REVIEW'
                        )
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-xs font-medium border border-outline-border rounded-xl bg-surface"
                    >
                      <option value="REPAYMENT_MONITORING">Repayment Monitoring</option>
                      <option value="LOAN_UNDERWRITING">Loan Underwriting</option>
                      <option value="RENEWAL_REVIEW">Credit Renewal Review</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                      Validity Window (Days)
                    </label>
                    <input
                      type="number"
                      min={7}
                      max={365}
                      value={periodDays}
                      onChange={(e) => setPeriodDays(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm tabular-nums border border-outline-border rounded-xl bg-surface"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setShareStep(2)}
                    className="min-h-[42px] px-5 py-2 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>Next: Select Data Scopes</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {shareStep === 2 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SCOPE_OPTIONS.map((opt) => {
                    const checked = selectedScopes.includes(opt.id);
                    return (
                      <label
                        key={opt.id}
                        className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                          checked
                            ? 'bg-status-confirmed-bg/70 border-primary-container/50'
                            : 'bg-surface border-outline-border hover:border-primary-container/40'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleScope(opt.id)}
                          className="mt-0.5 accent-[#2563EB]"
                        />
                        <span className="text-xs font-semibold text-on-surface leading-snug">
                          {opt.label}
                        </span>
                      </label>
                    );
                  })}
                </div>

                <label className="flex items-start gap-3 p-3.5 rounded-xl bg-status-reported-bg border border-tertiary-soft/45 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeHousehold}
                    onChange={(e) => setIncludeHousehold(e.target.checked)}
                    className="mt-0.5 accent-[#B45309]"
                  />
                  <div className="text-xs">
                    <p className="font-bold text-on-surface flex items-center gap-1.5">
                      <EyeOff className="w-3.5 h-3.5 text-status-reported-text" />
                      <span>Optional: Share Household Withdrawals (Off by Default)</span>
                    </p>
                    <p className="text-on-surface-variant mt-0.5">
                      Keep unchecked to keep personal &amp; family spending completely locked and
                      redacted from the lender.
                    </p>
                  </div>
                </label>

                <div className="flex justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => setShareStep(1)}
                    className="min-h-[42px] px-3 py-2 text-xs font-semibold text-on-surface-variant inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareStep(3)}
                    className="min-h-[42px] px-5 py-2 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>Verify Preview</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {shareStep === 3 && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-surface border border-outline-border space-y-2 text-xs">
                  <p className="font-bold text-on-surface">
                    Review Summary for {selectedInstName} ({activeBusiness?.businessName})
                  </p>
                  <p className="text-on-surface-variant">
                    Purpose: <strong className="text-on-surface">{purpose.replace(/_/g, ' ')}</strong>{' '}
                    · Validity: <strong className="text-on-surface">{periodDays} days</strong> ·
                    Revocable with 1 click.
                  </p>
                  <p className="text-status-confirmed-text font-medium">
                    Confirm the live underwriter payload on the right before cryptographic signing.
                  </p>
                </div>

                <div className="flex justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => setShareStep(2)}
                    className="min-h-[42px] px-3 py-2 text-xs font-semibold text-on-surface-variant inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Edit Scopes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareStep(4)}
                    className="min-h-[42px] px-5 py-2 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>Proceed to Sign</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {shareStep === 4 && (
              <div className="bg-midnight-surface text-midnight-text-primary rounded-2xl p-5 space-y-4 relative overflow-hidden">
                <div className="absolute -right-10 -bottom-10 w-40 h-40 rounded-full bg-primary-container/25 blur-[80px] pointer-events-none" />
                <div className="relative z-10 space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-tertiary-soft">
                    <Fingerprint className="w-3.5 h-3.5" />
                    Step 4 · Cryptographic Consent Grant
                  </span>
                  <p className="text-xs text-midnight-text-variant leading-relaxed">
                    Authorize <strong className="text-midnight-text-primary">{selectedInstName}</strong>{' '}
                    to inspect only the approved aggregates for{' '}
                    <strong className="text-midnight-text-primary">{periodDays} days</strong>. Every
                    ALLOW/DENY server decision is logged permanently below.
                  </p>
                </div>
                <div className="relative z-10 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setShareStep(3)}
                    className="min-h-[40px] px-3 py-2 text-xs font-semibold text-midnight-text-variant hover:text-midnight-text-primary"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={savingConsent}
                    onClick={handleConfirmConsent}
                    className="min-h-[44px] px-6 py-2 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold shadow-lg transition-colors disabled:opacity-60 inline-flex items-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{savingConsent ? 'Activating Consent...' : 'Grant Encrypted Consent'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right 5 Cols: Live Watermarked "Exactly What Underwriter Sees" Preview */}
          <div className="lg:col-span-5 rounded-2xl bg-surface border border-outline-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-outline-border">
              <div className="flex items-center gap-2 min-w-0">
                <Building2 className="w-4 h-4 text-primary-container shrink-0" />
                <span className="font-display text-xs font-bold text-on-surface truncate">
                  Underwriter Preview: {selectedInstName}
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-[10px] font-bold whitespace-nowrap">
                Read-Only
              </span>
            </div>

            <div className="space-y-2 text-xs">
              {SCOPE_OPTIONS.map((opt) => {
                const included = selectedScopes.includes(opt.id);
                return (
                  <div
                    key={opt.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline-border/70"
                  >
                    <span className="text-on-surface-variant truncate">{opt.label}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        included
                          ? 'bg-status-confirmed-bg text-status-confirmed-text'
                          : 'bg-status-draft-bg text-status-draft-text'
                      }`}
                    >
                      {included ? 'SHARED' : 'BLOCKED'}
                    </span>
                  </div>
                );
              })}

              {/* Household Privacy Row */}
              <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-midnight-surface text-midnight-text-primary">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Lock className="w-3.5 h-3.5 text-tertiary-soft" />
                  <span>Household &amp; Family Draws</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                    includeHousehold
                      ? 'bg-status-reported-bg text-status-reported-text'
                      : 'bg-midnight-container border border-midnight-border text-tertiary-soft'
                  }`}
                >
                  {includeHousehold ? 'OPTED IN' : 'REDACTED / LOCKED'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Split: Active & Historical Consents + Immutable Access Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Active & Revoked Consents Grid */}
        <div className="lg:col-span-7 bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 sm:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-4">
          <div className="pb-3 border-b border-outline-border flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-on-surface">
                Lender Consent Grants ({consents.length})
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Revoking access immediately blocks future lender reads and invalidates cached
                summaries.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-xs font-bold whitespace-nowrap">
              {activeConsentsCount} Active
            </span>
          </div>

          {loading ? (
            <p className="text-xs text-outline py-4">Loading consents...</p>
          ) : consents.length === 0 ? (
            <p className="text-xs text-on-surface-variant py-6 text-center bg-surface rounded-xl border border-outline-border/60">
              No active consents granted. Your business cashbook is 100% private.
            </p>
          ) : (
            <div className="space-y-3">
              {consents.map((c) => {
                const isActive = !c.revokedAt && new Date(c.expiresAt).getTime() > Date.now();
                return (
                  <div
                    key={c.id}
                    className={`p-4 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isActive
                        ? 'bg-surface border-outline-border'
                        : 'bg-surface/50 border-outline-border/60 opacity-75'
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-on-surface">
                          {c.institutionName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isActive
                              ? 'bg-status-confirmed-bg text-status-confirmed-text'
                              : 'bg-status-shortfall-bg text-status-shortfall-text'
                          }`}
                        >
                          {isActive ? 'ACTIVE' : 'REVOKED / EXPIRED'}
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant">
                        {c.businessName} · Purpose: {c.purpose.replace(/_/g, ' ')}
                      </p>
                      <p className="text-[11px] text-outline">
                        Household:{' '}
                        <strong className="text-on-surface">
                          {c.includeHouseholdWithdrawals ? 'Included (Opted In)' : 'Private & Redacted'}
                        </strong>{' '}
                        · Expires {new Date(c.expiresAt).toLocaleDateString()}
                        {c.revokedAt ? ` · Revoked ${new Date(c.revokedAt).toLocaleString()}` : ''}
                      </p>
                    </div>

                    {isActive && (
                      <button
                        type="button"
                        onClick={() => handleRevokeConsent(c.id)}
                        className="min-h-[40px] px-4 py-2 text-xs font-semibold text-status-shortfall-text bg-status-shortfall-bg border border-error-crimson/25 hover:bg-error-crimson hover:text-white rounded-full whitespace-nowrap transition-colors self-start sm:self-center"
                      >
                        Revoke Access Now
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Tamper-Evident Consent Access Audit Feed */}
        <div className="lg:col-span-5 bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 sm:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-4">
          <div className="pb-3 border-b border-outline-border">
            <h2 className="font-display text-base font-bold text-on-surface">
              Consent Access Audit Feed
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Immutable ALLOW / DENY log from the server Consent Guard.
            </p>
          </div>

          <div className="divide-y divide-outline-border max-h-96 overflow-y-auto pr-1">
            {accessEvents.map((ev) => (
              <div key={ev.id} className="py-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-on-surface inline-flex items-center gap-1.5 min-w-0">
                    {ev.outcome === 'ALLOW' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-primary-container shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-error-crimson shrink-0" />
                    )}
                    <span className="truncate">
                      {ev.actorName} ({ev.institutionName})
                    </span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      ev.outcome === 'ALLOW'
                        ? 'bg-status-confirmed-bg text-status-confirmed-text'
                        : 'bg-status-shortfall-bg text-status-shortfall-text'
                    }`}
                  >
                    {ev.outcome}
                  </span>
                </div>
                <p className="text-[11px] text-outline leading-relaxed">
                  Returned: {ev.returnedFields.length > 0 ? ev.returnedFields.join(', ') : 'None'} ·
                  Blocked: {ev.blockedFields.length > 0 ? ev.blockedFields.join(', ') : 'None'}
                  {ev.denyReason ? ` · ${ev.denyReason}` : ''}
                </p>
                <p className="text-[10px] text-outline tabular-nums">
                  {new Date(ev.createdAt).toLocaleString()}
                </p>
              </div>
            ))}
            {accessEvents.length === 0 && (
              <p className="py-6 text-xs text-outline text-center">
                No lender access events recorded yet.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

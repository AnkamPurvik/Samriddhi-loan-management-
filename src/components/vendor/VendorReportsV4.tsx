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
} from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { apiRequest } from '../../lib/apiClient';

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
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Guided 5-step Consent Sharing Wizard
  const [showShareWizard, setShowShareWizard] = useState(false);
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
      const [consentRes, instRes] = await Promise.all([
        apiRequest<{ consents: ConsentRecord[]; accessEvents: ConsentAccessEvent[] }>('/consents'),
        apiRequest<{ institutions: InstitutionOption[] }>('/institutions/public'),
      ]);
      setConsents(consentRes.consents);
      setAccessEvents(consentRes.accessEvents);
      setInstitutions(instRes.institutions);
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
  }, [selectedInstId]);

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
      setShowShareWizard(false);
      setShareStep(1);
      setBanner({
        tone: 'ok',
        text: 'Scoped consent granted and recorded in audit trail. You can revoke access anytime.',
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5A655E]">
            V4 Reports &amp; Consent Vault · DPDP Act 2023 Purpose-Bound Sharing
          </p>
          <h1 className="text-2xl font-semibold text-[#17211C] font-editorial tracking-tight mt-0.5">
            Exports, Lender Consents &amp; Access Logs
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#17211C] bg-white border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-lg inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4 text-[#0F4C3A]" />
            <span>{exporting ? 'Preparing CSV...' : 'Export Ledger CSV'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShareStep(1);
              setShowShareWizard(true);
            }}
            className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg inline-flex items-center gap-1.5"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Share with Lender</span>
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

      {/* Active & Historical Consents */}
      <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-4">
        <div className="pb-3 border-b border-[#E5E3DC] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#17211C]">
              Lender Consent Grants ({consents.length})
            </h2>
            <p className="text-xs text-[#5A655E]">
              Revoking a consent immediately invalidates cached summaries and blocks future lender
              reads.
            </p>
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-[#5A655E]">Loading consents...</p>
        ) : consents.length === 0 ? (
          <p className="text-xs text-[#5A655E] py-4">
            No active consents granted. Your business cashbook is 100% private.
          </p>
        ) : (
          <div className="divide-y divide-[#E5E3DC]">
            {consents.map((c) => {
              const isActive = !c.revokedAt && new Date(c.expiresAt).getTime() > Date.now();
              return (
                <div
                  key={c.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#17211C]">
                      <span>{c.institutionName}</span>
                      <span className="text-xs font-normal text-[#5A655E]">
                        · {c.businessName} · {isActive ? 'ACTIVE' : 'REVOKED / EXPIRED'}
                      </span>
                    </div>
                    <p className="text-xs text-[#4A5550]">
                      Purpose: {c.purpose.replace(/_/g, ' ')} · Scopes:{' '}
                      {c.allowedScopes.join(', ')}
                    </p>
                    <p className="text-[11px] text-[#5A655E]">
                      Household Withdrawals:{' '}
                      <strong className="text-[#0F4C3A]">
                        {c.includeHouseholdWithdrawals ? 'Included (Opted In)' : 'Private & Redacted'}
                      </strong>{' '}
                      · Expires {new Date(c.expiresAt).toLocaleDateString()}
                      {c.revokedAt
                        ? ` · Revoked ${new Date(c.revokedAt).toLocaleString()}`
                        : ''}
                    </p>
                  </div>
                  {isActive && (
                    <button
                      type="button"
                      onClick={() => handleRevokeConsent(c.id)}
                      className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-[#A63A1F] bg-[#FDF2EF] border border-[#F0C8BE] hover:bg-[#F9E3DD] rounded-lg whitespace-nowrap self-start sm:self-center"
                    >
                      Revoke Access Immediately
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Immutable Consent Access Event Log */}
      <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-3">
        <div className="pb-3 border-b border-[#E5E3DC]">
          <h2 className="text-base font-semibold text-[#17211C]">
            Lender Access History (Tamper-Evident Audit Log)
          </h2>
          <p className="text-xs text-[#5A655E]">
            Every ALLOW and DENY decision by the server Consent Guard is logged with exact fields
            shared and blocked.
          </p>
        </div>

        <div className="divide-y divide-[#E5E3DC]">
          {accessEvents.map((ev) => (
            <div key={ev.id} className="py-3 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#17211C] inline-flex items-center gap-1.5">
                  {ev.outcome === 'ALLOW' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0F4C3A]" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-[#A63A1F]" />
                  )}
                  <span>
                    {ev.actorName} ({ev.institutionName}) — {ev.outcome}
                  </span>
                </span>
                <span className="font-mono-num text-[#5A655E]">
                  {new Date(ev.createdAt).toLocaleString()}
                </span>
              </div>
              <p className="text-[#5A655E]">
                Returned: {ev.returnedFields.length > 0 ? ev.returnedFields.join(', ') : 'None'} ·
                Blocked: {ev.blockedFields.length > 0 ? ev.blockedFields.join(', ') : 'None'}
                {ev.denyReason ? ` · Reason: ${ev.denyReason}` : ''}
              </p>
            </div>
          ))}
          {accessEvents.length === 0 && (
            <p className="py-4 text-xs text-[#5A655E]">No lender access events recorded yet.</p>
          )}
        </div>
      </div>

      {/* GUIDED 4-STEP CONSENT SHARING WIZARD MODAL */}
      {showShareWizard && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E3DC] rounded-xl max-w-lg w-full p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E3DC]">
              <div>
                <p className="text-xs font-medium text-[#5A655E]">
                  Consent Wizard · Step {shareStep} of 4
                </p>
                <h3 className="text-lg font-semibold text-[#17211C]">
                  {shareStep === 1
                    ? 'Select Recipient Institution'
                    : shareStep === 2
                      ? 'Choose Data Scope & Privacy Firewall'
                      : shareStep === 3
                        ? 'Preview Exactly What Lender Sees'
                        : 'Confirm & Activate Consent'}
                </h3>
              </div>
              <button type="button" onClick={() => setShowShareWizard(false)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            {shareStep === 1 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Recipient Institution
                  </label>
                  <select
                    value={selectedInstId}
                    onChange={(e) => setSelectedInstId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg bg-white"
                  >
                    {institutions.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.location})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#4A5550] mb-1">Purpose</label>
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
                      className="w-full min-h-[44px] px-3 py-2 text-xs border border-[#E5E3DC] rounded-lg bg-white"
                    >
                      <option value="REPAYMENT_MONITORING">Repayment Monitoring</option>
                      <option value="LOAN_UNDERWRITING">Loan Underwriting</option>
                      <option value="RENEWAL_REVIEW">Credit Renewal Review</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#4A5550] mb-1">
                      Validity Window (Days)
                    </label>
                    <input
                      type="number"
                      min={7}
                      max={365}
                      value={periodDays}
                      onChange={(e) => setPeriodDays(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShareStep(2)}
                    className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] rounded-lg inline-flex items-center gap-1.5"
                  >
                    <span>Next: Select Scope</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {shareStep === 2 && (
              <div className="space-y-4">
                <div className="space-y-2">
                  {SCOPE_OPTIONS.map((opt) => (
                    <label
                      key={opt.id}
                      className="flex items-start gap-3 p-3 rounded-lg border border-[#E5E3DC] cursor-pointer hover:border-[#0F4C3A]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedScopes.includes(opt.id)}
                        onChange={() => toggleScope(opt.id)}
                        className="mt-0.5 accent-[#0F4C3A]"
                      />
                      <span className="text-xs font-medium text-[#17211C]">{opt.label}</span>
                    </label>
                  ))}
                </div>

                <label className="flex items-start gap-3 p-3.5 rounded-lg bg-[#FDF8EE] border border-[#EED8B5] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeHousehold}
                    onChange={(e) => setIncludeHousehold(e.target.checked)}
                    className="mt-0.5 accent-[#D9822B]"
                  />
                  <div className="text-xs">
                    <p className="font-semibold text-[#17211C] flex items-center gap-1.5">
                      <EyeOff className="w-3.5 h-3.5 text-[#D9822B]" />
                      <span>Optional: Share Household Withdrawals (Off by Default)</span>
                    </p>
                    <p className="text-[#5A655E] mt-0.5">
                      Leave unchecked to keep family spending completely redacted from the lender.
                    </p>
                  </div>
                </label>

                <div className="flex justify-between">
                  <button
                    type="button"
                    onClick={() => setShareStep(1)}
                    className="min-h-[44px] px-3 py-2 text-xs font-medium text-[#4A5550] inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareStep(3)}
                    className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] rounded-lg inline-flex items-center gap-1.5"
                  >
                    <span>Preview Shared View</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {shareStep === 3 && (
              <div className="space-y-4">
                <div className="p-4 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg space-y-2 text-xs">
                  <p className="font-semibold text-[#17211C]">
                    Preview for {selectedInstName} ({activeBusiness?.businessName})
                  </p>
                  <p className="text-[#4A5550]">
                    <strong>Shared Fields:</strong> {selectedScopes.join(', ')}
                    {includeHousehold ? ', HOUSEHOLD_DRAWS' : ''}
                  </p>
                  <p className="text-[#0F4C3A]">
                    <strong>Strictly Redacted:</strong>{' '}
                    {includeHousehold
                      ? 'Individual raw personal notes & bank credentials'
                      : 'All Household Withdrawals + personal family expenses'}
                  </p>
                  <p className="text-[#5A655E]">
                    Purpose: {purpose.replace(/_/g, ' ')} · Duration: {periodDays} days · Revocable
                    in 1 click.
                  </p>
                </div>
                <div className="flex justify-between">
                  <button
                    type="button"
                    onClick={() => setShareStep(2)}
                    className="min-h-[44px] px-3 py-2 text-xs font-medium text-[#4A5550] inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Edit Scope</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareStep(4)}
                    className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] rounded-lg inline-flex items-center gap-1.5"
                  >
                    <span>Proceed to Confirm</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {shareStep === 4 && (
              <div className="space-y-4">
                <p className="text-xs text-[#4A5550] leading-relaxed">
                  By confirming, you authorize <strong>{selectedInstName}</strong> to read only the
                  scoped aggregates above for <strong>{periodDays} days</strong>. Every access will
                  be logged here.
                </p>
                <div className="flex justify-between">
                  <button
                    type="button"
                    onClick={() => setShareStep(3)}
                    className="min-h-[44px] px-3 py-2 text-xs font-medium text-[#4A5550]"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={savingConsent}
                    onClick={handleConfirmConsent}
                    className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg disabled:opacity-60"
                  >
                    {savingConsent ? 'Activating Consent...' : 'Confirm & Grant Consent'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

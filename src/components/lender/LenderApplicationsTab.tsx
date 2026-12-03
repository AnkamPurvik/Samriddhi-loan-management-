import React, { useMemo, useState } from 'react';
import {
  Download,
  Calculator,
  FileCheck2,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import { formatPaise } from '../../lib/apiClient';
import {
  computeKfsPreview,
  PATH_TO_YES_TEMPLATES,
  type PathToYesTemplate,
} from '../../utils/lenderAnalytics';
import {
  type LenderAppRow,
  appStatusClasses,
  readinessBadgeClasses,
} from './lenderTypes';

interface LenderApplicationsTabProps {
  applications: LenderAppRow[];
  onInspectBorrower: (businessId: string) => void;
  onUpdateAppStatus: (
    appId: string,
    nextStatus: 'UNDER_REVIEW' | 'DOCUMENTS_REQUIRED' | 'APPROVED' | 'SANCTIONED' | 'DISBURSED' | 'REJECTED',
    options?: {
      annualInterestRatePct?: number;
      processingFeePct?: number;
      decisionReason?: string;
      denialReasonCode?: PathToYesTemplate['code'];
    }
  ) => Promise<void>;
  onReviewDoc: (docId: string, reviewStatus: 'VERIFIED' | 'REJECTED') => Promise<void>;
  onDownloadDoc: (docId: string) => Promise<void>;
}

type StageFilter = 'ALL' | 'ACTION' | 'APPROVED' | 'CLOSED';

export const LenderApplicationsTab: React.FC<LenderApplicationsTabProps> = ({
  applications,
  onInspectBorrower,
  onUpdateAppStatus,
  onReviewDoc,
  onDownloadDoc,
}) => {
  const [stageFilter, setStageFilter] = useState<StageFilter>('ALL');
  const [kfsRates, setKfsRates] = useState<Record<string, { apr: number; feePct: number }>>({});
  const [denialOpenFor, setDenialOpenFor] = useState<string | null>(null);
  const [denialCode, setDenialCode] = useState<PathToYesTemplate['code']>('INSUFFICIENT_DSCR');
  const [busyAppId, setBusyAppId] = useState<string | null>(null);

  const getTerms = (appId: string) => kfsRates[appId] || { apr: 18, feePct: 2 };

  const visibleApps = useMemo(() => {
    if (stageFilter === 'ALL') return applications;
    if (stageFilter === 'ACTION') {
      return applications.filter((a) =>
        ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_REQUIRED'].includes(a.status)
      );
    }
    if (stageFilter === 'APPROVED') {
      return applications.filter((a) => ['APPROVED', 'SANCTIONED'].includes(a.status));
    }
    return applications.filter((a) => ['DISBURSED', 'REJECTED'].includes(a.status));
  }, [applications, stageFilter]);

  const stageChips: Array<{ id: StageFilter; label: string; count: number }> = [
    { id: 'ALL', label: 'All Applications', count: applications.length },
    {
      id: 'ACTION',
      label: 'Action Needed',
      count: applications.filter((a) =>
        ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_REQUIRED'].includes(a.status)
      ).length,
    },
    {
      id: 'APPROVED',
      label: 'Approved / Sanctioned',
      count: applications.filter((a) => ['APPROVED', 'SANCTIONED'].includes(a.status)).length,
    },
    {
      id: 'CLOSED',
      label: 'Disbursed / Closed',
      count: applications.filter((a) => ['DISBURSED', 'REJECTED'].includes(a.status)).length,
    },
  ];

  const triggerStatus = async (
    appId: string,
    nextStatus: 'UNDER_REVIEW' | 'DOCUMENTS_REQUIRED' | 'APPROVED' | 'SANCTIONED' | 'DISBURSED' | 'REJECTED',
    extra?: {
      decisionReason?: string;
      denialReasonCode?: PathToYesTemplate['code'];
    }
  ) => {
    setBusyAppId(appId);
    const terms = getTerms(appId);
    try {
      await onUpdateAppStatus(appId, nextStatus, {
        annualInterestRatePct: terms.apr,
        processingFeePct: terms.feePct,
        ...extra,
      });
      if (nextStatus === 'REJECTED') {
        setDenialOpenFor(null);
      }
    } finally {
      setBusyAppId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-primary-container">
            Credit Committee Underwriting Desk
          </p>
          <h1 className="font-display text-2xl font-extrabold text-on-surface tracking-tight mt-0.5">
            Applications, Live KFS &amp; Path-to-Yes Recovery
          </h1>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {stageChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setStageFilter(chip.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors tabular-nums ${
                stageFilter === chip.id
                  ? 'bg-midnight-surface text-midnight-text-primary'
                  : 'bg-surface-container-lowest border border-outline-border text-on-surface-variant hover:border-primary-container'
              }`}
            >
              {chip.label} ({chip.count})
            </button>
          ))}
        </div>
      </div>

      {visibleApps.length === 0 ? (
        <div className="bg-surface-container-lowest border border-outline-border rounded-2xl p-8 text-center text-xs text-on-surface-variant">
          No applications in this stage filter.
        </div>
      ) : (
        <div className="space-y-5">
          {visibleApps.map((app) => {
            const terms = getTerms(app.id);
            const kfs = computeKfsPreview({
              principalPaise: app.requestedAmountPaise,
              annualInterestRatePct: terms.apr,
              tenureMonths: app.tenureMonths,
              processingFeePct: terms.feePct,
            });
            const uof = app.useOfFunds;
            const uofTotal = uof
              ? Math.max(1, uof.equipmentPaise + uof.inventoryPaise + uof.workingCapitalPaise)
              : 0;
            const activeTemplate =
              PATH_TO_YES_TEMPLATES.find((t) => t.code === denialCode) || PATH_TO_YES_TEMPLATES[0];
            const isClosed = app.status === 'DISBURSED' || app.status === 'REJECTED';

            return (
              <article
                key={app.id}
                className="bg-surface-container-lowest border border-outline-border rounded-2xl overflow-hidden"
              >
                {/* Application Header */}
                <div className="p-5 sm:p-6 border-b border-outline-border flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display text-base font-extrabold text-on-surface">
                        {app.businessName}
                      </span>
                      <span className="text-xs font-semibold text-outline tabular-nums">
                        {app.applicationCode}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${appStatusClasses(
                          app.status
                        )}`}
                      >
                        {app.status.replace(/_/g, ' ')}
                      </span>
                      {app.readinessLevel && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${readinessBadgeClasses(
                            app.readinessLevel
                          )}`}
                        >
                          {app.readinessLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-on-surface-variant">
                      {app.vendorName || 'Vendor'} · {app.businessType || 'Micro-Enterprise'} ·{' '}
                      {app.location || 'India'}
                    </p>
                    <p className="text-xs text-on-surface font-medium pt-0.5">
                      Purpose: {app.purpose}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 shrink-0">
                    <div className="text-left lg:text-right">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-outline">
                        Requested Ticket
                      </p>
                      <p className="font-display text-xl font-extrabold tabular-nums text-on-surface">
                        {formatPaise(app.requestedAmountPaise)}{' '}
                        <span className="text-xs font-semibold text-outline">
                          / {app.tenureMonths} mo
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onInspectBorrower(app.businessId)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-surface border border-outline-border hover:border-primary-container text-xs font-semibold text-on-surface inline-flex items-center gap-1.5"
                    >
                      {app.hasActiveConsent ? (
                        <ShieldCheck className="w-3.5 h-3.5 text-primary-container" />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5 text-error-crimson" />
                      )}
                      <span>View 5 C&apos;s Dossier</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Body Grid: Left (Use of Funds + Documents) | Right (Interactive KFS Calculator) */}
                <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-6 space-y-4">
                    {/* Itemized Use of Funds Bar */}
                    {uof && uofTotal > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-display font-bold text-on-surface">
                            Itemized Use of Funds
                          </span>
                          <span className="text-[11px] text-outline tabular-nums">
                            {formatPaise(uofTotal)} planned
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-surface-container-low overflow-hidden flex gap-0.5">
                          {uof.equipmentPaise > 0 && (
                            <div
                              style={{ width: `${Math.round((uof.equipmentPaise / uofTotal) * 100)}%` }}
                              className="bg-primary-container h-full"
                              title={`Equipment: ${formatPaise(uof.equipmentPaise)}`}
                            />
                          )}
                          {uof.inventoryPaise > 0 && (
                            <div
                              style={{ width: `${Math.round((uof.inventoryPaise / uofTotal) * 100)}%` }}
                              className="bg-secondary h-full"
                              title={`Inventory: ${formatPaise(uof.inventoryPaise)}`}
                            />
                          )}
                          {uof.workingCapitalPaise > 0 && (
                            <div
                              style={{
                                width: `${Math.round((uof.workingCapitalPaise / uofTotal) * 100)}%`,
                              }}
                              className="bg-tertiary-soft h-full"
                              title={`Working Capital: ${formatPaise(uof.workingCapitalPaise)}`}
                            />
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-[11px] tabular-nums">
                          <div>
                            <span className="inline-flex items-center gap-1 text-outline">
                              <span className="w-2 h-2 rounded-xs bg-primary-container" />
                              Equipment
                            </span>
                            <p className="font-bold text-on-surface">
                              {formatPaise(uof.equipmentPaise)}
                            </p>
                          </div>
                          <div>
                            <span className="inline-flex items-center gap-1 text-outline">
                              <span className="w-2 h-2 rounded-xs bg-secondary" />
                              Inventory
                            </span>
                            <p className="font-bold text-on-surface">
                              {formatPaise(uof.inventoryPaise)}
                            </p>
                          </div>
                          <div>
                            <span className="inline-flex items-center gap-1 text-outline">
                              <span className="w-2 h-2 rounded-xs bg-tertiary-soft" />
                              Working Cap
                            </span>
                            <p className="font-bold text-on-surface">
                              {formatPaise(uof.workingCapitalPaise)}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Vault Supporting Documents */}
                    <div className="space-y-2">
                      <p className="font-display text-xs font-bold text-on-surface flex items-center gap-1.5">
                        <FileCheck2 className="w-3.5 h-3.5 text-primary-container" />
                        <span>Vault Supporting Documents ({app.documents.length})</span>
                      </p>
                      {app.documents.length === 0 ? (
                        <p className="text-xs text-outline p-3 rounded-xl bg-surface border border-outline-border">
                          No KYC or license uploads attached yet. Request documents before sanction.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {app.documents.map((doc) => (
                            <div
                              key={doc.id}
                              className="px-3.5 py-2.5 rounded-xl bg-surface border border-outline-border flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-on-surface truncate">
                                  {doc.fileName}
                                </p>
                                <p className="text-[11px] text-outline">
                                  {doc.documentType.replace(/_/g, ' ')} ·{' '}
                                  <strong
                                    className={
                                      doc.reviewStatus === 'VERIFIED'
                                        ? 'text-primary-container'
                                        : doc.reviewStatus === 'REJECTED'
                                          ? 'text-error-crimson'
                                          : 'text-status-reported-text'
                                    }
                                  >
                                    {doc.reviewStatus}
                                  </strong>
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void onDownloadDoc(doc.id)}
                                  className="px-2.5 py-1 rounded-full bg-surface-container-lowest border border-outline-border hover:border-primary-container text-[11px] font-semibold text-on-surface inline-flex items-center gap-1"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>Signed URL</span>
                                </button>
                                {doc.reviewStatus !== 'VERIFIED' && (
                                  <button
                                    type="button"
                                    onClick={() => void onReviewDoc(doc.id, 'VERIFIED')}
                                    className="px-2.5 py-1 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-[11px] font-bold"
                                  >
                                    Verify
                                  </button>
                                )}
                                {doc.reviewStatus !== 'REJECTED' && (
                                  <button
                                    type="button"
                                    onClick={() => void onReviewDoc(doc.id, 'REJECTED')}
                                    className="px-2.5 py-1 rounded-full bg-status-shortfall-bg text-status-shortfall-text text-[11px] font-bold"
                                  >
                                    Flag
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {app.decisionReason && (
                      <div className="p-3 rounded-xl bg-surface border border-outline-border text-xs text-on-surface-variant">
                        <strong className="text-on-surface">Officer Decision Note:</strong>{' '}
                        {app.decisionReason}
                      </div>
                    )}
                  </div>

                  {/* Right 6 Cols: Live Key Fact Statement (KFS) Calculator */}
                  <div className="lg:col-span-6 bg-surface border border-outline-border rounded-xl p-4 sm:p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-bold text-on-surface inline-flex items-center gap-1.5">
                        <Calculator className="w-4 h-4 text-primary-container" />
                        <span>Live Key Fact Statement (KFS) Preview</span>
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-secondary">
                        Reducing Balance
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <label className="space-y-1 block">
                        <span className="text-[11px] font-semibold text-outline">
                          Annual Interest Rate (% APR)
                        </span>
                        <input
                          type="number"
                          min={6}
                          max={36}
                          step={0.5}
                          disabled={isClosed}
                          value={terms.apr}
                          onChange={(e) =>
                            setKfsRates((prev) => ({
                              ...prev,
                              [app.id]: {
                                ...terms,
                                apr: Math.max(1, Math.min(48, Number(e.target.value) || 18)),
                              },
                            }))
                          }
                          className="w-full h-9 px-3 rounded-lg bg-surface-container-lowest border border-outline-border text-on-surface font-semibold tabular-nums focus:outline-none focus:border-primary-container"
                        />
                      </label>
                      <label className="space-y-1 block">
                        <span className="text-[11px] font-semibold text-outline">
                          Upfront Processing Fee (%)
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={6}
                          step={0.5}
                          disabled={isClosed}
                          value={terms.feePct}
                          onChange={(e) =>
                            setKfsRates((prev) => ({
                              ...prev,
                              [app.id]: {
                                ...terms,
                                feePct: Math.max(0, Math.min(10, Number(e.target.value) || 0)),
                              },
                            }))
                          }
                          className="w-full h-9 px-3 rounded-lg bg-surface-container-lowest border border-outline-border text-on-surface font-semibold tabular-nums focus:outline-none focus:border-primary-container"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-xs tabular-nums">
                      <div className="p-2.5 rounded-lg bg-surface-container-lowest border border-outline-border">
                        <p className="text-[10px] font-semibold text-outline">Net Disbursed</p>
                        <p className="font-display text-sm font-extrabold text-primary mt-0.5">
                          {formatPaise(kfs.netDisbursedPaise)}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-surface-container-lowest border border-outline-border">
                        <p className="text-[10px] font-semibold text-outline">Monthly EMI</p>
                        <p className="font-display text-sm font-extrabold text-on-surface mt-0.5">
                          {formatPaise(kfs.monthlyEmiPaise)}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-surface-container-lowest border border-outline-border">
                        <p className="text-[10px] font-semibold text-outline">Total Interest</p>
                        <p className="font-display text-sm font-extrabold text-on-surface mt-0.5">
                          {formatPaise(kfs.totalInterestPaise)}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-surface-container-lowest border border-outline-border">
                        <p className="text-[10px] font-semibold text-outline">Effective APR</p>
                        <p className="font-display text-sm font-extrabold text-secondary mt-0.5">
                          {kfs.effectiveAprPct}%
                        </p>
                      </div>
                    </div>

                    {/* Officer Stage Actions */}
                    {!isClosed && (
                      <div className="pt-2 border-t border-outline-border flex flex-wrap gap-2">
                        {app.status === 'SUBMITTED' && (
                          <button
                            type="button"
                            disabled={busyAppId === app.id}
                            onClick={() => void triggerStatus(app.id, 'UNDER_REVIEW')}
                            className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-surface-container-lowest border border-outline-border hover:border-primary-container text-xs font-semibold text-on-surface"
                          >
                            Move to Under Review
                          </button>
                        )}
                        {['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_REQUIRED'].includes(
                          app.status
                        ) && (
                          <button
                            type="button"
                            disabled={busyAppId === app.id}
                            onClick={() => void triggerStatus(app.id, 'APPROVED')}
                            className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approve Terms</span>
                          </button>
                        )}
                        {app.status === 'APPROVED' && (
                          <button
                            type="button"
                            disabled={busyAppId === app.id}
                            onClick={() => void triggerStatus(app.id, 'SANCTIONED')}
                            className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold"
                          >
                            Issue KFS Sanction
                          </button>
                        )}
                        {(app.status === 'APPROVED' || app.status === 'SANCTIONED') && (
                          <button
                            type="button"
                            disabled={busyAppId === app.id}
                            onClick={() => void triggerStatus(app.id, 'DISBURSED')}
                            className="min-h-[36px] px-4 py-1.5 rounded-full bg-midnight-surface hover:bg-midnight-container text-midnight-text-primary text-xs font-semibold"
                          >
                            Disburse Net {formatPaise(kfs.netDisbursedPaise)}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setDenialOpenFor((prev) => (prev === app.id ? null : app.id))
                          }
                          className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-status-shortfall-bg text-status-shortfall-text text-xs font-semibold inline-flex items-center gap-1 ml-auto"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Path to Yes / Decline</span>
                        </button>
                      </div>
                    )}

                    {/* Structured "Turn a No into a Path to Yes" Recovery Drawer */}
                    {denialOpenFor === app.id && !isClosed && (
                      <div className="p-4 rounded-xl bg-status-shortfall-bg/70 border border-error-crimson/25 space-y-3 text-xs">
                        <div className="space-y-1">
                          <p className="font-display font-bold text-status-shortfall-text">
                            Turn a &ldquo;No&rdquo; into a 30-Day &ldquo;Path to Yes&rdquo;
                          </p>
                          <p className="text-on-surface-variant">
                            Select the structured underwriting reason so the vendor receives an
                            actionable recovery roadmap in their app.
                          </p>
                        </div>

                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold text-on-surface">
                            Denial Reason Code
                          </span>
                          <select
                            value={denialCode}
                            onChange={(e) =>
                              setDenialCode(e.target.value as PathToYesTemplate['code'])
                            }
                            className="w-full h-9 px-3 rounded-lg bg-surface-container-lowest border border-outline-border text-xs text-on-surface"
                          >
                            {PATH_TO_YES_TEMPLATES.map((tpl) => (
                              <option key={tpl.code} value={tpl.code}>
                                {tpl.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <div className="p-3 rounded-lg bg-surface-container-lowest border border-outline-border space-y-1.5">
                          <p className="text-[11px] font-bold text-on-surface">
                            Auto-Generated Vendor 30-Day Recovery Steps:
                          </p>
                          <ul className="space-y-1 text-[11px] text-on-surface-variant list-disc pl-4">
                            {activeTemplate.vendorRecoverySteps.map((step) => (
                              <li key={step}>{step}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setDenialOpenFor(null)}
                            className="px-3 py-1.5 rounded-full bg-surface-container-lowest border border-outline-border text-xs font-semibold text-on-surface"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busyAppId === app.id}
                            onClick={() =>
                              void triggerStatus(app.id, 'REJECTED', {
                                denialReasonCode: activeTemplate.code,
                                decisionReason: activeTemplate.officerSummary,
                              })
                            }
                            className="px-4 py-1.5 rounded-full bg-error-crimson text-white text-xs font-semibold"
                          >
                            Send Recovery Plan &amp; Decline
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  EyeOff,
  Sparkles,
  Lock,
  TrendingUp,
  Award,
  Wallet,
  Calendar,
  AlertTriangle,
} from 'lucide-react';
import { formatPaise } from '../../lib/apiClient';
import { rateFiveCCoverage } from '../../utils/lenderAnalytics';
import {
  type BorrowerQueueRow,
  type ConsentedSummaryPayload,
  readinessBadgeClasses,
  paymentStatusClasses,
} from './lenderTypes';

interface LenderBorrowersTabProps {
  borrowers: BorrowerQueueRow[];
  selectedBizId: string | null;
  onSelectBiz: (bizId: string) => void;
  borrowerSummary: ConsentedSummaryPayload | null;
  consentDeniedMsg: string | null;
  isLoadingSummary: boolean;
}

type RiskFilter = 'ALL' | 'POTENTIAL_SHORTFALL' | 'ATTENTION' | 'ON_TRACK' | 'CONSENT_LOCKED';

export const LenderBorrowersTab: React.FC<LenderBorrowersTabProps> = ({
  borrowers,
  selectedBizId,
  onSelectBiz,
  borrowerSummary,
  consentDeniedMsg,
  isLoadingSummary,
}) => {
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('ALL');

  const visibleBorrowers = useMemo(() => {
    if (riskFilter === 'ALL') return borrowers;
    return borrowers.filter((b) => b.readinessLevel === riskFilter);
  }, [borrowers, riskFilter]);

  const selectedBorrowerRow = borrowers.find((b) => b.businessId === selectedBizId) || null;

  const filterChips: Array<{ id: RiskFilter; label: string; count: number }> = [
    { id: 'ALL', label: 'All', count: borrowers.length },
    {
      id: 'POTENTIAL_SHORTFALL',
      label: 'Shortfall',
      count: borrowers.filter((b) => b.readinessLevel === 'POTENTIAL_SHORTFALL').length,
    },
    {
      id: 'ATTENTION',
      label: 'Watch',
      count: borrowers.filter((b) => b.readinessLevel === 'ATTENTION').length,
    },
    {
      id: 'ON_TRACK',
      label: 'On Track',
      count: borrowers.filter((b) => b.readinessLevel === 'ON_TRACK').length,
    },
    {
      id: 'CONSENT_LOCKED',
      label: 'Locked',
      count: borrowers.filter((b) => b.readinessLevel === 'CONSENT_LOCKED').length,
    },
  ];

  const fiveCs = borrowerSummary?.filteredSummary.fiveCs;
  const coverageRating = rateFiveCCoverage(fiveCs?.capacity.coverageMultiple ?? null);
  const trend = borrowerSummary?.filteredSummary.recentTrend || [];
  const maxTrendVal = Math.max(
    1,
    ...trend.map((d) => Math.max(d.salesPaise, d.expensePaise))
  );

  return (
    <div className="space-y-5">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-primary-container">
          Consent-Gated Credit Dossiers
        </p>
        <h1 className="font-display text-2xl font-extrabold text-on-surface tracking-tight mt-0.5">
          Borrower Queue &amp; 5 C&apos;s Underwriting Scorecard
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Filterable Borrower Queue */}
        <section className="lg:col-span-5 bg-surface-container-lowest border border-outline-border rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap gap-1.5 pb-3 border-b border-outline-border">
            {filterChips.map((chip) => {
              const active = riskFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setRiskFilter(chip.id)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors tabular-nums ${
                    active
                      ? 'bg-midnight-surface text-midnight-text-primary'
                      : 'bg-surface text-on-surface-variant hover:bg-surface-container-low'
                  }`}
                >
                  {chip.label} ({chip.count})
                </button>
              );
            })}
          </div>

          <div className="space-y-2.5">
            {visibleBorrowers.length === 0 ? (
              <p className="text-xs text-on-surface-variant py-6 text-center">
                No borrowers match this risk filter.
              </p>
            ) : (
              visibleBorrowers.map((b) => {
                const selected = selectedBizId === b.businessId;
                return (
                  <button
                    key={b.businessId}
                    type="button"
                    onClick={() => onSelectBiz(b.businessId)}
                    className={`w-full text-left p-4 rounded-xl border transition-all ${
                      selected
                        ? 'bg-status-confirmed-bg/70 border-primary-container shadow-xs'
                        : 'bg-surface border-outline-border hover:border-primary-container/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-on-surface truncate">
                          {b.businessName}
                        </p>
                        <p className="text-xs text-on-surface-variant mt-0.5 truncate">
                          {b.vendorName} · {b.businessType}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${readinessBadgeClasses(
                          b.readinessLevel
                        )}`}
                      >
                        {b.readinessLabel}
                      </span>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-outline-border/70 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                      <span className="font-semibold text-on-surface">
                        OS: {formatPaise(b.outstandingPrincipalPaise)}
                      </span>
                      <span className="text-outline">
                        {b.hasActiveConsent
                          ? b.nextDueDate
                            ? `Next EMI ${b.nextDueDate}`
                            : `${b.activeLoansCount} active loan`
                          : 'DPDP Consent Revoked'}
                      </span>
                    </div>

                    {b.openExceptionsCount > 0 && (
                      <p className="mt-1.5 text-[11px] font-semibold text-error-crimson inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        <span>
                          {b.openExceptionsCount} open payment reconciliation exception
                        </span>
                      </p>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right 7 Cols: Consent-Gated 5 C's Dossier or DPDP Consent Lock */}
        <section className="lg:col-span-7">
          {isLoadingSummary ? (
            <div className="bg-surface-container-lowest border border-outline-border rounded-2xl p-8 space-y-4 animate-pulse">
              <div className="h-24 rounded-xl bg-midnight-surface/85" />
              <div className="grid grid-cols-2 gap-4">
                <div className="h-28 rounded-xl bg-surface-container-low" />
                <div className="h-28 rounded-xl bg-surface-container-low" />
              </div>
              <div className="h-36 rounded-xl bg-surface-container-low" />
            </div>
          ) : consentDeniedMsg ? (
            <div className="bg-surface-container-lowest border-2 border-error-crimson/35 rounded-2xl overflow-hidden shadow-sm">
              <div className="bg-midnight-surface text-midnight-text-primary p-6 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-status-shortfall-bg">
                    <Lock className="w-3.5 h-3.5 text-error-crimson" />
                    DPDP Consent Firewall Enforced · HTTP 403
                  </span>
                  <h2 className="font-display text-xl font-extrabold text-midnight-text-primary">
                    {selectedBorrowerRow?.businessName || 'Borrower Dossier Locked'}
                  </h2>
                  <p className="text-xs text-midnight-text-variant">
                    {selectedBorrowerRow
                      ? `${selectedBorrowerRow.vendorName} · ${selectedBorrowerRow.businessType} · ${selectedBorrowerRow.location}`
                      : 'No active unrevoked data-sharing consent on file.'}
                  </p>
                </div>
                <div className="w-11 h-11 rounded-xl bg-error-crimson/20 border border-error-crimson/40 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-6 h-6 text-status-shortfall-bg" />
                </div>
              </div>

              <div className="p-6 space-y-4">
                <div className="p-4 rounded-xl bg-status-shortfall-bg border border-error-crimson/25 text-xs text-status-shortfall-text space-y-1.5">
                  <p className="font-bold">Access Blocked by Server Consent Guard</p>
                  <p className="leading-relaxed">{consentDeniedMsg}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-surface border border-outline-border">
                    <p className="text-outline font-semibold">Redacted Financial Fields</p>
                    <p className="text-on-surface font-medium mt-1">
                      Earned Revenue, Operating Expenses, 5 C&apos;s Scorecard, Forecast Scenarios,
                      and Repayment History are strictly withheld.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface border border-outline-border">
                    <p className="text-outline font-semibold">Audit Trail Proof</p>
                    <p className="text-on-surface font-medium mt-1">
                      This <strong className="text-error-crimson">DENY</strong> event has been
                      written immutably to <code className="font-semibold">consent_access_events</code>{' '}
                      and is visible to the vendor in their Consent Vault.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : borrowerSummary ? (
            <div className="bg-surface-container-lowest border border-outline-border rounded-2xl overflow-hidden">
              {/* Midnight Sapphire Dossier Banner */}
              <div className="bg-midnight-surface text-midnight-text-primary p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-primary-fixed-dim">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>
                      Active DPDP Consent · {borrowerSummary.consent.purpose.replace(/_/g, ' ')} ·
                      Valid until {new Date(borrowerSummary.consent.expiresAt).toLocaleDateString()}
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-extrabold text-midnight-text-primary">
                    {borrowerSummary.business.businessName}
                  </h2>
                  <p className="text-xs text-midnight-text-variant">
                    {borrowerSummary.business.businessType} · {borrowerSummary.business.location} ·{' '}
                    {borrowerSummary.business.operatingYears} yrs operating
                  </p>
                </div>
                <div className="flex flex-col sm:items-end gap-1.5 shrink-0">
                  {borrowerSummary.filteredSummary.readiness && (
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold ${readinessBadgeClasses(
                        borrowerSummary.filteredSummary.readiness.level
                      )}`}
                    >
                      {borrowerSummary.filteredSummary.readiness.label}
                    </span>
                  )}
                  <span className="text-[11px] text-tertiary-soft font-semibold tabular-nums">
                    {borrowerSummary.consent.returnedFields.length} scopes granted ·{' '}
                    {borrowerSummary.consent.blockedFields.length} redacted
                  </span>
                </div>
              </div>

              <div className="p-5 sm:p-6 space-y-6">
                {/* Household Privacy Firewall Banner */}
                {borrowerSummary.filteredSummary.householdPrivacyRedacted && (
                  <div className="px-4 py-3 bg-status-reported-bg border border-tertiary-soft/45 rounded-xl text-xs text-status-reported-text flex items-center gap-2.5">
                    <EyeOff className="w-4 h-4 shrink-0" />
                    <span>
                      <strong>Household Privacy Firewall Active:</strong> Personal &amp; family
                      withdrawals are cryptographically omitted from this lender response.
                    </span>
                  </div>
                )}

                {/* 5 C's Underwriting Scorecard Grid */}
                {fiveCs && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold text-on-surface uppercase tracking-wider">
                        5 C&apos;s Micro-Enterprise Scorecard
                      </h3>
                      <span className="text-[11px] font-semibold text-secondary">
                        Cashflow-First Underwriting
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                      {/* Capacity */}
                      <div className="p-4 rounded-xl bg-surface border border-outline-border space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-outline uppercase tracking-wider text-[10px] inline-flex items-center gap-1">
                            <TrendingUp className="w-3.5 h-3.5 text-primary-container" />
                            1. Capacity (Cashflow)
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              coverageRating.tone === 'cobalt'
                                ? 'bg-status-confirmed-bg text-status-confirmed-text'
                                : coverageRating.tone === 'gold'
                                  ? 'bg-status-reported-bg text-status-reported-text'
                                  : coverageRating.tone === 'crimson'
                                    ? 'bg-status-shortfall-bg text-status-shortfall-text'
                                    : 'bg-status-draft-bg text-status-draft-text'
                            }`}
                          >
                            {coverageRating.label}
                          </span>
                        </div>
                        <p className="font-display text-lg font-extrabold tabular-nums text-on-surface">
                          {fiveCs.capacity.netCashFlowPaise !== null
                            ? formatPaise(fiveCs.capacity.netCashFlowPaise)
                            : 'Scoped Out'}
                        </p>
                        <p className="text-[11px] text-on-surface-variant tabular-nums">
                          Operating Margin:{' '}
                          <strong className="text-on-surface">
                            {fiveCs.capacity.operatingMarginPct !== null
                              ? `${fiveCs.capacity.operatingMarginPct}%`
                              : '—'}
                          </strong>{' '}
                          · Debt Coverage:{' '}
                          <strong className="text-on-surface">
                            {fiveCs.capacity.coverageMultiple !== null
                              ? `${fiveCs.capacity.coverageMultiple}x`
                              : '—'}
                          </strong>
                        </p>
                      </div>

                      {/* Character */}
                      <div className="p-4 rounded-xl bg-surface border border-outline-border space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-outline uppercase tracking-wider text-[10px] inline-flex items-center gap-1">
                            <Award className="w-3.5 h-3.5 text-primary-container" />
                            2. Character (Repayment)
                          </span>
                          <span className="text-[11px] font-bold tabular-nums text-primary">
                            {fiveCs.character.onTimeRatePct !== null
                              ? `${fiveCs.character.onTimeRatePct}% confirmed`
                              : '—'}
                          </span>
                        </div>
                        <p className="font-display text-lg font-extrabold tabular-nums text-on-surface">
                          {fiveCs.character.confirmedPaymentsCount ?? 0} /{' '}
                          {fiveCs.character.totalPaymentsCount ?? 0} Installments
                        </p>
                        <p className="text-[11px] text-on-surface-variant tabular-nums">
                          Open Exceptions:{' '}
                          <strong
                            className={
                              (fiveCs.character.openExceptionsCount || 0) > 0
                                ? 'text-error-crimson'
                                : 'text-on-surface'
                            }
                          >
                            {fiveCs.character.openExceptionsCount ?? 0}
                          </strong>
                        </p>
                      </div>

                      {/* Capital & Digital Footprint */}
                      <div className="p-4 rounded-xl bg-surface border border-outline-border space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-outline uppercase tracking-wider text-[10px] inline-flex items-center gap-1">
                            <Wallet className="w-3.5 h-3.5 text-tertiary-container" />
                            3. Capital &amp; UPI Mix
                          </span>
                          <span className="text-[11px] font-bold tabular-nums text-on-surface">
                            {fiveCs.capital.upiSharePct !== null
                              ? `${fiveCs.capital.upiSharePct}% UPI`
                              : '—'}
                          </span>
                        </div>
                        <p className="font-display text-lg font-extrabold tabular-nums text-on-surface">
                          {fiveCs.capital.cashReservedPaise !== null
                            ? formatPaise(fiveCs.capital.cashReservedPaise)
                            : 'Scoped Out'}{' '}
                          <span className="text-[11px] font-medium text-outline">reserve</span>
                        </p>
                        {fiveCs.capital.upiSharePct !== null && (
                          <div className="h-2 w-full rounded-full bg-surface-container-high overflow-hidden flex">
                            <div
                              style={{ width: `${fiveCs.capital.upiSharePct}%` }}
                              className="bg-primary-container h-full"
                            />
                            <div
                              style={{ width: `${fiveCs.capital.cashSharePct || 0}%` }}
                              className="bg-tertiary-soft h-full"
                            />
                          </div>
                        )}
                      </div>

                      {/* Conditions & Ledger Discipline */}
                      <div className="p-4 rounded-xl bg-surface border border-outline-border space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-outline uppercase tracking-wider text-[10px] inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-secondary" />
                            4. Conditions &amp; Data Grade
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-secondary-fixed/60 text-secondary text-[10px] font-bold">
                            Grade {fiveCs.conditions.dataConfidenceGrade || 'N/A'}
                          </span>
                        </div>
                        <p className="font-display text-lg font-extrabold tabular-nums text-on-surface">
                          {fiveCs.conditions.operatingYears} yrs ·{' '}
                          {fiveCs.conditions.operatingDaysPerWeek}d/wk
                        </p>
                        <p className="text-[11px] text-on-surface-variant tabular-nums">
                          Ledger Coverage:{' '}
                          <strong className="text-on-surface">
                            {fiveCs.conditions.recordedDays ?? 0}/{fiveCs.conditions.windowDays ?? 30}
                          </strong>{' '}
                          recorded days
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* 7-Day Consented Revenue vs Operating Expenses SVG Chart */}
                {trend.length > 0 && (
                  <div className="space-y-3 pt-2 border-t border-outline-border">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-sm font-bold text-on-surface">
                          7-Day Consented Cashflow Pulse
                        </h3>
                        <p className="text-[11px] text-outline">
                          Earned sales vs business operating expenses (excludes household &amp; loan
                          disbursals)
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-semibold">
                        <span className="inline-flex items-center gap-1 text-on-surface">
                          <span className="w-2.5 h-2.5 rounded-xs bg-primary-container" />
                          Sales ({formatPaise(borrowerSummary.filteredSummary.totalIncomePaise)})
                        </span>
                        <span className="inline-flex items-center gap-1 text-on-surface-variant">
                          <span className="w-2.5 h-2.5 rounded-xs bg-outline-variant" />
                          OpEx (
                          {formatPaise(borrowerSummary.filteredSummary.totalOperatingExpensePaise)})
                        </span>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-surface border border-outline-border">
                      <div className="grid grid-cols-7 gap-2 items-end h-32">
                        {trend.map((day) => {
                          const salesPct = Math.max(
                            6,
                            Math.round((day.salesPaise / maxTrendVal) * 100)
                          );
                          const expPct = Math.max(
                            day.expensePaise > 0 ? 6 : 0,
                            Math.round((day.expensePaise / maxTrendVal) * 100)
                          );
                          return (
                            <div
                              key={day.date}
                              className="flex flex-col items-center gap-1.5 h-full justify-end"
                            >
                              <div className="w-full flex items-end justify-center gap-1 flex-1">
                                <div
                                  style={{ height: `${salesPct}%` }}
                                  className="w-3 sm:w-4 rounded-t bg-primary-container transition-all"
                                  title={`${day.date} Sales: ${formatPaise(day.salesPaise)}`}
                                />
                                <div
                                  style={{ height: `${expPct}%` }}
                                  className="w-3 sm:w-4 rounded-t bg-outline-variant transition-all"
                                  title={`${day.date} OpEx: ${formatPaise(day.expensePaise)}`}
                                />
                              </div>
                              <span className="text-[10px] font-medium text-outline tabular-nums">
                                {day.date.slice(5)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* 3-Scenario Repayment Stress Headroom (Royal Violet AI Accent) */}
                {borrowerSummary.filteredSummary.scenarios && (
                  <div className="p-4 rounded-xl bg-secondary-fixed/35 border border-secondary/25 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-bold text-secondary inline-flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4" />
                        <span>14-Day Stress-Tested Repayment Headroom</span>
                      </span>
                      <span className="text-[11px] font-semibold text-on-surface-variant tabular-nums">
                        Contractual Due:{' '}
                        {formatPaise(
                          borrowerSummary.filteredSummary.scenarios.EXPECTED
                            .contractualRepaymentsDuePaise
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      {(
                        [
                          {
                            key: 'CONSERVATIVE',
                            title: 'Conservative (-20%)',
                            data: borrowerSummary.filteredSummary.scenarios.CONSERVATIVE,
                          },
                          {
                            key: 'EXPECTED',
                            title: 'Expected Baseline',
                            data: borrowerSummary.filteredSummary.scenarios.EXPECTED,
                          },
                          {
                            key: 'OPTIMISTIC',
                            title: 'Optimistic (+15%)',
                            data: borrowerSummary.filteredSummary.scenarios.OPTIMISTIC,
                          },
                        ] as const
                      ).map((sc) => {
                        const netHeadroomPaise =
                          sc.data.forecastCashForDebtPaise -
                          sc.data.contractualRepaymentsDuePaise;
                        const isShortfall =
                          sc.data.repaymentGapPaise > 0 || netHeadroomPaise < 0;
                        return (
                          <div
                            key={sc.key}
                            className="p-3 rounded-lg bg-surface-container-lowest border border-outline-border space-y-1"
                          >
                            <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
                              {sc.title}
                            </p>
                            <p
                              className={`font-display text-sm font-extrabold tabular-nums ${
                                isShortfall ? 'text-error-crimson' : 'text-primary'
                              }`}
                            >
                              {isShortfall
                                ? `-${formatPaise(Math.abs(netHeadroomPaise))}`
                                : `+${formatPaise(netHeadroomPaise)}`}
                            </p>
                            <p className="text-[10px] text-outline tabular-nums">
                              {isShortfall ? 'Shortfall · ' : 'Surplus · '}Cash:{' '}
                              {formatPaise(sc.data.forecastCashForDebtPaise)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Consented Repayment History */}
                {borrowerSummary.filteredSummary.repaymentHistory && (
                  <div className="space-y-2.5 text-xs pt-2 border-t border-outline-border">
                    <div className="flex items-center justify-between">
                      <p className="font-display font-bold text-on-surface">
                        Consented Repayment Ledger (
                        {borrowerSummary.filteredSummary.repaymentHistory.loans.length} loans ·{' '}
                        {borrowerSummary.filteredSummary.repaymentHistory.payments.length} payments)
                      </p>
                    </div>
                    <div className="divide-y divide-outline-border border border-outline-border rounded-xl overflow-hidden bg-surface">
                      {borrowerSummary.filteredSummary.repaymentHistory.payments.length === 0 ? (
                        <p className="p-4 text-outline">No payments recorded yet.</p>
                      ) : (
                        borrowerSummary.filteredSummary.repaymentHistory.payments.map((p) => (
                          <div
                            key={p.id}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="tabular-nums text-on-surface font-semibold">
                                {p.paymentDate}
                              </span>
                              <span className="text-outline ml-2 tabular-nums">
                                {p.referenceNumber}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="tabular-nums font-bold text-on-surface">
                                {formatPaise(p.amountPaise)}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${paymentStatusClasses(
                                  p.status
                                )}`}
                              >
                                {p.status.replace('_', ' ')}
                              </span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-surface-container-lowest border border-outline-border rounded-2xl p-8 text-center text-xs text-on-surface-variant">
              Select a borrower from the left rail to run the DPDP Consent Guard and load their 5
              C&apos;s scorecard.
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

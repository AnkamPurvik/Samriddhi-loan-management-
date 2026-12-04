import React from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Activity,
  Lock,
  TrendingUp,
  FileCheck2,
  ShieldAlert,
} from 'lucide-react';
import { formatPaise } from '../../lib/apiClient';
import {
  type LenderOverviewPayload,
  readinessBadgeClasses,
} from './lenderTypes';

interface LenderOverviewTabProps {
  overview: LenderOverviewPayload;
  onInspectBorrower: (businessId: string) => void;
  onNavigateTab: (path: string) => void;
}

export const LenderOverviewTab: React.FC<LenderOverviewTabProps> = ({
  overview,
  onInspectBorrower,
  onNavigateTab,
}) => {
  const { metrics, readinessBreakdown, earlyDistressQueue, upcomingRepayments, recentConsentEvents } =
    overview;

  const totalCohort =
    readinessBreakdown.onTrack +
    readinessBreakdown.attention +
    readinessBreakdown.shortfall +
    readinessBreakdown.consentLocked +
    readinessBreakdown.insufficientData;

  const pct = (n: number) => (totalCohort > 0 ? Math.round((n / totalCohort) * 100) : 0);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-primary-container">
            Institutional Command Desk · {overview.institution.registrationCode}
          </p>
          <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-on-surface tracking-tight mt-0.5">
            {overview.institution.name}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <button
            type="button"
            onClick={() => onNavigateTab('/lender/borrowers')}
            className="min-h-[38px] px-4 py-2 rounded-full bg-surface-container-lowest border border-outline-border hover:border-primary-container text-on-surface font-semibold transition-colors"
          >
            Inspect Borrowers ({metrics.totalBorrowersCount})
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('/lender/reconciliation')}
            className="min-h-[38px] px-4 py-2 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold transition-colors"
          >
            Reconcile Queue ({metrics.reconciliationExceptionsCount})
          </button>
        </div>
      </div>

      {/* 4-Card Command KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {/* 1. Midnight Sapphire Spotlight: Active Principal Outstanding */}
        <div className="bg-midnight-surface text-midnight-text-primary rounded-2xl p-5 shadow-xl relative overflow-hidden flex flex-col justify-between gap-3">
          <div className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-primary-container/30 blur-[70px] pointer-events-none" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-midnight-text-variant">
              Active Principal Outstanding
            </p>
            <span className="text-[11px] font-bold text-tertiary-soft tabular-nums">
              {metrics.collectionEfficiencyPct}% CE
            </span>
          </div>
          <p className="relative z-10 font-display text-3xl font-extrabold tabular-nums text-midnight-text-primary">
            {formatPaise(metrics.totalOutstandingPaise)}
          </p>
          <div className="relative z-10 flex items-center justify-between text-xs text-primary-fixed-dim tabular-nums">
            <span>{metrics.activeLoansCount} active loans</span>
            <span>Collected {formatPaise(metrics.totalCollectedPaise)}</span>
          </div>
        </div>

        {/* 2. Portfolio Risk & PAR Exposure */}
        <div className="bg-surface-container-lowest border border-outline-border rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-outline">
              Portfolio at Risk (PAR 1+)
            </p>
            <TrendingUp
              className={`w-4 h-4 ${
                metrics.parRatePct > 10 ? 'text-error-crimson' : 'text-primary-container'
              }`}
            />
          </div>
          <div className="flex items-baseline gap-2.5">
            <p
              className={`font-display text-3xl font-extrabold tabular-nums ${
                metrics.parRatePct > 10 ? 'text-error-crimson' : 'text-on-surface'
              }`}
            >
              {metrics.parRatePct}%
            </p>
            <span className="text-xs font-semibold text-on-surface-variant tabular-nums">
              {formatPaise(metrics.parExposurePaise)}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-on-surface-variant">
            <span>
              {readinessBreakdown.onTrack}/{totalCohort} borrowers on track
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('/lender/reports')}
              className="font-semibold text-primary-container hover:underline min-h-[44px] min-w-[44px] sm:min-h-0 px-2 -mr-2 inline-flex items-center justify-end gap-0.5"
            >
              PAR Report
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* 3. Underwriting Pipeline Value */}
        <div className="bg-surface-container-lowest border border-outline-border rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-outline">
              Pending Pipeline Value
            </p>
            <FileCheck2 className="w-4 h-4 text-secondary" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <p className="font-display text-3xl font-extrabold tabular-nums text-on-surface">
              {formatPaise(metrics.pendingPipelineAmountPaise)}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs text-on-surface-variant">
            <span className="tabular-nums">
              {metrics.pendingApplicationsCount} application
              {metrics.pendingApplicationsCount === 1 ? '' : 's'} awaiting action
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('/lender/applications')}
              className="font-semibold text-primary-container hover:underline min-h-[44px] min-w-[44px] sm:min-h-0 px-2 -mr-2 inline-flex items-center justify-end gap-0.5"
            >
              Underwrite
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* 4. Reconciliation Exceptions & DPDP Consent Health */}
        <div className="bg-surface-container-lowest border border-outline-border rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-outline">
              Settlement Exceptions
            </p>
            <AlertTriangle className="w-4 h-4 text-error-crimson" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <p className="font-display text-3xl font-extrabold tabular-nums text-error-crimson">
              {metrics.reconciliationExceptionsCount}
            </p>
            <span className="text-xs font-semibold text-status-reported-text tabular-nums">
              +{metrics.awaitingConfirmationCount} awaiting bank match
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-on-surface-variant">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <ShieldCheck className="w-3.5 h-3.5 text-primary-container" />
              {metrics.activeConsentsCount}/{metrics.totalBorrowersCount} active consents
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('/lender/reconciliation')}
              className="font-semibold text-primary-container hover:underline min-h-[44px] min-w-[44px] sm:min-h-0 px-2 -mr-2 inline-flex items-center justify-end gap-0.5"
            >
              Resolve
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Command Grid: Left 7 Cols (Distress Radar + Priority Queue) | Right 5 Cols (14-Day Calendar + Consent Pulse) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Early Distress & Readiness Radar */}
        <section className="lg:col-span-7 bg-surface-container-lowest border border-outline-border rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-on-surface flex items-center gap-2">
                <Activity className="w-4 h-4 text-secondary" />
                <span>Early Distress &amp; Cashflow Readiness Radar</span>
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Consent-verified borrowers ranked by repayment stress, overdue days, and settlement
                variance.
              </p>
            </div>
            <span className="text-[11px] font-semibold text-outline tabular-nums">
              {totalCohort} cohort enterprises
            </span>
          </div>

          {/* Stacked Segmented Readiness Distribution Bar */}
          <div className="space-y-2.5">
            <div className="h-3 w-full rounded-full overflow-hidden bg-surface-container-low flex gap-0.5">
              {readinessBreakdown.onTrack > 0 && (
                <div
                  style={{ width: `${pct(readinessBreakdown.onTrack)}%` }}
                  className="bg-primary-container h-full transition-all"
                  title={`On Track: ${readinessBreakdown.onTrack}`}
                />
              )}
              {readinessBreakdown.attention > 0 && (
                <div
                  style={{ width: `${pct(readinessBreakdown.attention)}%` }}
                  className="bg-tertiary-soft h-full transition-all"
                  title={`Attention: ${readinessBreakdown.attention}`}
                />
              )}
              {readinessBreakdown.shortfall > 0 && (
                <div
                  style={{ width: `${pct(readinessBreakdown.shortfall)}%` }}
                  className="bg-error-crimson h-full transition-all"
                  title={`Potential Shortfall: ${readinessBreakdown.shortfall}`}
                />
              )}
              {readinessBreakdown.consentLocked > 0 && (
                <div
                  style={{ width: `${pct(readinessBreakdown.consentLocked)}%` }}
                  className="bg-midnight-surface h-full transition-all"
                  title={`Consent Locked: ${readinessBreakdown.consentLocked}`}
                />
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 text-on-surface font-medium tabular-nums">
                <span className="w-2.5 h-2.5 rounded-full bg-primary-container shrink-0" />
                <span>On Track ({readinessBreakdown.onTrack})</span>
              </div>
              <div className="flex items-center gap-1.5 text-on-surface font-medium tabular-nums">
                <span className="w-2.5 h-2.5 rounded-full bg-tertiary-soft shrink-0" />
                <span>Attention ({readinessBreakdown.attention})</span>
              </div>
              <div className="flex items-center gap-1.5 text-on-surface font-medium tabular-nums">
                <span className="w-2.5 h-2.5 rounded-full bg-error-crimson shrink-0" />
                <span>Shortfall ({readinessBreakdown.shortfall})</span>
              </div>
              <div className="flex items-center gap-1.5 text-on-surface font-medium tabular-nums">
                <span className="w-2.5 h-2.5 rounded-full bg-midnight-surface shrink-0" />
                <span>Consent Locked ({readinessBreakdown.consentLocked})</span>
              </div>
            </div>
          </div>

          {/* Priority Intervention Queue */}
          <div className="space-y-2.5 pt-2 border-t border-outline-border">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-outline">
                Priority Intervention Queue ({earlyDistressQueue.length})
              </p>
              <span className="text-[11px] text-outline">Click to open dossier</span>
            </div>

            {earlyDistressQueue.length === 0 ? (
              <div className="p-4 rounded-xl bg-status-confirmed-bg text-status-confirmed-text text-xs font-medium">
                All consented borrowers are currently On Track with zero open reconciliation
                exceptions.
              </div>
            ) : (
              <div className="divide-y divide-outline-border border border-outline-border rounded-xl overflow-hidden">
                {earlyDistressQueue.map((item) => (
                  <button
                    key={item.businessId}
                    type="button"
                    onClick={() => onInspectBorrower(item.businessId)}
                    className="w-full text-left px-4 py-3.5 bg-surface-container-lowest hover:bg-surface transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display text-sm font-bold text-on-surface truncate">
                          {item.businessName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${readinessBadgeClasses(
                            item.readinessLevel
                          )}`}
                        >
                          {item.readinessLabel}
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant">
                        {item.vendorName} · {item.businessType} · {item.location}
                      </p>
                      <p className="text-xs text-outline capitalize">{item.reasonSummary}</p>
                    </div>

                    <div className="flex sm:flex-col items-end justify-between gap-1 shrink-0">
                      <span className="font-display text-sm font-extrabold tabular-nums text-on-surface">
                        {formatPaise(item.outstandingPrincipalPaise)}
                      </span>
                      <span className="text-[11px] font-semibold text-primary-container inline-flex items-center gap-1">
                        {item.hasActiveConsent ? 'Inspect 5 Cs' : 'Test DPDP Gate'}
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right 5 Cols: 14-Day Repayment Calendar + DPDP Consent Pulse */}
        <div className="lg:col-span-5 space-y-6">
          {/* Upcoming 14-Day Repayment Calendar */}
          <section className="bg-surface-container-lowest border border-outline-border rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-on-surface flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-primary-container" />
                <span>14-Day Repayment Calendar</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('/lender/reconciliation')}
                className="text-xs font-semibold text-primary-container hover:underline min-h-[44px] min-w-[44px] sm:min-h-0 px-2 -mr-2 inline-flex items-center justify-end"
              >
                Full Queue
              </button>
            </div>

            {upcomingRepayments.length === 0 ? (
              <p className="text-xs text-on-surface-variant py-4">
                No installments due within the next 14 days.
              </p>
            ) : (
              <div className="divide-y divide-outline-border border border-outline-border rounded-xl overflow-hidden">
                {upcomingRepayments.map((rep) => {
                  const isOverdue = rep.daysUntilDue < 0;
                  const isSoon = rep.daysUntilDue >= 0 && rep.daysUntilDue <= 3;
                  return (
                    <button
                      key={rep.scheduleId}
                      type="button"
                      onClick={() => onInspectBorrower(rep.businessId)}
                      className="w-full text-left px-3.5 py-3 bg-surface-container-lowest hover:bg-surface transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-on-surface truncate">
                          {rep.businessName}
                        </p>
                        <p className="text-[11px] text-outline tabular-nums mt-0.5">
                          {rep.loanCode} · EMI #{rep.installmentNumber} · Due {rep.dueDate}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-extrabold tabular-nums text-on-surface">
                          {formatPaise(rep.remainingPaise)}
                        </p>
                        <p
                          className={`text-[10px] font-bold tabular-nums mt-0.5 ${
                            isOverdue
                              ? 'text-error-crimson'
                              : isSoon
                                ? 'text-status-reported-text'
                                : 'text-primary-container'
                          }`}
                        >
                          {isOverdue
                            ? `${Math.abs(rep.daysUntilDue)}d overdue`
                            : rep.daysUntilDue === 0
                              ? 'Due today'
                              : `In ${rep.daysUntilDue}d`}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Live DPDP Consent Access Feed */}
          <section className="bg-surface-container-lowest border border-outline-border rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-on-surface flex items-center gap-2">
                <Lock className="w-4 h-4 text-primary-container" />
                <span>DPDP Consent Firewall Log</span>
              </h2>
              <span className="text-[10px] font-bold uppercase tracking-wider text-outline">
                Immutable Audit
              </span>
            </div>

            {recentConsentEvents.length === 0 ? (
              <p className="text-xs text-on-surface-variant">
                Every dossier access attempt is recorded here with ALLOW/DENY proof.
              </p>
            ) : (
              <div className="space-y-2">
                {recentConsentEvents.slice(0, 5).map((ev) => {
                  const isDeny = ev.outcome === 'DENY';
                  return (
                    <div
                      key={ev.id}
                      className="px-3.5 py-2.5 rounded-xl bg-surface border border-outline-border flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {isDeny ? (
                            <ShieldAlert className="w-3.5 h-3.5 text-error-crimson shrink-0" />
                          ) : (
                            <ShieldCheck className="w-3.5 h-3.5 text-primary-container shrink-0" />
                          )}
                          <span className="font-semibold text-on-surface truncate">
                            {ev.businessName}
                          </span>
                        </div>
                        <p className="text-[11px] text-outline truncate mt-0.5">
                          {ev.actorName} · {ev.purpose.replace(/_/g, ' ')}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          isDeny
                            ? 'bg-status-shortfall-bg text-status-shortfall-text'
                            : 'bg-status-confirmed-bg text-status-confirmed-text'
                        }`}
                      >
                        {isDeny ? 'BLOCKED' : `${ev.returnedFieldsCount} scopes`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Database,
  Landmark,
  LifeBuoy,
  Lock,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { formatPaise } from '../../lib/apiClient';
import type { AdminOverviewPayload, AdminTab } from './adminTypes';

interface AdminOverviewTabProps {
  overview: AdminOverviewPayload | null;
  loading: boolean;
  onNavigateTab: (tab: AdminTab) => void;
}

export const AdminOverviewTab: React.FC<AdminOverviewTabProps> = ({
  overview,
  loading,
  onNavigateTab,
}) => {
  if (loading && !overview) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-28 rounded-2xl bg-surface-container-lowest border border-outline-border"
            />
          ))}
        </div>
        <div className="h-64 rounded-2xl bg-surface-container-lowest border border-outline-border" />
      </div>
    );
  }

  if (!overview) return null;
  const { kpis, databaseDiagnostics, securityConfig, recentAuditLogs } = overview;

  return (
    <div className="space-y-6">
      {/* Top 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('users')}
          className="text-left bg-surface-container-lowest border border-outline-border rounded-2xl p-5 shadow-xs hover:border-primary-container/50 transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
              Platform Accounts
            </span>
            <Users className="w-4 h-4 text-primary-container" />
          </div>
          <p className="font-display text-3xl font-extrabold text-on-surface tabular-nums mt-2">
            {kpis.usersTotal}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            {kpis.realUsersCount} live · {kpis.vendorsCount} vendors · {kpis.adminsCount} admins
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('institutions')}
          className="text-left bg-surface-container-lowest border border-outline-border rounded-2xl p-5 shadow-xs hover:border-primary-container/50 transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
              Partner Institutions
            </span>
            <Building2 className="w-4 h-4 text-secondary" />
          </div>
          <p className="font-display text-3xl font-extrabold text-on-surface tabular-nums mt-2">
            {kpis.institutionsActive} / {kpis.institutionsTotal}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            {kpis.loansDisbursed} active loans · {formatPaise(kpis.outstandingPortfolioPaise)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('support')}
          className="text-left bg-surface-container-lowest border border-outline-border rounded-2xl p-5 shadow-xs hover:border-primary-container/50 transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
              Support Desk Queue
            </span>
            <LifeBuoy className="w-4 h-4 text-tertiary" />
          </div>
          <p className="font-display text-3xl font-extrabold text-on-surface tabular-nums mt-2">
            {kpis.ticketsOpen}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            {kpis.ticketsHighPriority} high priority · {kpis.applicationsOpen} open loan apps
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('audit')}
          className="text-left bg-midnight-surface text-midnight-text-primary border border-midnight-border rounded-2xl p-5 shadow-md hover:border-primary-container transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-primary-fixed">
              Outbox &amp; Security
            </span>
            <ShieldCheck className="w-4 h-4 text-tertiary-soft" />
          </div>
          <p className="font-display text-3xl font-extrabold text-white tabular-nums mt-2">
            {kpis.outboxPending} pending
          </p>
          <p className="text-xs text-midnight-text-variant mt-1">
            {kpis.outboxFailed} failed jobs · {kpis.privilegedEventsCount} security events
          </p>
        </button>
      </div>

      {/* Middle Bento: Security Posture + Database Health + Recent Privileged Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Security & Infrastructure Spotlight */}
        <div className="lg:col-span-5 bg-midnight-surface text-midnight-text-primary rounded-[24px] p-6 shadow-xl flex flex-col justify-between gap-5 relative overflow-hidden">
          <div className="pointer-events-none absolute -top-14 -right-14 w-48 h-48 rounded-full bg-primary-container/25 blur-3xl" />
          <div className="relative z-10 space-y-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-midnight-container text-tertiary-soft text-[11px] font-bold">
                <Lock className="w-3.5 h-3.5" />
                <span>Zero-Trust Governance</span>
              </span>
              <span className="text-xs font-semibold text-midnight-text-variant">
                {databaseDiagnostics.dialect.toUpperCase()}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-2 border-b border-midnight-border/70">
                <span className="text-midnight-text-variant flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-primary-fixed" />
                  Admin Allowlist Entries
                </span>
                <span className="font-bold text-white tabular-nums">
                  {securityConfig.envAllowedEmails.length} env · {securityConfig.dbAllowedCount} DB
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-midnight-border/70">
                <span className="text-midnight-text-variant flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-secondary-fixed" />
                  Server Passkey Gate
                </span>
                <span
                  className={`font-bold ${
                    securityConfig.keyAuthEnabled ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {securityConfig.keyAuthEnabled ? 'Enabled (ADMIN_ACCESS_KEY)' : 'Not configured'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-midnight-text-variant flex items-center gap-2">
                  <Database className="w-4 h-4 text-tertiary-soft" />
                  Database Mode
                </span>
                <span className="font-bold text-white">{databaseDiagnostics.mode}</span>
              </div>
            </div>

            {databaseDiagnostics.isEphemeralFallback && (
              <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 p-3 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                <span>
                  Running on Vercel ephemeral PGlite fallback. Configure{' '}
                  <code className="font-mono">DATABASE_URL</code> in Vercel Environment Variables
                  for permanent cross-instance persistence.
                </span>
              </div>
            )}
          </div>

          <div className="relative z-10 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('users')}
              className="px-4 py-2 rounded-full bg-primary-container hover:bg-primary-deep text-xs font-semibold text-on-primary transition-colors"
            >
              Manage Admin Allowlist
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('system')}
              className="px-4 py-2 rounded-full bg-midnight-container hover:bg-midnight-border text-xs font-semibold text-midnight-text-primary transition-colors"
            >
              System Diagnostics
            </button>
          </div>
        </div>

        {/* Live Audit & Security Stream */}
        <div className="lg:col-span-7 bg-surface-container-lowest border border-outline-border rounded-[24px] p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-outline-border">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-primary-container" />
              <h3 className="font-display text-base font-bold text-on-surface">
                Live Audit &amp; Security Stream
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('audit')}
              className="text-xs font-semibold text-primary-container hover:underline"
            >
              Inspect Full Ledger →
            </button>
          </div>

          <div className="divide-y divide-outline-border/70 max-h-[340px] overflow-y-auto">
            {recentAuditLogs.length === 0 ? (
              <p className="py-8 text-center text-xs text-on-surface-variant">
                No audit events recorded yet.
              </p>
            ) : (
              recentAuditLogs.slice(0, 12).map((log) => (
                <div
                  key={log.id}
                  className={`py-2.5 flex items-center justify-between gap-3 text-xs ${
                    log.isPrivilegedAccess ? 'bg-status-reported-bg/40 -mx-2 px-2 rounded-lg' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-bold truncate ${
                          log.action.includes('DENIED')
                            ? 'text-error-crimson'
                            : 'text-on-surface'
                        }`}
                      >
                        {log.action}
                      </span>
                      {log.isPrivilegedAccess && (
                        <span className="px-1.5 py-0.5 rounded bg-tertiary-soft/30 text-tertiary text-[10px] font-bold">
                          PRIVILEGED
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                      {log.actorName} ({log.actorRole}) · {log.entityType}
                      {log.privilegedReason ? ` · ${log.privilegedReason}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] text-on-surface-variant tabular-nums shrink-0">
                    {new Date(log.createdAt).toLocaleString('en-IN', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

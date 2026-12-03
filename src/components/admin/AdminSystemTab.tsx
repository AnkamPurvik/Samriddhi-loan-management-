import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Database, DatabaseBackup, RefreshCw, Server } from 'lucide-react';
import type { AdminOverviewPayload } from './adminTypes';

interface AdminSystemTabProps {
  overview: AdminOverviewPayload | null;
  onResetDemoData: () => Promise<void>;
  onProcessOutbox: () => Promise<void>;
}

export const AdminSystemTab: React.FC<AdminSystemTabProps> = ({
  overview,
  onResetDemoData,
  onProcessOutbox,
}) => {
  const [resetBusy, setResetBusy] = useState(false);
  const [outboxBusy, setOutboxBusy] = useState(false);

  const diag = overview?.databaseDiagnostics;
  const sec = overview?.securityConfig;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Vercel / PostgreSQL Production Readiness Card */}
      <div className="lg:col-span-7 bg-surface-container-lowest border border-outline-border rounded-[24px] p-6 shadow-xs space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-outline-border">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-primary-container" />
            <h2 className="font-display text-base font-bold text-on-surface">
              Serverless Runtime &amp; PostgreSQL Diagnostics
            </h2>
          </div>
          {diag && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                diag.hostConfigured
                  ? 'bg-status-confirmed-bg text-status-confirmed-text'
                  : 'bg-status-reported-bg text-status-reported-text'
              }`}
            >
              {diag.hostConfigured ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              <span>{diag.mode}</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-border/60">
            <p className="text-on-surface-variant">External Postgres Configured</p>
            <p className="font-bold text-on-surface mt-1">
              {diag?.hostConfigured ? 'Yes (Persistent Database)' : 'No (Zero-Config PGlite)'}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-border/60">
            <p className="text-on-surface-variant">Schema Auto-Bootstrap</p>
            <p className="font-bold text-on-surface mt-1">
              {diag?.schemaReady ? 'Verified (All 36 Tables Ready)' : 'Pending first query'}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-border/60">
            <p className="text-on-surface-variant">Admin Passkey (ADMIN_ACCESS_KEY)</p>
            <p className="font-bold text-on-surface mt-1">
              {sec?.keyAuthEnabled ? 'Configured' : 'Disabled'}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-border/60">
            <p className="text-on-surface-variant">Pending / Failed Outbox Events</p>
            <p className="font-bold text-on-surface mt-1 tabular-nums">
              {overview?.kpis.outboxPending ?? 0} pending · {overview?.kpis.outboxFailed ?? 0} failed
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-surface p-4 border border-outline-border/70 text-xs space-y-2">
          <p className="font-bold text-on-surface flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-primary-container" />
            <span>Vercel Production Environment Checklist</span>
          </p>
          <ul className="space-y-1 text-on-surface-variant list-disc pl-4">
            <li>
              <code className="font-mono text-on-surface">DATABASE_URL</code> — External PostgreSQL
              connection string (Neon / Supabase / Vercel Postgres) with SSL enabled.
            </li>
            <li>
              <code className="font-mono text-on-surface">SESSION_SIGNING_SECRET</code> — 32+ char
              random secret for consistent JWT/cookie tokens across cold starts.
            </li>
            <li>
              <code className="font-mono text-on-surface">ADMIN_ALLOWED_EMAILS</code> /{' '}
              <code className="font-mono text-on-surface">ADMIN_ACCESS_KEY</code> — Restricts
              Platform Admin Portal strictly to authorized operators.
            </li>
            <li>
              <strong className="text-on-surface">Firebase Authorized Domains</strong> — Add your{' '}
              <code className="font-mono text-on-surface">*.vercel.app</code> domain under
              Firebase Console → Authentication → Settings for Google Sign-In.
            </li>
          </ul>
        </div>
      </div>

      {/* Right: Operational Controls & Sample Sandbox Reset */}
      <div className="lg:col-span-5 space-y-5">
        <div className="bg-surface-container-lowest border border-outline-border rounded-[24px] p-6 shadow-xs space-y-3">
          <h3 className="font-display text-base font-bold text-on-surface flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-primary-container" />
            <span>Outbox Intelligence Dispatch</span>
          </h3>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            Manually flush any queued domain outbox events across all vendor cashbooks and repayment
            schedules.
          </p>
          <button
            type="button"
            disabled={outboxBusy}
            onClick={async () => {
              setOutboxBusy(true);
              try {
                await onProcessOutbox();
              } finally {
                setOutboxBusy(false);
              }
            }}
            className="w-full h-10 rounded-full border border-outline-border bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-on-surface"
          >
            {outboxBusy ? 'Processing Outbox...' : 'Flush Outbox Queue Now'}
          </button>
        </div>

        <div className="bg-surface-container-lowest border border-outline-border rounded-[24px] p-6 shadow-xs space-y-3">
          <h3 className="font-display text-base font-bold text-on-surface flex items-center gap-2">
            <DatabaseBackup className="w-4 h-4 text-tertiary" />
            <span>Quarantined Showcase Data Reset</span>
          </h3>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            Restores <code className="font-mono">is_demo=true</code> showcase rows (Ananya Devi
            &amp; Sankalp MFI cohort) without modifying or deleting any live user accounts.
          </p>
          <button
            type="button"
            disabled={resetBusy}
            onClick={async () => {
              setResetBusy(true);
              try {
                await onResetDemoData();
              } finally {
                setResetBusy(false);
              }
            }}
            className="w-full h-10 rounded-full bg-error-crimson hover:opacity-90 text-white text-xs font-semibold"
          >
            {resetBusy ? 'Resetting Showcase Seed...' : 'Reset Sample Showcase Data'}
          </button>
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  Activity,
  Download,
  Fingerprint,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { formatPaise } from '../../lib/apiClient';
import type { AuditPayload, PrivilegedDiagnosticRow } from './adminTypes';

interface AdminAuditTabProps {
  auditData: AuditPayload | null;
  searchQuery: string;
  privGrant: {
    expiresAt: string;
    auditId: string;
    diagnosticSnapshot: PrivilegedDiagnosticRow[];
  } | null;
  onGrantPrivilegedAccess: (ref: string, reason: string) => Promise<void>;
  onProcessOutbox: () => Promise<void>;
}

const escapeCsv = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;

export const AdminAuditTab: React.FC<AdminAuditTabProps> = ({
  auditData,
  searchQuery,
  privGrant,
  onGrantPrivilegedAccess,
  onProcessOutbox,
}) => {
  const [privTicketId, setPrivTicketId] = useState('');
  const [privReason, setPrivReason] = useState('');
  const [privBusy, setPrivBusy] = useState(false);
  const [onlyPrivileged, setOnlyPrivileged] = useState(false);

  const logs = (auditData?.auditLogs || []).filter((l) => {
    if (onlyPrivileged && !l.isPrivilegedAccess) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      l.action.toLowerCase().includes(q) ||
      l.actorName.toLowerCase().includes(q) ||
      l.entityType.toLowerCase().includes(q) ||
      (l.privilegedReason || '').toLowerCase().includes(q)
    );
  });

  const handleExportAuditCsv = () => {
    const lines = [
      'timestamp,actor_name,actor_role,action,entity_type,entity_id,is_privileged,reason',
      ...logs.map((l) =>
        [
          escapeCsv(l.createdAt),
          escapeCsv(l.actorName),
          escapeCsv(l.actorRole),
          escapeCsv(l.action),
          escapeCsv(l.entityType),
          escapeCsv(l.entityId),
          String(l.isPrivilegedAccess),
          escapeCsv(l.privilegedReason || ''),
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `samriddhi-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Controlled Break-Glass Diagnostic Portal */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setPrivBusy(true);
            try {
              await onGrantPrivilegedAccess(privTicketId.trim(), privReason.trim());
            } finally {
              setPrivBusy(false);
            }
          }}
          className="lg:col-span-5 bg-midnight-surface text-midnight-text-primary rounded-[24px] p-6 shadow-xl space-y-4"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-midnight-container text-tertiary-soft text-xs font-bold">
              <Fingerprint className="w-3.5 h-3.5" />
              <span>15-Minute Break-Glass Session</span>
            </span>
            <Lock className="w-4 h-4 text-primary-fixed" />
          </div>

          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Controlled Privileged Support Access
            </h2>
            <p className="text-xs text-midnight-text-variant mt-1 leading-relaxed">
              Every diagnostic unlock requires a ticket reference and justification (10+ chars) and
              writes an immutable <code className="text-primary-fixed">isPrivilegedAccess=true</code>{' '}
              audit record.
            </p>
          </div>

          <input
            type="text"
            required
            minLength={3}
            value={privTicketId}
            onChange={(e) => setPrivTicketId(e.target.value)}
            placeholder="Ticket Reference (e.g., TKT-2026-041)"
            className="w-full h-10 px-3 text-xs rounded-xl bg-midnight-container border border-midnight-border text-white"
          />
          <textarea
            rows={2}
            required
            minLength={10}
            value={privReason}
            onChange={(e) => setPrivReason(e.target.value)}
            placeholder="Mandatory operational justification (min 10 characters)"
            className="w-full p-3 text-xs rounded-xl bg-midnight-container border border-midnight-border text-white"
          />
          <button
            type="submit"
            disabled={privBusy}
            className="w-full h-10 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold transition-colors"
          >
            {privBusy ? 'Auditing & Unlocking...' : 'Open Audited Read-Only Snapshot'}
          </button>

          {privGrant && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/30 p-3 text-xs text-emerald-200">
              <p className="font-bold">Break-Glass Read Session Active</p>
              <p className="text-[11px] opacity-90 mt-0.5">
                Audit #{privGrant.auditId.slice(0, 8)} · Expires{' '}
                {new Date(privGrant.expiresAt).toLocaleTimeString()}
              </p>
            </div>
          )}
        </form>

        {/* Diagnostic Snapshot Table OR Outbox & Consent Health */}
        <div className="lg:col-span-7 bg-surface-container-lowest border border-outline-border rounded-[24px] p-6 shadow-xs space-y-4">
          {privGrant && privGrant.diagnosticSnapshot.length > 0 ? (
            <>
              <div className="flex items-center justify-between pb-3 border-b border-outline-border">
                <h3 className="font-display text-base font-bold text-on-surface flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-primary-container" />
                  <span>Read-Only Business Liquidity Diagnostic Snapshot</span>
                </h3>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-status-confirmed-bg text-status-confirmed-text">
                  Audited View
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-outline-border text-on-surface-variant uppercase tracking-wider">
                      <th className="py-2 pr-3">Business</th>
                      <th className="py-2 px-2 text-right">Income</th>
                      <th className="py-2 px-2 text-right">Op. Exp</th>
                      <th className="py-2 px-2 text-right">Net Flow</th>
                      <th className="py-2 pl-2 text-right">Available Cash</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-border/60 tabular-nums">
                    {privGrant.diagnosticSnapshot.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 pr-3">
                          <p className="font-bold text-on-surface">{row.businessName}</p>
                          <p className="text-[10px] text-on-surface-variant">{row.periodLabel}</p>
                        </td>
                        <td className="py-2.5 px-2 text-right">{formatPaise(row.totalIncomePaise)}</td>
                        <td className="py-2.5 px-2 text-right">
                          {formatPaise(row.totalOperatingExpensePaise)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-semibold">
                          {formatPaise(row.netBusinessCashFlowPaise)}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-bold text-primary-container">
                          {formatPaise(row.availableCashPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between pb-3 border-b border-outline-border">
                <h3 className="font-display text-base font-bold text-on-surface flex items-center gap-2">
                  <Activity className="w-4 h-4 text-secondary" />
                  <span>Consent Gate Decisions &amp; Outbox Telemetry</span>
                </h3>
                <button
                  type="button"
                  onClick={() => void onProcessOutbox()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container-low hover:bg-surface-container text-xs font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-primary-container" />
                  <span>Flush Outbox</span>
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Consent Gate Events
                  </p>
                  {(auditData?.consentAccessEvents || []).length === 0 ? (
                    <p className="text-xs text-on-surface-variant py-4">No consent access checks yet.</p>
                  ) : (
                    auditData!.consentAccessEvents.slice(0, 12).map((ce) => (
                      <div
                        key={ce.id}
                        className="p-2.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-on-surface truncate">{ce.actorName}</p>
                          <p className="text-[11px] text-on-surface-variant truncate">
                            {ce.purpose} {ce.denyReason ? `· ${ce.denyReason}` : ''}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                            ce.outcome === 'ALLOW'
                              ? 'bg-status-confirmed-bg text-status-confirmed-text'
                              : 'bg-status-shortfall-bg text-status-shortfall-text'
                          }`}
                        >
                          {ce.outcome}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Outbox Event Dispatch
                  </p>
                  {(auditData?.outboxEvents || []).length === 0 ? (
                    <p className="text-xs text-on-surface-variant py-4">Outbox queue is empty.</p>
                  ) : (
                    auditData!.outboxEvents.slice(0, 12).map((ob) => (
                      <div
                        key={ob.id}
                        className="p-2.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-on-surface truncate">{ob.eventType}</p>
                          <p className="text-[11px] text-on-surface-variant truncate">
                            {ob.aggregateType} · attempts: {ob.attempts}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                            ob.state === 'PROCESSED'
                              ? 'bg-status-confirmed-bg text-status-confirmed-text'
                              : ob.state === 'FAILED'
                                ? 'bg-status-shortfall-bg text-status-shortfall-text'
                                : 'bg-status-reported-bg text-status-reported-text'
                          }`}
                        >
                          {ob.state}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Immutable Audit Log Ledger Table */}
      <div className="bg-surface-container-lowest border border-outline-border rounded-[20px] p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-outline-border">
          <div className="flex items-center gap-3">
            <h3 className="font-display text-base font-bold text-on-surface">
              Immutable Security &amp; Audit Trail ({logs.length})
            </h3>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface-variant cursor-pointer">
              <input
                type="checkbox"
                checked={onlyPrivileged}
                onChange={(e) => setOnlyPrivileged(e.target.checked)}
                className="accent-primary-container"
              />
              <span>Privileged / Security Events Only</span>
            </label>
          </div>

          <button
            type="button"
            onClick={handleExportAuditCsv}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-outline-border bg-surface hover:bg-surface-container-low text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5 text-primary-container" />
            <span>Export Audit CSV</span>
          </button>
        </div>

        <div className="overflow-x-auto max-h-[420px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-outline-border text-on-surface-variant uppercase tracking-wider">
                <th className="py-2.5 pr-3">Action</th>
                <th className="py-2.5 px-2">Actor</th>
                <th className="py-2.5 px-2">Entity</th>
                <th className="py-2.5 px-2">Privilege / Note</th>
                <th className="py-2.5 pl-2 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-border/60">
              {logs.map((log) => (
                <tr
                  key={log.id}
                  className={log.isPrivilegedAccess ? 'bg-status-reported-bg/45' : 'hover:bg-surface-container-low/60'}
                >
                  <td className="py-2.5 pr-3 font-bold text-on-surface">{log.action}</td>
                  <td className="py-2.5 px-2">
                    <span className="font-medium text-on-surface">{log.actorName}</span>{' '}
                    <span className="text-[11px] text-on-surface-variant">({log.actorRole})</span>
                  </td>
                  <td className="py-2.5 px-2 font-mono text-[11px] text-on-surface-variant">
                    {log.entityType}
                  </td>
                  <td className="py-2.5 px-2 text-[11px] text-on-surface-variant">
                    {log.isPrivilegedAccess ? (
                      <span className="text-tertiary font-semibold">
                        {log.privilegedReason || 'Privileged operation'}
                      </span>
                    ) : (
                      'Standard audit'
                    )}
                  </td>
                  <td className="py-2.5 pl-2 text-right tabular-nums text-[11px] text-on-surface-variant">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

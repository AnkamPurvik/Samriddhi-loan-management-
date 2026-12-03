import React, { useState } from 'react';
import { CheckCircle2, Clock, LifeBuoy } from 'lucide-react';
import type { SupportTicketRow } from './adminTypes';

interface AdminSupportTabProps {
  tickets: SupportTicketRow[];
  searchQuery: string;
  onUpdateTicket: (
    ticketId: string,
    status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED',
    resolutionNote: string
  ) => Promise<void>;
}

export const AdminSupportTab: React.FC<AdminSupportTabProps> = ({
  tickets,
  searchQuery,
  onUpdateTicket,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'IN_PROGRESS' | 'RESOLVED'>('ALL');
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const filtered = tickets.filter((t) => {
    if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      t.subject.toLowerCase().includes(q) ||
      t.reporterName.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q) ||
      (t.description || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="bg-surface-container-lowest border border-outline-border rounded-[20px] p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-outline-border">
        <div className="flex items-center gap-2">
          <LifeBuoy className="w-4 h-4 text-primary-container" />
          <h2 className="font-display text-base font-bold text-on-surface">
            Operations Support Queue ({filtered.length})
          </h2>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 'OPEN', 'IN_PROGRESS', 'RESOLVED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                statusFilter === st
                  ? 'bg-primary-container text-on-primary'
                  : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center text-xs text-on-surface-variant">
          No support tickets match the selected status or filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((t) => {
            const draftNote =
              notesById[t.id] !== undefined ? notesById[t.id] : t.resolutionNote || '';
            const isBusy = savingId === t.id;
            return (
              <div
                key={t.id}
                className="p-4 sm:p-5 rounded-2xl border border-outline-border bg-surface space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-midnight-surface text-primary-fixed text-[10px] font-bold uppercase tracking-wider">
                        {t.category}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          t.priority === 'HIGH'
                            ? 'bg-status-shortfall-bg text-status-shortfall-text'
                            : 'bg-status-draft-bg text-status-draft-text'
                        }`}
                      >
                        {t.priority} PRIORITY
                      </span>
                      <span className="text-[11px] text-on-surface-variant">
                        Reported by <strong className="text-on-surface">{t.reporterName}</strong> ·{' '}
                        {new Date(t.createdAt).toLocaleString('en-IN', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-on-surface">{t.subject}</h3>
                    {t.description && (
                      <p className="text-xs text-on-surface-variant leading-relaxed">
                        {t.description}
                      </p>
                    )}
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                      t.status === 'RESOLVED'
                        ? 'bg-status-confirmed-bg text-status-confirmed-text'
                        : t.status === 'IN_PROGRESS'
                          ? 'bg-status-reported-bg text-status-reported-text'
                          : 'bg-status-shortfall-bg text-status-shortfall-text'
                    }`}
                  >
                    {t.status === 'RESOLVED' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" />
                    )}
                    <span>{t.status.replace('_', ' ')}</span>
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    value={draftNote}
                    onChange={(e) => setNotesById((prev) => ({ ...prev, [t.id]: e.target.value }))}
                    placeholder="Add operations resolution note..."
                    className="flex-1 h-9 px-3 rounded-xl border border-outline-border bg-surface-container-lowest text-xs"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    {t.status !== 'IN_PROGRESS' && t.status !== 'RESOLVED' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setSavingId(t.id);
                          try {
                            await onUpdateTicket(t.id, 'IN_PROGRESS', draftNote);
                          } finally {
                            setSavingId(null);
                          }
                        }}
                        className="h-9 px-3.5 rounded-full border border-outline-border bg-surface-container-lowest hover:bg-surface-container-low text-xs font-semibold"
                      >
                        Start Triage
                      </button>
                    )}
                    {t.status !== 'RESOLVED' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setSavingId(t.id);
                          try {
                            await onUpdateTicket(
                              t.id,
                              'RESOLVED',
                              draftNote.trim() || 'Resolved by Platform Operations desk'
                            );
                          } finally {
                            setSavingId(null);
                          }
                        }}
                        className="h-9 px-4 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold"
                      >
                        {isBusy ? 'Saving...' : 'Mark Resolved'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setSavingId(t.id);
                          try {
                            await onUpdateTicket(t.id, 'OPEN', draftNote);
                          } finally {
                            setSavingId(null);
                          }
                        }}
                        className="h-9 px-3.5 rounded-full border border-outline-border text-xs font-semibold text-on-surface-variant hover:text-on-surface"
                      >
                        Reopen
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

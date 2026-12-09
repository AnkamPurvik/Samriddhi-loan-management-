import React, { useMemo, useState } from 'react';
import {
  Scale,
  AlertTriangle,
  CheckCircle2,
  Play,
  RotateCcw,
  Split,
  Clock,
} from 'lucide-react';
import { formatPaise } from '../../lib/apiClient';
import { type ReconciliationRow, paymentStatusClasses } from './lenderTypes';

interface LenderReconciliationTabProps {
  reconQueue: ReconciliationRow[];
  selectedReconId: string | null;
  onSelectRecon: (paymentId: string) => void;
  onOfficerResolve: (
    payment: ReconciliationRow,
    action: 'CONFIRM_EXACT' | 'ALLOCATE_PARTIAL' | 'REVERSE_EXCEPTION'
  ) => Promise<void>;
  simPaymentId: string;
  onChangeSimPaymentId: (id: string) => void;
  simScenario: 'EXACT_MATCH' | 'PARTIAL' | 'MISMATCH_NEEDS_REVIEW' | 'DUPLICATE';
  onChangeSimScenario: (
    scenario: 'EXACT_MATCH' | 'PARTIAL' | 'MISMATCH_NEEDS_REVIEW' | 'DUPLICATE'
  ) => void;
  simRunning: boolean;
  onRunSimulator: (e: React.FormEvent) => Promise<void>;
}

type ReconFilter = 'ALL' | 'NEEDS_REVIEW' | 'VENDOR_REPORTED' | 'CONFIRMED';

export const LenderReconciliationTab: React.FC<LenderReconciliationTabProps> = ({
  reconQueue,
  selectedReconId,
  onSelectRecon,
  onOfficerResolve,
  simPaymentId,
  onChangeSimPaymentId,
  simScenario,
  onChangeSimScenario,
  simRunning,
  onRunSimulator,
}) => {
  const [statusFilter, setStatusFilter] = useState<ReconFilter>('ALL');
  const [resolvingAction, setResolvingAction] = useState<string | null>(null);

  const visibleQueue = useMemo(() => {
    const rank: Record<string, number> = {
      NEEDS_REVIEW: 0,
      VENDOR_REPORTED: 1,
      PARTIAL: 2,
      CONFIRMED: 3,
      REVERSED: 4,
    };
    const filtered =
      statusFilter === 'ALL'
        ? reconQueue
        : statusFilter === 'CONFIRMED'
          ? reconQueue.filter((p) => p.status === 'CONFIRMED' || p.status === 'PARTIAL')
          : reconQueue.filter((p) => p.status === statusFilter);
    return [...filtered].sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9));
  }, [reconQueue, statusFilter]);

  const selected =
    reconQueue.find((p) => p.id === selectedReconId) || visibleQueue[0] || reconQueue[0] || null;

  const exceptionsCount = reconQueue.filter((p) => p.status === 'NEEDS_REVIEW').length;
  const awaitingCount = reconQueue.filter((p) => p.status === 'VENDOR_REPORTED').length;
  const confirmedCount = reconQueue.filter(
    (p) => p.status === 'CONFIRMED' || p.status === 'PARTIAL'
  ).length;
  const variancePaise = reconQueue
    .filter((p) => p.status === 'NEEDS_REVIEW')
    .reduce(
      (sum, p) =>
        sum +
        Math.abs(p.amountPaise - (p.confirmedAmountPaise ?? p.scheduledDuePaise ?? p.amountPaise)),
      0
    );

  const runResolve = async (
    payment: ReconciliationRow,
    action: 'CONFIRM_EXACT' | 'ALLOCATE_PARTIAL' | 'REVERSE_EXCEPTION'
  ) => {
    setResolvingAction(action);
    try {
      await onOfficerResolve(payment, action);
    } finally {
      setResolvingAction(null);
    }
  };

  const selectedVariance =
    selected && selected.confirmedAmountPaise !== null && selected.confirmedAmountPaise !== undefined
      ? selected.confirmedAmountPaise - selected.amountPaise
      : selected && selected.scheduledDuePaise !== null
        ? selected.amountPaise - selected.scheduledDuePaise
        : 0;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-primary-container">
          3-Way Payment Settlement Workbench
        </p>
        <h1 className="font-display text-2xl font-extrabold text-on-surface tracking-tight mt-0.5">
          Reconciliation Queue &amp; Variance Inspector
        </h1>
      </div>

      {/* Queue Health KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface-container-lowest border border-outline-border rounded-2xl p-4 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-outline">
            Open Exceptions
          </p>
          <p className="font-display text-2xl font-extrabold tabular-nums text-error-crimson">
            {exceptionsCount}
          </p>
          <p className="text-[11px] text-on-surface-variant">Mismatch / short-pay review</p>
        </div>
        <div className="bg-surface-container-lowest border border-outline-border rounded-2xl p-4 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-outline">
            Awaiting Bank UTR
          </p>
          <p className="font-display text-2xl font-extrabold tabular-nums text-status-reported-text">
            {awaitingCount}
          </p>
          <p className="text-[11px] text-on-surface-variant">Vendor-reported claims</p>
        </div>
        <div className="bg-surface-container-lowest border border-outline-border rounded-2xl p-4 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-outline">
            Confirmed Settled
          </p>
          <p className="font-display text-2xl font-extrabold tabular-nums text-primary">
            {confirmedCount}
          </p>
          <p className="text-[11px] text-on-surface-variant">Allocated to schedules</p>
        </div>
        <div className="bg-midnight-surface text-midnight-text-primary rounded-2xl p-4 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-midnight-text-variant">
            Unresolved Variance
          </p>
          <p className="font-display text-2xl font-extrabold tabular-nums text-tertiary-soft">
            {formatPaise(variancePaise)}
          </p>
          <p className="text-[11px] text-primary-fixed-dim">Across flagged exceptions</p>
        </div>
      </div>

      {/* Split Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Filterable Payments Queue */}
        <section className="lg:col-span-5 bg-surface-container-lowest border border-outline-border rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap gap-1.5 pb-3 border-b border-outline-border">
            {(
              [
                { id: 'ALL', label: 'All', count: reconQueue.length },
                { id: 'NEEDS_REVIEW', label: 'Exceptions', count: exceptionsCount },
                { id: 'VENDOR_REPORTED', label: 'Reported', count: awaitingCount },
                { id: 'CONFIRMED', label: 'Settled', count: confirmedCount },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStatusFilter(chip.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors tabular-nums ${
                  statusFilter === chip.id
                    ? 'bg-midnight-surface text-midnight-text-primary'
                    : 'bg-surface text-on-surface-variant hover:bg-surface-container-low'
                }`}
              >
                {chip.label} ({chip.count})
              </button>
            ))}
          </div>

          <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-0.5">
            {visibleQueue.length === 0 ? (
              <p className="text-xs text-on-surface-variant py-6 text-center">
                No payment records in this status bucket.
              </p>
            ) : (
              visibleQueue.map((p) => {
                const isSelected = selected?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectRecon(p.id);
                      onChangeSimPaymentId(p.id);
                    }}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                      isSelected
                        ? 'bg-status-confirmed-bg/75 border-primary-container shadow-xs'
                        : 'bg-surface border-outline-border hover:border-primary-container/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-on-surface truncate">
                          {p.businessName}
                        </p>
                        <p className="text-[11px] text-outline tabular-nums mt-0.5">
                          {p.loanCode} · {p.referenceNumber}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${paymentStatusClasses(
                          p.status
                        )}`}
                      >
                        {p.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="mt-2.5 pt-2 border-t border-outline-border/70 flex items-center justify-between text-xs tabular-nums">
                      <span className="font-extrabold text-on-surface">
                        {formatPaise(p.amountPaise)}
                      </span>
                      <span className="text-[11px] text-outline">
                        {p.paymentDate} · {p.paymentMode}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right 7 Cols: Side-by-Side Variance Diff Inspector + Callback Simulator */}
        <div className="lg:col-span-7 space-y-6">
          {/* Variance Diff Inspector */}
          <section className="bg-surface-container-lowest border border-outline-border rounded-2xl overflow-hidden">
            {selected ? (
              <>
                <div className="bg-midnight-surface text-midnight-text-primary p-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-fixed-dim">
                      3-Way Settlement Inspector · {selected.loanCode}
                    </p>
                    <h2 className="font-display text-lg font-extrabold text-midnight-text-primary mt-0.5">
                      {selected.businessName}
                    </h2>
                    <p className="text-xs text-midnight-text-variant tabular-nums">
                      UTR / Ref: {selected.referenceNumber} · {selected.paymentDate} ·{' '}
                      {selected.paymentMode}
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold ${paymentStatusClasses(
                      selected.status
                    )}`}
                  >
                    {selected.status.replace('_', ' ')}
                  </span>
                </div>

                <div className="p-5 space-y-5">
                  {/* Side-by-Side 3-Way Diff Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
                    <div className="p-3.5 rounded-xl bg-surface border border-outline-border">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
                        1. Vendor Claimed
                      </p>
                      <p className="font-display text-lg font-extrabold text-on-surface mt-1">
                        {formatPaise(selected.amountPaise)}
                      </p>
                      <p className="text-[11px] text-outline mt-0.5">
                        EMI #{selected.installmentNumber ?? '—'}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-surface border border-outline-border">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
                        2. Bank / Provider Credit
                      </p>
                      <p
                        className={`font-display text-lg font-extrabold mt-1 ${
                          selected.confirmedAmountPaise
                            ? selected.confirmedAmountPaise < selected.amountPaise
                              ? 'text-error-crimson'
                              : 'text-primary'
                            : 'text-status-reported-text'
                        }`}
                      >
                        {selected.confirmedAmountPaise !== null &&
                        selected.confirmedAmountPaise !== undefined
                          ? formatPaise(selected.confirmedAmountPaise)
                          : 'Awaiting Callback'}
                      </p>
                      <p className="text-[11px] text-outline mt-0.5">
                        {selected.providerCallbackId || 'No webhook settled yet'}
                      </p>
                    </div>

                    <div
                      className={`p-3.5 rounded-xl border ${
                        selectedVariance !== 0 && selected.status === 'NEEDS_REVIEW'
                          ? 'bg-status-shortfall-bg border-error-crimson/25'
                          : 'bg-status-confirmed-bg/60 border-primary-fixed'
                      }`}
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
                        3. Net Variance Delta
                      </p>
                      <p
                        className={`font-display text-lg font-extrabold mt-1 ${
                          selectedVariance < 0
                            ? 'text-error-crimson'
                            : selectedVariance > 0
                              ? 'text-status-reported-text'
                              : 'text-primary'
                        }`}
                      >
                        {selectedVariance === 0
                          ? '₹0 Exact'
                          : `${selectedVariance > 0 ? '+' : ''}${formatPaise(selectedVariance)}`}
                      </p>
                      <p className="text-[11px] text-on-surface-variant mt-0.5">
                        Sched Due: {formatPaise(selected.scheduledDuePaise ?? selected.amountPaise)}
                      </p>
                    </div>
                  </div>

                  {selected.reconciliationNote && (
                    <div className="p-3.5 rounded-xl bg-surface border border-outline-border text-xs text-on-surface-variant flex items-start gap-2">
                      {selected.status === 'NEEDS_REVIEW' ? (
                        <AlertTriangle className="w-4 h-4 text-error-crimson shrink-0 mt-0.5" />
                      ) : (
                        <Clock className="w-4 h-4 text-primary-container shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-bold text-on-surface">Reconciliation Audit Note</p>
                        <p className="mt-0.5 leading-relaxed">{selected.reconciliationNote}</p>
                      </div>
                    </div>
                  )}

                  {/* Officer Resolution Controls */}
                  {selected.status !== 'CONFIRMED' && selected.status !== 'REVERSED' ? (
                    <div className="pt-2 border-t border-outline-border space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-outline">
                        Officer Resolution Actions (Audited Allocation Waterfall: Fees → Interest →
                        Principal)
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {selected.confirmedAmountPaise !== null &&
                          selected.confirmedAmountPaise !== undefined &&
                          selected.confirmedAmountPaise >= selected.amountPaise && (
                            <button
                              type="button"
                              disabled={resolvingAction !== null}
                              onClick={() => void runResolve(selected, 'CONFIRM_EXACT')}
                              className="min-h-[38px] px-4 py-2 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Confirm Full Credit</span>
                            </button>
                          )}
                        {selected.confirmedAmountPaise !== null &&
                          selected.confirmedAmountPaise !== undefined &&
                          selected.confirmedAmountPaise > 0 &&
                          selected.confirmedAmountPaise < selected.amountPaise && (
                            <button
                              type="button"
                              disabled={resolvingAction !== null}
                              onClick={() => void runResolve(selected, 'ALLOCATE_PARTIAL')}
                              className="min-h-[38px] px-4 py-2 rounded-full bg-status-reported-bg border border-tertiary-soft/50 text-status-reported-text text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              <Split className="w-3.5 h-3.5" />
                              <span>Approve Partial Settlement</span>
                            </button>
                          )}
                        <button
                          type="button"
                          disabled={resolvingAction !== null}
                          onClick={() => void runResolve(selected, 'REVERSE_EXCEPTION')}
                          className="min-h-[38px] px-4 py-2 rounded-full bg-status-shortfall-bg border border-error-crimson/25 text-status-shortfall-text text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reverse &amp; Reopen</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="px-4 py-3 rounded-xl bg-status-confirmed-bg text-status-confirmed-text text-xs font-semibold flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Payment already finalized ({selected.status}). Ledger allocation immutable.
                      </span>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="p-8 text-center text-xs text-on-surface-variant">
                Select a payment from the left queue to inspect its 3-way reconciliation variance.
              </div>
            )}
          </section>

          {/* Integrated Sandbox Provider Payment Callback Simulator */}
          <section className="bg-surface-container-lowest border border-outline-border rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-on-surface flex items-center gap-1.5">
                  <Scale className="w-4 h-4 text-secondary" />
                  <span>Provider Payment Callback Simulator</span>
                </h3>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Simulate UPI/NPCI settlement webhooks to test Exact Match, Partial, Mismatch, and
                  Idempotent Duplicate handling.
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => void onRunSimulator(e)}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
            >
              <label className="sm:col-span-5 block space-y-1">
                <span className="text-[11px] font-semibold text-outline">Target Payment UTR</span>
                <select
                  value={simPaymentId}
                  onChange={(e) => onChangeSimPaymentId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-surface border border-outline-border text-xs text-on-surface"
                >
                  {reconQueue.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.businessName} · {p.referenceNumber} ({p.status})
                    </option>
                  ))}
                </select>
              </label>

              <label className="sm:col-span-4 block space-y-1">
                <span className="text-[11px] font-semibold text-outline">Callback Outcome</span>
                <select
                  value={simScenario}
                  onChange={(e) =>
                    onChangeSimScenario(
                      e.target.value as
                        | 'EXACT_MATCH'
                        | 'PARTIAL'
                        | 'MISMATCH_NEEDS_REVIEW'
                        | 'DUPLICATE'
                    )
                  }
                  className="w-full h-10 px-3 rounded-xl bg-surface border border-outline-border text-xs text-on-surface"
                >
                  <option value="EXACT_MATCH">Exact UTR &amp; Amount Match</option>
                  <option value="PARTIAL">Partial Bank Credit (50%)</option>
                  <option value="MISMATCH_NEEDS_REVIEW">UTR Mismatch → Needs Review</option>
                  <option value="DUPLICATE">Duplicate Webhook (Idempotent)</option>
                </select>
              </label>

              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={simRunning || !simPaymentId}
                  className="w-full h-10 px-4 rounded-full bg-midnight-surface hover:bg-midnight-container text-midnight-text-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{simRunning ? 'Sending…' : 'Dispatch'}</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};

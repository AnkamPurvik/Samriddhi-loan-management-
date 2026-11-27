import React, { useEffect, useState, useCallback } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  Plus,
  PiggyBank,
  FileBarChart2,
  Landmark,
  ShieldCheck,
  TrendingUp,
  Info,
  X,
} from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { apiRequest, formatPaise, paiseToInputRupees } from '../../lib/apiClient';
import type { FinancialIntelligenceOutput } from '../../server/engine/financialEngine';

interface DashboardPayload {
  business: {
    id: string;
    businessName: string;
    businessType: string;
    location: string;
    cashReservedPaise: number;
    openingCashPaise: number;
    openingBankPaise: number;
  };
  summary: {
    openingCashPaise: number;
    openingBankPaise: number;
    cashReservedPaise: number;
    totalIncomePaise: number;
    cashIncomePaise: number;
    upiIncomePaise: number;
    totalOperatingExpensePaise: number;
    totalHouseholdDrawPaise: number;
    totalDisbursedLoanCapitalPaise: number;
    totalLoanRepaymentsPaise: number;
    netBusinessCashFlowPaise: number;
    availableCashPaise: number;
    todayIncomePaise: number;
    todayExpensePaise: number;
    weekIncomePaise: number;
    weekExpensePaise: number;
  };
  intelligence: FinancialIntelligenceOutput;
  nextRepayment: {
    loanId: string;
    loanCode: string;
    lenderName: string;
    scheduleId: string;
    installmentNumber: number;
    dueDate: string;
    amountDuePaise: number;
    status: string;
  } | null;
  totalOutstandingPrincipalPaise: number;
  activeLoansCount: number;
  pendingReceivablesTotalPaise: number;
  openPayablesTotalPaise: number;
  recentDailyCloses: Array<{
    id: string;
    closeDate: string;
    expectedCashPaise: number;
    countedCashPaise: number;
    variancePaise: number;
  }>;
}

const READINESS_TONE: Record<string, { text: string; bg: string; border: string }> = {
  ON_TRACK: { text: 'text-[#0F4C3A]', bg: 'bg-[#F0F7F4]', border: 'border-[#C8E0D6]' },
  ATTENTION: { text: 'text-[#9A5B13]', bg: 'bg-[#FDF8EE]', border: 'border-[#EED8B5]' },
  POTENTIAL_SHORTFALL: { text: 'text-[#A63A1F]', bg: 'bg-[#FDF2EF]', border: 'border-[#F0C8BE]' },
  INSUFFICIENT_DATA: { text: 'text-[#4A5550]', bg: 'bg-[#F4F3EE]', border: 'border-[#E5E3DC]' },
};

export const VendorHomeV0: React.FC = () => {
  const { activeBusinessId, navigate, dataRevision, bumpDataRevision, refreshSession } =
    usePlatform();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reserve Cash modal
  const [showReserveModal, setShowReserveModal] = useState(false);
  const [reserveRupees, setReserveRupees] = useState('');
  const [savingReserve, setSavingReserve] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!activeBusinessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DashboardPayload>(`/businesses/${activeBusinessId}/dashboard`);
      setData(res);
      setReserveRupees(String(paiseToInputRupees(res.business.cashReservedPaise)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [activeBusinessId]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, dataRevision]);

  const handleSaveReserve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId) return;
    const amt = Number(reserveRupees);
    if (!Number.isFinite(amt) || amt < 0) return;
    setSavingReserve(true);
    try {
      await apiRequest(`/businesses/${activeBusinessId}/reserve`, {
        method: 'POST',
        body: { amountRupees: amt },
      });
      setShowReserveModal(false);
      await refreshSession();
      bumpDataRevision();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update reserve.');
    } finally {
      setSavingReserve(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-28 bg-white border border-[#E5E3DC] rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-40 bg-white border border-[#E5E3DC] rounded-xl" />
          <div className="h-40 bg-white border border-[#E5E3DC] rounded-xl" />
          <div className="h-40 bg-white border border-[#E5E3DC] rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 text-sm text-[#A63A1F]">
        {error || 'No active business selected. Add a business in Profile to view your dashboard.'}
      </div>
    );
  }

  const { summary, intelligence, nextRepayment } = data;
  const tone = READINESS_TONE[intelligence.readinessLevel] || READINESS_TONE.INSUFFICIENT_DATA;
  const reserveTargetPaise = nextRepayment?.amountDuePaise || intelligence.scenarios.EXPECTED.reserveFloorPaise;
  const reserveProgressPct =
    reserveTargetPaise > 0
      ? Math.min(100, Math.round((summary.cashReservedPaise / reserveTargetPaise) * 100))
      : 100;

  return (
    <div className="space-y-6">
      {/* Page Header & Quick Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5A655E]">
            {data.business.businessType} · {data.business.location} · As of {intelligence.asOfDate}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#17211C] font-editorial tracking-tight mt-0.5">
            {data.business.businessName}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/app/business?action=add')}
            className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Entry</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/cash-plan')}
            className="min-h-[44px] px-3.5 py-2 text-sm font-medium text-[#17211C] bg-white border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <TrendingUp className="w-4 h-4 text-[#0F4C3A]" />
            <span>Build Cash Plan</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Row (3-Column Hero Summary) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Today's Liquid Cash */}
        <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#5A655E]">Available Business Cash</p>
            <p className="text-3xl font-semibold text-[#17211C] font-mono-num tabular-nums mt-1.5">
              {formatPaise(summary.availableCashPaise)}
            </p>
            <p className="text-xs text-[#5A655E] mt-2 leading-relaxed">
              Net business flow {formatPaise(summary.netBusinessCashFlowPaise)} · UPI sales{' '}
              {formatPaise(summary.upiIncomePaise)} · Cash sales {formatPaise(summary.cashIncomePaise)}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-[#E5E3DC] flex items-center justify-between text-xs text-[#5A655E]">
            <span>Loan Capital Reserved (Liability)</span>
            <span className="font-mono-num tabular-nums font-semibold text-[#17211C]">
              {formatPaise(summary.totalDisbursedLoanCapitalPaise)}
            </span>
          </div>
        </div>

        {/* Card 2: Next Repayment + Reserve Action */}
        <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#5A655E]">Next Contractual Repayment</p>
              <CalendarClock className="w-4 h-4 text-[#D9822B]" />
            </div>
            {nextRepayment ? (
              <>
                <p className="text-3xl font-semibold text-[#17211C] font-mono-num tabular-nums mt-1.5">
                  {formatPaise(nextRepayment.amountDuePaise)}
                </p>
                <p className="text-xs text-[#5A655E] mt-1.5">
                  Due {nextRepayment.dueDate} · {nextRepayment.loanCode} (#{nextRepayment.installmentNumber}) ·{' '}
                  {nextRepayment.status.replace('_', ' ')}
                </p>
              </>
            ) : (
              <>
                <p className="text-2xl font-semibold text-[#0F4C3A] mt-2">No due installments</p>
                <p className="text-xs text-[#5A655E] mt-1">
                  All scheduled repayments are currently settled.
                </p>
              </>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-[#E5E3DC] flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowReserveModal(true)}
              className="flex-1 min-h-[40px] px-3 py-1.5 text-xs font-semibold text-[#0F4C3A] bg-[#F4F3EE] hover:bg-[#E9E7DF] rounded-lg transition-colors"
            >
              Reserve Cash
            </button>
            <button
              type="button"
              onClick={() => navigate('/app/loans')}
              className="flex-1 min-h-[40px] px-3 py-1.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors"
            >
              Record Payment
            </button>
          </div>
        </div>

        {/* Card 3: Cash Reserved vs Target */}
        <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#5A655E]">Cash Reserved vs Target</p>
              <PiggyBank className="w-4 h-4 text-[#0F4C3A]" />
            </div>
            <div className="flex items-baseline gap-2 mt-1.5">
              <p className="text-3xl font-semibold text-[#17211C] font-mono-num tabular-nums">
                {formatPaise(summary.cashReservedPaise)}
              </p>
              <span className="text-xs text-[#5A655E] font-mono-num tabular-nums">
                / {formatPaise(reserveTargetPaise)}
              </span>
            </div>
            <div className="w-full h-2 bg-[#F4F3EE] rounded-full overflow-hidden mt-3">
              <div
                className="h-full bg-[#0F4C3A] transition-all duration-300"
                style={{ width: `${reserveProgressPct}%` }}
              />
            </div>
            <p className="text-xs text-[#5A655E] mt-2">
              {reserveProgressPct}% of target set aside · Buffer floor{' '}
              {formatPaise(intelligence.scenarios.EXPECTED.reserveFloorPaise)}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-[#E5E3DC] flex items-center justify-between text-xs text-[#5A655E]">
            <span>Active Loan Principal</span>
            <span className="font-mono-num tabular-nums font-semibold text-[#17211C]">
              {formatPaise(data.totalOutstandingPrincipalPaise)} ({data.activeLoansCount} active)
            </span>
          </div>
        </div>
      </div>

      {/* Readiness & Outlook + Data Confidence (2-Column Analytical Pair) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Readiness & Outlook Card */}
        <div className={`lg:col-span-7 rounded-xl border p-6 ${tone.bg} ${tone.border}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E5E3DC]/80">
            <div>
              <p className="text-xs font-semibold text-[#5A655E]">
                Repayment Readiness &amp; 30-Day Outlook
              </p>
              <h2 className={`text-xl font-semibold mt-0.5 flex items-center gap-2 ${tone.text}`}>
                {intelligence.readinessLevel === 'ON_TRACK' ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
                <span>{intelligence.readinessLabel}</span>
              </h2>
            </div>
            <p className="text-xs text-[#5A655E] font-mono-num">
              Window: {intelligence.windowStart} to {intelligence.windowEnd}
            </p>
          </div>

          {/* 3-Scenario Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
            {(['EXPECTED', 'CONSERVATIVE', 'OPTIMISTIC'] as const).map((key) => {
              const sc = intelligence.scenarios[key];
              return (
                <div
                  key={key}
                  className="bg-white/90 border border-[#E5E3DC] rounded-lg p-3.5 space-y-1"
                >
                  <p className="text-xs font-semibold text-[#4A5550]">
                    {key === 'EXPECTED'
                      ? 'Expected'
                      : key === 'CONSERVATIVE'
                        ? 'Conservative'
                        : 'Optimistic'}
                  </p>
                  <p className="text-base font-semibold font-mono-num tabular-nums text-[#17211C]">
                    {formatPaise(sc.forecastCashForDebtPaise)}
                  </p>
                  <p className="text-[11px] text-[#5A655E]">
                    {sc.repaymentGapPaise > 0
                      ? `Gap: ${formatPaise(sc.repaymentGapPaise)}`
                      : `Headroom: ${formatPaise(sc.headroomAboveReservePaise)}`}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Reason Codes & Recommended Next Actions */}
          <div className="mt-4 space-y-2.5">
            {intelligence.recommendations.map((rec, idx) => (
              <div
                key={`${rec.reasonCode}-${idx}`}
                className="bg-white border border-[#E5E3DC] rounded-lg p-3.5 flex items-start justify-between gap-3"
              >
                <div>
                  <p className="text-xs font-semibold text-[#17211C]">{rec.title}</p>
                  <p className="text-xs text-[#4A5550] mt-0.5 leading-relaxed">{rec.actionText}</p>
                  <p className="text-[11px] text-[#5A655E] mt-1">
                    Code: {rec.reasonCode} · Priority: {rec.priority}
                    {rec.dueDate ? ` · Target: ${rec.dueDate}` : ''}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Data Confidence & Business Activity Card */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Data Confidence */}
          <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E3DC]">
              <div>
                <p className="text-xs font-semibold text-[#5A655E]">Data Confidence &amp; Coverage</p>
                <h3 className="text-base font-semibold text-[#17211C] mt-0.5">
                  Quality Grade: {intelligence.dataConfidence.qualityGrade}
                </h3>
              </div>
              <ShieldCheck className="w-5 h-5 text-[#0F4C3A]" />
            </div>

            <div className="grid grid-cols-2 gap-3 mt-4 text-xs">
              <div className="p-3 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg">
                <p className="text-[#5A655E]">Recorded Days</p>
                <p className="text-lg font-semibold font-mono-num tabular-nums text-[#17211C] mt-0.5">
                  {intelligence.dataConfidence.recordedDays} / {intelligence.dataConfidence.windowDays}
                </p>
              </div>
              <div className="p-3 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg">
                <p className="text-[#5A655E]">Missing Dates</p>
                <p className="text-lg font-semibold font-mono-num tabular-nums text-[#17211C] mt-0.5">
                  {intelligence.dataConfidence.missingDatesCount} (Unknown)
                </p>
              </div>
              <div className="p-3 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg">
                <p className="text-[#5A655E]">Confirmed vs Manual</p>
                <p className="text-sm font-semibold font-mono-num tabular-nums text-[#17211C] mt-1">
                  {intelligence.dataConfidence.confirmedRatioPct}% /{' '}
                  {intelligence.dataConfidence.manualRatioPct}%
                </p>
              </div>
              <div className="p-3 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg">
                <p className="text-[#5A655E]">Calculated At</p>
                <p className="text-xs font-mono-num text-[#17211C] mt-1">
                  {new Date(intelligence.dataConfidence.calculatedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </div>
            </div>

            <p className="text-[11px] text-[#5A655E] mt-3 flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#0F4C3A]" />
              <span>
                Missing dates are treated as unknown (never zero sales) so forecasts stay honest.
              </span>
            </p>
          </div>

          {/* Business Activity Summary */}
          <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 flex-1">
            <h3 className="text-sm font-semibold text-[#17211C] pb-3 border-b border-[#E5E3DC]">
              Business Activity &amp; Working Capital
            </h3>
            <div className="divide-y divide-[#E5E3DC] text-xs mt-1">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-[#5A655E]">Today&rsquo;s Sales / Expenses</span>
                <span className="font-mono-num tabular-nums font-medium text-[#17211C]">
                  {formatPaise(summary.todayIncomePaise)} / {formatPaise(summary.todayExpensePaise)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-[#5A655E]">Last 7 Days Sales / Expenses</span>
                <span className="font-mono-num tabular-nums font-medium text-[#17211C]">
                  {formatPaise(summary.weekIncomePaise)} / {formatPaise(summary.weekExpensePaise)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-[#5A655E]">Pending Credit Receivables</span>
                <span className="font-mono-num tabular-nums font-medium text-[#0F4C3A]">
                  {formatPaise(data.pendingReceivablesTotalPaise)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-[#5A655E]">Open Supplier Payables</span>
                <span className="font-mono-num tabular-nums font-medium text-[#A63A1F]">
                  {formatPaise(data.openPayablesTotalPaise)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-[#5A655E]">Private Household Draws (Firewalled)</span>
                <span className="font-mono-num tabular-nums font-medium text-[#9A5B13]">
                  {formatPaise(summary.totalHouseholdDrawPaise)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Links Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Record Sales & Expenses',
            sub: 'V1 Business Ledger & Daily Close',
            route: '/app/business',
            icon: Plus,
          },
          {
            label: 'Manage Loans & EMIs',
            sub: 'V2 Register & Applications',
            route: '/app/loans',
            icon: Landmark,
          },
          {
            label: '3-Scenario Cash Plan',
            sub: 'V3 Expected · Conservative',
            route: '/app/cash-plan',
            icon: TrendingUp,
          },
          {
            label: 'Reports & Consent Vault',
            sub: 'V4 Exports & Lender Sharing',
            route: '/app/reports',
            icon: FileBarChart2,
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => navigate(item.route)}
              className="text-left bg-white border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-xl p-4 transition-colors flex flex-col justify-between min-h-[88px]"
            >
              <div className="flex items-center justify-between">
                <Icon className="w-4 h-4 text-[#0F4C3A]" />
                <ArrowRight className="w-3.5 h-3.5 text-[#5A655E]" />
              </div>
              <div className="mt-3">
                <p className="text-sm font-semibold text-[#17211C]">{item.label}</p>
                <p className="text-xs text-[#5A655E] mt-0.5">{item.sub}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Reserve Cash Modal */}
      {showReserveModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E3DC] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#17211C]">Reserve Cash for Repayment</h3>
              <button
                type="button"
                onClick={() => setShowReserveModal(false)}
                className="p-1.5 text-[#5A655E] hover:text-[#17211C]"
                aria-label="Close reserve modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#4A5550]">
              Earmark liquid business funds specifically for your upcoming installment so daily stock
              purchases don&rsquo;t accidentally dip into repayment cash.
            </p>
            <form onSubmit={handleSaveReserve} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#4A5550] mb-1">
                  Reserved Amount (INR ₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  required
                  value={reserveRupees}
                  onChange={(e) => setReserveRupees(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReserveModal(false)}
                  className="min-h-[44px] px-4 py-2 text-xs font-medium text-[#4A5550] hover:bg-[#F4F3EE] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingReserve}
                  className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg disabled:opacity-60"
                >
                  {savingReserve ? 'Saving...' : 'Update Reserve'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

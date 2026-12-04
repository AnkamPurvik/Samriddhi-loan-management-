import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileBarChart2,
  Landmark,
  Lock,
  Plus,
  Shield,
  Sparkles,
  TrendingUp,
  X,
  Zap,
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

interface TransactionLite {
  id: string;
  entryDate: string;
  type: string;
  amountPaise: number;
  status: string;
  isReversal?: boolean;
  isHouseholdDraw?: boolean;
}

interface DayBar {
  key: string;
  shortLabel: string;
  fullLabel: string;
  salesPaise: number;
  expensePaise: number;
  netPaise: number;
}

const READINESS_STATUS: Record<
  string,
  { label: string; bg: string; text: string; dot: string; icon: 'check' | 'clock' | 'alert' | 'dot' }
> = {
  ON_TRACK: {
    label: 'On Track',
    bg: 'bg-status-confirmed-bg',
    text: 'text-status-confirmed-text',
    dot: 'bg-primary-container',
    icon: 'check',
  },
  ATTENTION: {
    label: 'Needs Review',
    bg: 'bg-status-reported-bg',
    text: 'text-status-reported-text',
    dot: 'bg-tertiary-soft',
    icon: 'clock',
  },
  POTENTIAL_SHORTFALL: {
    label: 'Potential Shortfall',
    bg: 'bg-status-shortfall-bg',
    text: 'text-status-shortfall-text',
    dot: 'bg-error-crimson',
    icon: 'alert',
  },
  INSUFFICIENT_DATA: {
    label: 'Insufficient Data',
    bg: 'bg-status-draft-bg',
    text: 'text-status-draft-text',
    dot: 'bg-outline',
    icon: 'dot',
  },
};

function computeDaysUntil(isoDate: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${isoDate}T00:00:00`);
  const diffMs = due.getTime() - today.getTime();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

function formatLocalIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatShortDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const VendorHomeV0: React.FC = () => {
  const { activeBusinessId, navigate, dataRevision, bumpDataRevision, refreshSession, lang } =
    usePlatform();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [txRows, setTxRows] = useState<TransactionLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Interactive states
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(6);
  const [showStressDrawer, setShowStressDrawer] = useState(false);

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
      const [dashRes, txRes] = await Promise.all([
        apiRequest<DashboardPayload>(`/businesses/${activeBusinessId}/dashboard`),
        apiRequest<{ transactions: TransactionLite[] }>(
          `/businesses/${activeBusinessId}/transactions`
        ).catch(() => ({ transactions: [] })),
      ]);
      setData(dashRes);
      setTxRows(txRes.transactions || []);
      setReserveRupees(String(paiseToInputRupees(dashRes.business.cashReservedPaise)));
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

  // Build real 7-day sales vs expenses chart & sparkline points from posted transactions
  const weeklyBars: DayBar[] = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days: DayBar[] = [];
    const byDate = new Map<string, { sales: number; expense: number }>();

    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = formatLocalIsoDate(d);
      const fullLabel = d.toLocaleDateString('en-US', { weekday: 'short' });
      byDate.set(iso, { sales: 0, expense: 0 });
      days.push({
        key: iso,
        shortLabel: fullLabel.charAt(0),
        fullLabel,
        salesPaise: 0,
        expensePaise: 0,
        netPaise: 0,
      });
    }

    for (const tx of txRows) {
      if (tx.status !== 'POSTED') continue;
      if (tx.type === 'LOAN_DISBURSAL' || tx.type === 'LOAN_REPAYMENT') continue;
      const bucket = byDate.get(tx.entryDate);
      if (!bucket) continue;
      const sign = tx.isReversal ? -1 : 1;
      const signed = sign * tx.amountPaise;
      if (tx.type === 'INCOME') {
        bucket.sales += signed;
      } else if (
        (tx.type === 'BUSINESS_EXPENSE' || tx.type === 'COMMITMENT') &&
        !tx.isHouseholdDraw
      ) {
        bucket.expense += signed;
      }
    }

    return days.map((d) => {
      const b = byDate.get(d.key)!;
      const salesPaise = Math.max(0, b.sales);
      const expensePaise = Math.max(0, b.expense);
      return {
        ...d,
        salesPaise,
        expensePaise,
        netPaise: salesPaise - expensePaise,
      };
    });
  }, [txRows]);

  const peakDayIdx = useMemo(() => {
    let bestIdx = weeklyBars.length - 1;
    let bestVal = -1;
    weeklyBars.forEach((b, idx) => {
      if (b.salesPaise > bestVal) {
        bestVal = b.salesPaise;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }, [weeklyBars]);

  useEffect(() => {
    setSelectedDayIdx(peakDayIdx);
  }, [peakDayIdx]);

  // Build SVG sparkline path from real 7-day net cashflow trajectory
  const sparklineGeometry = useMemo(() => {
    const width = 420;
    const height = 52;
    const padY = 8;
    const cumulative: number[] = [];
    let running = 0;
    weeklyBars.forEach((b) => {
      running += b.netPaise;
      cumulative.push(running);
    });

    const minVal = Math.min(...cumulative, 0);
    const maxVal = Math.max(...cumulative, 1);
    const span = maxVal - minVal || 1;

    const coords = cumulative.map((val, idx) => {
      const x = (idx / Math.max(1, cumulative.length - 1)) * width;
      const normalized = (val - minVal) / span;
      const y = height - padY - normalized * (height - padY * 2);
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    });

    const linePath = coords
      .map((p, idx) => {
        if (idx === 0) return `M${p.x},${p.y}`;
        const prev = coords[idx - 1];
        const midX = ((prev.x + p.x) / 2).toFixed(1);
        return `C${midX},${prev.y} ${midX},${p.y} ${p.x},${p.y}`;
      })
      .join(' ');

    const areaPath = `${linePath} L${width},${height} L0,${height} Z`;
    const last = coords[coords.length - 1] || { x: width, y: height / 2 };
    return { linePath, areaPath, last };
  }, [weeklyBars]);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-12 gap-5">
          <div className="col-span-12 lg:col-span-6 h-64 rounded-[28px] bg-midnight-surface/90" />
          <div className="col-span-12 md:col-span-6 lg:col-span-3 h-64 rounded-[20px] bg-surface-container-lowest border border-outline-border" />
          <div className="col-span-12 md:col-span-6 lg:col-span-3 h-64 rounded-[20px] bg-surface-container-lowest border border-outline-border" />
        </div>
        <div className="grid grid-cols-12 gap-5">
          <div className="col-span-12 lg:col-span-5 h-52 rounded-[20px] bg-surface-container-lowest border border-outline-border" />
          <div className="col-span-12 lg:col-span-7 h-52 rounded-[20px] bg-surface-container-lowest border border-outline-border" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-[20px] bg-surface-container-lowest border border-outline-border p-6 text-sm text-status-shortfall-text">
        {error || 'No active business selected. Add a business in Profile to view your dashboard.'}
      </div>
    );
  }

  const { summary, intelligence, nextRepayment, activeLoansCount } = data;
  const statusMeta = READINESS_STATUS[intelligence.readinessLevel] || READINESS_STATUS.INSUFFICIENT_DATA;

  const weekNetPaise = summary.weekIncomePaise - summary.weekExpensePaise;
  const weekTrendPct =
    summary.availableCashPaise > 0
      ? Math.round((weekNetPaise / Math.max(10000, summary.availableCashPaise)) * 1000) / 10
      : 0;

  // Data Confidence Ring percentage from real recorded days & confirmed ratio (0% on empty ledger)
  const coverageRatio =
    intelligence.dataConfidence.windowDays > 0
      ? intelligence.dataConfidence.recordedDays / intelligence.dataConfidence.windowDays
      : 0;
  const confidencePct =
    intelligence.dataConfidence.recordedDays === 0
      ? 0
      : Math.min(
          100,
          Math.max(
            5,
            Math.round(coverageRatio * 70 + (intelligence.dataConfidence.confirmedRatioPct / 100) * 30)
          )
        );
  const ringCircumference = 163.36; // r=26
  const ringOffset = ringCircumference * (1 - confidencePct / 100);
  const desktopRingCirc = 119.38; // r=19
  const desktopRingOffset = desktopRingCirc * (1 - confidencePct / 100);

  // Next repayment countdown gauge
  const daysLeft = nextRepayment ? computeDaysUntil(nextRepayment.dueDate) : 0;
  const dueProgress = nextRepayment ? Math.min(1, Math.max(0.08, (30 - Math.min(30, daysLeft)) / 30)) : 0;
  const mobileGaugeCirc = 144.5;
  const desktopGaugeCirc = 314.16;

  // Reserve vs Target (0 when fresh account has no loan and no reserve floor target)
  const reserveTargetPaise =
    nextRepayment?.amountDuePaise || intelligence.scenarios.EXPECTED.reserveFloorPaise || 0;
  const reserveProgressPct =
    reserveTargetPaise > 0
      ? Math.min(100, Math.round((summary.cashReservedPaise / reserveTargetPaise) * 100))
      : summary.cashReservedPaise > 0
        ? 100
        : 0;
  const reserveRemainingPaise = Math.max(0, reserveTargetPaise - summary.cashReservedPaise);
  const floorMarkerPct =
    reserveTargetPaise > 0 && intelligence.scenarios.EXPECTED.reserveFloorPaise > 0
      ? Math.min(
          96,
          Math.max(
            8,
            Math.round(
              (intelligence.scenarios.EXPECTED.reserveFloorPaise / reserveTargetPaise) * 100
            )
          )
        )
      : 0;

  // Weekly chart scaling
  const maxBarPaise = Math.max(
    100,
    ...weeklyBars.map((b) => Math.max(b.salesPaise, b.expensePaise))
  );
  const inspectedDay = weeklyBars[selectedDayIdx] || weeklyBars[weeklyBars.length - 1];

  // Coverage ratio for AI Stress Check button
  const coverageMultiple =
    nextRepayment && nextRepayment.amountDuePaise > 0
      ? (Math.max(0, summary.availableCashPaise) / nextRepayment.amountDuePaise).toFixed(1)
      : null;

  const isCleanSlate = txRows.length === 0 && activeLoansCount === 0;

  return (
    <div className="flex flex-col gap-5 lg:gap-6">
      <header className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight">
            {data.business.businessName}
          </h1>
          <p className="text-xs sm:text-sm text-on-surface-variant mt-0.5">
            {data.business.businessType} · {data.business.location}
          </p>
        </div>
      </header>
      {isCleanSlate && (
        <section className="rounded-[24px] bg-gradient-to-r from-midnight-surface via-midnight-surface to-[#162147] text-midnight-text-primary p-5 sm:p-6 shadow-md border border-midnight-border/70">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-container/25 text-primary-fixed text-[11px] font-bold uppercase tracking-wider">
                <Sparkles className="w-3 h-3" />
                <span>{lang === 'hi' ? 'नया खाता तैयार' : 'Fresh Clean-Slate Workspace'}</span>
              </span>
              <h2 className="font-display text-lg font-bold text-midnight-text-primary mt-2">
                {lang === 'hi'
                  ? 'अपने व्यवसाय की पहली वास्तविक एंट्री से शुरुआत करें'
                  : 'Start your real ledger with zero prefilled dummy data'}
              </h2>
              <p className="text-xs text-midnight-text-variant mt-1">
                {lang === 'hi'
                  ? 'जैसे ही आप बिक्री, खर्च और प्लान जोड़ेंगे, आपका नकदी पूर्वानुमान सक्रिय हो जाएगा।'
                  : 'Confidence rings, cashflow pulse, and readiness scores compute strictly from your real entries.'}
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
              {[
                { label: lang === 'hi' ? '1. पहली बिक्री जोड़ें' : '1. Log First Sale', route: '/app/business?action=add' },
                { label: lang === 'hi' ? '2. 30-दिन प्लान' : '2. Build Cash Plan', route: '/app/cash-plan' },
                { label: lang === 'hi' ? '3. ऋण जांचें' : '3. Loans & Credit', route: '/app/loans' },
                { label: lang === 'hi' ? '4. दुकान विवरण' : '4. Shop Settings', route: '/app/profile' },
              ].map((stepItem) => (
                <button
                  key={stepItem.route}
                  type="button"
                  onClick={() => navigate(stepItem.route)}
                  className="px-3 py-2.5 rounded-xl bg-midnight-container hover:bg-primary-container text-xs font-semibold text-midnight-text-primary transition-colors text-left flex items-center justify-between gap-1"
                >
                  <span>{stepItem.label}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </section>
      )}
      {/* TOP BENTO ROW (12 cols desktop / single stack mobile) */}
      <div className="grid grid-cols-12 gap-4 lg:gap-6">
        {/* 1. HERO CARD: Today's Liquid Cash (6 cols desktop) */}
        <div className="col-span-12 lg:col-span-6 p-[1px] rounded-[28px] bg-gradient-to-br from-tertiary-soft/60 via-primary-container/60 to-secondary/50 shadow-[0_20px_40px_-15px_rgba(11,16,33,0.28)]">
          <section className="relative overflow-hidden rounded-[27px] bg-midnight-surface p-5 sm:p-6 text-midnight-text-primary flex flex-col justify-between h-full min-h-[256px]">
            {/* Ambient Radial Mesh Glows */}
            <div className="pointer-events-none absolute -top-16 -right-16 w-60 h-60 rounded-full bg-primary-container/30 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-16 -left-16 w-52 h-52 rounded-full bg-secondary/25 blur-3xl" />

            {/* Top Header Row */}
            <div className="relative z-10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-primary-container shadow-[0_0_8px_rgba(37,99,235,0.85)] shrink-0" />
                <span className="text-xs font-semibold uppercase tracking-wider text-midnight-text-variant truncate">
                  {lang === 'hi' ? 'आज की उपलब्ध नकदी' : "Today\u2019s liquid cash"}
                </span>
              </div>
              <div className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-container/20 text-inverse-primary text-xs font-semibold tabular-nums shrink-0">
                <span>
                  {weekNetPaise >= 0 ? '▲' : '▼'} {Math.abs(weekTrendPct)}% this week
                </span>
              </div>
            </div>

            {/* KPI + Data Confidence Ring */}
            <div className="relative z-10 flex items-center justify-between gap-3 my-4">
              <div className="flex flex-col min-w-0">
                <div className="font-display text-[32px] sm:text-[40px] leading-[1.08] font-extrabold tracking-[-0.02em] tabular-nums bg-gradient-to-r from-midnight-text-primary via-primary-fixed to-primary-fixed-dim bg-clip-text text-transparent">
                  {formatPaise(summary.availableCashPaise)}
                </div>
                <span className="text-xs text-midnight-text-variant mt-1.5 truncate">
                  UPI {formatPaise(summary.upiIncomePaise)} · Cash{' '}
                  {formatPaise(summary.cashIncomePaise)}
                </span>
                <div className="sm:hidden mt-2 inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full bg-midnight-container text-primary-fixed text-xs font-semibold tabular-nums">
                  <span className="text-[10px]">{weekNetPaise >= 0 ? '▲' : '▼'}</span>
                  <span>
                    {weekNetPaise >= 0 ? '+' : ''}
                    {formatPaise(weekNetPaise)} this week
                  </span>
                </div>
              </div>

              {/* Mobile Confidence Ring */}
              <div className="sm:hidden flex flex-col items-center shrink-0">
                <div className="relative w-16 h-16 flex items-center justify-center">
                  <svg aria-hidden="true" className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
                    <circle
                      className="text-midnight-container"
                      cx="32"
                      cy="32"
                      fill="none"
                      r="26"
                      stroke="currentColor"
                      strokeWidth="5"
                    />
                    <circle
                      cx="32"
                      cy="32"
                      fill="none"
                      r="26"
                      stroke="url(#confidenceGradMobile)"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      strokeLinecap="round"
                      strokeWidth="5"
                    />
                    <defs>
                      <linearGradient id="confidenceGradMobile" x1="0%" x2="100%" y1="0%" y2="100%">
                        <stop offset="0%" stopColor="#2563EB" />
                        <stop offset="100%" stopColor="#FBBF24" />
                      </linearGradient>
                    </defs>
                  </svg>
                  <span className="absolute text-sm font-semibold tabular-nums text-midnight-text-primary">
                    {confidencePct}%
                  </span>
                </div>
                <span className="mt-1 text-[11px] text-midnight-text-variant">Verified</span>
              </div>

              {/* Desktop Confidence Ring Pill */}
              <div className="hidden sm:flex items-center gap-3 bg-midnight-container/85 border border-midnight-border/70 rounded-2xl px-3.5 py-2.5 shrink-0">
                <div className="relative w-12 h-12 flex items-center justify-center">
                  <svg aria-hidden="true" className="w-12 h-12 -rotate-90" viewBox="0 0 48 48">
                    <circle
                      className="text-midnight-border"
                      cx="24"
                      cy="24"
                      fill="none"
                      r="19"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <circle
                      className="text-primary-container"
                      cx="24"
                      cy="24"
                      fill="none"
                      r="19"
                      stroke="currentColor"
                      strokeDasharray={desktopRingCirc}
                      strokeDashoffset={desktopRingOffset}
                      strokeLinecap="round"
                      strokeWidth="4"
                    />
                  </svg>
                  <span className="absolute text-xs font-semibold tabular-nums text-midnight-text-primary">
                    {confidencePct}%
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-midnight-text-primary">Verified</span>
                  <span className="text-[11px] text-midnight-text-variant">
                    {intelligence.dataConfidence.recordedDays}/{intelligence.dataConfidence.windowDays}d Ring
                  </span>
                </div>
              </div>
            </div>

            {/* 7-Day Cashflow Pulse Sparkline */}
            <div className="relative z-10 pt-1">
              <div className="flex items-center justify-between mb-1.5 text-xs">
                <span className="text-midnight-text-variant">7-day cashflow pulse</span>
                <span className="font-semibold text-primary-fixed-dim tabular-nums">
                  {weekNetPaise >= 0 ? '+' : ''}
                  {formatPaise(weekNetPaise)} net
                </span>
              </div>
              <svg
                aria-label="7-day liquid cash sparkline"
                className="w-full h-12 overflow-visible"
                preserveAspectRatio="none"
                viewBox="0 0 420 52"
              >
                <defs>
                  <linearGradient id="liquidSparkGrad" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#2563EB" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="sparkLineGrad" x1="0" x2="1" y1="0" y2="0">
                    <stop offset="0%" stopColor="#712AE2" />
                    <stop offset="50%" stopColor="#2563EB" />
                    <stop offset="100%" stopColor="#B4C5FF" />
                  </linearGradient>
                </defs>
                <path d={sparklineGeometry.areaPath} fill="url(#liquidSparkGrad)" />
                <path
                  d={sparklineGeometry.linePath}
                  fill="none"
                  stroke="url(#sparkLineGrad)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="self-draw-sparkline"
                />
                <circle
                  cx={sparklineGeometry.last.x}
                  cy={sparklineGeometry.last.y}
                  r="4"
                  fill="#FBBF24"
                />
              </svg>
            </div>
          </section>
        </div>

        {/* 2. NEXT REPAYMENT GAUGE (3 cols desktop) */}
        <section className="col-span-12 md:col-span-6 lg:col-span-3 rounded-[20px] bg-surface-container-lowest border border-outline-border p-5 lg:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant whitespace-nowrap">
              {lang === 'hi' ? 'अगली किश्त' : 'Next repayment'}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 ${statusMeta.bg} ${statusMeta.text}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusMeta.dot}`} />
              {statusMeta.icon === 'check' && <CheckCircle2 className="w-3 h-3 shrink-0" />}
              {statusMeta.icon === 'clock' && <Clock className="w-3 h-3 shrink-0" />}
              {statusMeta.icon === 'alert' && <AlertTriangle className="w-3 h-3 shrink-0" />}
              <span>{statusMeta.label}</span>
            </span>
          </div>

          {/* Mobile Compact Horizontal Gauge vs Desktop Centered Ring */}
          <div className="flex lg:flex-col items-center justify-between lg:justify-center gap-4 my-1">
            {/* Mobile Compact Ring */}
            <div className="lg:hidden flex items-center gap-3.5 min-w-0">
              <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
                <svg aria-hidden="true" className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
                  <circle
                    className="text-surface-container"
                    cx="28"
                    cy="28"
                    fill="none"
                    r="23"
                    stroke="currentColor"
                    strokeWidth="5"
                  />
                  <circle
                    className="text-primary-container"
                    cx="28"
                    cy="28"
                    fill="none"
                    r="23"
                    stroke="currentColor"
                    strokeDasharray={mobileGaugeCirc}
                    strokeDashoffset={mobileGaugeCirc * (1 - dueProgress)}
                    strokeLinecap="round"
                    strokeWidth="5"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-display text-sm font-bold tabular-nums text-on-surface leading-none">
                    {nextRepayment ? `${daysLeft}d` : '0d'}
                  </span>
                  <span className="text-[10px] text-on-surface-variant leading-none mt-0.5">
                    left
                  </span>
                </div>
              </div>
              <div className="min-w-0">
                <div className="font-display text-2xl font-bold tabular-nums text-on-surface">
                  {nextRepayment ? formatPaise(nextRepayment.amountDuePaise) : '₹0'}
                </div>
                <p className="text-xs text-on-surface-variant truncate">
                  {nextRepayment
                    ? `Due in ${daysLeft} days · ${nextRepayment.lenderName}`
                    : 'All scheduled repayments settled'}
                </p>
              </div>
            </div>

            {/* Desktop Circular Countdown Gauge */}
            <div className="hidden lg:flex flex-col items-center justify-center">
              <div className="relative w-32 h-32 flex items-center justify-center">
                <svg aria-hidden="true" className="w-32 h-32 -rotate-90" viewBox="0 0 120 120">
                  <circle
                    className="text-surface-container"
                    cx="60"
                    cy="60"
                    fill="none"
                    r="50"
                    stroke="currentColor"
                    strokeWidth="8"
                  />
                  <circle
                    className="text-primary-container transition-all duration-700"
                    cx="60"
                    cy="60"
                    fill="none"
                    r="50"
                    stroke="currentColor"
                    strokeDasharray={desktopGaugeCirc}
                    strokeDashoffset={desktopGaugeCirc * (1 - dueProgress)}
                    strokeLinecap="round"
                    strokeWidth="8"
                  />
                </svg>
                <div className="absolute flex flex-col items-center text-center px-2">
                  <span className="font-display text-lg font-bold tabular-nums text-on-surface">
                    {nextRepayment ? formatPaise(nextRepayment.amountDuePaise) : 'Settled'}
                  </span>
                  <span className="text-xs text-on-surface-variant">
                    {nextRepayment ? `due in ${daysLeft} days` : 'no dues'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/app/loans')}
            className="w-full flex items-start sm:items-center justify-between gap-2 bg-surface-container-low hover:bg-surface-container rounded-xl px-3.5 py-2.5 transition-colors text-xs"
          >
            <span className="text-on-surface-variant font-medium text-left whitespace-normal leading-snug">
              {nextRepayment
                ? `${nextRepayment.lenderName} #${nextRepayment.installmentNumber}`
                : 'View loan register'}
            </span>
            <span className="font-semibold tabular-nums text-primary-container shrink-0 ml-2">
              {nextRepayment ? formatShortDate(nextRepayment.dueDate) : 'Open →'}
            </span>
          </button>
        </section>

        {/* 3. AI READINESS CARD (3 cols desktop) */}
        <section className="col-span-12 md:col-span-6 lg:col-span-3 rounded-[20px] bg-surface-container-lowest border border-outline-border p-5 lg:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between gap-4 relative overflow-hidden">
          <div className="pointer-events-none absolute -top-10 -right-10 w-32 h-32 rounded-full bg-secondary/10 blur-2xl" />

          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-secondary shrink-0" />
              <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                AI Readiness
              </span>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed-variant text-xs font-semibold">
              AI Forecast
            </span>
          </div>

          <div className="relative z-10 flex flex-col gap-2.5 my-1">
            {intelligence.recommendations.slice(0, 2).map((rec, idx) => (
              <div
                key={`${rec.reasonCode}-${idx}`}
                className="bg-surface-container-low rounded-xl p-3 flex items-start gap-2.5"
              >
                <div className="w-7 h-7 rounded-full bg-secondary/10 text-secondary flex items-center justify-center shrink-0 mt-0.5">
                  {idx === 0 ? (
                    <Shield className="w-3.5 h-3.5" />
                  ) : (
                    <TrendingUp className="w-3.5 h-3.5" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-on-surface leading-snug">{rec.title}</p>
                  <p className="text-[11px] text-on-surface-variant leading-relaxed mt-0.5 line-clamp-2">
                    {rec.actionText}
                  </p>
                </div>
              </div>
            ))}
            {intelligence.recommendations.length === 0 && (
              <div className="bg-surface-container-low rounded-xl p-3 flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-full bg-secondary/10 text-secondary flex items-center justify-center shrink-0">
                  <Shield className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs text-on-surface">
                  {coverageMultiple
                    ? `Liquid cash covers ${coverageMultiple}x next repayment`
                    : 'No immediate shortfall flags detected'}
                </span>
              </div>
            )}
          </div>

          {showStressDrawer && (
            <div className="relative z-10 rounded-xl bg-midnight-surface text-midnight-text-primary p-3 space-y-2 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-bold text-secondary-fixed">3-Scenario Stress Test</span>
                <button
                  type="button"
                  onClick={() => setShowStressDrawer(false)}
                  className="text-midnight-text-variant hover:text-white"
                  aria-label="Close stress check"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {(['CONSERVATIVE', 'EXPECTED', 'OPTIMISTIC'] as const).map((sc) => {
                const row = intelligence.scenarios[sc];
                return (
                  <div key={sc} className="flex items-center justify-between border-t border-midnight-border/60 pt-1.5 tabular-nums">
                    <span className="text-midnight-text-variant">{sc}</span>
                    <span className={row.repaymentGapPaise > 0 ? 'text-rose-300 font-semibold' : 'text-emerald-300 font-semibold'}>
                      {row.repaymentGapPaise > 0
                        ? `Gap ${formatPaise(row.repaymentGapPaise)}`
                        : `Surplus ${formatPaise(row.forecastCashForDebtPaise - row.contractualRepaymentsDuePaise)}`}
                    </span>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => navigate('/app/cash-plan')}
                className="w-full py-1.5 rounded-lg bg-primary-container text-on-primary font-semibold text-center"
              >
                Tune 30-Day Cash Plan →
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowStressDrawer((prev) => !prev)}
            className="relative z-10 w-full h-10 rounded-full bg-secondary hover:bg-secondary-container text-on-secondary text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-sm shadow-secondary/20"
          >
            <Zap className="w-4 h-4" />
            <span>{showStressDrawer ? 'Hide Stress Breakdown' : lang === 'hi' ? 'स्ट्रेस टेस्ट चलाएँ' : 'Run Stress Check'}</span>
          </button>
        </section>
      </div>

      {/* BOTTOM BENTO ROW (12 cols desktop) */}
      <div className="grid grid-cols-12 gap-4 lg:gap-6">
        {/* 4. RESERVE VS TARGET (5 cols desktop) */}
        <section className="col-span-12 lg:col-span-5 rounded-[20px] bg-surface-container-lowest border border-outline-border p-5 lg:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
              Reserve vs target
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-status-reported-bg text-status-reported-text text-xs font-semibold tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-tertiary-soft" />
              <span>{reserveProgressPct}% Funded</span>
            </span>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-2 flex-wrap">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="font-display text-2xl sm:text-[28px] font-extrabold tabular-nums text-on-surface">
                  {formatPaise(summary.cashReservedPaise)}
                </span>
                <span className="text-sm tabular-nums text-on-surface-variant">
                  of {formatPaise(reserveTargetPaise)}
                </span>
              </div>
              <div className="inline-flex items-center gap-1 text-xs font-semibold text-tertiary">
                <span className="w-2 h-2 rounded-full bg-tertiary-soft" />
                <span>Floor</span>
              </div>
            </div>

            {/* Electric Cobalt Progress Bar with Champagne Gold Target Floor Marker */}
            <div className="relative w-full h-3 bg-surface-container rounded-full overflow-visible">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary to-primary-container transition-all duration-500"
                style={{ width: `${reserveProgressPct}%` }}
              />
              {floorMarkerPct > 0 && (
                <div
                  className="absolute -top-1 w-1.5 h-5 rounded-full bg-tertiary-soft shadow-[0_0_8px_rgba(251,191,36,0.8)]"
                  style={{ left: `calc(${floorMarkerPct}% - 3px)` }}
                  title={`Safety reserve floor: ${formatPaise(intelligence.scenarios.EXPECTED.reserveFloorPaise)}`}
                />
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-on-surface-variant tabular-nums">
              <span>₹0</span>
              <span>Target: {reserveTargetPaise > 0 ? formatPaise(reserveTargetPaise) : 'Not set'}</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-outline-border/70">
            <span className="text-xs text-on-surface-variant">
              {reserveTargetPaise === 0
                ? 'No active dues — optionally set a savings cushion'
                : reserveRemainingPaise > 0
                  ? `${formatPaise(reserveRemainingPaise)} more to reach target`
                  : 'Repayment target fully reserved'}
            </span>
            <button
              type="button"
              onClick={() => setShowReserveModal(true)}
              className="text-xs font-semibold text-primary-container hover:text-primary-deep px-2.5 py-1.5 rounded-full hover:bg-status-confirmed-bg transition-colors whitespace-nowrap"
            >
              + Top up
            </button>
          </div>
        </section>

        {/* 5. WEEKLY SALES VS EXPENSES (7 cols desktop) */}
        <section className="col-span-12 lg:col-span-7 rounded-[20px] bg-surface-container-lowest border border-outline-border p-5 lg:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="font-display text-base font-bold text-on-surface">
                Weekly sales vs expenses
              </h2>
              <p className="text-xs text-on-surface-variant">
                Earned shop sales vs operating outflows · Tap any day to inspect
              </p>
            </div>
            <div className="flex items-center gap-4 shrink-0 text-xs font-semibold text-on-surface-variant">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-primary-container" />
                <span>Sales</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-secondary" />
                <span>Expenses</span>
              </div>
            </div>
          </div>

          {/* Interactive Dual-Bar Chart */}
          <div className="grid grid-cols-7 gap-2 items-end h-36 pt-6">
            {weeklyBars.map((bar, idx) => {
              const salesH = bar.salesPaise > 0 ? Math.max(10, Math.round((bar.salesPaise / maxBarPaise) * 100)) : 4;
              const expH = bar.expensePaise > 0 ? Math.max(8, Math.round((bar.expensePaise / maxBarPaise) * 100)) : 4;
              const isSelected = idx === selectedDayIdx;

              return (
                <button
                  key={bar.key}
                  type="button"
                  onClick={() => setSelectedDayIdx(idx)}
                  className="group relative flex flex-col items-center gap-1.5 h-full justify-end focus:outline-none"
                >
                  {/* Desktop hover readout pill */}
                  <div className="hidden lg:group-hover:flex absolute -top-7 bg-midnight-surface text-midnight-text-primary px-2 py-1 rounded-lg text-[11px] font-semibold tabular-nums whitespace-nowrap z-20 shadow-md">
                    {formatPaise(bar.salesPaise)} / {formatPaise(bar.expensePaise)}
                  </div>
                  <div className="w-full flex items-end justify-center gap-1 h-24">
                    <div
                      className={`w-2.5 sm:w-3 rounded-t-md bg-primary-container transition-all duration-300 ${
                        isSelected ? 'opacity-100 ring-2 ring-primary-fixed' : 'opacity-80 group-hover:opacity-100'
                      }`}
                      style={{ height: `${salesH}%` }}
                    />
                    <div
                      className={`w-2.5 sm:w-3 rounded-t-md bg-secondary transition-all duration-300 ${
                        isSelected ? 'opacity-100 ring-2 ring-secondary-fixed' : 'opacity-75 group-hover:opacity-100'
                      }`}
                      style={{ height: `${expH}%` }}
                    />
                  </div>
                  <span
                    className={`text-xs transition-colors ${
                      isSelected ? 'font-bold text-primary-container' : 'font-medium text-on-surface-variant'
                    }`}
                  >
                    <span className="sm:hidden">{bar.shortLabel}</span>
                    <span className="hidden sm:inline">{bar.fullLabel}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Tappable Inspection Readout Bar */}
          {inspectedDay && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-container-low px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-on-surface">
                {inspectedDay.fullLabel} ({formatShortDate(inspectedDay.key)})
                {selectedDayIdx === peakDayIdx && inspectedDay.salesPaise > 0 ? ' · Peak' : ''}
              </span>
              <div className="flex items-center gap-4 tabular-nums font-semibold">
                <span className="text-primary-container">
                  Sales: {formatPaise(inspectedDay.salesPaise)}
                </span>
                <span className="text-secondary">
                  Exp: {formatPaise(inspectedDay.expensePaise)}
                </span>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 3-SCENARIO OUTLOOK & WORKING CAPITAL SUMMARY (Preserving Full Operational Depth) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6">
        {/* 3-Scenario Forecast Strip */}
        <section className="lg:col-span-7 rounded-[20px] bg-surface-container-lowest border border-outline-border p-5 lg:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-secondary">
                30-Day Cash Plan Outlook
              </span>
              <h3 className="font-display text-base font-bold text-on-surface mt-0.5">
                {intelligence.readinessLabel}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => navigate('/app/cash-plan')}
              className="text-xs font-semibold text-secondary hover:text-on-secondary-fixed-variant inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-secondary-fixed/70 hover:bg-secondary-fixed transition-colors"
            >
              <span>Open scenario lab</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(['EXPECTED', 'CONSERVATIVE', 'OPTIMISTIC'] as const).map((key) => {
              const sc = intelligence.scenarios[key];
              const isGap = sc.repaymentGapPaise > 0;
              return (
                <div
                  key={key}
                  className="rounded-xl bg-surface-container-low p-3.5 flex flex-col gap-1"
                >
                  <span className="text-xs font-semibold text-on-surface-variant">
                    {key === 'EXPECTED'
                      ? 'Expected'
                      : key === 'CONSERVATIVE'
                        ? 'Conservative'
                        : 'Optimistic'}
                  </span>
                  <span className="font-display text-lg font-bold tabular-nums text-on-surface">
                    {formatPaise(sc.forecastCashForDebtPaise)}
                  </span>
                  <span
                    className={`text-[11px] font-semibold tabular-nums ${
                      isGap ? 'text-status-shortfall-text' : 'text-status-confirmed-text'
                    }`}
                  >
                    {isGap
                      ? `Shortfall: ${formatPaise(sc.repaymentGapPaise)}`
                      : `Headroom: ${formatPaise(sc.headroomAboveReservePaise)}`}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Working Capital & Firewall Breakdown */}
        <section className="lg:col-span-5 rounded-[20px] bg-surface-container-lowest border border-outline-border p-5 lg:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)]">
          <div className="flex items-center justify-between pb-3 border-b border-outline-border">
            <h3 className="font-display text-sm font-bold text-on-surface">
              Working Capital &amp; Privacy Firewall
            </h3>
            <span className="text-[11px] font-semibold text-on-surface-variant">
              {data.activeLoansCount} active loan{data.activeLoansCount === 1 ? '' : 's'}
            </span>
          </div>
          <div className="divide-y divide-outline-border/70 text-xs mt-1">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">Loan Capital Reserved (Liability)</span>
              <span className="font-semibold tabular-nums text-on-surface">
                {formatPaise(summary.totalDisbursedLoanCapitalPaise)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">Outstanding Loan Principal</span>
              <span className="font-semibold tabular-nums text-on-surface">
                {formatPaise(data.totalOutstandingPrincipalPaise)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">Pending Credit Receivables</span>
              <span className="font-semibold tabular-nums text-primary-container">
                {formatPaise(data.pendingReceivablesTotalPaise)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-on-surface-variant">Open Supplier Payables</span>
              <span className="font-semibold tabular-nums text-status-shortfall-text">
                {formatPaise(data.openPayablesTotalPaise)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
                <Lock className="w-3.5 h-3.5 text-tertiary" />
                <span>Private Household Draws</span>
              </span>
              <span className="font-semibold tabular-nums text-status-reported-text">
                {formatPaise(summary.totalHouseholdDrawPaise)}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* QUICK WORKSPACE LINKS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Record Sales & Expenses',
            sub: 'Business Ledger & Daily Close',
            route: '/app/business',
            icon: Plus,
          },
          {
            label: 'Manage Loans & EMIs',
            sub: 'Register & Applications',
            route: '/app/loans',
            icon: Landmark,
          },
          {
            label: '3-Scenario Cash Plan',
            sub: 'Expected · Conservative',
            route: '/app/cash-plan',
            icon: TrendingUp,
          },
          {
            label: 'Reports & Consent Vault',
            sub: 'Exports & Lender Sharing',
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
              className="text-left rounded-[20px] bg-surface-container-lowest border border-outline-border hover:border-primary-container p-4 transition-all shadow-xs hover:shadow-md flex flex-col justify-between min-h-[92px]"
            >
              <div className="flex items-center justify-between">
                <div className="w-8 h-8 rounded-full bg-status-confirmed-bg text-primary-container flex items-center justify-center">
                  <Icon className="w-4 h-4" />
                </div>
                <ArrowRight className="w-4 h-4 text-on-surface-variant" />
              </div>
              <div className="mt-3">
                <p className="font-display text-sm font-bold text-on-surface">{item.label}</p>
                <p className="text-xs text-on-surface-variant mt-0.5">{item.sub}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* RESERVE CASH MODAL */}
      {showReserveModal && (
        <div className="fixed inset-0 z-50 bg-midnight-surface/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-border rounded-[24px] max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-on-surface">
                Reserve cash for repayment
              </h3>
              <button
                type="button"
                onClick={() => setShowReserveModal(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                aria-label="Close reserve modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              Earmark liquid business funds specifically for your upcoming installment so daily stock
              purchases don&rsquo;t accidentally dip into repayment cash.
            </p>
            <form onSubmit={handleSaveReserve} className="space-y-4">
              <div>
                <label
                  htmlFor="reserve-amount-input"
                  className="block text-xs font-semibold text-on-surface-variant mb-1.5"
                >
                  Reserved amount
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-4 text-base font-semibold text-on-surface-variant">
                    ₹
                  </span>
                  <input
                    id="reserve-amount-input"
                    type="number"
                    min={0}
                    step="1"
                    required
                    value={reserveRupees}
                    onChange={(e) => setReserveRupees(e.target.value)}
                    className="w-full h-[52px] pl-9 pr-4 text-base font-semibold tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-container"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowReserveModal(false)}
                  className="h-11 px-5 rounded-full border border-outline-border text-xs font-semibold text-on-surface hover:bg-surface-container-low transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingReserve}
                  className="h-11 px-6 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold transition-colors disabled:opacity-60"
                >
                  {savingReserve ? 'Saving...' : 'Update reserve'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

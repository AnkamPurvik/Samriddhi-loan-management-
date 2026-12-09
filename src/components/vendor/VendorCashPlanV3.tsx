import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Plus,
  Trash2,
  Save,
  TrendingUp,
  X,
  ShieldCheck,
  AlertTriangle,
  Sparkles,
  Lock,
  ArrowDownLeft,
  ArrowUpRight,
  Sliders,
  Wand2,
} from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { apiRequest, formatPaise, paiseToInputRupees } from '../../lib/apiClient';
import type { FinancialIntelligenceOutput } from '../../server/engine/financialEngine';

interface CashPlanLineDto {
  id?: string;
  lineDate: string;
  lineType: 'EXPECTED_RECEIPT' | 'ESSENTIAL_OUTFLOW' | 'COMMITTED_OUTFLOW' | 'PLANNED_HOUSEHOLD';
  label: string;
  estimateAmountRupees: number;
  confidenceLabel: 'CONFIRMED_EVENT' | 'HISTORICAL_BENCHMARK' | 'ESTIMATE';
  sourceNote?: string;
}

interface CashPlanApiResponse {
  plan: {
    id: string;
    title: string;
    startDate: string;
    endDate: string;
    reserveFloorPaise: number;
    assumptions?: {
      conservativeHaircutPct?: number;
      optimisticLiftPct?: number;
      notes?: string;
    };
  } | null;
  lines: Array<{
    id: string;
    lineDate: string;
    lineType: 'EXPECTED_RECEIPT' | 'ESSENTIAL_OUTFLOW' | 'COMMITTED_OUTFLOW' | 'PLANNED_HOUSEHOLD';
    label: string;
    estimateAmountPaise: number;
    confidenceLabel: 'CONFIRMED_EVENT' | 'HISTORICAL_BENCHMARK' | 'ESTIMATE';
    sourceNote?: string | null;
  }>;
  intelligence: FinancialIntelligenceOutput;
}

function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(`${baseIso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const VendorCashPlanV3: React.FC = () => {
  const { activeBusinessId, dataRevision, bumpDataRevision } = usePlatform();
  const [intelligence, setIntelligence] = useState<FinancialIntelligenceOutput | null>(null);
  const [title, setTitle] = useState('30-Day Cash Plan');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() =>
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );
  const [horizonDays, setHorizonDays] = useState<14 | 30 | 60>(30);
  const [reserveFloorRupees, setReserveFloorRupees] = useState('5000');
  const [conservativeHaircutPct, setConservativeHaircutPct] = useState('25');
  const [optimisticLiftPct, setOptimisticLiftPct] = useState('15');
  const [lines, setLines] = useState<CashPlanLineDto[]>([]);
  const [activeScenario, setActiveScenario] = useState<'EXPECTED' | 'CONSERVATIVE' | 'OPTIMISTIC'>(
    'EXPECTED'
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Add new line inline state
  const [newLineType, setNewLineType] =
    useState<CashPlanLineDto['lineType']>('EXPECTED_RECEIPT');
  const [newLineLabel, setNewLineLabel] = useState('');
  const [newLineAmount, setNewLineAmount] = useState('');
  const [newLineDate, setNewLineDate] = useState(() =>
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [newLineConfidence] =
    useState<CashPlanLineDto['confidenceLabel']>('HISTORICAL_BENCHMARK');

  const loadPlan = useCallback(async () => {
    if (!activeBusinessId) return;
    setLoading(true);
    try {
      const res = await apiRequest<CashPlanApiResponse>(
        `/businesses/${activeBusinessId}/cash-plans`
      );
      setIntelligence(res.intelligence);
      if (res.plan) {
        setTitle(res.plan.title);
        setStartDate(res.plan.startDate);
        setEndDate(res.plan.endDate);
        setReserveFloorRupees(String(paiseToInputRupees(res.plan.reserveFloorPaise)));
        setConservativeHaircutPct(String(res.plan.assumptions?.conservativeHaircutPct ?? 25));
        setOptimisticLiftPct(String(res.plan.assumptions?.optimisticLiftPct ?? 15));
      }
      setLines(
        res.lines.map((l) => ({
          id: l.id,
          lineDate: l.lineDate,
          lineType: l.lineType,
          label: l.label,
          estimateAmountRupees: paiseToInputRupees(l.estimateAmountPaise),
          confidenceLabel: l.confidenceLabel,
          sourceNote: l.sourceNote || undefined,
        }))
      );
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to load cash plan.',
      });
    } finally {
      setLoading(false);
    }
  }, [activeBusinessId]);

  useEffect(() => {
    void loadPlan();
  }, [loadPlan, dataRevision]);

  const handleHorizonSelect = (days: 14 | 30 | 60) => {
    setHorizonDays(days);
    setEndDate(addDaysIso(startDate, days));
    setTitle(`${days}-Day Cash Plan`);
  };

  const handleAddLine = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(newLineAmount);
    if (!newLineLabel.trim() || !Number.isFinite(amt) || amt <= 0) return;
    setLines((prev) => [
      ...prev,
      {
        lineDate: newLineDate,
        lineType: newLineType,
        label: newLineLabel.trim(),
        estimateAmountRupees: amt,
        confidenceLabel: newLineConfidence,
      },
    ]);
    setNewLineLabel('');
    setNewLineAmount('');
  };

  const handleSavePlan = async () => {
    if (!activeBusinessId) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await apiRequest<CashPlanApiResponse>('/cash-plans', {
        method: 'POST',
        body: {
          businessId: activeBusinessId,
          title: title.trim() || `${horizonDays}-Day Cash Plan`,
          startDate,
          endDate,
          reserveFloorRupees: Number(reserveFloorRupees) || 0,
          conservativeHaircutPct: Number(conservativeHaircutPct) || 25,
          optimisticLiftPct: Number(optimisticLiftPct) || 15,
          lines: lines.map((l) => ({
            lineDate: l.lineDate,
            lineType: l.lineType,
            label: l.label,
            estimateAmountRupees: l.estimateAmountRupees,
            confidenceLabel: l.confidenceLabel,
            sourceNote: l.sourceNote,
          })),
        },
      });
      setIntelligence(res.intelligence);
      setBanner({
        tone: 'ok',
        text: 'Cash plan saved and all 3 scenarios (Expected, Conservative, Optimistic) recomputed.',
      });
      bumpDataRevision();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not save cash plan.',
      });
    } finally {
      setSaving(false);
    }
  };

  // Live reactive scenario preview driven by the Reserve Floor slider (matches server engine formula)
  const liveScenarios = useMemo(() => {
    if (!intelligence) return null;
    const liveReservePaise = Math.max(0, Math.round((Number(reserveFloorRupees) || 0) * 100));

    const computeLive = (key: 'EXPECTED' | 'CONSERVATIVE' | 'OPTIMISTIC') => {
      const base = intelligence.scenarios[key];
      const cashBeforeReserve =
        base.openingLiquidCashPaise +
        base.expectedReceiptsPaise -
        base.essentialOutflowsPaise -
        base.committedOutflowsPaise -
        base.plannedHouseholdPaise;
      const endingLiquidityAfterDebt = cashBeforeReserve - base.contractualRepaymentsDuePaise;
      const forecastCashForDebt = cashBeforeReserve - liveReservePaise;
      const surplusAfterDebtAndReserve = forecastCashForDebt - base.contractualRepaymentsDuePaise;
      const repaymentGapPaise = Math.max(0, -surplusAfterDebtAndReserve);
      const headroomAboveReservePaise = Math.max(0, surplusAfterDebtAndReserve);

      return {
        ...base,
        reserveFloorPaise: liveReservePaise,
        cashBeforeReservePaise: cashBeforeReserve,
        endingLiquidityAfterDebtPaise: endingLiquidityAfterDebt,
        forecastCashForDebtPaise: forecastCashForDebt,
        repaymentGapPaise,
        headroomAboveReservePaise,
      };
    };

    const EXPECTED = computeLive('EXPECTED');
    const CONSERVATIVE = computeLive('CONSERVATIVE');
    const OPTIMISTIC = computeLive('OPTIMISTIC');

    const safeFloorCeilingRupees = Math.max(
      0,
      Math.floor(
        (EXPECTED.cashBeforeReservePaise - EXPECTED.contractualRepaymentsDuePaise) / 100
      )
    );
    const sliderMaxRupees = Math.max(
      25000,
      Math.ceil((Math.max(EXPECTED.cashBeforeReservePaise, 2500000) / 100) / 5000) * 5000
    );

    return {
      EXPECTED,
      CONSERVATIVE,
      OPTIMISTIC,
      liveReservePaise,
      safeFloorCeilingRupees,
      sliderMaxRupees,
    };
  }, [intelligence, reserveFloorRupees]);

  const focusedScenario = liveScenarios ? liveScenarios[activeScenario] : null;
  const isShortfall = Boolean(focusedScenario && focusedScenario.repaymentGapPaise > 0);

  // Build daily trajectory curves directly from engine trajectory[] (no synthetic interpolation)
  const svgChart = useMemo(() => {
    if (!liveScenarios) return null;

    const expTraj = liveScenarios.EXPECTED.trajectory;
    const optTraj = liveScenarios.OPTIMISTIC.trajectory;
    const conTraj = liveScenarios.CONSERVATIVE.trajectory;

    if (
      !Array.isArray(expTraj) ||
      expTraj.length === 0 ||
      !Array.isArray(optTraj) ||
      optTraj.length === 0 ||
      !Array.isArray(conTraj) ||
      conTraj.length === 0
    ) {
      return null;
    }

    const toRupeesPts = (traj: Array<{ date: string; balancePaise: number }>) =>
      traj.map((pt) => pt.balancePaise / 100).filter((v) => Number.isFinite(v));

    const expPts = toRupeesPts(expTraj);
    const optPts = toRupeesPts(optTraj);
    const conPts = toRupeesPts(conTraj);

    if (
      expPts.length !== expTraj.length ||
      optPts.length !== optTraj.length ||
      conPts.length !== conTraj.length
    ) {
      return null;
    }

    const rawFloor = liveScenarios.liveReservePaise / 100;
    const floorVal = Number.isFinite(rawFloor) ? rawFloor : 0;

    const W = 680;
    const H = 230;
    const padL = 56;
    const padR = 18;
    const padT = 18;
    const padB = 30;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const allVals = [...expPts, ...optPts, ...conPts, floorVal];
    const minV = Math.min(...allVals);
    const maxV = Math.max(...allVals);
    const span = Math.max(1000, maxV - minV);
    const yMin = minV - span * 0.1;
    const yMax = maxV + span * 0.12;

    const denom = Math.max(1, expPts.length - 1);
    const toX = (i: number) => padL + (i / denom) * innerW;
    const toY = (v: number) => padT + ((yMax - v) / (yMax - yMin)) * innerH;

    const toPath = (pts: number[]) => {
      if (pts.length === 1) {
        const y = toY(pts[0]).toFixed(1);
        return `M ${padL.toFixed(1)} ${y} L ${(padL + innerW).toFixed(1)} ${y}`;
      }
      return pts
        .map((v, i) => {
          const x = toX(i);
          const y = toY(v);
          if (i === 0) return `M ${x.toFixed(1)} ${y.toFixed(1)}`;
          const px = toX(i - 1);
          const py = toY(pts[i - 1]);
          const cx = ((px + x) / 2).toFixed(1);
          return `C ${cx} ${py.toFixed(1)}, ${cx} ${y.toFixed(1)}, ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');
    };

    const floorY = toY(floorVal);
    const baselineY = H - padB;
    const expPath = toPath(expPts);
    const lastIdx = expPts.length - 1;
    const endX = expPts.length === 1 ? padL + innerW : toX(lastIdx);
    const expArea = `${expPath} L ${endX.toFixed(1)} ${baselineY} L ${toX(0).toFixed(1)} ${baselineY} Z`;

    // Y-axis ticks (4 clean steps derived from data domain)
    const ticks = [0, 1, 2, 3].map((idx) => {
      const val = yMin + ((yMax - yMin) * idx) / 3;
      return { val: Math.round(val / 100) * 100, y: toY(val) };
    });

    // X-axis ticks derived from real dates (at most 7 evenly spaced ticks)
    const formatAxisDate = (iso: string) => {
      const parsed = new Date(`${iso}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime())) return iso;
      return parsed.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    };
    const tickCount = Math.min(7, expTraj.length);
    const xTickIndices =
      tickCount <= 1
        ? [0]
        : Array.from(
            new Set(
              Array.from({ length: tickCount }, (_, idx) =>
                Math.round((idx / (tickCount - 1)) * (expTraj.length - 1))
              )
            )
          );
    const xTicks = xTickIndices.map((idx) => ({
      idx,
      x: expTraj.length === 1 ? padL + innerW / 2 : toX(idx),
      label: formatAxisDate(expTraj[idx].date),
    }));

    return {
      W,
      H,
      padL,
      padR,
      padB,
      expPath,
      expArea,
      optPath: toPath(optPts),
      conPath: toPath(conPts),
      floorY,
      floorVal,
      ticks,
      xTicks,
      toX,
      toY,
      expEndPt: { x: endX, y: toY(expPts[lastIdx]), val: expPts[lastIdx] },
    };
  }, [liveScenarios]);

  const inflowLines = lines.filter((l) => l.lineType === 'EXPECTED_RECEIPT');
  const outflowLines = lines.filter((l) => l.lineType !== 'EXPECTED_RECEIPT');

  return (
    <div className="space-y-6 pb-6">
      {/* Top Command Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-on-surface tracking-tight leading-tight">
              Cash Plan &amp; Scenario Lab
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                isShortfall
                  ? 'bg-status-shortfall-bg text-status-shortfall-text ring-1 ring-error-crimson/25'
                  : 'bg-status-confirmed-bg text-status-confirmed-text'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isShortfall ? 'bg-error-crimson animate-pulse' : 'bg-primary-container'
                }`}
              />
              {isShortfall ? 'Stress Simulation Mode' : 'Stress Mode Live'}
            </span>
          </div>
          <p className="text-sm text-on-surface-variant">
            Simulate reserve floors, stress-test repayment headroom, and schedule expected inflows
            &amp; supplier outflows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Horizon Quick Switcher */}
          <div className="inline-flex items-center p-1 rounded-full bg-surface-container-lowest border border-outline-border shadow-xs">
            {([14, 30, 60] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleHorizonSelect(d)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  horizonDays === d
                    ? 'bg-primary-container text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleSavePlan}
            className="min-h-[44px] px-5 py-2.5 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-md transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Recalculating...' : 'Save & Recalculate Plan'}</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            banner.tone === 'ok'
              ? 'bg-status-confirmed-bg border-primary-fixed text-status-confirmed-text'
              : 'bg-status-shortfall-bg border-error-crimson/25 text-status-shortfall-text'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4-Card KPI Strip */}
      {!loading && focusedScenario && liveScenarios && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 shadow-[0_14px_30px_-14px_rgba(11,16,33,0.06)] space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-outline">
              Starting Liquid Cash
            </span>
            <p className="font-display text-2xl sm:text-3xl font-extrabold text-on-surface tabular-nums">
              {formatPaise(focusedScenario.openingLiquidCashPaise)}
            </p>
            <p className="text-xs text-on-surface-variant">Opening bank + physical cash pool</p>
          </div>

          <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 shadow-[0_14px_30px_-14px_rgba(11,16,33,0.06)] space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-outline">
              Projected Inflows vs Outflows
            </span>
            <p className="font-display text-2xl sm:text-3xl font-extrabold text-status-confirmed-text tabular-nums">
              +{formatPaise(focusedScenario.expectedReceiptsPaise)}
            </p>
            <p className="text-xs text-error-crimson font-medium tabular-nums">
              -
              {formatPaise(
                focusedScenario.essentialOutflowsPaise +
                  focusedScenario.committedOutflowsPaise +
                  focusedScenario.plannedHouseholdPaise
              )}{' '}
              planned outflows &amp; draws
            </p>
          </div>

          <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 shadow-[0_14px_30px_-14px_rgba(11,16,33,0.06)] space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-outline">
              Contractual Debt Due
            </span>
            <p className="font-display text-2xl sm:text-3xl font-extrabold text-on-surface tabular-nums">
              {formatPaise(focusedScenario.contractualRepaymentsDuePaise)}
            </p>
            <p className="text-xs text-on-surface-variant tabular-nums">
              Cash before reserve: {formatPaise(focusedScenario.cashBeforeReservePaise)}
            </p>
          </div>

          {/* Dynamic Reserve Buffer Status Card (Cobalt Safe vs Crimson Shortfall) */}
          <div
            className={`rounded-2xl p-5 border shadow-[0_14px_30px_-14px_rgba(11,16,33,0.08)] space-y-1.5 transition-colors ${
              isShortfall
                ? 'bg-status-shortfall-bg border-error-crimson/35'
                : 'bg-status-confirmed-bg border-primary-fixed'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[11px] font-bold uppercase tracking-wider ${
                  isShortfall ? 'text-status-shortfall-text' : 'text-status-confirmed-text'
                }`}
              >
                {isShortfall ? 'Reserve Buffer Breached' : 'Reserve Buffer Safe'}
              </span>
              {isShortfall ? (
                <AlertTriangle className="w-4 h-4 text-error-crimson shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-primary-container shrink-0" />
              )}
            </div>
            <p
              className={`font-display text-2xl sm:text-3xl font-extrabold tabular-nums ${
                isShortfall ? 'text-error-crimson' : 'text-primary'
              }`}
            >
              {isShortfall
                ? `-${formatPaise(focusedScenario.repaymentGapPaise)}`
                : `+${formatPaise(focusedScenario.headroomAboveReservePaise)}`}
            </p>
            <p
              className={`text-xs font-medium ${
                isShortfall ? 'text-status-shortfall-text' : 'text-status-confirmed-text'
              }`}
            >
              {isShortfall
                ? 'Projected shortfall vs selected reserve floor'
                : `Headroom above ₹${Number(reserveFloorRupees || 0).toLocaleString('en-IN')} floor`}
            </p>
          </div>
        </div>
      )}

      {/* 12-Col Workbench: Left 4 Cols Streams + Right 8 Cols Interactive Trajectory Chart & Slider */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* RIGHT 8 COLS (rendered first on mobile for chart visibility, right on desktop) */}
        <div className="lg:col-span-8 lg:order-2 space-y-5">
          {!loading && !svgChart && (
            <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-6 text-center text-sm text-on-surface-variant">
              No cash plan trajectory points available for this date window yet. Add dated plan lines or save a cash plan to render daily projections.
            </div>
          )}
          {/* Interactive Multi-Spline Trajectory Card + Live Reserve Floor Slider */}
          {!loading && svgChart && liveScenarios && focusedScenario && (
            <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 sm:p-6 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-on-surface flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-primary-container" />
                    <span>{horizonDays}-Day Liquidity Trajectory &amp; Reserve Threshold</span>
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Expected (Cobalt), Optimistic (Violet), Conservative (Slate) vs Reserve Floor
                  </p>
                </div>

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-primary">
                    <span className="w-2.5 h-2.5 rounded-full bg-primary-container" />
                    Expected
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-secondary">
                    <span className="w-2.5 h-2.5 rounded-full bg-secondary" />
                    Optimistic
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-outline">
                    <span className="w-2.5 h-2.5 rounded-full bg-outline" />
                    Conservative
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      isShortfall ? 'text-error-crimson' : 'text-status-reported-text'
                    }`}
                  >
                    <span
                      className={`w-3 h-0.5 border-t-2 border-dashed ${
                        isShortfall ? 'border-error-crimson' : 'border-tertiary-soft'
                      }`}
                    />
                    Floor
                  </span>
                </div>
              </div>

              {/* Multi-Spline SVG Trajectory Canvas */}
              <div className="w-full overflow-hidden rounded-xl bg-surface border border-outline-border/70 p-2">
                <svg
                  viewBox={`0 0 ${svgChart.W} ${svgChart.H}`}
                  className="w-full h-auto block"
                  role="img"
                  aria-label="Liquidity trajectory forecast across expected, optimistic, and conservative scenarios"
                >
                  <defs>
                    <linearGradient id="cobaltAreaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2563EB" stopOpacity="0.24" />
                      <stop offset="100%" stopColor="#2563EB" stopOpacity="0.02" />
                    </linearGradient>
                    <linearGradient id="crimsonBreachFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#BE123C" stopOpacity="0.16" />
                      <stop offset="100%" stopColor="#BE123C" stopOpacity="0.03" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal gridlines + Y labels */}
                  {svgChart.ticks.map((t, idx) => (
                    <g key={idx}>
                      <line
                        x1={svgChart.padL}
                        x2={svgChart.W - svgChart.padR}
                        y1={t.y}
                        y2={t.y}
                        stroke="#E4E7F2"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={svgChart.padL - 8}
                        y={t.y + 4}
                        textAnchor="end"
                        fontSize="10"
                        fill="#737686"
                      >
                        ₹{Math.round(t.val / 1000)}k
                      </text>
                    </g>
                  ))}

                  {/* Shaded danger zone below floor if breached */}
                  {isShortfall && (
                    <rect
                      x={svgChart.padL}
                      y={svgChart.floorY}
                      width={svgChart.W - svgChart.padL - svgChart.padR}
                      height={Math.max(0, svgChart.H - svgChart.padB - svgChart.floorY)}
                      fill="url(#crimsonBreachFill)"
                    />
                  )}

                  {/* Expected area fill */}
                  <path d={svgChart.expArea} fill="url(#cobaltAreaFill)" />

                  {/* Optimistic dashed Violet spline */}
                  <path
                    d={svgChart.optPath}
                    fill="none"
                    stroke="#712AE2"
                    strokeWidth="2"
                    strokeDasharray="5 5"
                  />

                  {/* Conservative dashed Slate spline */}
                  <path
                    d={svgChart.conPath}
                    fill="none"
                    stroke="#737686"
                    strokeWidth="2"
                    strokeDasharray="4 4"
                  />

                  {/* Expected solid Electric Cobalt spline */}
                  <path
                    d={svgChart.expPath}
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />

                  {/* Live Reserve Floor Horizontal Threshold */}
                  <line
                    x1={svgChart.padL}
                    x2={svgChart.W - svgChart.padR}
                    y1={svgChart.floorY}
                    y2={svgChart.floorY}
                    stroke={isShortfall ? '#BE123C' : '#FBBF24'}
                    strokeWidth="2.5"
                    strokeDasharray="6 4"
                  />

                  {/* Reserve Floor Pill Label */}
                  <g transform={`translate(${svgChart.padL + 8}, ${Math.max(14, svgChart.floorY - 18)})`}>
                    <rect
                      x="0"
                      y="0"
                      width="148"
                      height="20"
                      rx="10"
                      fill={isShortfall ? '#BE123C' : '#FBBF24'}
                    />
                    <text
                      x="74"
                      y="13.5"
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill={isShortfall ? '#FFFFFF' : '#0B1021'}
                    >
                      Floor: ₹{Number(reserveFloorRupees || 0).toLocaleString('en-IN')}
                    </text>
                  </g>

                  {/* End-point Marker */}
                  <circle
                    cx={svgChart.expEndPt.x}
                    cy={svgChart.expEndPt.y}
                    r="5"
                    fill="#2563EB"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />

                  {/* X-Axis Labels */}
                  {svgChart.xTicks.map((xt) => (
                    <text
                      key={`${xt.idx}-${xt.label}`}
                      x={xt.x}
                      y={svgChart.H - 8}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#737686"
                    >
                      {xt.label}
                    </text>
                  ))}
                </svg>
              </div>

              {/* Interactive Draggable Reserve Buffer Slider */}
              <div
                className={`p-4 sm:p-5 rounded-2xl border space-y-3.5 transition-colors ${
                  isShortfall
                    ? 'bg-status-shortfall-bg/70 border-error-crimson/30'
                    : 'bg-surface border-outline-border'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sliders
                      className={`w-4 h-4 ${
                        isShortfall ? 'text-error-crimson' : 'text-primary-container'
                      }`}
                    />
                    <span className="font-display text-sm font-bold text-on-surface">
                      Interactive Reserve Floor Simulator
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-display text-lg font-extrabold tabular-nums ${
                        isShortfall ? 'text-error-crimson' : 'text-primary'
                      }`}
                    >
                      ₹{Number(reserveFloorRupees || 0).toLocaleString('en-IN')}
                    </span>
                    {isShortfall && (
                      <button
                        type="button"
                        onClick={() =>
                          setReserveFloorRupees(String(liveScenarios.safeFloorCeilingRupees))
                        }
                        className="px-3 py-1 rounded-full bg-midnight-surface text-midnight-text-primary hover:bg-midnight-container text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                      >
                        <Wand2 className="w-3 h-3 text-tertiary-soft" />
                        <span>Auto-tune Safe Floor</span>
                      </button>
                    )}
                  </div>
                </div>

                <input
                  type="range"
                  min={0}
                  max={liveScenarios.sliderMaxRupees}
                  step={500}
                  value={Math.min(
                    liveScenarios.sliderMaxRupees,
                    Math.max(0, Number(reserveFloorRupees) || 0)
                  )}
                  onChange={(e) => setReserveFloorRupees(e.target.value)}
                  aria-label="Safety Reserve Floor slider in rupees"
                  className={`w-full h-2 rounded-full cursor-pointer ${
                    isShortfall ? 'accent-[#BE123C]' : 'accent-[#2563EB]'
                  }`}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      3000,
                      5000,
                      10000,
                      20000,
                      Math.max(25000, Math.ceil((liveScenarios.safeFloorCeilingRupees + 3000) / 1000) * 1000),
                    ]
                      .filter((v, i, arr) => arr.indexOf(v) === i)
                      .map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setReserveFloorRupees(String(preset))}
                          className={`px-2.5 py-1 rounded-full font-semibold tabular-nums transition-colors ${
                            Number(reserveFloorRupees) === preset
                              ? isShortfall
                                ? 'bg-error-crimson text-white'
                                : 'bg-primary-container text-on-primary'
                              : 'bg-surface-container-lowest border border-outline-border text-on-surface-variant hover:border-primary-container'
                          }`}
                        >
                          ₹{(preset / 1000).toFixed(0)}k
                        </button>
                      ))}
                  </div>
                  <span className="text-outline">
                    Max safe floor: ₹{liveScenarios.safeFloorCeilingRupees.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* 3 Forecast Scenario Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {(['EXPECTED', 'CONSERVATIVE', 'OPTIMISTIC'] as const).map((key) => {
                  const sc = liveScenarios[key];
                  const selected = activeScenario === key;
                  const scBreach = sc.repaymentGapPaise > 0;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setActiveScenario(key)}
                      className={`text-left p-4 rounded-2xl border transition-all space-y-2 ${
                        selected
                          ? 'bg-midnight-surface text-midnight-text-primary border-midnight-border shadow-lg'
                          : 'bg-surface hover:bg-surface-container-low border-outline-border text-on-surface'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-[11px] font-bold uppercase tracking-wider ${
                            selected
                              ? key === 'OPTIMISTIC'
                                ? 'text-secondary-fixed-dim'
                                : 'text-primary-fixed-dim'
                              : 'text-outline'
                          }`}
                        >
                          {key === 'EXPECTED'
                            ? 'Expected'
                            : key === 'CONSERVATIVE'
                              ? 'Conservative'
                              : 'Optimistic'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            scBreach
                              ? 'bg-status-shortfall-bg text-status-shortfall-text'
                              : 'bg-status-confirmed-bg text-status-confirmed-text'
                          }`}
                        >
                          {scBreach ? 'Gap' : 'Covered'}
                        </span>
                      </div>
                      <p
                        className={`font-display text-lg font-extrabold tabular-nums ${
                          selected ? 'text-midnight-text-primary' : 'text-on-surface'
                        }`}
                      >
                        {formatPaise(sc.forecastCashForDebtPaise)}
                      </p>
                      <p
                        className={`text-[11px] ${
                          selected ? 'text-midnight-text-variant' : 'text-on-surface-variant'
                        }`}
                      >
                        {sc.multiplierLabel} ·{' '}
                        {scBreach
                          ? `Shortfall ${formatPaise(sc.repaymentGapPaise)}`
                          : `Headroom +${formatPaise(sc.headroomAboveReservePaise)}`}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Compact Plan Window & Assumptions Strip */}
              <div className="pt-3 border-t border-outline-border grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 tabular-nums bg-surface border border-outline-border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">
                    End Date
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 tabular-nums bg-surface border border-outline-border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">
                    Reserve Floor (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={reserveFloorRupees}
                    onChange={(e) => setReserveFloorRupees(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 tabular-nums bg-surface border border-outline-border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">
                    Haircut (%)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={conservativeHaircutPct}
                    onChange={(e) => setConservativeHaircutPct(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 tabular-nums bg-surface border border-outline-border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">
                    Optimistic Lift (%)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={50}
                    value={optimisticLiftPct}
                    onChange={(e) => setOptimisticLiftPct(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 tabular-nums bg-surface border border-outline-border rounded-xl"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* LEFT 4 COLS: Expected Inflows, Committed Outflows & Munshi Forecasting Advice */}
        <div className="lg:col-span-4 lg:order-1 space-y-5">
          {/* Add Forecast Event Form */}
          <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-3.5">
            <h2 className="font-display text-sm font-bold text-on-surface">
              Add Forecast Cash Event
            </h2>
            <form onSubmit={handleAddLine} className="space-y-2.5 text-xs">
              <select
                value={newLineType}
                onChange={(e) => setNewLineType(e.target.value as CashPlanLineDto['lineType'])}
                className="w-full min-h-[40px] px-3 py-2 border border-outline-border rounded-xl bg-surface"
              >
                <option value="EXPECTED_RECEIPT">Expected Inflow (+)</option>
                <option value="ESSENTIAL_OUTFLOW">Essential Outflow (-)</option>
                <option value="COMMITTED_OUTFLOW">Committed Outflow (-)</option>
                <option value="PLANNED_HOUSEHOLD">Household Allocation (Private -)</option>
              </select>
              <input
                type="text"
                required
                value={newLineLabel}
                onChange={(e) => setNewLineLabel(e.target.value)}
                placeholder="Label (e.g., Festival bulk order)"
                className="w-full min-h-[40px] px-3 py-2 border border-outline-border rounded-xl bg-surface"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  required
                  value={newLineAmount}
                  onChange={(e) => setNewLineAmount(e.target.value)}
                  placeholder="Amount ₹"
                  className="w-full min-h-[40px] px-3 py-2 tabular-nums border border-outline-border rounded-xl bg-surface"
                />
                <input
                  type="date"
                  required
                  value={newLineDate}
                  onChange={(e) => setNewLineDate(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 py-2 tabular-nums border border-outline-border rounded-xl bg-surface"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[40px] py-2 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Forecast Event</span>
              </button>
            </form>
          </div>

          {/* Expected Inflows & Committed Outflows List */}
          <div className="bg-surface-container-lowest border border-outline-border/80 rounded-2xl p-5 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-display text-sm font-bold text-on-surface">
                Scheduled Plan Lines ({lines.length})
              </span>
              <span className="text-[11px] font-semibold text-outline">
                {inflowLines.length} in · {outflowLines.length} out
              </span>
            </div>

            <div className="divide-y divide-outline-border/70 max-h-80 overflow-y-auto pr-1">
              {lines.map((line, idx) => {
                const isReceipt = line.lineType === 'EXPECTED_RECEIPT';
                const isHousehold = line.lineType === 'PLANNED_HOUSEHOLD';
                return (
                  <div
                    key={`${line.label}-${idx}`}
                    className="py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          isHousehold
                            ? 'bg-status-draft-bg text-status-draft-text'
                            : isReceipt
                              ? 'bg-status-confirmed-bg text-status-confirmed-text'
                              : 'bg-status-shortfall-bg text-status-shortfall-text'
                        }`}
                      >
                        {isHousehold ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : isReceipt ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-on-surface truncate">{line.label}</p>
                        <p className="text-[10px] text-outline truncate">
                          {line.lineDate} ·{' '}
                          {isHousehold ? 'Private Household' : line.lineType.replace(/_/g, ' ')}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`font-bold tabular-nums ${
                          isReceipt ? 'text-status-confirmed-text' : 'text-error-crimson'
                        }`}
                      >
                        {isReceipt ? '+' : '-'}₹{line.estimateAmountRupees.toLocaleString('en-IN')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-outline hover:text-error-crimson"
                        aria-label="Remove plan line"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {lines.length === 0 && (
                <p className="py-4 text-xs text-outline">
                  No planned lines yet. Add expected receipts and outflows above, then save.
                </p>
              )}
            </div>
          </div>

          {/* Midnight Sapphire AI Forecasting Synthesis Card (Royal Violet Accent) */}
          <div className="bg-midnight-surface text-midnight-text-primary rounded-2xl p-5 shadow-xl relative overflow-hidden space-y-2.5">
            <div className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-secondary-container/30 blur-[70px] pointer-events-none" />
            <div className="relative z-10 flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-secondary/30 border border-secondary-container/50 flex items-center justify-center text-secondary-fixed-dim">
                <Sparkles className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold uppercase tracking-wider text-secondary-fixed-dim">
                Munshi Forecast Guidance
              </span>
            </div>
            <p className="relative z-10 text-xs text-midnight-text-variant leading-relaxed">
              {isShortfall
                ? `Your ₹${Number(reserveFloorRupees || 0).toLocaleString('en-IN')} safety floor exceeds projected surplus after debt obligations. Lower the reserve target to ₹${liveScenarios?.safeFloorCeilingRupees.toLocaleString('en-IN') ?? '0'} or shift non-essential supplier outlays.`
                : `Your liquidity curve stays comfortably above the ₹${Number(reserveFloorRupees || 0).toLocaleString('en-IN')} floor across the ${horizonDays}-day window while preserving household draw privacy.`}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

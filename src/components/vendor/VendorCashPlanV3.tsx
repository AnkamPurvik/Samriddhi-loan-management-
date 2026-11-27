import React, { useEffect, useState, useCallback } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { Plus, Trash2, Save, TrendingUp, X } from 'lucide-react';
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

export const VendorCashPlanV3: React.FC = () => {
  const { activeBusinessId, dataRevision, bumpDataRevision } = usePlatform();
  const [intelligence, setIntelligence] = useState<FinancialIntelligenceOutput | null>(null);
  const [title, setTitle] = useState('30-Day Cash Plan');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() =>
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );
  const [reserveFloorRupees, setReserveFloorRupees] = useState('3000');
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
  const [newLineConfidence, setNewLineConfidence] =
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
          title: title.trim() || '30-Day Cash Plan',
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

  const chartData = intelligence
    ? (['CONSERVATIVE', 'EXPECTED', 'OPTIMISTIC'] as const).map((key) => {
        const sc = intelligence.scenarios[key];
        return {
          name:
            key === 'CONSERVATIVE'
              ? 'Conservative'
              : key === 'EXPECTED'
                ? 'Expected'
                : 'Optimistic',
          'Cash for Debt': Math.round(sc.forecastCashForDebtPaise / 100),
          'Repayments Due': Math.round(sc.contractualRepaymentsDuePaise / 100),
          'Repayment Gap': Math.round(sc.repaymentGapPaise / 100),
        };
      })
    : [];

  const focusedScenario = intelligence?.scenarios[activeScenario];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5A655E]">
            V3 Cash Plan · 3-Scenario Repayment Readiness Engine
          </p>
          <h1 className="text-2xl font-semibold text-[#17211C] font-editorial tracking-tight mt-0.5">
            Forecast Scenarios &amp; Cash Buffer Planning
          </h1>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSavePlan}
          className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60 self-start sm:self-auto"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Recalculating...' : 'Save & Recalculate Plan'}</span>
        </button>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            banner.tone === 'ok'
              ? 'bg-[#F0F7F4] border-[#C8E0D6] text-[#0F4C3A]'
              : 'bg-[#FDF2EF] border-[#F0C8BE] text-[#A63A1F]'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3-Scenario Comparison Cards + Recharts Visualization */}
      {!loading && intelligence && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E3DC]">
              <div>
                <h2 className="text-base font-semibold text-[#17211C] flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#0F4C3A]" />
                  <span>Scenario Comparison: Cash Available vs Contractual Repayments</span>
                </h2>
                <p className="text-xs text-[#5A655E]">
                  Formula: Opening Cash + Expected Receipts &minus; Essential Outflows &minus;
                  Committed Outflows &minus; Household Plan &minus; Reserve Buffer
                </p>
              </div>
            </div>

            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E3DC" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#4A5550' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#5A655E' }}
                    tickFormatter={(v) => `₹${v}`}
                  />
                  <Tooltip
                    formatter={(value) => [
                      `₹${Number(value ?? 0).toLocaleString('en-IN')}`,
                      '',
                    ]}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E5E3DC',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine y={0} stroke="#4A5550" />
                  <Bar dataKey="Cash for Debt" fill="#0F4C3A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Repayments Due" fill="#D9822B" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Repayment Gap" fill="#C0392B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-[#E5E3DC] rounded-xl p-5 flex flex-col justify-between space-y-4">
            <div>
              <div className="flex gap-1 border-b border-[#E5E3DC] pb-2">
                {(['EXPECTED', 'CONSERVATIVE', 'OPTIMISTIC'] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setActiveScenario(sc)}
                    className={`flex-1 min-h-[38px] text-xs font-semibold rounded-md transition-colors ${
                      activeScenario === sc
                        ? 'bg-[#0F4C3A] text-white'
                        : 'text-[#5A655E] hover:bg-[#F4F3EE]'
                    }`}
                  >
                    {sc === 'EXPECTED'
                      ? 'Expected'
                      : sc === 'CONSERVATIVE'
                        ? 'Conservative'
                        : 'Optimistic'}
                  </button>
                ))}
              </div>

              {focusedScenario && (
                <div className="divide-y divide-[#E5E3DC] text-xs mt-3">
                  <div className="py-2 flex justify-between">
                    <span className="text-[#5A655E]">Assumption</span>
                    <span className="font-medium text-[#17211C]">
                      {focusedScenario.multiplierLabel}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className="text-[#5A655E]">Opening Liquid Cash</span>
                    <span className="font-mono-num tabular-nums">
                      {formatPaise(focusedScenario.openingLiquidCashPaise)}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className="text-[#5A655E]">Projected Receipts</span>
                    <span className="font-mono-num tabular-nums text-[#0F4C3A]">
                      +{formatPaise(focusedScenario.expectedReceiptsPaise)}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className="text-[#5A655E]">Essential + Committed Outflows</span>
                    <span className="font-mono-num tabular-nums text-[#A63A1F]">
                      -
                      {formatPaise(
                        focusedScenario.essentialOutflowsPaise +
                          focusedScenario.committedOutflowsPaise
                      )}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className="text-[#5A655E]">Planned Household &amp; Reserve Floor</span>
                    <span className="font-mono-num tabular-nums text-[#9A5B13]">
                      -
                      {formatPaise(
                        focusedScenario.plannedHouseholdPaise + focusedScenario.reserveFloorPaise
                      )}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between font-semibold">
                    <span className="text-[#17211C]">Forecast Cash for Debt</span>
                    <span className="font-mono-num tabular-nums text-[#17211C]">
                      {formatPaise(focusedScenario.forecastCashForDebtPaise)}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between font-semibold">
                    <span className="text-[#17211C]">Contractual Repayments Due</span>
                    <span className="font-mono-num tabular-nums text-[#D9822B]">
                      {formatPaise(focusedScenario.contractualRepaymentsDuePaise)}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between font-semibold">
                    <span className="text-[#17211C]">
                      {focusedScenario.repaymentGapPaise > 0
                        ? 'Projected Repayment Gap'
                        : 'Headroom Above Reserve'}
                    </span>
                    <span
                      className={`font-mono-num tabular-nums ${
                        focusedScenario.repaymentGapPaise > 0
                          ? 'text-[#A63A1F]'
                          : 'text-[#0F4C3A]'
                      }`}
                    >
                      {focusedScenario.repaymentGapPaise > 0
                        ? formatPaise(focusedScenario.repaymentGapPaise)
                        : formatPaise(focusedScenario.headroomAboveReservePaise)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Plan Window, Reserve Floor & Assumptions */}
      <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-4">
        <h2 className="text-base font-semibold text-[#17211C]">
          Plan Window, Safety Reserve Floor &amp; Stress Assumptions
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="block font-medium text-[#4A5550] mb-1">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full min-h-[42px] px-2.5 py-2 font-mono-num border border-[#E5E3DC] rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-[#4A5550] mb-1">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full min-h-[42px] px-2.5 py-2 font-mono-num border border-[#E5E3DC] rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-[#4A5550] mb-1">Reserve Floor (₹)</label>
            <input
              type="number"
              min={0}
              value={reserveFloorRupees}
              onChange={(e) => setReserveFloorRupees(e.target.value)}
              className="w-full min-h-[42px] px-2.5 py-2 font-mono-num border border-[#E5E3DC] rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-[#4A5550] mb-1">
              Conservative Haircut (%)
            </label>
            <input
              type="number"
              min={5}
              max={60}
              value={conservativeHaircutPct}
              onChange={(e) => setConservativeHaircutPct(e.target.value)}
              className="w-full min-h-[42px] px-2.5 py-2 font-mono-num border border-[#E5E3DC] rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-[#4A5550] mb-1">Optimistic Lift (%)</label>
            <input
              type="number"
              min={5}
              max={50}
              value={optimisticLiftPct}
              onChange={(e) => setOptimisticLiftPct(e.target.value)}
              className="w-full min-h-[42px] px-2.5 py-2 font-mono-num border border-[#E5E3DC] rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Plan Lines Builder */}
      <div className="bg-white border border-[#E5E3DC] rounded-xl p-5 space-y-4">
        <h2 className="text-base font-semibold text-[#17211C]">
          Dated Expected Receipts &amp; Planned Outflows ({lines.length})
        </h2>

        <form
          onSubmit={handleAddLine}
          className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 p-3.5 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg text-xs"
        >
          <select
            value={newLineType}
            onChange={(e) => setNewLineType(e.target.value as CashPlanLineDto['lineType'])}
            className="min-h-[42px] px-2.5 py-2 border border-[#E5E3DC] rounded-lg bg-white"
          >
            <option value="EXPECTED_RECEIPT">Expected Receipt (+)</option>
            <option value="ESSENTIAL_OUTFLOW">Essential Outflow (-)</option>
            <option value="COMMITTED_OUTFLOW">Committed Outflow (-)</option>
            <option value="PLANNED_HOUSEHOLD">Planned Household (-)</option>
          </select>
          <input
            type="text"
            required
            value={newLineLabel}
            onChange={(e) => setNewLineLabel(e.target.value)}
            placeholder="Item label (e.g., Weekly orders)"
            className="sm:col-span-2 min-h-[42px] px-2.5 py-2 border border-[#E5E3DC] rounded-lg bg-white"
          />
          <input
            type="number"
            min={1}
            required
            value={newLineAmount}
            onChange={(e) => setNewLineAmount(e.target.value)}
            placeholder="Amount ₹"
            className="min-h-[42px] px-2.5 py-2 font-mono-num border border-[#E5E3DC] rounded-lg bg-white"
          />
          <input
            type="date"
            required
            value={newLineDate}
            onChange={(e) => setNewLineDate(e.target.value)}
            className="min-h-[42px] px-2 py-2 font-mono-num border border-[#E5E3DC] rounded-lg bg-white"
          />
          <button
            type="submit"
            className="min-h-[42px] px-3 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg inline-flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Line</span>
          </button>
        </form>

        <div className="divide-y divide-[#E5E3DC]">
          {lines.map((line, idx) => (
            <div
              key={`${line.label}-${idx}`}
              className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div>
                <p className="font-semibold text-[#17211C]">{line.label}</p>
                <p className="text-[#5A655E] mt-0.5">
                  {line.lineDate} · {line.lineType.replace(/_/g, ' ')} ·{' '}
                  {line.confidenceLabel.replace(/_/g, ' ')}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={`font-mono-num tabular-nums font-semibold ${
                    line.lineType === 'EXPECTED_RECEIPT' ? 'text-[#0F4C3A]' : 'text-[#A63A1F]'
                  }`}
                >
                  {line.lineType === 'EXPECTED_RECEIPT' ? '+' : '-'}₹
                  {line.estimateAmountRupees.toLocaleString('en-IN')}
                </span>
                <button
                  type="button"
                  onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-1.5 text-[#5A655E] hover:text-[#A63A1F]"
                  aria-label="Remove plan line"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
          {lines.length === 0 && (
            <p className="py-4 text-xs text-[#5A655E]">
              No planned cash lines yet. Add expected receipts and essential outflows above, then
              save to compare scenarios.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  Download,
  BarChart3,
  PieChart,
  ArrowUpDown,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { formatPaise } from '../../lib/apiClient';
import { buildPortfolioLoanBookCsv } from '../../utils/lenderAnalytics';
import {
  type PortfolioReportPayload,
  readinessBadgeClasses,
} from './lenderTypes';

interface LenderReportsTabProps {
  portfolio: PortfolioReportPayload;
  searchQuery: string;
  onInspectBorrower: (businessId: string) => void;
  onExportNotice: (msg: string) => void;
}

type SortKey = 'outstanding' | 'parDays' | 'repaidPct' | 'loanCode';

export const LenderReportsTab: React.FC<LenderReportsTabProps> = ({
  portfolio,
  searchQuery,
  onInspectBorrower,
  onExportNotice,
}) => {
  const [sortBy, setSortBy] = useState<SortKey>('parDays');

  const sortedLoans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? portfolio.loans.filter(
          (l) =>
            l.loanCode.toLowerCase().includes(q) ||
            l.businessName.toLowerCase().includes(q) ||
            l.vendorName.toLowerCase().includes(q) ||
            l.businessType.toLowerCase().includes(q)
        )
      : portfolio.loans;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'outstanding') return b.outstandingPrincipalPaise - a.outstandingPrincipalPaise;
      if (sortBy === 'repaidPct') return b.repaidPct - a.repaidPct;
      if (sortBy === 'loanCode') return a.loanCode.localeCompare(b.loanCode);
      return b.parDays - a.parDays || b.outstandingPrincipalPaise - a.outstandingPrincipalPaise;
    });
  }, [portfolio.loans, searchQuery, sortBy]);

  const handleExportCsv = () => {
    const csv = buildPortfolioLoanBookCsv(sortedLoans);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `samriddhi-portfolio-loan-book-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onExportNotice(`Exported ${sortedLoans.length} loans to RFC-4180 CSV.`);
  };

  const { totals, parBuckets, sectorExposure } = portfolio;

  const bucketBarColor = (key: string) => {
    switch (key) {
      case 'CURRENT':
        return 'bg-primary-container';
      case 'WATCH':
        return 'bg-tertiary-soft';
      case 'PAR_1_30':
        return 'bg-error-crimson';
      default:
        return 'bg-midnight-surface';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + 1-Click CSV Export */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-primary-container">
            Institutional Portfolio Risk &amp; Exposure
          </p>
          <h1 className="font-display text-2xl font-extrabold text-on-surface tracking-tight mt-0.5">
            PAR Aging, Sector Mix &amp; Active Loan Book
          </h1>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="min-h-[40px] px-4 py-2 rounded-full bg-midnight-surface hover:bg-midnight-container text-midnight-text-primary text-xs font-semibold inline-flex items-center gap-2 self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-tertiary-soft" />
          <span>Export Portfolio CSV</span>
        </button>
      </div>

      {/* 4-Card Executive Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-midnight-surface text-midnight-text-primary rounded-2xl p-5 space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-midnight-text-variant">
            Total Sanctioned Book
          </p>
          <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums">
            {formatPaise(totals.totalSanctionedPaise)}
          </p>
          <p className="text-xs text-primary-fixed-dim tabular-nums">
            {totals.loansCount} loans · Weighted APR {totals.weightedAvgAprPct}%
          </p>
        </div>

        <div className="bg-surface-container-lowest border border-outline-border rounded-2xl p-5 space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-outline">
            Principal Outstanding
          </p>
          <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-on-surface">
            {formatPaise(totals.totalOutstandingPaise)}
          </p>
          <p className="text-xs text-on-surface-variant tabular-nums">
            Collected {formatPaise(totals.totalCollectedPaise)}
          </p>
        </div>

        <div className="bg-surface-container-lowest border border-outline-border rounded-2xl p-5 space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-outline">
            Collection Efficiency
          </p>
          <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-primary">
            {totals.collectionEfficiencyPct}%
          </p>
          <p className="text-xs text-on-surface-variant tabular-nums">
            {totals.repaymentCompletionPct}% of all scheduled EMIs settled
          </p>
        </div>

        <div className="bg-surface-container-lowest border border-outline-border rounded-2xl p-5 space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-outline">
            PAR 1+ Exposure
          </p>
          <p
            className={`font-display text-2xl sm:text-3xl font-extrabold tabular-nums ${
              totals.parRatePct > 10 ? 'text-error-crimson' : 'text-on-surface'
            }`}
          >
            {totals.parRatePct}%
          </p>
          <p className="text-xs text-on-surface-variant tabular-nums">
            {formatPaise(totals.parAtRiskPaise)} at risk · {totals.exceptionsOpenCount} open
            exceptions
          </p>
        </div>
      </div>

      {/* PAR Aging & Sector Exposure Side-by-Side Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 6 Cols: PAR Aging Buckets */}
        <section className="lg:col-span-6 bg-surface-container-lowest border border-outline-border rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-on-surface flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-primary-container" />
                <span>Portfolio at Risk (PAR) Aging</span>
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Outstanding principal grouped by delinquency and early watch signals
              </p>
            </div>
          </div>

          <div className="space-y-3.5">
            {parBuckets.map((bucket) => (
              <div key={bucket.key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-on-surface">
                    {bucket.label}{' '}
                    <span className="text-outline font-normal">
                      ({bucket.loanCount} {bucket.loanCount === 1 ? 'loan' : 'loans'})
                    </span>
                  </span>
                  <span className="font-bold text-on-surface">
                    {formatPaise(bucket.outstandingPaise)} · {bucket.sharePct}%
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-surface-container-low overflow-hidden">
                  <div
                    style={{ width: `${Math.max(bucket.loanCount > 0 ? 4 : 0, bucket.sharePct)}%` }}
                    className={`h-full rounded-full transition-all ${bucketBarColor(bucket.key)}`}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Right 6 Cols: Sector Exposure Breakdown */}
        <section className="lg:col-span-6 bg-surface-container-lowest border border-outline-border rounded-2xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-bold text-on-surface flex items-center gap-2">
              <PieChart className="w-4 h-4 text-secondary" />
              <span>Sector Concentration &amp; Risk Mix</span>
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Micro-enterprise portfolio diversification across trade clusters
            </p>
          </div>

          <div className="space-y-3">
            {sectorExposure.map((sec) => (
              <div key={sec.sector} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-on-surface truncate">{sec.sector}</span>
                    {sec.atRiskCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-status-shortfall-bg text-status-shortfall-text text-[10px] font-bold shrink-0">
                        {sec.atRiskCount} watch/PAR
                      </span>
                    )}
                  </div>
                  <span className="font-bold text-on-surface shrink-0">
                    {formatPaise(sec.outstandingPaise)} ({sec.sharePct}%)
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-surface-container-low overflow-hidden">
                  <div
                    style={{ width: `${Math.max(6, sec.sharePct)}%` }}
                    className={`h-full rounded-full ${
                      sec.atRiskCount > 0 ? 'bg-secondary' : 'bg-primary-container'
                    }`}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Active Loan Book Ledger Table */}
      <section className="bg-surface-container-lowest border border-outline-border rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-outline-border flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-on-surface">
              Active Loan Book Ledger ({sortedLoans.length})
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Real-time amortization progress, PAR days, and consented readiness signals
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <ArrowUpDown className="w-3.5 h-3.5 text-outline" />
            <label className="inline-flex items-center gap-1.5">
              <span className="text-outline font-semibold">Sort by:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="h-8 px-2.5 rounded-lg bg-surface border border-outline-border text-xs font-semibold text-on-surface"
              >
                <option value="parDays">Highest PAR Risk</option>
                <option value="outstanding">Largest Outstanding</option>
                <option value="repaidPct">Highest Repaid %</option>
                <option value="loanCode">Loan Code (A–Z)</option>
              </select>
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-outline-border bg-surface text-[11px] font-bold uppercase tracking-wider text-outline">
                <th className="py-3 px-4">Loan &amp; Borrower</th>
                <th className="py-3 px-4">Sector</th>
                <th className="py-3 px-4 text-right">Sanctioned</th>
                <th className="py-3 px-4 text-right">Outstanding</th>
                <th className="py-3 px-4">Amortization</th>
                <th className="py-3 px-4">Readiness &amp; PAR</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-border">
              {sortedLoans.map((loan) => (
                <tr key={loan.id} className="hover:bg-surface/70 transition-colors">
                  <td className="py-3.5 px-4">
                    <p className="font-display font-bold text-on-surface">{loan.businessName}</p>
                    <p className="text-[11px] text-outline tabular-nums">
                      {loan.loanCode} · {loan.vendorName} · {loan.annualInterestRatePct}% APR
                    </p>
                  </td>
                  <td className="py-3.5 px-4 text-on-surface-variant">
                    <p className="font-medium text-on-surface">{loan.businessType}</p>
                    <p className="text-[11px] text-outline">{loan.location}</p>
                  </td>
                  <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-on-surface">
                    {formatPaise(loan.sanctionedPrincipalPaise)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-extrabold tabular-nums text-on-surface">
                    {formatPaise(loan.outstandingPrincipalPaise)}
                  </td>
                  <td className="py-3.5 px-4 min-w-[140px]">
                    <div className="flex items-center justify-between text-[11px] tabular-nums mb-1">
                      <span className="font-bold text-primary">{loan.repaidPct}% repaid</span>
                      <span className="text-outline">
                        {loan.nextDueDate ? `Due ${loan.nextDueDate}` : 'Settled'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-surface-container-low overflow-hidden">
                      <div
                        style={{ width: `${loan.repaidPct}%` }}
                        className="h-full rounded-full bg-primary-container"
                      />
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex flex-col items-start gap-1">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${readinessBadgeClasses(
                          loan.readinessLevel
                        )}`}
                      >
                        {loan.readinessLabel}
                      </span>
                      {loan.parDays > 0 && (
                        <span className="text-[10px] font-bold text-error-crimson inline-flex items-center gap-1 tabular-nums">
                          <AlertTriangle className="w-3 h-3" />
                          PAR {loan.parDays}d overdue
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onInspectBorrower(loan.businessId)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary-container hover:underline"
                    >
                      <span>Dossier</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

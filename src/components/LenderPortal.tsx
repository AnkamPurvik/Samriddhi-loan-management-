import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  EyeOff,
  Lock,
  Search,
  UserCog,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useSamriddhi } from '../context/SamriddhiContext';
import {
  DenialReasonCode,
  LoanFacility,
  LoanStatus,
  RepaymentStatus,
  RiskAlertLevel,
  UserProfile,
  UserRole,
} from '../types/domain';
import {
  calculateFiveCsScorecard,
  calculateLoanDisclosure,
  formatINR,
} from '../utils/calculations';
import { HELP_TOOLTIPS, HelpTooltip } from './HelpTooltip';
import { ProfileSettingsView } from './ProfileSettingsView';

export const LenderPortal: React.FC = () => {
  const {
    users,
    currentUser,
    route,
    navigate,
    loans,
    consents,
    getTransactionsByUserId,
    getVendorFinancialsById,
    reconcileInstallmentPayment,
    updateLoanApplicationStatus,
    recordLenderProfileView,
  } = useSamriddhi();

  const [borrowerSearch, setBorrowerSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [inspectedVendor, setInspectedVendor] = useState<UserProfile | null>(null);
  const [selectedApplication, setSelectedApplication] = useState<LoanFacility | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [denialReasonCode, setDenialReasonCode] =
    useState<DenialReasonCode>('INSUFFICIENT_DSCR');

  const vendors = useMemo(
    () => users.filter((u) => u.role === UserRole.VENDOR),
    [users]
  );

  // Pending AWAITING_CONFIRMATION installments across all disbursed loans for Two-Step Reconciliation
  const awaitingReconciliationItems = useMemo(() => {
    const items: Array<{
      loan: LoanFacility;
      installmentId: string;
      installmentNumber: number;
      dueDate: string;
      totalAmount: number;
      principalAmount: number;
      interestAmount: number;
      paymentMode?: string;
    }> = [];

    for (const loan of loans) {
      if (loan.status === LoanStatus.DISBURSED) {
        for (const inst of loan.schedule) {
          if (inst.status === RepaymentStatus.AWAITING_CONFIRMATION) {
            items.push({
              loan,
              installmentId: inst.id,
              installmentNumber: inst.installmentNumber,
              dueDate: inst.dueDate,
              totalAmount: inst.totalAmount,
              principalAmount: inst.principalAmount,
              interestAmount: inst.interestAmount,
              paymentMode: inst.paymentMode,
            });
          }
        }
      }
    }
    return items;
  }, [loans]);

  // Portfolio metrics derived strictly from database records (already scoped by isDemoMode in SamriddhiContext)
  const portfolioMetrics = useMemo(() => {
    const activeLoans = loans.filter((l) => l.status === LoanStatus.DISBURSED);
    const totalDisbursedBook = activeLoans.reduce((acc, l) => acc + l.remainingPrincipal, 0);
    const activeBorrowerIds = new Set(activeLoans.map((l) => l.vendorId));

    let totalScheduled = 0;
    let totalPaid = 0;
    for (const loan of activeLoans) {
      for (const inst of loan.schedule) {
        if (
          inst.status === RepaymentStatus.PAID ||
          inst.status === RepaymentStatus.OVERDUE ||
          inst.status === RepaymentStatus.AWAITING_CONFIRMATION
        ) {
          totalScheduled += inst.totalAmount;
          totalPaid += inst.paidAmount;
        }
      }
    }
    const collectionEfficiencyPct =
      totalScheduled > 0 ? Math.round((totalPaid / totalScheduled) * 1000) / 10 : 100;

    let accountsRequiringReview = 0;
    for (const v of vendors) {
      const fin = getVendorFinancialsById(v.id);
      if (
        fin.riskAlertLevel !== RiskAlertLevel.HEALTHY &&
        fin.riskAlertLevel !== RiskAlertLevel.INSUFFICIENT_DATA
      ) {
        accountsRequiringReview += 1;
      }
    }

    const pendingAppsCount = loans.filter(
      (l) =>
        l.status === LoanStatus.SUBMITTED ||
        l.status === LoanStatus.UNDER_REVIEW ||
        l.status === LoanStatus.APPROVED ||
        l.status === LoanStatus.SANCTIONED
    ).length;

    return {
      totalDisbursedBook,
      activeBorrowersCount: activeBorrowerIds.size,
      collectionEfficiencyPct,
      accountsRequiringReview:
        accountsRequiringReview + pendingAppsCount + awaitingReconciliationItems.length,
    };
  }, [loans, vendors, getVendorFinancialsById, awaitingReconciliationItems.length]);

  // Collections chart derived from repayment_schedules in the database
  const collectionsChartData = useMemo(() => {
    const byMonth: Record<string, { projected: number; recovered: number }> = {};
    for (const loan of loans) {
      if (loan.status !== LoanStatus.DISBURSED && loan.status !== LoanStatus.CLOSED) continue;
      for (const inst of loan.schedule) {
        const monthKey = inst.dueDate.slice(0, 7); // YYYY-MM
        if (!byMonth[monthKey]) {
          byMonth[monthKey] = { projected: 0, recovered: 0 };
        }
        byMonth[monthKey].projected += inst.totalAmount;
        byMonth[monthKey].recovered += inst.paidAmount;
      }
    }
    return Object.entries(byMonth)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, vals]) => ({
        month,
        projected: vals.projected,
        recovered: vals.recovered,
      }));
  }, [loans]);

  const borrowerRows = useMemo(() => {
    return vendors
      .map((vendor) => {
        const fin = getVendorFinancialsById(vendor.id);
        const vLoans = loans.filter(
          (l) => l.vendorId === vendor.id && l.status === LoanStatus.DISBURSED
        );
        const outstandingBalance = vLoans.reduce((acc, l) => acc + l.remainingPrincipal, 0);
        return {
          vendor,
          fin,
          outstandingBalance,
          activeLoansCount: vLoans.length,
        };
      })
      .filter((row) => {
        if (categoryFilter !== 'ALL' && row.vendor.businessCategory !== categoryFilter) {
          return false;
        }
        if (borrowerSearch.trim()) {
          const q = borrowerSearch.toLowerCase();
          return (
            row.vendor.name.toLowerCase().includes(q) ||
            row.vendor.businessName.toLowerCase().includes(q) ||
            row.vendor.location.toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [vendors, loans, categoryFilter, borrowerSearch, getVendorFinancialsById]);

  const pipelineApplications = useMemo(
    () =>
      loans.filter(
        (l) =>
          l.status === LoanStatus.SUBMITTED ||
          l.status === LoanStatus.UNDER_REVIEW ||
          l.status === LoanStatus.APPROVED ||
          l.status === LoanStatus.SANCTIONED ||
          l.status === LoanStatus.REJECTED ||
          l.status === LoanStatus.DISBURSED ||
          l.status === LoanStatus.CLOSED
      ),
    [loans]
  );

  if (!currentUser) return null;

  const handleOpenBorrowerDossier = (vendor: UserProfile) => {
    recordLenderProfileView(vendor.id);
    setInspectedVendor(vendor);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Dynamic Institution Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 mb-8 border-b border-[#E5E3DC]">
        <div>
          <p className="text-xs font-semibold text-[#D9822B]">
            Institutional Credit &amp; Risk Operations · {currentUser.badgeCode}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#17211C] mt-0.5">
            {currentUser.institutionName || currentUser.businessName}
          </h1>
          <p className="text-xs text-[#5A655E] mt-0.5">
            Officer: {currentUser.name} ({currentUser.designation || 'Credit & Risk Officer'}) ·{' '}
            {currentUser.location} · DPDP Consent Gate &amp; 5 C&apos;s Underwriting Enforced
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/lender/borrowers')}
            className="px-4 py-2 text-xs font-semibold text-[#0F4C3A] bg-white border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-lg transition-colors"
          >
            Borrower Risk Pipeline ({vendors.length})
          </button>
          <button
            type="button"
            onClick={() => navigate('/lender/applications')}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors"
          >
            Review Loan Applications (
            {
              loans.filter(
                (l) =>
                  l.status === LoanStatus.SUBMITTED ||
                  l.status === LoanStatus.UNDER_REVIEW ||
                  l.status === LoanStatus.APPROVED ||
                  l.status === LoanStatus.SANCTIONED
              ).length
            }{' '}
            Pending)
          </button>
          <button
            type="button"
            onClick={() => navigate('/lender/profile')}
            className="px-3.5 py-2 text-xs font-semibold text-[#4A5550] bg-[#FBFBF9] border border-[#E5E3DC] hover:border-[#0F4C3A] hover:text-[#0F4C3A] rounded-lg transition-colors inline-flex items-center gap-1.5"
          >
            <UserCog className="w-4 h-4" />
            <span>Officer Settings</span>
          </button>
        </div>
      </div>

      {/* LENDER VIEW 4: PROFILE & INSTITUTION SETTINGS */}
      {route === '/lender/profile' && <ProfileSettingsView />}

      {route !== '/lender/profile' && (
        <>
          {/* Top 4 Institutional Portfolio Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
              <p className="text-xs text-[#5A655E] inline-flex items-center">
                <span>Total Active Outstanding Book</span>
                <HelpTooltip
                  label="Principal Amount vs. Outstanding Balance"
                  content={HELP_TOOLTIPS.principalVsBalance}
                />
              </p>
              <p className="text-2xl font-bold text-[#0F4C3A] font-mono-num mt-1">
                {formatINR(portfolioMetrics.totalDisbursedBook)}
              </p>
              <p className="text-[11px] text-[#5A655E] mt-1">Strictly DISBURSED loans only</p>
            </div>
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
              <p className="text-xs text-[#5A655E]">Active Borrowers</p>
              <p className="text-2xl font-bold text-[#17211C] font-mono-num mt-1">
                {portfolioMetrics.activeBorrowersCount} MSMEs
              </p>
              <p className="text-[11px] text-[#5A655E] mt-1">Linked vendor accounts</p>
            </div>
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
              <p className="text-xs text-[#5A655E] inline-flex items-center">
                <span>Collection Efficiency</span>
                <HelpTooltip
                  label="Portfolio Collection Efficiency"
                  content={HELP_TOOLTIPS.collectionEfficiency}
                />
              </p>
              <p className="text-2xl font-bold text-[#2E7D32] font-mono-num mt-1">
                {portfolioMetrics.collectionEfficiencyPct}%
              </p>
              <p className="text-[11px] text-[#5A655E] mt-1">Confirmed PAID vs Scheduled</p>
            </div>
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
              <p className="text-xs text-[#5A655E] inline-flex items-center">
                <span>Action Items &amp; Reconciliations</span>
                <HelpTooltip
                  label="Early Shortfall Watch"
                  content={HELP_TOOLTIPS.earlyShortfallWatch}
                />
              </p>
              <p className="text-2xl font-bold text-[#E65100] font-mono-num mt-1">
                {portfolioMetrics.accountsRequiringReview}
              </p>
              <p className="text-[11px] text-[#5A655E] mt-1">
                {awaitingReconciliationItems.length} payments awaiting reconciliation
              </p>
            </div>
          </div>

          {/* Pending Payment Reconciliation Banner (AWAITING_CONFIRMATION -> PAID) */}
          {awaitingReconciliationItems.length > 0 && (
            <div className="mb-8 bg-[#FFF8F1] border border-[#F5D0A9] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#D9822B]" />
                  <h2 className="text-sm font-semibold text-[#7C3A00] inline-flex items-center">
                    <span>
                      Two-Step Payment Reconciliation Queue ({awaitingReconciliationItems.length}{' '}
                      Pending)
                    </span>
                    <HelpTooltip
                      label="Payment Reconciliation"
                      content={HELP_TOOLTIPS.reconciliationStatus}
                    />
                  </h2>
                </div>
                <span className="text-xs text-[#7C3A00]">
                  Confirming marks installment PAID and reduces Outstanding Principal
                </span>
              </div>

              <div className="divide-y divide-[#F5D0A9] bg-white rounded-lg border border-[#F5D0A9]">
                {awaitingReconciliationItems.map((item) => (
                  <div
                    key={item.installmentId}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#17211C]">
                        {item.loan.vendorName} ({item.loan.businessName}) — Loan {item.loan.id} ·
                        Installment #{item.installmentNumber}
                      </p>
                      <p className="text-[#5A655E] mt-0.5 font-mono-num">
                        Submitted Amount: <strong>{formatINR(item.totalAmount)}</strong> (Principal:{' '}
                        {formatINR(item.principalAmount)} + Interest:{' '}
                        {formatINR(item.interestAmount)}) via {item.paymentMode || 'UPI'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        reconcileInstallmentPayment(item.loan.id, item.installmentId)
                      }
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Confirm &amp; Reconcile (Mark PAID)
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* LENDER VIEW 1: PORTFOLIO SUMMARY */}
          {route === '/lender/portfolio' && (
            <div className="space-y-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <div className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-xl p-6">
                  <div className="pb-4 mb-6 border-b border-[#E5E3DC]">
                    <h2 className="text-base font-semibold text-[#17211C] font-sans inline-flex items-center">
                      <span>Portfolio Collections: Scheduled vs. Reconciled (PAID)</span>
                      <HelpTooltip
                        label="Portfolio Collection Efficiency"
                        content={HELP_TOOLTIPS.collectionEfficiency}
                      />
                    </h2>
                    <p className="text-xs text-[#5A655E]">
                      Aggregated dynamically from active repayment_schedules records
                    </p>
                  </div>
                  {collectionsChartData.length === 0 ? (
                    <p className="text-xs text-[#5A655E] py-16 text-center">
                      No active repayment schedules in the database yet.
                    </p>
                  ) : (
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={collectionsChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E5E3DC" />
                          <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#5A655E' }} />
                          <YAxis tick={{ fontSize: 12, fill: '#5A655E' }} />
                          <Tooltip
                            formatter={(val) => [formatINR(Number(val ?? 0)), '']}
                            contentStyle={{
                              backgroundColor: '#FFFFFF',
                              borderColor: '#E5E3DC',
                              borderRadius: '8px',
                              fontSize: '12px',
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Bar
                            dataKey="projected"
                            name="Scheduled Dues (₹)"
                            fill="#E5E3DC"
                            radius={[4, 4, 0, 0]}
                          />
                          <Bar
                            dataKey="recovered"
                            name="Reconciled / Paid (₹)"
                            fill="#0F4C3A"
                            radius={[4, 4, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 bg-white border border-[#E5E3DC] rounded-xl p-6 flex flex-col justify-between">
                  <div>
                    <div className="pb-4 mb-4 border-b border-[#E5E3DC]">
                      <h2 className="text-base font-semibold text-[#17211C] font-sans">
                        Underwriting Action Queue
                      </h2>
                      <p className="text-xs text-[#5A655E]">
                        Pending vendor loan applications in the shared pipeline
                      </p>
                    </div>

                    {loans.filter(
                      (l) =>
                        l.status === LoanStatus.SUBMITTED ||
                        l.status === LoanStatus.UNDER_REVIEW ||
                        l.status === LoanStatus.APPROVED ||
                        l.status === LoanStatus.SANCTIONED
                    ).length === 0 ? (
                      <p className="text-xs text-[#5A655E] py-8 text-center">
                        No pending loan applications awaiting underwriting.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {loans
                          .filter(
                            (l) =>
                              l.status === LoanStatus.SUBMITTED ||
                              l.status === LoanStatus.UNDER_REVIEW ||
                              l.status === LoanStatus.APPROVED ||
                              l.status === LoanStatus.SANCTIONED
                          )
                          .map((app) => (
                            <div
                              key={app.id}
                              className="p-4 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] flex items-center justify-between gap-3"
                            >
                              <div>
                                <p className="text-xs font-mono-num text-[#0F4C3A] font-semibold">
                                  {app.id} · {app.status.replace('_', ' ')}
                                </p>
                                <p className="text-sm font-semibold text-[#17211C] mt-0.5">
                                  {app.vendorName} — {formatINR(app.sanctionedAmount)}
                                </p>
                                <p className="text-xs text-[#5A655E]">{app.loanPurpose}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setSelectedApplication(app)}
                                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-md whitespace-nowrap shrink-0"
                              >
                                Review
                              </button>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-6 pt-4 border-t border-[#E5E3DC] flex items-center justify-between text-xs">
                    <span className="text-[#5A655E]">Inspect all registered vendors</span>
                    <button
                      type="button"
                      onClick={() => navigate('/lender/borrowers')}
                      className="font-semibold text-[#0F4C3A] hover:underline"
                    >
                      Open Borrower Pipeline &rarr;
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* LENDER VIEW 2: BORROWER RISK PIPELINE */}
          {(route === '/lender/borrowers' || route === '/lender/portfolio') && (
            <div className="mt-8 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-[#17211C] font-sans inline-flex items-center">
                    <span>Borrower Risk Pipeline (DSCR &amp; Burden Audited)</span>
                    <HelpTooltip
                      label="Installment Readiness / Debt Burden"
                      content={HELP_TOOLTIPS.installmentReadiness}
                    />
                  </h2>
                  <p className="text-xs text-[#5A655E]">
                    DSCR = Net Business Cash Flow / Total Debt Service · Negative cash flow flagged
                    as CRITICAL_DEFICIT
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <select
                    aria-label="Filter borrowers by category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="px-3 py-2 text-xs bg-white border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                  >
                    <option value="ALL">All Categories</option>
                    <option value="Tailor & Apparel">Tailor &amp; Apparel</option>
                    <option value="Kirana & Provision">Kirana &amp; Provision</option>
                    <option value="Handloom Artisan">Handloom Artisan</option>
                    <option value="Street Food & Tea">Street Food &amp; Tea</option>
                  </select>

                  <div className="relative w-64">
                    <Search className="w-3.5 h-3.5 text-[#5A655E] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      aria-label="Search borrowers"
                      value={borrowerSearch}
                      onChange={(e) => setBorrowerSearch(e.target.value)}
                      placeholder="Search borrower or city..."
                      className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
                {borrowerRows.length === 0 ? (
                  <p className="text-xs text-[#5A655E] p-10 text-center">
                    No vendor accounts found in the database matching this filter.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E5E3DC] bg-[#FBFBF9] text-[11px] font-semibold text-[#5A655E]">
                          <th className="py-3.5 px-4">Borrower &amp; Enterprise</th>
                          <th className="py-3.5 px-4 text-right">
                            <span className="inline-flex items-center">
                              <span>Outstanding Debt</span>
                              <HelpTooltip
                                label="Principal Amount vs. Outstanding Balance"
                                content={HELP_TOOLTIPS.principalVsBalance}
                              />
                            </span>
                          </th>
                          <th className="py-3.5 px-4 text-right">
                            <span className="inline-flex items-center">
                              <span>Available Cash</span>
                              <HelpTooltip
                                label="Available Cash"
                                content={HELP_TOOLTIPS.availableCash}
                              />
                            </span>
                          </th>
                          <th className="py-3.5 px-4 text-right">
                            <span className="inline-flex items-center">
                              <span>DSCR</span>
                              <HelpTooltip label="DSCR" content={HELP_TOOLTIPS.dscr} />
                            </span>
                          </th>
                          <th className="py-3.5 px-4 text-right">
                            <span className="inline-flex items-center">
                              <span>Repayment Burden</span>
                              <HelpTooltip
                                label="Debt Burden Ratio"
                                content={HELP_TOOLTIPS.installmentReadiness}
                              />
                            </span>
                          </th>
                          <th className="py-3.5 px-4">Underwriting Risk Signal</th>
                          <th className="py-3.5 px-4 text-right">Dossier Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E3DC] text-sm">
                        {borrowerRows.map(({ vendor, fin, outstandingBalance }) => (
                          <tr key={vendor.id} className="hover:bg-[#FBFBF9] transition-colors">
                            <td className="py-3.5 px-4">
                              <p className="font-semibold text-[#17211C]">{vendor.name}</p>
                              <p className="text-xs text-[#5A655E]">
                                {vendor.businessName} · {vendor.businessCategory} ·{' '}
                                {vendor.location}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-[#17211C]">
                              {formatINR(outstandingBalance)}
                            </td>
                            <td
                              className={`py-3.5 px-4 text-right font-mono-num font-medium ${
                                fin.availableCash < 0 ? 'text-[#C62828]' : 'text-[#0F4C3A]'
                              }`}
                            >
                              {formatINR(fin.availableCash)}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono-num text-xs font-semibold text-[#17211C]">
                              {fin.dscrLabel}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono-num text-xs font-semibold">
                              {fin.repaymentBurdenLabel}
                            </td>
                            <td className="py-3.5 px-4 text-xs font-semibold">
                              <span
                                className={
                                  fin.riskAlertLevel === RiskAlertLevel.INSUFFICIENT_DATA
                                    ? 'text-[#5A655E]'
                                    : fin.riskAlertLevel === RiskAlertLevel.HEALTHY
                                      ? 'text-[#2E7D32]'
                                      : fin.riskAlertLevel === RiskAlertLevel.MODERATE_WATCH
                                        ? 'text-[#E65100]'
                                        : 'text-[#C62828]'
                                }
                              >
                                {!fin.hasSufficientData
                                  ? 'Insufficient transaction data to assess risk'
                                  : fin.riskAlertLevel === RiskAlertLevel.CRITICAL_DEFICIT
                                    ? `CRITICAL_DEFICIT (${fin.repaymentBurdenLabel})`
                                    : fin.riskAlertLevel === RiskAlertLevel.HEALTHY
                                      ? 'Healthy Surplus'
                                      : fin.riskAlertLevel === RiskAlertLevel.MODERATE_WATCH
                                        ? 'Moderate Watch'
                                        : `Shortfall (${formatINR(fin.repaymentGap)} gap)`}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleOpenBorrowerDossier(vendor)}
                                className="px-3 py-1.5 text-xs font-semibold text-[#0F4C3A] bg-[#0F4C3A]/10 hover:bg-[#0F4C3A]/15 rounded-md transition-colors whitespace-nowrap"
                              >
                                View 5 C&apos;s Dossier
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* LENDER VIEW 3: APPLICATION REVIEW PIPELINE */}
          {route === '/lender/applications' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-[#17211C] font-sans">
                  Microloan Application Underwriting Pipeline
                </h2>
                <p className="text-xs text-[#5A655E]">
                  Verify KYC, itemized use-of-funds, Smart Disclosure terms, and 5 C&apos;s of
                  Credit before sanctioning and disbursing funds.
                </p>
              </div>

              {pipelineApplications.length === 0 ? (
                <div className="bg-white border border-[#E5E3DC] rounded-xl p-12 text-center">
                  <p className="text-xs text-[#5A655E]">
                    No loan applications in the database yet.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {pipelineApplications.map((app) => {
                    const vFin = getVendorFinancialsById(app.vendorId);
                    const disclosure = calculateLoanDisclosure(
                      app.sanctionedAmount,
                      app.interestRateAnnual,
                      app.tenureMonths,
                      app.processingFeePct ?? 2.0
                    );
                    return (
                      <div
                        key={app.id}
                        className="bg-white border border-[#E5E3DC] rounded-xl p-6 flex flex-col justify-between space-y-4"
                      >
                        <div>
                          <div className="flex items-center justify-between text-xs text-[#5A655E] mb-2">
                            <span className="font-mono-num font-semibold text-[#0F4C3A]">
                              {app.id} · {(app.loanStructure || 'MICROLOAN').replace('_', ' ')}
                            </span>
                            <span className="font-semibold text-[#17211C]">
                              Status: {app.status.replace('_', ' ')}
                            </span>
                          </div>
                          <h3 className="text-base font-semibold text-[#17211C] font-sans">
                            {app.vendorName} · {app.businessName}
                          </h3>
                          <p className="text-xs text-[#4A5550] mt-1">{app.loanPurpose}</p>

                          <div className="grid grid-cols-4 gap-2 mt-4 pt-4 border-t border-[#E5E3DC] text-xs">
                            <div>
                              <p className="text-[#5A655E]">Sanctioned</p>
                              <p className="font-mono-num font-bold text-[#17211C] mt-0.5">
                                {formatINR(app.sanctionedAmount)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[#5A655E]">Net Disbursed</p>
                              <p className="font-mono-num font-semibold text-[#0F4C3A] mt-0.5">
                                {formatINR(disclosure.netDisbursedCash)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[#5A655E]">Effective APR</p>
                              <p className="font-mono-num font-semibold text-[#17211C] mt-0.5">
                                {disclosure.effectiveAprPct}%
                              </p>
                            </div>
                            <div>
                              <p className="text-[#5A655E]">DSCR</p>
                              <p className="font-mono-num font-semibold text-[#0F4C3A] mt-0.5">
                                {vFin.dscr !== null ? `${vFin.dscr}x` : 'N/A'}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[#E5E3DC] flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#5A655E]">
                            Applied {app.appliedDate} ·{' '}
                            {(app.collateralType || 'UNSECURED').replace('_', ' ')}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedApplication(app)}
                            className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors"
                          >
                            Open Review Drawer
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* MODAL: CONSENTED BORROWER DOSSIER WITH 5 C'S SCORECARD & ANOMALY NOTES */}
      <AnimatePresence>
        {inspectedVendor && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 300, damping: 28 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="dossier-title"
              className="w-full max-w-3xl bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-5 max-h-[92vh] overflow-y-auto"
            >
              {(() => {
                const vFin = getVendorFinancialsById(inspectedVendor.id);
                const vConsent = consents[inspectedVendor.id];
                const vLoans = loans.filter((l) => l.vendorId === inspectedVendor.id);
                const vTxs = getTransactionsByUserId(inspectedVendor.userId);
                const anomalyTxs = vTxs.filter((t) => Boolean(t.anomalyNote));
                const scorecard = calculateFiveCsScorecard(
                  vFin,
                  vLoans,
                  inspectedVendor.operatingYears,
                  inspectedVendor.initialWorkingCapital
                );

                return (
                  <>
                    <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E5E3DC]">
                      <div>
                        <p className="text-xs font-semibold text-[#0F4C3A] inline-flex items-center">
                          <span>
                            Consented Borrower Risk Dossier · 5 C&apos;s Underwriting · Audit Trail
                            Logged
                          </span>
                          <HelpTooltip
                            label="Consented Data Sharing"
                            content={HELP_TOOLTIPS.consentedDataSharing}
                          />
                        </p>
                        <h2
                          id="dossier-title"
                          className="text-xl font-semibold text-[#17211C] font-sans mt-0.5"
                        >
                          {inspectedVendor.name} — {inspectedVendor.businessName}
                        </h2>
                        <p className="text-xs text-[#5A655E]">
                          {inspectedVendor.businessCategory} · {inspectedVendor.location} ·{' '}
                          {inspectedVendor.operatingYears} Years Operating
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Close borrower dossier"
                        onClick={() => setInspectedVendor(null)}
                        className="p-1.5 text-[#5A655E] hover:text-[#17211C]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div className="p-3.5 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC]">
                        <p className="text-xs text-[#5A655E]">Earned Revenue</p>
                        {vConsent?.share30DayAggregatedRevenue !== false ? (
                          <p className="text-base font-bold font-mono-num text-[#2E7D32] mt-1">
                            {formatINR(vFin.totalBusinessIncome)}
                          </p>
                        ) : (
                          <p className="text-xs font-semibold text-[#D9822B] mt-2 flex items-center gap-1">
                            <EyeOff className="w-3.5 h-3.5" /> Masked by Vendor
                          </p>
                        )}
                      </div>

                      <div className="p-3.5 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC]">
                        <p className="text-xs text-[#5A655E]">Operating Shop Costs</p>
                        {vConsent?.shareBusinessExpenseBreakdown !== false ? (
                          <p className="text-base font-bold font-mono-num text-[#17211C] mt-1">
                            {formatINR(vFin.totalBusinessExpenses)}
                          </p>
                        ) : (
                          <p className="text-xs font-semibold text-[#D9822B] mt-2 flex items-center gap-1">
                            <EyeOff className="w-3.5 h-3.5" /> Masked by Vendor
                          </p>
                        )}
                      </div>

                      <div className="p-3.5 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC]">
                        <p className="text-xs text-[#5A655E]">Available Cash</p>
                        <p className="text-base font-bold font-mono-num text-[#0F4C3A] mt-1">
                          {formatINR(vFin.availableCash)}
                        </p>
                      </div>

                      <div className="p-3.5 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC]">
                        <p className="text-xs text-[#5A655E]">DSCR &amp; Burden</p>
                        <p className="text-xs font-bold font-mono-num text-[#17211C] mt-1">
                          {vFin.dscrLabel} · {vFin.repaymentBurdenLabel}
                        </p>
                      </div>
                    </div>

                    {/* 5 C's of Credit Scorecard */}
                    <div className="p-4 rounded-xl bg-[#FBFBF9] border border-[#E5E3DC] space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[#17211C] inline-flex items-center">
                          <span>5 C&apos;s of Credit Underwriting Scorecard</span>
                          <HelpTooltip
                            label="5 C's of Credit"
                            content={HELP_TOOLTIPS.fiveCsOfCredit}
                          />
                        </h3>
                        <span className="text-xs font-mono-num font-bold text-[#0F4C3A]">
                          Composite Score: {scorecard.overallScore}/100 (
                          {scorecard.readinessVerdict.replace('_', ' ')})
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
                        {(
                          [
                            {
                              label: 'Capacity',
                              score: scorecard.capacityScore,
                              note: scorecard.capacitySummary,
                            },
                            {
                              label: 'Character',
                              score: scorecard.characterScore,
                              note: scorecard.characterSummary,
                            },
                            {
                              label: 'Capital',
                              score: scorecard.capitalScore,
                              note: scorecard.capitalSummary,
                            },
                            {
                              label: 'Collateral',
                              score: scorecard.collateralScore,
                              note: scorecard.collateralSummary,
                            },
                            {
                              label: 'Conditions',
                              score: scorecard.conditionsScore,
                              note: scorecard.conditionsSummary,
                            },
                          ] as const
                        ).map((c) => (
                          <div
                            key={c.label}
                            className="p-2.5 rounded-lg bg-white border border-[#E5E3DC] space-y-1"
                          >
                            <div className="flex justify-between font-semibold text-[#17211C]">
                              <span>{c.label}</span>
                              <span className="font-mono-num text-[#0F4C3A]">{c.score}</span>
                            </div>
                            <p className="text-[10px] text-[#5A655E] leading-snug">{c.note}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Borrower Anomaly / Context Notes */}
                    {anomalyTxs.length > 0 && (
                      <div className="p-4 rounded-xl bg-[#FFF8F1] border border-[#F5D0A9] space-y-2">
                        <h3 className="text-xs font-semibold text-[#7C3A00]">
                          Borrower Self-Audit &amp; Cash-Flow Anomaly Explanations
                        </h3>
                        <div className="space-y-1.5 text-xs">
                          {anomalyTxs.map((tx) => (
                            <div
                              key={tx.id}
                              className="p-2.5 rounded bg-white border border-[#F5D0A9] flex items-start justify-between gap-3"
                            >
                              <div>
                                <p className="font-semibold text-[#17211C]">
                                  {tx.date} · {tx.description} ({formatINR(tx.amount)})
                                </p>
                                <p className="text-[#7C3A00] mt-0.5">
                                  Note: &ldquo;{tx.anomalyNote}&rdquo;
                                </p>
                              </div>
                              <span className="text-[10px] font-mono-num text-[#5A655E] shrink-0">
                                {tx.category}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="p-4 rounded-lg bg-[#F4F3EE] border border-[#E5E3DC] flex items-start gap-3">
                      <Lock className="w-4 h-4 text-[#0F4C3A] shrink-0 mt-0.5" />
                      <div className="text-xs">
                        <p className="font-semibold text-[#17211C]">
                          Personal Household Withdrawals:{' '}
                          {vConsent?.shareHouseholdWithdrawalDetails
                            ? `Shared (${formatINR(vFin.totalHouseholdDraws)})`
                            : 'Encrypted & Hidden by Vendor Privacy Vault'}
                        </p>
                        <p className="text-[#5A655E] mt-0.5">
                          Household draws are deducted prior to computing Available Cash without
                          exposing private family spending line items.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-end pt-3 border-t border-[#E5E3DC]">
                      <button
                        type="button"
                        onClick={() => setInspectedVendor(null)}
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] rounded-lg"
                      >
                        Close Dossier
                      </button>
                    </div>
                  </>
                );
              })()}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* DRAWER: APPLICATION REVIEW, SMART DISCLOSURE & STRUCTURED DENIAL CODES */}
      <AnimatePresence>
        {selectedApplication && (
          <div className="fixed inset-0 z-50 bg-black/40 flex justify-end">
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 300, damping: 28 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="drawer-review-title"
              className="w-full max-w-lg bg-white h-full border-l border-[#E5E3DC] p-6 flex flex-col justify-between overflow-y-auto"
            >
              {(() => {
                const disclosure = calculateLoanDisclosure(
                  selectedApplication.sanctionedAmount,
                  selectedApplication.interestRateAnnual,
                  selectedApplication.tenureMonths,
                  selectedApplication.processingFeePct ?? 2.0
                );

                return (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between pb-4 border-b border-[#E5E3DC]">
                      <div>
                        <p className="text-xs font-mono-num font-semibold text-[#0F4C3A]">
                          {selectedApplication.id} ·{' '}
                          {selectedApplication.status.replace('_', ' ')}
                        </p>
                        <h2
                          id="drawer-review-title"
                          className="text-lg font-semibold text-[#17211C] font-sans"
                        >
                          Underwriting &amp; Disbursal Review
                        </h2>
                      </div>
                      <button
                        type="button"
                        aria-label="Close review drawer"
                        onClick={() => setSelectedApplication(null)}
                        className="p-1.5 text-[#5A655E] hover:text-[#17211C]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-4 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[#5A655E]">Applicant:</span>
                        <span className="font-semibold text-[#17211C]">
                          {selectedApplication.vendorName} ({selectedApplication.businessName})
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5A655E]">Structure &amp; Collateral:</span>
                        <span className="font-semibold text-[#17211C]">
                          {(selectedApplication.loanStructure || 'MICROLOAN').replace('_', ' ')} ·{' '}
                          {(selectedApplication.collateralType || 'UNSECURED').replace('_', ' ')}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5A655E]">Purpose:</span>
                        <span className="font-medium text-[#17211C]">
                          {selectedApplication.loanPurpose}
                        </span>
                      </div>
                      {selectedApplication.useOfFundsBreakdown && (
                        <div className="pt-2 border-t border-[#E5E3DC] flex justify-between text-[11px] text-[#4A5550]">
                          <span>Use of Funds:</span>
                          <span className="font-mono-num">
                            Eq:{' '}
                            {formatINR(
                              selectedApplication.useOfFundsBreakdown.equipmentAmount ??
                                selectedApplication.useOfFundsBreakdown.equipmentAmt ??
                                0
                            )}{' '}
                            · Inv:{' '}
                            {formatINR(
                              selectedApplication.useOfFundsBreakdown.inventoryAmount ??
                                selectedApplication.useOfFundsBreakdown.inventoryAmt ??
                                0
                            )}{' '}
                            · Buf:{' '}
                            {formatINR(
                              selectedApplication.useOfFundsBreakdown.workingCapitalBufferAmount ??
                                selectedApplication.useOfFundsBreakdown.workingCapitalAmt ??
                                0
                            )}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Smart Disclosure Box in Lender Review */}
                    <div className="p-4 rounded-xl bg-[#F4F3EE] border border-[#E5E3DC] space-y-2 text-xs">
                      <span className="font-semibold text-[#0F4C3A] block">
                        Smart Disclosure Box (Upfront Fee Deducted from Net Disbursal)
                      </span>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div>
                          <span className="text-[#5A655E] block">Sanctioned Principal:</span>
                          <strong className="font-mono-num text-[#17211C]">
                            {formatINR(disclosure.sanctionedPrincipal)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#5A655E] block">
                            Upfront Fee ({disclosure.processingFeePct}%):
                          </span>
                          <strong className="font-mono-num text-[#C62828]">
                            -{formatINR(disclosure.processingFeeAmount)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#5A655E] block">Net Cash to Disburse:</span>
                          <strong className="font-mono-num text-[#0F4C3A]">
                            {formatINR(disclosure.netDisbursedCash)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#5A655E] block">Effective APR / Payback:</span>
                          <strong className="font-mono-num text-[#17211C]">
                            {disclosure.effectiveAprPct}% ({formatINR(disclosure.totalPaybackAmount)}
                            )
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-[#E5E3DC]">
                      <h3 className="text-xs font-semibold text-[#17211C]">
                        Lifecycle State Machine Actions (SUBMITTED &rarr; UNDER_REVIEW &rarr;
                        APPROVED &rarr; SANCTIONED &rarr; DISBURSED)
                      </h3>

                      {selectedApplication.status === LoanStatus.SUBMITTED && (
                        <button
                          type="button"
                          onClick={() => {
                            updateLoanApplicationStatus(
                              selectedApplication.id,
                              LoanStatus.UNDER_REVIEW
                            );
                            setSelectedApplication({
                              ...selectedApplication,
                              status: LoanStatus.UNDER_REVIEW,
                            });
                          }}
                          className="w-full py-2.5 text-xs font-semibold text-[#0F4C3A] bg-[#0F4C3A]/10 hover:bg-[#0F4C3A]/15 rounded-lg transition-colors"
                        >
                          1. Move to UNDER_REVIEW
                        </button>
                      )}

                      {selectedApplication.status === LoanStatus.UNDER_REVIEW && (
                        <button
                          type="button"
                          onClick={() => {
                            updateLoanApplicationStatus(
                              selectedApplication.id,
                              LoanStatus.APPROVED
                            );
                            setSelectedApplication({
                              ...selectedApplication,
                              status: LoanStatus.APPROVED,
                            });
                          }}
                          className="w-full py-2.5 text-xs font-semibold text-[#0F4C3A] bg-[#0F4C3A]/10 hover:bg-[#0F4C3A]/15 rounded-lg transition-colors"
                        >
                          2. Mark APPROVED by Credit Committee
                        </button>
                      )}

                      {selectedApplication.status === LoanStatus.APPROVED && (
                        <button
                          type="button"
                          onClick={() => {
                            updateLoanApplicationStatus(
                              selectedApplication.id,
                              LoanStatus.SANCTIONED
                            );
                            setSelectedApplication({
                              ...selectedApplication,
                              status: LoanStatus.SANCTIONED,
                            });
                          }}
                          className="w-full py-2.5 text-xs font-semibold text-[#0F4C3A] bg-[#0F4C3A]/10 hover:bg-[#0F4C3A]/15 rounded-lg transition-colors"
                        >
                          3. Issue Sanction Letter (SANCTIONED)
                        </button>
                      )}

                      {selectedApplication.status !== LoanStatus.DISBURSED &&
                        selectedApplication.status !== LoanStatus.CLOSED && (
                          <button
                            type="button"
                            onClick={() => {
                              updateLoanApplicationStatus(
                                selectedApplication.id,
                                LoanStatus.DISBURSED
                              );
                              setSelectedApplication(null);
                            }}
                            className="w-full py-3 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors"
                          >
                            Sanction &amp; Disburse Net {formatINR(disclosure.netDisbursedCash)} Now
                          </button>
                        )}

                      {selectedApplication.status !== LoanStatus.DISBURSED &&
                        selectedApplication.status !== LoanStatus.CLOSED &&
                        selectedApplication.status !== LoanStatus.REJECTED && (
                          <div className="pt-3 border-t border-[#E5E3DC] space-y-2">
                            <label
                              htmlFor="denial-code-select"
                              className="block text-xs font-semibold text-[#C62828]"
                            >
                              Decline with Actionable Recovery Reason Code:
                            </label>
                            <select
                              id="denial-code-select"
                              value={denialReasonCode}
                              onChange={(e) =>
                                setDenialReasonCode(e.target.value as DenialReasonCode)
                              }
                              className="w-full px-3 py-2 text-xs bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg"
                            >
                              <option value="INSUFFICIENT_DSCR">
                                INSUFFICIENT_DSCR (Cash flow below 1.25x coverage)
                              </option>
                              <option value="HIGH_EXISTING_DEBT">
                                HIGH_EXISTING_DEBT (Repayment burden &gt; 40%)
                              </option>
                              <option value="SHORT_OPERATING_TRACK_RECORD">
                                SHORT_OPERATING_TRACK_RECORD (Needs more daily ledger entries)
                              </option>
                              <option value="UNEXPLAINED_CASH_DROP">
                                UNEXPLAINED_CASH_DROP (Needs borrower anomaly notes)
                              </option>
                            </select>
                            <input
                              type="text"
                              value={rejectionReason}
                              onChange={(e) => setRejectionReason(e.target.value)}
                              placeholder="Optional officer note for borrower..."
                              className="w-full px-3 py-2 text-xs bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                updateLoanApplicationStatus(
                                  selectedApplication.id,
                                  LoanStatus.REJECTED,
                                  rejectionReason || undefined,
                                  denialReasonCode
                                );
                                setSelectedApplication(null);
                              }}
                              className="w-full py-2 text-xs font-semibold text-[#C62828] border border-[#C62828]/30 hover:bg-[#C62828]/5 rounded-lg transition-colors"
                            >
                              Reject &amp; Send Path-to-Approval Plan
                            </button>
                          </div>
                        )}
                    </div>
                  </div>
                );
              })()}

              <div className="pt-4 border-t border-[#E5E3DC] text-[11px] text-[#5A655E]">
                Disbursing records a <code>LOAN_DISBURSAL</code> liability entry (never Business
                Income) and generates active <code>repayment_schedules</code>.
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

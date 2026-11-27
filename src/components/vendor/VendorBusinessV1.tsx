import React, { useEffect, useState, useCallback } from 'react';
import {
  Plus,
  RotateCcw,
  CheckCircle2,
  ClipboardCheck,
  ArrowRight,
  ArrowLeft,
  X,
  AlertCircle,
} from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { apiRequest, formatPaise } from '../../lib/apiClient';

interface TransactionRow {
  id: string;
  entryDate: string;
  type:
    | 'INCOME'
    | 'BUSINESS_EXPENSE'
    | 'HOUSEHOLD_DRAW'
    | 'COMMITMENT'
    | 'TRANSFER'
    | 'LOAN_DISBURSAL'
    | 'LOAN_REPAYMENT';
  paymentMode: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CREDIT';
  categoryName: string;
  description: string;
  amountPaise: number;
  isHouseholdDraw: boolean;
  provenance: string;
  isReversal: boolean;
  status: string;
  anomalyNote?: string | null;
}

interface ReceivableRow {
  id: string;
  customerName: string;
  invoiceRef?: string | null;
  amountPaise: number;
  expectedDate: string;
  status: string;
}

interface PayableRow {
  id: string;
  supplierName: string;
  categoryName: string;
  amountPaise: number;
  dueDate: string;
  isEssential: boolean;
  status: string;
}

interface DailyCloseRow {
  id: string;
  closeDate: string;
  expectedCashPaise: number;
  countedCashPaise: number;
  variancePaise: number;
  notes?: string | null;
}

type BusinessTab = 'SALES' | 'EXPENSES' | 'COMMITMENTS' | 'DAILY_CLOSE';

const CATEGORY_SUGGESTIONS: Record<string, string[]> = {
  INCOME: ['Retail Counter Sales', 'Wholesale Order', 'Custom Stitching', 'Services'],
  BUSINESS_EXPENSE: ['Stock / Raw Materials', 'Stall Rent', 'Utilities & Power', 'Transport & Logistics', 'Helper Wages'],
  HOUSEHOLD_DRAW: ['Family Groceries', 'School Fees', 'Medical / Clinic', 'Home Rent'],
  COMMITMENT: ['Supplier Credit Payment', 'Advance Deposit', 'Equipment EMI'],
};

export const VendorBusinessV1: React.FC = () => {
  const { activeBusinessId, activeBusiness, vendor, dataRevision, bumpDataRevision } = usePlatform();
  const [tab, setTab] = useState<BusinessTab>('SALES');
  const [transactions, setTransactions] = useState<TransactionRow[]>([]);
  const [receivables, setReceivables] = useState<ReceivableRow[]>([]);
  const [payables, setPayables] = useState<PayableRow[]>([]);
  const [dailyCloses, setDailyCloses] = useState<DailyCloseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Guided 4-step Add Entry Modal
  const [showAddModal, setShowAddModal] = useState(() =>
    new URLSearchParams(window.location.search).get('action') === 'add'
  );
  const [addStep, setAddStep] = useState<1 | 2 | 3>(1);
  const [entryType, setEntryType] = useState<
    'INCOME' | 'BUSINESS_EXPENSE' | 'HOUSEHOLD_DRAW' | 'COMMITMENT'
  >('INCOME');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CREDIT'>(
    'UPI'
  );
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [amountRupees, setAmountRupees] = useState('');
  const [categoryName, setCategoryName] = useState('Retail Counter Sales');
  const [description, setDescription] = useState('');
  const [anomalyNote, setAnomalyNote] = useState('');
  const [creditCustomerName, setCreditCustomerName] = useState('');
  const [creditExpectedDate, setCreditExpectedDate] = useState(
    () => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [submittingEntry, setSubmittingEntry] = useState(false);

  // New Payable inline form
  const [payableSupplier, setPayableSupplier] = useState('');
  const [payableCategory, setPayableCategory] = useState('Stock / Raw Materials');
  const [payableAmount, setPayableAmount] = useState('');
  const [payableDueDate, setPayableDueDate] = useState(
    () => new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)
  );

  // Daily Close form
  const [closeDate, setCloseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [countedCashRupees, setCountedCashRupees] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [savingClose, setSavingClose] = useState(false);

  const loadAll = useCallback(async () => {
    if (!activeBusinessId) return;
    setLoading(true);
    try {
      const [txRes, recRes, payRes, dcRes] = await Promise.all([
        apiRequest<{ transactions: TransactionRow[] }>(
          `/businesses/${activeBusinessId}/transactions`
        ),
        apiRequest<{ receivables: ReceivableRow[] }>(
          `/businesses/${activeBusinessId}/receivables`
        ),
        apiRequest<{ payables: PayableRow[] }>(`/businesses/${activeBusinessId}/payables`),
        apiRequest<{ dailyCloses: DailyCloseRow[] }>(
          `/businesses/${activeBusinessId}/daily-close`
        ),
      ]);
      setTransactions(txRes.transactions);
      setReceivables(recRes.receivables);
      setPayables(payRes.payables);
      setDailyCloses(dcRes.dailyCloses);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to load business ledger.',
      });
    } finally {
      setLoading(false);
    }
  }, [activeBusinessId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, dataRevision]);

  const openAddModal = (
    presetType: 'INCOME' | 'BUSINESS_EXPENSE' | 'HOUSEHOLD_DRAW' | 'COMMITMENT' = 'INCOME'
  ) => {
    setEntryType(presetType);
    setCategoryName(CATEGORY_SUGGESTIONS[presetType][0]);
    setPaymentMode(presetType === 'INCOME' ? 'UPI' : 'CASH');
    setAmountRupees('');
    setDescription('');
    setAnomalyNote('');
    setCreditCustomerName('');
    setAddStep(1);
    setShowAddModal(true);
  };

  const handleSaveEntry = async () => {
    if (!activeBusinessId) return;
    const amt = Number(amountRupees);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ tone: 'err', text: 'Enter a valid positive amount in INR.' });
      return;
    }
    setSubmittingEntry(true);
    setFeedback(null);
    try {
      await apiRequest('/transactions', {
        method: 'POST',
        body: {
          businessId: activeBusinessId,
          entryDate,
          type: entryType,
          paymentMode,
          categoryName: categoryName.trim() || CATEGORY_SUGGESTIONS[entryType][0],
          description: description.trim() || `${categoryName} entry`,
          amountRupees: amt,
          anomalyNote: anomalyNote.trim() || undefined,
          idempotencyKey: `tx-${activeBusinessId.slice(0, 6)}-${Date.now()}`,
          creditCustomerName:
            entryType === 'INCOME' && paymentMode === 'CREDIT'
              ? creditCustomerName.trim() || 'Credit Customer'
              : undefined,
          creditExpectedDate:
            entryType === 'INCOME' && paymentMode === 'CREDIT' ? creditExpectedDate : undefined,
        },
      });
      setShowAddModal(false);
      setFeedback({
        tone: 'ok',
        text: 'Entry saved to PostgreSQL ledger and queued for forecast recalculation.',
      });
      bumpDataRevision();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to save transaction.',
      });
    } finally {
      setSubmittingEntry(false);
    }
  };

  const handleReverseTx = async (txId: string) => {
    setFeedback(null);
    try {
      await apiRequest(`/transactions/${txId}/reverse`, {
        method: 'POST',
        body: { reason: 'Vendor reversal correction from V1 Business ledger' },
      });
      setFeedback({
        tone: 'ok',
        text: 'Original entry preserved and offsetting reversal entry posted.',
      });
      bumpDataRevision();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not reverse entry.',
      });
    }
  };

  const handleCollectReceivable = async (id: string, mode: 'UPI' | 'CASH') => {
    try {
      await apiRequest(`/receivables/${id}/mark-received`, {
        method: 'PATCH',
        body: { paymentMode: mode },
      });
      setFeedback({ tone: 'ok', text: `Credit receivable collected via ${mode}.` });
      bumpDataRevision();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not mark receivable collected.',
      });
    }
  };

  const handleCreatePayable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId) return;
    const amt = Number(payableAmount);
    if (!payableSupplier.trim() || !Number.isFinite(amt) || amt <= 0) return;
    try {
      await apiRequest(`/businesses/${activeBusinessId}/payables`, {
        method: 'POST',
        body: {
          supplierName: payableSupplier.trim(),
          categoryName: payableCategory,
          amountRupees: amt,
          dueDate: payableDueDate,
          isEssential: true,
        },
      });
      setPayableSupplier('');
      setPayableAmount('');
      setFeedback({ tone: 'ok', text: 'Supplier payable added to commitments.' });
      bumpDataRevision();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not save payable.',
      });
    }
  };

  const handleSettlePayable = async (id: string) => {
    try {
      await apiRequest(`/payables/${id}/mark-paid`, {
        method: 'PATCH',
        body: { paymentMode: 'CASH' },
      });
      setFeedback({ tone: 'ok', text: 'Payable marked paid and posted to cashbook.' });
      bumpDataRevision();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not settle payable.',
      });
    }
  };

  const handleDailyClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBusinessId) return;
    const counted = Number(countedCashRupees);
    if (!Number.isFinite(counted) || counted < 0) {
      setFeedback({
        tone: 'err',
        text: 'Physical cash box count must be ₹0 or greater (physical notes cannot be negative).',
      });
      return;
    }
    setSavingClose(true);
    setFeedback(null);
    try {
      await apiRequest(`/businesses/${activeBusinessId}/daily-close`, {
        method: 'POST',
        body: {
          closeDate,
          countedCashRupees: counted,
          notes: closeNotes.trim() || undefined,
        },
      });
      setCountedCashRupees('');
      setCloseNotes('');
      setFeedback({
        tone: 'ok',
        text: 'Daily physical cash count reconciled strictly against CASH-only entries (UPI kept in bank).',
      });
      bumpDataRevision();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to save daily close.',
      });
    } finally {
      setSavingClose(false);
    }
  };

  // Derived subsets
  const salesTxs = transactions.filter((t) => t.type === 'INCOME');
  const expenseTxs = transactions.filter(
    (t) => t.type === 'BUSINESS_EXPENSE' || t.type === 'HOUSEHOLD_DRAW' || t.type === 'COMMITMENT'
  );

  // Expected physical cash preview (strictly openingCash + CASH transactions)
  const expectedCashDrawerPaise = transactions.reduce((acc, tx) => {
    if (tx.status !== 'POSTED' || tx.paymentMode !== 'CASH') return acc;
    const sign = tx.isReversal ? -1 : 1;
    if (tx.type === 'INCOME') return acc + sign * tx.amountPaise;
    if (
      tx.type === 'BUSINESS_EXPENSE' ||
      tx.type === 'COMMITMENT' ||
      tx.type === 'HOUSEHOLD_DRAW' ||
      tx.type === 'LOAN_REPAYMENT'
    ) {
      return acc - sign * tx.amountPaise;
    }
    return acc;
  }, activeBusiness?.openingCashPaise || 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5A655E]">
            V1 Business Cashbook · Reversal-Safe Direct Ledger
          </p>
          <h1 className="text-2xl font-semibold text-[#17211C] font-editorial tracking-tight mt-0.5">
            Sales, Expenses &amp; Daily Close
          </h1>
        </div>
        <button
          type="button"
          onClick={() => openAddModal(tab === 'EXPENSES' ? 'BUSINESS_EXPENSE' : 'INCOME')}
          className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Entry</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            feedback.tone === 'ok'
              ? 'bg-[#F0F7F4] border-[#C8E0D6] text-[#0F4C3A]'
              : 'bg-[#FDF2EF] border-[#F0C8BE] text-[#A63A1F]'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 opacity-75 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Segmented Sub-Navigation */}
      <div className="flex flex-wrap gap-1 border-b border-[#E5E3DC]">
        {(
          [
            { id: 'SALES', label: 'Sales & Receivables' },
            { id: 'EXPENSES', label: 'Expenses & Household' },
            { id: 'COMMITMENTS', label: 'Commitments & Payables' },
            { id: 'DAILY_CLOSE', label: 'Daily Close' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[44px] px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'border-[#0F4C3A] text-[#0F4C3A]'
                : 'border-transparent text-[#5A655E] hover:text-[#17211C]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: SALES & RECEIVABLES */}
      {tab === 'SALES' && (
        <div className="space-y-6">
          {/* Credit Receivables Strip */}
          <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E3DC]">
              <div>
                <h2 className="text-base font-semibold text-[#17211C]">
                  Credit Sales / Receivables Tracker
                </h2>
                <p className="text-xs text-[#5A655E]">
                  Track customer credit separately from collected UPI &amp; cash until received.
                </p>
              </div>
              <span className="text-xs font-mono-num text-[#5A655E]">
                {receivables.filter((r) => r.status === 'PENDING').length} pending
              </span>
            </div>

            {receivables.length === 0 ? (
              <p className="text-xs text-[#5A655E] py-4">
                No credit receivables recorded yet. Use &ldquo;Add Entry&rdquo; with Payment Mode =
                CREDIT to track a credit sale.
              </p>
            ) : (
              <div className="divide-y divide-[#E5E3DC] mt-2">
                {receivables.map((rec) => (
                  <div
                    key={rec.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#17211C]">{rec.customerName}</p>
                      <p className="text-xs text-[#5A655E]">
                        {rec.invoiceRef || 'Credit'} · Expected {rec.expectedDate} · {rec.status}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold font-mono-num tabular-nums text-[#17211C]">
                        {formatPaise(rec.amountPaise)}
                      </span>
                      {rec.status === 'PENDING' && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCollectReceivable(rec.id, 'UPI')}
                            className="min-h-[36px] px-2.5 py-1 text-xs font-semibold text-[#0F4C3A] bg-[#F0F7F4] hover:bg-[#E1F0E9] rounded-md"
                          >
                            Mark UPI
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCollectReceivable(rec.id, 'CASH')}
                            className="min-h-[36px] px-2.5 py-1 text-xs font-semibold text-[#17211C] bg-[#F4F3EE] hover:bg-[#E5E3DC] rounded-md"
                          >
                            Mark Cash
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Earned Sales Ledger */}
          <div className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
            <div className="p-5 border-b border-[#E5E3DC] flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#17211C]">Earned Business Sales</h2>
                <p className="text-xs text-[#5A655E]">
                  Strict UPI / Cash separation. Loan disbursements are never listed here.
                </p>
              </div>
              <span className="text-xs font-mono-num text-[#5A655E]">{salesTxs.length} entries</span>
            </div>

            {loading ? (
              <p className="p-5 text-xs text-[#5A655E]">Loading ledger...</p>
            ) : salesTxs.length === 0 ? (
              <p className="p-5 text-xs text-[#5A655E]">No sales recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#FBFBF9] border-b border-[#E5E3DC] text-[#5A655E]">
                      <th className="py-3 px-4 font-semibold">Date</th>
                      <th className="py-3 px-4 font-semibold">Description &amp; Metadata</th>
                      <th className="py-3 px-4 font-semibold text-right">Amount</th>
                      <th className="py-3 px-4 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E3DC]">
                    {salesTxs.map((tx) => (
                      <tr
                        key={tx.id}
                        className={tx.status === 'REVERSED' ? 'opacity-55 bg-[#FBFBF9]' : ''}
                      >
                        <td className="py-3 px-4 font-mono-num whitespace-nowrap text-[#4A5550]">
                          {tx.entryDate}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#17211C]">{tx.description}</p>
                          <p className="text-[11px] text-[#5A655E] mt-0.5">
                            {tx.categoryName} · {tx.paymentMode} · {tx.provenance}
                            {tx.status === 'REVERSED' ? ' · REVERSED' : ''}
                            {tx.isReversal ? ' · OFFSETTING REVERSAL' : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num tabular-nums font-semibold text-[#0F4C3A] whitespace-nowrap">
                          {tx.isReversal ? '-' : '+'}
                          {formatPaise(tx.amountPaise)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {tx.status === 'POSTED' && !tx.isReversal && (
                            <button
                              type="button"
                              onClick={() => handleReverseTx(tx.id)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#5A655E] hover:text-[#A63A1F]"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Reverse</span>
                            </button>
                          )}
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

      {/* TAB 2: EXPENSES & HOUSEHOLD FIREWALL */}
      {tab === 'EXPENSES' && (
        <div className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
          <div className="p-5 border-b border-[#E5E3DC] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#17211C]">
                Operating Expenses &amp; Private Household Draws
              </h2>
              <p className="text-xs text-[#5A655E]">
                Household withdrawals are strictly isolated from operating expenses and remain
                private from lenders unless explicitly opted in.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openAddModal('BUSINESS_EXPENSE')}
              className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-[#0F4C3A] bg-[#F4F3EE] hover:bg-[#E5E3DC] rounded-lg self-start"
            >
              + Log Expense
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FBFBF9] border-b border-[#E5E3DC] text-[#5A655E]">
                  <th className="py-3 px-4 font-semibold">Date</th>
                  <th className="py-3 px-4 font-semibold">Description &amp; Firewall Scope</th>
                  <th className="py-3 px-4 font-semibold text-right">Outflow</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E3DC]">
                {expenseTxs.map((tx) => (
                  <tr
                    key={tx.id}
                    className={tx.status === 'REVERSED' ? 'opacity-55 bg-[#FBFBF9]' : ''}
                  >
                    <td className="py-3 px-4 font-mono-num whitespace-nowrap text-[#4A5550]">
                      {tx.entryDate}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#17211C]">{tx.description}</p>
                      <p className="text-[11px] text-[#5A655E] mt-0.5">
                        {tx.type === 'HOUSEHOLD_DRAW'
                          ? 'Private Household Draw (Firewalled)'
                          : tx.type === 'COMMITMENT'
                            ? 'Supplier Commitment'
                            : 'Operating Expense'}{' '}
                        · {tx.categoryName} · {tx.paymentMode} · {tx.provenance}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num tabular-nums font-semibold text-[#A63A1F] whitespace-nowrap">
                      {tx.isReversal ? '+' : '-'}
                      {formatPaise(tx.amountPaise)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {tx.status === 'POSTED' && !tx.isReversal && (
                        <button
                          type="button"
                          onClick={() => handleReverseTx(tx.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#5A655E] hover:text-[#A63A1F]"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reverse</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {expenseTxs.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 px-4 text-center text-[#5A655E]">
                      No expense or household draw entries yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: COMMITMENTS & SUPPLIER PAYABLES */}
      {tab === 'COMMITMENTS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-xl p-5">
            <h2 className="text-base font-semibold text-[#17211C] pb-3 border-b border-[#E5E3DC]">
              Upcoming Supplier Payables &amp; Shop Commitments
            </h2>
            <div className="divide-y divide-[#E5E3DC] mt-1">
              {payables.map((p) => (
                <div
                  key={p.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#17211C]">{p.supplierName}</p>
                    <p className="text-xs text-[#5A655E]">
                      {p.categoryName} · Due {p.dueDate} ·{' '}
                      {p.isEssential ? 'Essential' : 'Flexible'} · {p.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold font-mono-num tabular-nums text-[#17211C]">
                      {formatPaise(p.amountPaise)}
                    </span>
                    {p.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() => handleSettlePayable(p.id)}
                        className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-md"
                      >
                        Mark Paid
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {payables.length === 0 && (
                <p className="py-6 text-xs text-[#5A655E]">No open supplier payables recorded.</p>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-[#E5E3DC] rounded-xl p-5">
            <h3 className="text-sm font-semibold text-[#17211C] mb-3">Add Supplier Payable</h3>
            <form onSubmit={handleCreatePayable} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#4A5550] mb-1">
                  Supplier Name
                </label>
                <input
                  type="text"
                  required
                  value={payableSupplier}
                  onChange={(e) => setPayableSupplier(e.target.value)}
                  placeholder="e.g., Surat Zari Wholesale"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Amount (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={payableAmount}
                    onChange={(e) => setPayableAmount(e.target.value)}
                    placeholder="2500"
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">Due Date</label>
                  <input
                    type="date"
                    required
                    value={payableDueDate}
                    onChange={(e) => setPayableDueDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4A5550] mb-1">Category</label>
                <input
                  type="text"
                  value={payableCategory}
                  onChange={(e) => setPayableCategory(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg"
              >
                Save Commitment
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 4: DAILY CLOSE (Physical Cash Box Reconciliation) */}
      {tab === 'DAILY_CLOSE' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-[#0F4C3A]" />
              <h2 className="text-base font-semibold text-[#17211C]">
                End-of-Day Physical Cash Box Count
              </h2>
            </div>
            <p className="text-xs text-[#4A5550] leading-relaxed">
              Count only the physical paper notes &amp; coins inside your cash drawer. UPI sales go
              straight to your bank account and are automatically excluded from this expected cash
              drawer balance.
            </p>
            <div className="p-4 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg flex items-center justify-between">
              <span className="text-xs font-medium text-[#5A655E]">
                Expected Physical Cash in Drawer
              </span>
              <span className="text-xl font-semibold font-mono-num tabular-nums text-[#17211C]">
                {formatPaise(Math.max(0, expectedCashDrawerPaise))}
              </span>
            </div>

            <form onSubmit={handleDailyClose} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Close Date
                  </label>
                  <input
                    type="date"
                    required
                    value={closeDate}
                    onChange={(e) => setCloseDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Counted Cash in Box (₹, min 0)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    required
                    value={countedCashRupees}
                    onChange={(e) => setCountedCashRupees(e.target.value)}
                    placeholder="e.g., 5800"
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4A5550] mb-1">
                  Variance Note (optional)
                </label>
                <input
                  type="text"
                  value={closeNotes}
                  onChange={(e) => setCloseNotes(e.target.value)}
                  placeholder="e.g., Small loose change difference"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                />
              </div>
              <button
                type="submit"
                disabled={savingClose}
                className="w-full min-h-[44px] py-2.5 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg disabled:opacity-60"
              >
                {savingClose ? 'Saving Daily Close...' : 'Save Daily Close Reconciliation'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 bg-white border border-[#E5E3DC] rounded-xl p-6">
            <h3 className="text-base font-semibold text-[#17211C] pb-3 border-b border-[#E5E3DC]">
              Recent Daily Close History
            </h3>
            <div className="divide-y divide-[#E5E3DC] mt-2">
              {dailyCloses.map((dc) => (
                <div key={dc.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-[#17211C] font-mono-num">{dc.closeDate}</p>
                    <p className="text-[#5A655E] mt-0.5">
                      Expected {formatPaise(dc.expectedCashPaise)} · Counted{' '}
                      {formatPaise(dc.countedCashPaise)}
                      {dc.notes ? ` · ${dc.notes}` : ''}
                    </p>
                  </div>
                  <span
                    className={`font-mono-num tabular-nums font-semibold ${
                      dc.variancePaise === 0
                        ? 'text-[#0F4C3A]'
                        : dc.variancePaise > 0
                          ? 'text-[#0F4C3A]'
                          : 'text-[#A63A1F]'
                    }`}
                  >
                    {dc.variancePaise === 0
                      ? 'Matched ₹0'
                      : `${dc.variancePaise > 0 ? '+' : ''}${formatPaise(dc.variancePaise)}`}
                  </span>
                </div>
              ))}
              {dailyCloses.length === 0 && (
                <p className="py-6 text-xs text-[#5A655E]">No daily closes recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* GUIDED 3-STEP ADD ENTRY MODAL (Choose Type -> Enter Details -> Review Classification -> Save) */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E3DC] rounded-xl max-w-lg w-full p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E3DC]">
              <div>
                <p className="text-xs font-medium text-[#5A655E]">Step {addStep} of 3</p>
                <h3 className="text-lg font-semibold text-[#17211C]">
                  {addStep === 1
                    ? 'Choose Entry Type'
                    : addStep === 2
                      ? 'Enter Transaction Details'
                      : 'Review Classification & Save'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-2 text-[#5A655E] hover:text-[#17211C]"
                aria-label="Close Add Entry modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {addStep === 1 && (
              <div className="space-y-3">
                {(
                  [
                    {
                      id: 'INCOME',
                      title: 'Earned Business Sale (Inflow)',
                      desc: 'Customer payments via UPI, physical cash, bank, or credit.',
                    },
                    {
                      id: 'BUSINESS_EXPENSE',
                      title: 'Business Operating Expense (Outflow)',
                      desc: 'Raw stock, stall rent, utilities, transport, or staff wages.',
                    },
                    {
                      id: 'COMMITMENT',
                      title: 'Supplier / Trade Commitment',
                      desc: 'Scheduled wholesale invoice or vendor deposit settlement.',
                    },
                    {
                      id: 'HOUSEHOLD_DRAW',
                      title: 'Private Household Draw (Firewalled)',
                      desc:
                        vendor?.householdTrackingOptIn === false
                          ? 'Optional family spending (isolated from shop profit & hidden from lenders).'
                          : 'Family groceries, school fees, or medical spending (private from lenders).',
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setEntryType(opt.id);
                      setCategoryName(CATEGORY_SUGGESTIONS[opt.id][0]);
                      setAddStep(2);
                    }}
                    className={`w-full text-left p-4 rounded-xl border transition-colors ${
                      entryType === opt.id
                        ? 'border-[#0F4C3A] bg-[#F0F7F4]'
                        : 'border-[#E5E3DC] hover:border-[#0F4C3A]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[#17211C]">{opt.title}</p>
                    <p className="text-xs text-[#5A655E] mt-0.5">{opt.desc}</p>
                  </button>
                ))}
              </div>
            )}

            {addStep === 2 && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#4A5550] mb-1">
                      Amount (INR ₹)
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="1"
                      required
                      value={amountRupees}
                      onChange={(e) => setAmountRupees(e.target.value)}
                      placeholder="e.g., 1250"
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#4A5550] mb-1">Date</label>
                    <input
                      type="date"
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Payment Mode
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {(['UPI', 'CASH', 'BANK_TRANSFER', 'CREDIT'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMode(m)}
                        className={`min-h-[40px] px-2 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                          paymentMode === m
                            ? 'bg-[#0F4C3A] text-white border-[#0F4C3A]'
                            : 'bg-white text-[#4A5550] border-[#E5E3DC] hover:border-[#0F4C3A]'
                        }`}
                      >
                        {m === 'BANK_TRANSFER' ? 'Bank' : m}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">Category</label>
                  <select
                    value={categoryName}
                    onChange={(e) => setCategoryName(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg bg-white focus:outline-none focus:border-[#0F4C3A]"
                  >
                    {CATEGORY_SUGGESTIONS[entryType].map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Description
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g., Festival saree orders"
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>

                {entryType === 'INCOME' && paymentMode === 'CREDIT' && (
                  <div className="grid grid-cols-2 gap-3 p-3 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg">
                    <div>
                      <label className="block text-xs font-medium text-[#4A5550] mb-1">
                        Credit Customer Name
                      </label>
                      <input
                        type="text"
                        value={creditCustomerName}
                        onChange={(e) => setCreditCustomerName(e.target.value)}
                        placeholder="Customer name"
                        className="w-full min-h-[40px] px-2.5 py-1.5 text-xs border border-[#E5E3DC] rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#4A5550] mb-1">
                        Expected Collection Date
                      </label>
                      <input
                        type="date"
                        value={creditExpectedDate}
                        onChange={(e) => setCreditExpectedDate(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 text-xs font-mono-num border border-[#E5E3DC] rounded-md"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#4A5550] mb-1">
                    Anomaly / Context Note (optional)
                  </label>
                  <input
                    type="text"
                    value={anomalyNote}
                    onChange={(e) => setAnomalyNote(e.target.value)}
                    placeholder="e.g., Heavy rain reduced afternoon footfall"
                    className="w-full min-h-[40px] px-3 py-1.5 text-xs border border-[#E5E3DC] rounded-lg"
                  />
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setAddStep(1)}
                    className="min-h-[44px] px-3 py-2 text-xs font-medium text-[#4A5550] inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    disabled={!amountRupees || Number(amountRupees) <= 0}
                    onClick={() => setAddStep(3)}
                    className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <span>Review Classification</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {addStep === 3 && (
              <div className="space-y-4">
                <div className="p-4 bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#5A655E]">Ledger Bucket</span>
                    <span className="font-semibold text-[#17211C]">{entryType}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5A655E]">Amount</span>
                    <span className="font-semibold font-mono-num text-[#17211C]">
                      ₹{Number(amountRupees || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5A655E]">Channel &amp; Provenance</span>
                    <span className="font-medium text-[#17211C]">
                      {paymentMode} · {paymentMode === 'UPI' ? 'CONFIRMED' : 'MANUAL'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5A655E]">Category &amp; Date</span>
                    <span className="font-medium text-[#17211C]">
                      {categoryName} · {entryDate}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5A655E]">Lender Sharing Impact</span>
                    <span className="font-medium text-[#0F4C3A]">
                      {entryType === 'HOUSEHOLD_DRAW'
                        ? 'Private (Redacted from Lender)'
                        : 'Included in Consented Aggregates'}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-[#F0F7F4] border border-[#C8E0D6] rounded-lg text-xs text-[#0F4C3A] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Saved atomically with an audit trail and outbox event. Corrections later use
                    offsetting reversals—never silent deletion.
                  </span>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setAddStep(2)}
                    className="min-h-[44px] px-3 py-2 text-xs font-medium text-[#4A5550] inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Edit Details</span>
                  </button>
                  <button
                    type="button"
                    disabled={submittingEntry}
                    onClick={handleSaveEntry}
                    className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg disabled:opacity-60"
                  >
                    {submittingEntry ? 'Posting to Ledger...' : 'Confirm & Save Entry'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  Plus,
  RotateCcw,
  CheckCircle2,
  ClipboardCheck,
  ArrowRight,
  ArrowLeft,
  X,
  Search,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  QrCode,
  Banknote,
  Lock,
  Landmark,
  ShieldCheck,
  Receipt,
  Sparkles,
  FileSpreadsheet,
} from 'lucide-react';
import { usePlatform } from '../../context/PlatformContext';
import { ApiError, apiRequest, formatPaise } from '../../lib/apiClient';
import { useOnlineStatus } from '../PWAControls';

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

type CashbookView =
  | 'ALL'
  | 'UPI'
  | 'CASH'
  | 'EXPENSES'
  | 'RECEIVABLES'
  | 'PAYABLES'
  | 'DAILY_CLOSE';

const CATEGORY_SUGGESTIONS: Record<string, string[]> = {
  INCOME: ['Retail Counter Sales', 'Wholesale Order', 'Custom Stitching', 'Services'],
  BUSINESS_EXPENSE: [
    'Stock / Raw Materials',
    'Stall Rent',
    'Utilities & Power',
    'Transport & Logistics',
    'Helper Wages',
  ],
  HOUSEHOLD_DRAW: ['Family Groceries', 'School Fees', 'Medical / Clinic', 'Home Rent'],
  COMMITMENT: ['Supplier Credit Payment', 'Advance Deposit', 'Equipment EMI'],
};

interface BusinessLedgerCacheEntry {
  transactions: TransactionRow[];
  receivables: ReceivableRow[];
  payables: PayableRow[];
  dailyCloses: DailyCloseRow[];
  cachedAt: string;
}

const businessLedgerMemoryCache = new Map<string, BusinessLedgerCacheEntry>();

const OFFLINE_LEDGER_MESSAGE =
  'You appear to be offline. Showing saved workspace data until your connection returns.';

function getBusinessCacheKey(
  userId: string | null | undefined,
  businessId: string | null | undefined
): string | null {
  if (!businessId) return null;
  return `samriddhi:v1:business-cache:${userId || 'anon'}:${businessId}`;
}

function readBusinessCache(cacheKey: string | null): BusinessLedgerCacheEntry | null {
  if (!cacheKey) return null;
  const inMemory = businessLedgerMemoryCache.get(cacheKey);
  if (inMemory) return inMemory;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BusinessLedgerCacheEntry>;
    if (
      !Array.isArray(parsed.transactions) ||
      !Array.isArray(parsed.receivables) ||
      !Array.isArray(parsed.payables) ||
      !Array.isArray(parsed.dailyCloses)
    ) {
      return null;
    }
    const entry: BusinessLedgerCacheEntry = {
      transactions: parsed.transactions,
      receivables: parsed.receivables,
      payables: parsed.payables,
      dailyCloses: parsed.dailyCloses,
      cachedAt: typeof parsed.cachedAt === 'string' ? parsed.cachedAt : new Date().toISOString(),
    };
    businessLedgerMemoryCache.set(cacheKey, entry);
    return entry;
  } catch {
    return null;
  }
}

function writeBusinessCache(cacheKey: string | null, entry: BusinessLedgerCacheEntry): void {
  if (!cacheKey) return;
  businessLedgerMemoryCache.set(cacheKey, entry);
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(cacheKey, JSON.stringify(entry));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function isNetworkOfflineError(err: unknown, isOnline: boolean): boolean {
  if (!isOnline) return true;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof ApiError && err.code === 'NETWORK_OFFLINE') return true;
  if (
    err instanceof Error &&
    /failed to fetch|networkerror|network request failed|load failed/i.test(err.message)
  ) {
    return true;
  }
  return false;
}

function getFriendlyErrorMessage(err: unknown, fallback: string, isOnline: boolean): string {
  if (isNetworkOfflineError(err, isOnline)) {
    return OFFLINE_LEDGER_MESSAGE;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

export const VendorBusinessV1: React.FC = () => {
  const {
    route,
    navigate,
    user,
    activeBusinessId,
    activeBusiness,
    vendor,
    dataRevision,
    bumpDataRevision,
  } = usePlatform();
  const isOnline = useOnlineStatus();
  const cacheKey = getBusinessCacheKey(user?.id, activeBusinessId);
  const latestCacheKeyRef = useRef<string | null>(cacheKey);
  latestCacheKeyRef.current = cacheKey;

  const [initialCache] = useState<BusinessLedgerCacheEntry | null>(() =>
    readBusinessCache(cacheKey)
  );
  const [prevCacheKey, setPrevCacheKey] = useState<string | null>(cacheKey);

  const [view, setView] = useState<CashbookView>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [transactions, setTransactions] = useState<TransactionRow[]>(
    () => initialCache?.transactions ?? []
  );
  const [receivables, setReceivables] = useState<ReceivableRow[]>(
    () => initialCache?.receivables ?? []
  );
  const [payables, setPayables] = useState<PayableRow[]>(() => initialCache?.payables ?? []);
  const [dailyCloses, setDailyCloses] = useState<DailyCloseRow[]>(
    () => initialCache?.dailyCloses ?? []
  );
  const [loading, setLoading] = useState(() => Boolean(activeBusinessId));
  const [syncStatus, setSyncStatus] = useState<'LIVE' | 'OFFLINE' | 'ERROR'>(() =>
    isOnline ? 'LIVE' : 'OFFLINE'
  );
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  if (cacheKey !== prevCacheKey) {
    setPrevCacheKey(cacheKey);
    const nextCached = readBusinessCache(cacheKey);
    setTransactions(nextCached?.transactions ?? []);
    setReceivables(nextCached?.receivables ?? []);
    setPayables(nextCached?.payables ?? []);
    setDailyCloses(nextCached?.dailyCloses ?? []);
    setLoading(Boolean(cacheKey));
    setFeedback(null);
  }

  // Guided 3-step Add Entry Modal
  const [showAddModal, setShowAddModal] = useState(
    () => new URLSearchParams(window.location.search).get('action') === 'add'
  );
  const [showBatchSheet, setShowBatchSheet] = useState(false);
  const [batchUpiSales, setBatchUpiSales] = useState('');
  const [batchCashSales, setBatchCashSales] = useState('');
  const [batchStockSpend, setBatchStockSpend] = useState('');
  const [batchSaving, setBatchSaving] = useState(false);

  const closeAddModal = useCallback(() => {
    setShowAddModal(false);
    if (window.location.search.includes('action=add')) {
      navigate('/app/business');
    }
  }, [navigate]);

  useEffect(() => {
    const queryStr = route.includes('?') ? route.slice(route.indexOf('?')) : window.location.search;
    if (new URLSearchParams(queryStr).get('action') === 'add') {
      setShowAddModal(true);
    }
  }, [route]);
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
  const [creditExpectedDate, setCreditExpectedDate] = useState(() =>
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [submittingEntry, setSubmittingEntry] = useState(false);

  useEffect(() => {
    if (!showAddModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submittingEntry) {
        closeAddModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showAddModal, submittingEntry, closeAddModal]);

  // New Payable inline form
  const [payableSupplier, setPayableSupplier] = useState('');
  const [payableCategory, setPayableCategory] = useState('Stock / Raw Materials');
  const [payableAmount, setPayableAmount] = useState('');
  const [payableDueDate, setPayableDueDate] = useState(() =>
    new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)
  );

  // Daily Close form
  const [closeDate, setCloseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [countedCashRupees, setCountedCashRupees] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [savingClose, setSavingClose] = useState(false);

  const loadAll = useCallback(async () => {
    if (!activeBusinessId) {
      setLoading(false);
      return;
    }
    const requestBusinessId = activeBusinessId;
    const requestCacheKey = cacheKey;

    if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      const cached = readBusinessCache(requestCacheKey);
      if (cached && latestCacheKeyRef.current === requestCacheKey) {
        setTransactions(cached.transactions);
        setReceivables(cached.receivables);
        setPayables(cached.payables);
        setDailyCloses(cached.dailyCloses);
      }
      setSyncStatus('OFFLINE');
      setFeedback({ tone: 'err', text: OFFLINE_LEDGER_MESSAGE });
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [txRes, recRes, payRes, dcRes] = await Promise.all([
        apiRequest<{ transactions: TransactionRow[] }>(
          `/businesses/${requestBusinessId}/transactions`
        ),
        apiRequest<{ receivables: ReceivableRow[] }>(
          `/businesses/${requestBusinessId}/receivables`
        ),
        apiRequest<{ payables: PayableRow[] }>(`/businesses/${requestBusinessId}/payables`),
        apiRequest<{ dailyCloses: DailyCloseRow[] }>(
          `/businesses/${requestBusinessId}/daily-close`
        ),
      ]);
      if (latestCacheKeyRef.current !== requestCacheKey) return;
      setTransactions(txRes.transactions);
      setReceivables(recRes.receivables);
      setPayables(payRes.payables);
      setDailyCloses(dcRes.dailyCloses);
      writeBusinessCache(requestCacheKey, {
        transactions: txRes.transactions,
        receivables: recRes.receivables,
        payables: payRes.payables,
        dailyCloses: dcRes.dailyCloses,
        cachedAt: new Date().toISOString(),
      });
      setSyncStatus('LIVE');
      setFeedback((prev) => (prev?.tone === 'err' ? null : prev));
    } catch (err) {
      if (latestCacheKeyRef.current !== requestCacheKey) return;
      if (isNetworkOfflineError(err, isOnline)) {
        setSyncStatus('OFFLINE');
        setFeedback({
          tone: 'err',
          text: OFFLINE_LEDGER_MESSAGE,
        });
      } else {
        setSyncStatus('ERROR');
        setFeedback({
          tone: 'err',
          text: getFriendlyErrorMessage(err, 'Failed to load business ledger.', isOnline),
        });
      }
    } finally {
      if (latestCacheKeyRef.current === requestCacheKey) {
        setLoading(false);
      }
    }
  }, [activeBusinessId, cacheKey, isOnline]);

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
      closeAddModal();
      setFeedback({
        tone: 'ok',
        text: 'Entry saved to PostgreSQL ledger and queued for forecast recalculation.',
      });
      bumpDataRevision();
    } catch (err) {
      if (isNetworkOfflineError(err, isOnline)) setSyncStatus('OFFLINE');
      setFeedback({
        tone: 'err',
        text: getFriendlyErrorMessage(err, 'Failed to save transaction.', isOnline),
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
      if (isNetworkOfflineError(err, isOnline)) setSyncStatus('OFFLINE');
      setFeedback({
        tone: 'err',
        text: getFriendlyErrorMessage(err, 'Could not reverse entry.', isOnline),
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
      if (isNetworkOfflineError(err, isOnline)) setSyncStatus('OFFLINE');
      setFeedback({
        tone: 'err',
        text: getFriendlyErrorMessage(err, 'Could not mark receivable collected.', isOnline),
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
      if (isNetworkOfflineError(err, isOnline)) setSyncStatus('OFFLINE');
      setFeedback({
        tone: 'err',
        text: getFriendlyErrorMessage(err, 'Could not save payable.', isOnline),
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
      if (isNetworkOfflineError(err, isOnline)) setSyncStatus('OFFLINE');
      setFeedback({
        tone: 'err',
        text: getFriendlyErrorMessage(err, 'Could not settle payable.', isOnline),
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
      if (isNetworkOfflineError(err, isOnline)) setSyncStatus('OFFLINE');
      setFeedback({
        tone: 'err',
        text: getFriendlyErrorMessage(err, 'Failed to save daily close.', isOnline),
      });
    } finally {
      setSavingClose(false);
    }
  };

  // Strict accounting aggregates (Loans are NEVER counted as earned income)
  const metrics = useMemo(() => {
    let earnedUpiPaise = 0;
    let earnedCashPaise = 0;
    let earnedBankPaise = 0;
    let operatingOutflowPaise = 0;
    let commitmentOutflowPaise = 0;
    let householdDrawPaise = 0;
    let cashInflowsPaise = 0;
    let cashOutflowsPaise = 0;
    let digitalNetPaise = 0;
    let salesCount = 0;
    let outflowCount = 0;

    for (const tx of transactions) {
      if (tx.status !== 'POSTED') continue;
      const sign = tx.isReversal ? -1 : 1;
      const delta = sign * tx.amountPaise;

      if (tx.type === 'INCOME') {
        if (!tx.isReversal) salesCount += 1;
        if (tx.paymentMode === 'UPI') {
          earnedUpiPaise += delta;
          digitalNetPaise += delta;
        } else if (tx.paymentMode === 'CASH') {
          earnedCashPaise += delta;
          cashInflowsPaise += delta;
        } else if (tx.paymentMode === 'BANK_TRANSFER') {
          earnedBankPaise += delta;
          digitalNetPaise += delta;
        }
      } else if (
        tx.type === 'BUSINESS_EXPENSE' ||
        tx.type === 'COMMITMENT' ||
        tx.type === 'HOUSEHOLD_DRAW'
      ) {
        if (!tx.isReversal) outflowCount += 1;
        if (tx.type === 'BUSINESS_EXPENSE') operatingOutflowPaise += delta;
        if (tx.type === 'COMMITMENT') commitmentOutflowPaise += delta;
        if (tx.type === 'HOUSEHOLD_DRAW') householdDrawPaise += delta;

        if (tx.paymentMode === 'CASH') {
          cashOutflowsPaise += delta;
        } else if (tx.paymentMode === 'UPI' || tx.paymentMode === 'BANK_TRANSFER') {
          digitalNetPaise -= delta;
        }
      } else if (tx.type === 'LOAN_REPAYMENT') {
        if (tx.paymentMode === 'CASH') {
          cashOutflowsPaise += delta;
        } else if (tx.paymentMode === 'UPI' || tx.paymentMode === 'BANK_TRANSFER') {
          digitalNetPaise -= delta;
        }
      }
    }

    const grossInflowPaise = earnedUpiPaise + earnedCashPaise + earnedBankPaise;
    const totalOutflowPaise = operatingOutflowPaise + commitmentOutflowPaise + householdDrawPaise;
    const netBusinessCashFlowPaise = grossInflowPaise - operatingOutflowPaise - commitmentOutflowPaise;
    const availableCashPositionPaise = netBusinessCashFlowPaise - householdDrawPaise;
    const openingCashPaise = activeBusiness?.openingCashPaise || 0;
    const expectedCashDrawerPaise = openingCashPaise + cashInflowsPaise - cashOutflowsPaise;

    const upiDigitalTotal = earnedUpiPaise + earnedBankPaise;
    const upiPct =
      grossInflowPaise > 0 ? Math.round((upiDigitalTotal / grossInflowPaise) * 100) : 0;
    const cashPct = grossInflowPaise > 0 ? 100 - upiPct : 0;

    return {
      grossInflowPaise,
      upiDigitalTotal,
      earnedCashPaise,
      upiPct,
      cashPct,
      operatingOutflowPaise,
      commitmentOutflowPaise,
      householdDrawPaise,
      totalOutflowPaise,
      netBusinessCashFlowPaise,
      availableCashPositionPaise,
      openingCashPaise,
      cashInflowsPaise,
      cashOutflowsPaise,
      expectedCashDrawerPaise,
      digitalNetPaise,
      salesCount,
      outflowCount,
    };
  }, [transactions, activeBusiness?.openingCashPaise]);

  // Operational register transactions (exclude loan disbursals from earned sales view, show cleanly with tags)
  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (tx.type === 'LOAN_DISBURSAL') return false;
      if (view === 'UPI' && tx.paymentMode !== 'UPI' && tx.paymentMode !== 'BANK_TRANSFER') {
        return false;
      }
      if (view === 'CASH' && tx.paymentMode !== 'CASH') return false;
      if (
        view === 'EXPENSES' &&
        tx.type !== 'BUSINESS_EXPENSE' &&
        tx.type !== 'HOUSEHOLD_DRAW' &&
        tx.type !== 'COMMITMENT'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        tx.description.toLowerCase().includes(q) ||
        tx.categoryName.toLowerCase().includes(q) ||
        tx.paymentMode.toLowerCase().includes(q) ||
        tx.entryDate.toLowerCase().includes(q)
      );
    });
  }, [transactions, view, searchQuery]);

  const upiCount = transactions.filter(
    (t) => t.type !== 'LOAN_DISBURSAL' && (t.paymentMode === 'UPI' || t.paymentMode === 'BANK_TRANSFER')
  ).length;
  const cashCount = transactions.filter(
    (t) => t.type !== 'LOAN_DISBURSAL' && t.paymentMode === 'CASH'
  ).length;
  const expenseCount = transactions.filter(
    (t) => t.type === 'BUSINESS_EXPENSE' || t.type === 'HOUSEHOLD_DRAW' || t.type === 'COMMITMENT'
  ).length;
  const pendingReceivablesCount = receivables.filter((r) => r.status === 'PENDING').length;
  const openPayablesCount = payables.filter((p) => p.status === 'OPEN').length;
  const isInitialHydrating = loading && transactions.length === 0;
  const effectiveSyncStatus: 'LIVE' | 'OFFLINE' | 'ERROR' = !isOnline ? 'OFFLINE' : syncStatus;

  return (
    <div className="space-y-6 pb-6">
      {/* Top Command & Control Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-on-surface tracking-tight leading-tight">
              Daily Cashbook &amp; Audit Register
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 ${
                effectiveSyncStatus === 'OFFLINE'
                  ? 'bg-status-reported-bg text-status-reported-text'
                  : effectiveSyncStatus === 'ERROR'
                    ? 'bg-status-shortfall-bg text-status-shortfall-text'
                    : 'bg-status-confirmed-bg text-status-confirmed-text'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  effectiveSyncStatus === 'OFFLINE'
                    ? 'bg-status-reported-text'
                    : effectiveSyncStatus === 'ERROR'
                      ? 'bg-status-shortfall-text animate-pulse'
                      : 'bg-primary-container animate-pulse'
                }`}
              />
              {effectiveSyncStatus === 'OFFLINE'
                ? 'Offline — Cached Data'
                : effectiveSyncStatus === 'ERROR'
                  ? 'Sync Retrying'
                  : 'Live Sync Active'}
            </span>
          </div>
          <p className="text-sm text-on-surface-variant">
            Reversal-safe direct ledger with UPI / Cash isolation, household privacy firewall, and
            daily drawer reconciliation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowBatchSheet((p) => !p)}
            className="min-h-[44px] px-4 py-2.5 rounded-full bg-surface-container-lowest border border-outline-border hover:bg-surface-container-low text-on-surface text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-xs transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-secondary" />
            <span>{showBatchSheet ? 'Hide Batch Sheet' : 'Fast Daily Sheet'}</span>
          </button>
          <button
            type="button"
            onClick={() => setView('DAILY_CLOSE')}
            className="min-h-[44px] px-4 py-2.5 rounded-full bg-surface-container-lowest border border-outline-border hover:bg-surface-container-low text-on-surface text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-xs transition-colors whitespace-nowrap"
          >
            <ClipboardCheck className="w-4 h-4 text-primary-container" />
            <span>Start Daily Close</span>
          </button>
          <button
            type="button"
            onClick={() => openAddModal(view === 'EXPENSES' ? 'BUSINESS_EXPENSE' : 'INCOME')}
            className="min-h-[44px] px-5 py-2.5 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-md transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Entry</span>
          </button>
        </div>
      </div>

      {showBatchSheet && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!activeBusinessId) return;
            const upi = Number(batchUpiSales) || 0;
            const cash = Number(batchCashSales) || 0;
            const stock = Number(batchStockSpend) || 0;
            if (upi <= 0 && cash <= 0 && stock <= 0) {
              setFeedback({ tone: 'err', text: 'Enter at least one non-zero counter total.' });
              return;
            }
            setBatchSaving(true);
            const today = new Date().toISOString().slice(0, 10);
            const batchStamp = Date.now();
            try {
              const ops: Promise<unknown>[] = [];
              if (upi > 0) {
                ops.push(
                  apiRequest('/transactions', {
                    method: 'POST',
                    body: {
                      businessId: activeBusinessId,
                      entryDate: today,
                      type: 'INCOME',
                      paymentMode: 'UPI',
                      categoryName: 'Retail Counter Sales',
                      description: 'Daily Batch — UPI Counter Sales',
                      amountRupees: upi,
                      idempotencyKey: `batch-${activeBusinessId.slice(0, 6)}-${batchStamp}-upi`,
                    },
                  })
                );
              }
              if (cash > 0) {
                ops.push(
                  apiRequest('/transactions', {
                    method: 'POST',
                    body: {
                      businessId: activeBusinessId,
                      entryDate: today,
                      type: 'INCOME',
                      paymentMode: 'CASH',
                      categoryName: 'Retail Counter Sales',
                      description: 'Daily Batch — Cash Counter Sales',
                      amountRupees: cash,
                      idempotencyKey: `batch-${activeBusinessId.slice(0, 6)}-${batchStamp}-cash`,
                    },
                  })
                );
              }
              if (stock > 0) {
                ops.push(
                  apiRequest('/transactions', {
                    method: 'POST',
                    body: {
                      businessId: activeBusinessId,
                      entryDate: today,
                      type: 'BUSINESS_EXPENSE',
                      paymentMode: 'CASH',
                      categoryName: 'Stock / Raw Materials',
                      description: 'Daily Batch — Stock & Wholesale Spend',
                      amountRupees: stock,
                      idempotencyKey: `batch-${activeBusinessId.slice(0, 6)}-${batchStamp}-stock`,
                    },
                  })
                );
              }
              await Promise.all(ops);
              setBatchUpiSales('');
              setBatchCashSales('');
              setBatchStockSpend('');
              setShowBatchSheet(false);
              setFeedback({ tone: 'ok', text: 'Daily counter batch entries posted to cashbook.' });
              bumpDataRevision();
            } catch (err) {
              setFeedback({
                tone: 'err',
                text: err instanceof Error ? err.message : 'Batch post failed.',
              });
            } finally {
              setBatchSaving(false);
            }
          }}
          className="rounded-2xl bg-midnight-surface text-midnight-text-primary p-5 shadow-lg grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-midnight-text-variant mb-1">
              UPI Counter Sales (₹)
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={batchUpiSales}
              onChange={(e) => setBatchUpiSales(e.target.value)}
              placeholder="0"
              className="w-full h-10 rounded-xl bg-midnight-container border border-midnight-border px-3 text-sm tabular-nums text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-midnight-text-variant mb-1">
              Cash Counter Sales (₹)
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={batchCashSales}
              onChange={(e) => setBatchCashSales(e.target.value)}
              placeholder="0"
              className="w-full h-10 rounded-xl bg-midnight-container border border-midnight-border px-3 text-sm tabular-nums text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-midnight-text-variant mb-1">
              Stock / Supply Spend (₹)
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={batchStockSpend}
              onChange={(e) => setBatchStockSpend(e.target.value)}
              placeholder="0"
              className="w-full h-10 rounded-xl bg-midnight-container border border-midnight-border px-3 text-sm tabular-nums text-white"
            />
          </div>
          <button
            type="submit"
            disabled={batchSaving}
            className="h-10 rounded-full bg-primary-container hover:bg-primary-deep text-on-primary text-xs font-semibold px-4"
          >
            {batchSaving ? 'Posting Batch...' : 'Post Today\u2019s Totals'}
          </button>
        </form>
      )}

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            feedback.tone === 'ok'
              ? 'bg-status-confirmed-bg border-primary-fixed text-status-confirmed-text'
              : 'bg-status-shortfall-bg border-error-crimson/25 text-status-shortfall-text'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 opacity-75 hover:opacity-100"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3-Column Summary Bento */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5">
        {/* Card 1: Gross Inflow */}
        <div className="lg:col-span-4 bg-surface-container-lowest rounded-2xl p-6 border border-outline-border/80 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between relative overflow-hidden">
          <div className="absolute -right-10 -bottom-10 w-36 h-36 rounded-full bg-primary/5 blur-2xl pointer-events-none" />
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-status-confirmed-bg text-status-confirmed-text flex items-center justify-center shrink-0">
                  <ArrowDownLeft className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-outline block">
                    Gross Inflow
                  </span>
                  {isInitialHydrating ? (
                    <span className="mt-1 inline-block h-3.5 w-28 rounded bg-surface-container-high animate-pulse" />
                  ) : (
                    <span className="text-xs text-on-surface-variant font-medium">
                      {metrics.salesCount} earned sales logged
                    </span>
                  )}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-[11px] font-semibold whitespace-nowrap shrink-0">
                Earned Only
              </span>
            </div>
            {isInitialHydrating ? (
              <div className="flex items-baseline gap-2.5 mb-4" aria-busy="true">
                <span className="inline-block h-9 w-36 rounded-lg bg-surface-container-high animate-pulse" />
                <span className="text-xs text-outline">Loading...</span>
              </div>
            ) : (
              <div className="flex items-baseline gap-2 mb-4">
                <span className="font-display text-3xl sm:text-[34px] font-extrabold text-on-surface tracking-tight tabular-nums">
                  {formatPaise(metrics.grossInflowPaise)}
                </span>
                <span className="text-xs text-outline">no loan inflows</span>
              </div>
            )}
          </div>

          <div className="bg-surface rounded-xl p-3 flex flex-col gap-2 border border-outline-border/60">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 text-on-surface-variant">
                <span className="w-2.5 h-2.5 rounded-full bg-primary-container" />
                UPI QR &amp; Bank
              </span>
              {isInitialHydrating ? (
                <span className="inline-block h-4 w-16 rounded bg-surface-container-high animate-pulse" />
              ) : (
                <span className="font-semibold text-on-surface tabular-nums">
                  {formatPaise(metrics.upiDigitalTotal)}
                </span>
              )}
            </div>
            <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden flex">
              {!isInitialHydrating && (
                <>
                  <div
                    className="bg-primary-container h-full transition-all duration-300"
                    style={{ width: `${metrics.upiPct}%` }}
                  />
                  <div
                    className="bg-secondary h-full transition-all duration-300"
                    style={{ width: `${metrics.cashPct}%` }}
                  />
                </>
              )}
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 text-on-surface-variant">
                <span className="w-2.5 h-2.5 rounded-full bg-secondary" />
                Counter Physical Cash
              </span>
              {isInitialHydrating ? (
                <span className="inline-block h-4 w-16 rounded bg-surface-container-high animate-pulse" />
              ) : (
                <span className="font-semibold text-on-surface tabular-nums">
                  {formatPaise(metrics.earnedCashPaise)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Card 2: Total Outflow & Household Firewall */}
        <div className="lg:col-span-4 bg-surface-container-lowest rounded-2xl p-6 border border-outline-border/80 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] flex flex-col justify-between relative overflow-hidden">
          <div className="absolute -right-10 -bottom-10 w-36 h-36 rounded-full bg-error-crimson/5 blur-2xl pointer-events-none" />
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-status-shortfall-bg text-status-shortfall-text flex items-center justify-center shrink-0">
                  <ArrowUpRight className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-outline block">
                    Total Outflow
                  </span>
                  {isInitialHydrating ? (
                    <span className="mt-1 inline-block h-3.5 w-28 rounded bg-surface-container-high animate-pulse" />
                  ) : (
                    <span className="text-xs text-on-surface-variant font-medium">
                      {metrics.outflowCount} expenses &amp; draws
                    </span>
                  )}
                </div>
              </div>
              {isInitialHydrating ? (
                <span className="px-2.5 py-1 rounded-full bg-surface-container-high text-on-surface-variant text-[11px] font-semibold whitespace-nowrap shrink-0 animate-pulse">
                  Loading...
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-status-reported-bg text-status-reported-text text-[11px] font-semibold whitespace-nowrap shrink-0">
                  {openPayablesCount} Open Payables
                </span>
              )}
            </div>
            {isInitialHydrating ? (
              <div className="flex items-baseline gap-2.5 mb-4" aria-busy="true">
                <span className="inline-block h-9 w-36 rounded-lg bg-surface-container-high animate-pulse" />
                <span className="text-xs text-outline">Loading...</span>
              </div>
            ) : (
              <div className="flex items-baseline gap-2 mb-4">
                <span className="font-display text-3xl sm:text-[34px] font-extrabold text-on-surface tracking-tight tabular-nums">
                  {formatPaise(metrics.totalOutflowPaise)}
                </span>
                <span className="text-xs text-outline">recorded</span>
              </div>
            )}
          </div>

          <div className="bg-surface rounded-xl p-3 flex flex-col gap-2 border border-outline-border/60 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-on-surface-variant">Operating Expenses</span>
              {isInitialHydrating ? (
                <span className="inline-block h-4 w-16 rounded bg-surface-container-high animate-pulse" />
              ) : (
                <span className="font-semibold text-on-surface tabular-nums">
                  {formatPaise(metrics.operatingOutflowPaise)}
                </span>
              )}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-on-surface-variant">Supplier Commitments</span>
              {isInitialHydrating ? (
                <span className="inline-block h-4 w-16 rounded bg-surface-container-high animate-pulse" />
              ) : (
                <span className="font-semibold text-on-surface tabular-nums">
                  {formatPaise(metrics.commitmentOutflowPaise)}
                </span>
              )}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-on-surface-variant flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-outline" />
                Household Draw (Owner)
              </span>
              {isInitialHydrating ? (
                <span className="inline-block h-4 w-16 rounded bg-surface-container-high animate-pulse" />
              ) : (
                <span className="font-semibold text-outline tabular-nums inline-flex items-center gap-1.5">
                  {formatPaise(metrics.householdDrawPaise)}
                  <span className="text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded bg-status-draft-bg text-status-draft-text">
                    Private
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Card 3: Net Position Spotlight Card (Midnight Sapphire) */}
        <div className="md:col-span-2 lg:col-span-4 bg-midnight-surface text-midnight-text-primary rounded-2xl p-6 shadow-xl relative overflow-hidden flex flex-col justify-between">
          <div className="absolute -top-12 -right-12 w-48 h-48 rounded-full bg-primary-container/25 blur-[90px] pointer-events-none" />
          <div className="absolute -bottom-12 -left-12 w-48 h-48 rounded-full bg-secondary-container/20 blur-[80px] pointer-events-none" />

          <div className="relative z-10">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-midnight-container border border-midnight-border flex items-center justify-center text-primary-fixed-dim shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-midnight-text-variant block">
                    Net Position
                  </span>
                  <span className="text-xs text-midnight-text-variant">
                    Business flow after draws
                  </span>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-midnight-container border border-midnight-border text-tertiary-soft text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {isInitialHydrating
                    ? 'Loading...'
                    : metrics.availableCashPositionPaise >= 0
                      ? 'Surplus'
                      : 'Deficit'}
                </span>
              </span>
            </div>

            {isInitialHydrating ? (
              <div className="flex items-baseline gap-2.5 mb-4" aria-busy="true">
                <span className="inline-block h-9 w-36 rounded-lg bg-midnight-border animate-pulse" />
                <span className="text-xs text-midnight-text-variant">Loading...</span>
              </div>
            ) : (
              <div className="flex items-baseline gap-2 mb-4">
                <span className="font-display text-3xl sm:text-[34px] font-extrabold text-midnight-text-primary tracking-tight tabular-nums">
                  {formatPaise(metrics.availableCashPositionPaise)}
                </span>
                <span className="text-xs text-midnight-text-variant">retained cash</span>
              </div>
            )}
          </div>

          <div className="relative z-10 rounded-xl p-3 flex flex-col gap-2.5 bg-midnight-container border border-midnight-border/80 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-midnight-text-variant">
                <Banknote className="w-4 h-4 text-tertiary-soft shrink-0" />
                Physical Drawer Float
              </span>
              {isInitialHydrating ? (
                <span className="inline-block h-4 w-16 rounded bg-midnight-border animate-pulse" />
              ) : (
                <span className="font-bold text-midnight-text-primary tabular-nums">
                  {formatPaise(Math.max(0, metrics.expectedCashDrawerPaise))}
                </span>
              )}
            </div>
            <div className="h-px bg-midnight-border w-full" />
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-midnight-text-variant">
                <QrCode className="w-4 h-4 text-primary-fixed-dim shrink-0" />
                Net Bank / UPI Ledger
              </span>
              {isInitialHydrating ? (
                <span className="inline-block h-4 w-16 rounded bg-midnight-border animate-pulse" />
              ) : (
                <span className="font-bold text-midnight-text-primary tabular-nums">
                  {formatPaise(metrics.digitalNetPaise)}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Operational Stream Bento (9-Col Ledger + 3-Col Drawer Float & Actions) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 9 Cols: Interactive Filter Bar + Register / Receivables / Payables / Daily Close */}
        <div className="lg:col-span-9 bg-surface-container-lowest rounded-2xl p-5 sm:p-6 border border-outline-border/80 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-5">
          {/* Stream Filter Chips + Search */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 pb-1">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  {
                    id: 'ALL',
                    label: 'All Entries',
                    count: transactions.filter((t) => t.type !== 'LOAN_DISBURSAL').length,
                  },
                  { id: 'UPI', label: 'UPI / Bank', count: upiCount },
                  { id: 'CASH', label: 'Cash', count: cashCount },
                  { id: 'EXPENSES', label: 'Expenses & Draws', count: expenseCount },
                  { id: 'RECEIVABLES', label: 'Receivables', count: pendingReceivablesCount },
                  { id: 'PAYABLES', label: 'Payables', count: openPayablesCount },
                  { id: 'DAILY_CLOSE', label: 'Daily Close', count: dailyCloses.length },
                ] as const
              ).map((chip) => {
                const active = view === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setView(chip.id)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-status-confirmed-bg text-status-confirmed-text ring-1 ring-primary-container/30'
                        : 'bg-surface hover:bg-surface-container-low text-on-surface-variant'
                    }`}
                  >
                    <span>{chip.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                        active
                          ? 'bg-primary-container text-on-primary'
                          : 'bg-surface-container-high text-on-surface-variant'
                      }`}
                    >
                      {chip.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {(view === 'ALL' || view === 'UPI' || view === 'CASH' || view === 'EXPENSES') && (
              <div className="relative w-full xl:w-64 shrink-0">
                <Search className="w-4 h-4 text-outline absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search party, category, mode..."
                  aria-label="Search ledger transactions"
                  className="w-full h-10 pl-10 pr-3.5 bg-surface border border-outline-border rounded-full text-xs text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary-container/30 focus:border-primary-container"
                />
              </div>
            )}
          </div>

          {/* VIEW A: HIGH-DENSITY LEDGER TABLE (ALL / UPI / CASH / EXPENSES) */}
          {(view === 'ALL' || view === 'UPI' || view === 'CASH' || view === 'EXPENSES') && (
            <div className="space-y-4">
              {isInitialHydrating ? (
                <div className="py-10 text-center text-xs text-outline">Loading ledger...</div>
              ) : filteredTransactions.length === 0 ? (
                <div className="py-10 text-center rounded-xl bg-surface border border-outline-border/60 text-xs text-on-surface-variant">
                  No ledger transactions match this filter yet.
                </div>
              ) : (
                <div className="overflow-x-auto -mx-2 px-2">
                  <table className="w-full text-left border-collapse lg:min-w-0 min-w-[600px]">
                    <thead>
                      <tr className="bg-surface text-outline text-[11px] font-semibold uppercase tracking-wider">
                        <th className="py-3 px-2.5 rounded-l-xl">Transaction &amp; Category</th>
                        <th className="py-3 px-2.5">Date</th>
                        <th className="py-3 px-2.5">Mode</th>
                        <th className="py-3 px-2.5">Status</th>
                        <th className="py-3 px-2.5 text-right">Amount</th>
                        <th className="py-3 px-2.5 text-right rounded-r-xl">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-border/60 text-xs">
                      {filteredTransactions.map((tx) => {
                        const isInflow = tx.type === 'INCOME';
                        const isHousehold = tx.type === 'HOUSEHOLD_DRAW' || tx.isHouseholdDraw;
                        const isReversed = tx.status === 'REVERSED';

                        return (
                          <tr
                            key={tx.id}
                            className={`transition-colors ${
                              isReversed ? 'opacity-55 bg-surface/60' : 'hover:bg-surface/80'
                            }`}
                          >
                            <td className="py-3 px-2.5">
                              <div className="flex items-center gap-2.5">
                                <div
                                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                    isHousehold
                                      ? 'bg-status-draft-bg text-status-draft-text'
                                      : isInflow
                                        ? tx.paymentMode === 'CASH'
                                          ? 'bg-secondary-fixed/60 text-secondary'
                                          : 'bg-status-confirmed-bg text-status-confirmed-text'
                                        : 'bg-status-shortfall-bg text-status-shortfall-text'
                                  }`}
                                >
                                  {isHousehold ? (
                                    <Lock className="w-3.5 h-3.5" />
                                  ) : isInflow ? (
                                    <ArrowDownLeft className="w-3.5 h-3.5" />
                                  ) : (
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-on-surface text-[13px] truncate max-w-[190px]">
                                    {tx.description}
                                  </p>
                                  <p className="text-[11px] text-outline mt-0.5 truncate max-w-[190px]">
                                    {tx.categoryName}
                                    {tx.isReversal ? ' · Reversal' : ''}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-2.5 whitespace-nowrap">
                              <p className="font-semibold text-on-surface tabular-nums">
                                {tx.entryDate}
                              </p>
                              <p className="text-[10px] text-outline mt-0.5">{tx.provenance}</p>
                            </td>
                            <td className="py-3 px-2.5 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface border border-outline-border/70 text-[11px] font-medium text-on-surface">
                                {tx.paymentMode === 'UPI' ? (
                                  <QrCode className="w-3 h-3 text-primary-container" />
                                ) : tx.paymentMode === 'CASH' ? (
                                  <Banknote className="w-3 h-3 text-secondary" />
                                ) : (
                                  <Landmark className="w-3 h-3 text-outline" />
                                )}
                                <span>
                                  {tx.paymentMode === 'BANK_TRANSFER'
                                    ? 'Bank'
                                    : tx.paymentMode === 'CASH'
                                      ? 'Cash'
                                      : tx.paymentMode}
                                </span>
                              </span>
                            </td>
                            <td className="py-3 px-2.5 whitespace-nowrap">
                              {isReversed ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-draft-bg text-status-draft-text text-[11px] font-semibold">
                                  Reversed
                                </span>
                              ) : isHousehold ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-draft-bg text-status-draft-text text-[11px] font-semibold">
                                  <Lock className="w-3 h-3" />
                                  Private
                                </span>
                              ) : tx.provenance === 'CONFIRMED' || tx.paymentMode === 'UPI' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-[11px] font-semibold">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Confirmed
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-reported-bg text-status-reported-text text-[11px] font-semibold">
                                  <span className="w-1.5 h-1.5 rounded-full bg-status-reported-text" />
                                  Logged
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-2.5 text-right whitespace-nowrap">
                              <span
                                className={`font-display text-sm font-bold tabular-nums ${
                                  isHousehold
                                    ? 'text-outline'
                                    : isInflow
                                      ? 'text-status-confirmed-text'
                                      : 'text-error-crimson'
                                }`}
                              >
                                {isInflow
                                  ? tx.isReversal
                                    ? '-'
                                    : '+'
                                  : tx.isReversal
                                    ? '+'
                                    : '-'}
                                {formatPaise(tx.amountPaise)}
                              </span>
                            </td>
                            <td className="py-3 px-2.5 text-right whitespace-nowrap">
                              {tx.status === 'POSTED' && !tx.isReversal && (
                                <button
                                  type="button"
                                  onClick={() => handleReverseTx(tx.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-on-surface-variant hover:text-error-crimson hover:bg-status-shortfall-bg transition-colors"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Reverse</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 bg-surface rounded-xl px-4 py-3 text-xs text-outline border border-outline-border/60">
                <span>
                  Showing {filteredTransactions.length} entries · Reversal-safe immutable ledger
                  (loan disbursals isolated)
                </span>
                <span
                  className={`font-semibold ${
                    effectiveSyncStatus === 'OFFLINE'
                      ? 'text-status-reported-text'
                      : effectiveSyncStatus === 'ERROR'
                        ? 'text-status-shortfall-text'
                        : 'text-status-confirmed-text'
                  }`}
                >
                  {effectiveSyncStatus === 'OFFLINE'
                    ? 'Offline Mode — Cached Ledger'
                    : effectiveSyncStatus === 'ERROR'
                      ? 'PostgreSQL Sync Paused'
                      : 'PostgreSQL Sync Active'}
                </span>
              </div>
            </div>
          )}

          {/* VIEW B: CREDIT RECEIVABLES */}
          {view === 'RECEIVABLES' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-outline-border">
                <div>
                  <h2 className="font-display text-base font-bold text-on-surface">
                    Credit Sales / Receivables Tracker (Udhaar)
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Customer credit stays separated from collected cash &amp; UPI until received.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-status-reported-bg text-status-reported-text text-xs font-semibold tabular-nums">
                  {pendingReceivablesCount} pending
                </span>
              </div>

              {receivables.length === 0 ? (
                <p className="text-xs text-on-surface-variant py-6 text-center bg-surface rounded-xl border border-outline-border/60">
                  No credit receivables recorded yet. Use &ldquo;Add Entry&rdquo; with Payment Mode
                  = CREDIT to log customer udhaar.
                </p>
              ) : (
                <div className="divide-y divide-outline-border">
                  {receivables.map((rec) => (
                    <div
                      key={rec.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-on-surface">{rec.customerName}</p>
                        <p className="text-xs text-outline mt-0.5">
                          {rec.invoiceRef || 'Credit Note'} · Expected {rec.expectedDate} ·{' '}
                          <span
                            className={`font-semibold ${
                              rec.status === 'PENDING'
                                ? 'text-status-reported-text'
                                : 'text-status-confirmed-text'
                            }`}
                          >
                            {rec.status}
                          </span>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-display text-sm font-bold tabular-nums text-on-surface">
                          {formatPaise(rec.amountPaise)}
                        </span>
                        {rec.status === 'PENDING' && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCollectReceivable(rec.id, 'UPI')}
                              className="min-h-[36px] px-3 py-1 text-xs font-semibold text-status-confirmed-text bg-status-confirmed-bg hover:bg-primary-fixed rounded-full transition-colors"
                            >
                              Mark UPI
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCollectReceivable(rec.id, 'CASH')}
                              className="min-h-[36px] px-3 py-1 text-xs font-semibold text-on-surface bg-surface hover:bg-surface-container-high border border-outline-border rounded-full transition-colors"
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
          )}

          {/* VIEW C: SUPPLIER PAYABLES & COMMITMENTS */}
          {view === 'PAYABLES' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <div className="xl:col-span-7 space-y-3">
                <div className="pb-3 border-b border-outline-border">
                  <h2 className="font-display text-base font-bold text-on-surface">
                    Upcoming Supplier Payables &amp; Commitments
                  </h2>
                  <p className="text-xs text-on-surface-variant">
                    Track vendor obligations that reserve working capital before debt service.
                  </p>
                </div>
                <div className="divide-y divide-outline-border">
                  {payables.map((p) => (
                    <div
                      key={p.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div>
                        <p className="text-sm font-bold text-on-surface">{p.supplierName}</p>
                        <p className="text-xs text-outline mt-0.5">
                          {p.categoryName} · Due {p.dueDate} ·{' '}
                          {p.isEssential ? 'Essential' : 'Flexible'} ·{' '}
                          <span className="font-semibold text-on-surface-variant">{p.status}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-display text-sm font-bold tabular-nums text-on-surface">
                          {formatPaise(p.amountPaise)}
                        </span>
                        {p.status === 'OPEN' && (
                          <button
                            type="button"
                            onClick={() => handleSettlePayable(p.id)}
                            className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full transition-colors"
                          >
                            Mark Paid
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {payables.length === 0 && (
                    <p className="py-6 text-xs text-outline">No open supplier payables recorded.</p>
                  )}
                </div>
              </div>

              <div className="xl:col-span-5 bg-surface border border-outline-border rounded-xl p-4 space-y-3">
                <h3 className="font-display text-sm font-bold text-on-surface">
                  Add Supplier Payable
                </h3>
                <form onSubmit={handleCreatePayable} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                      Supplier Name
                    </label>
                    <input
                      type="text"
                      required
                      value={payableSupplier}
                      onChange={(e) => setPayableSupplier(e.target.value)}
                      placeholder="e.g., Surat Zari Wholesale"
                      className="w-full min-h-[42px] px-3 py-2 text-xs bg-surface-container-lowest border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                        Amount (₹)
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={payableAmount}
                        onChange={(e) => setPayableAmount(e.target.value)}
                        placeholder="2500"
                        className="w-full min-h-[42px] px-3 py-2 text-xs tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                        Due Date
                      </label>
                      <input
                        type="date"
                        required
                        value={payableDueDate}
                        onChange={(e) => setPayableDueDate(e.target.value)}
                        className="w-full min-h-[42px] px-2.5 py-2 text-xs tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                      Category
                    </label>
                    <input
                      type="text"
                      value={payableCategory}
                      onChange={(e) => setPayableCategory(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 text-xs bg-surface-container-lowest border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[42px] py-2 text-xs font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full transition-colors"
                  >
                    Save Commitment
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* VIEW D: DAILY CLOSE (PHYSICAL CASH BOX RECONCILIATION) */}
          {view === 'DAILY_CLOSE' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-6 space-y-4">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="w-5 h-5 text-primary-container" />
                  <h2 className="font-display text-base font-bold text-on-surface">
                    End-of-Day Physical Cash Box Count
                  </h2>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Count only physical notes &amp; coins inside your shop drawer. UPI sales settle
                  directly to bank and are strictly excluded from this expected cash drawer balance.
                </p>

                <div className="p-4 bg-surface border border-outline-border rounded-xl flex items-center justify-between">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Expected Physical Cash in Drawer
                  </span>
                  <span className="font-display text-xl font-extrabold tabular-nums text-primary">
                    {formatPaise(Math.max(0, metrics.expectedCashDrawerPaise))}
                  </span>
                </div>

                <form onSubmit={handleDailyClose} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                        Close Date
                      </label>
                      <input
                        type="date"
                        required
                        value={closeDate}
                        onChange={(e) => setCloseDate(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 text-xs tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-on-surface-variant mb-1">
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
                        className="w-full min-h-[42px] px-3 py-2 text-xs tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                      Variance Note (optional)
                    </label>
                    <input
                      type="text"
                      value={closeNotes}
                      onChange={(e) => setCloseNotes(e.target.value)}
                      placeholder="e.g., Small loose change difference"
                      className="w-full min-h-[42px] px-3 py-2 text-xs bg-surface-container-lowest border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingClose}
                    className="w-full min-h-[44px] py-2.5 text-xs font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full transition-colors disabled:opacity-60"
                  >
                    {savingClose ? 'Saving Daily Close...' : 'Save Daily Close Reconciliation'}
                  </button>
                </form>
              </div>

              <div className="xl:col-span-6 bg-surface border border-outline-border rounded-xl p-4 space-y-3">
                <h3 className="font-display text-sm font-bold text-on-surface pb-2.5 border-b border-outline-border">
                  Recent Daily Close History
                </h3>
                <div className="divide-y divide-outline-border">
                  {dailyCloses.map((dc) => (
                    <div key={dc.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-bold text-on-surface tabular-nums">{dc.closeDate}</p>
                        <p className="text-outline mt-0.5">
                          Expected {formatPaise(dc.expectedCashPaise)} · Counted{' '}
                          {formatPaise(dc.countedCashPaise)}
                          {dc.notes ? ` · ${dc.notes}` : ''}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full font-semibold tabular-nums whitespace-nowrap ${
                          dc.variancePaise >= 0
                            ? 'bg-status-confirmed-bg text-status-confirmed-text'
                            : 'bg-status-shortfall-bg text-status-shortfall-text'
                        }`}
                      >
                        {dc.variancePaise === 0
                          ? 'Matched ₹0'
                          : `${dc.variancePaise > 0 ? '+' : ''}${formatPaise(dc.variancePaise)}`}
                      </span>
                    </div>
                  ))}
                  {dailyCloses.length === 0 && (
                    <p className="py-6 text-xs text-outline">No daily closes recorded yet.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right 3 Cols: Drawer Float Card + Quick Cash Action Block */}
        <div className="lg:col-span-3 flex flex-col gap-5">
          {/* Drawer Float Breakdown Card */}
          <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-border/80 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Banknote className="w-5 h-5 text-primary-container" />
                <span className="font-display text-sm font-bold text-on-surface">Drawer Float</span>
              </div>
              <span className="text-[11px] font-semibold text-outline">Cash-Only</span>
            </div>

            <div className="bg-surface rounded-xl p-3.5 space-y-2.5 border border-outline-border/60 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-on-surface-variant">Opening Float</span>
                {isInitialHydrating ? (
                  <span className="inline-block h-4 w-16 rounded bg-surface-container-high animate-pulse" />
                ) : (
                  <span className="font-semibold text-on-surface tabular-nums">
                    {formatPaise(metrics.openingCashPaise)}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-on-surface-variant">Cash Counter Sales</span>
                {isInitialHydrating ? (
                  <span className="inline-block h-4 w-16 rounded bg-surface-container-high animate-pulse" />
                ) : (
                  <span className="font-semibold text-status-confirmed-text tabular-nums">
                    +{formatPaise(metrics.cashInflowsPaise)}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-on-surface-variant">Cash Outflows &amp; Draws</span>
                {isInitialHydrating ? (
                  <span className="inline-block h-4 w-16 rounded bg-surface-container-high animate-pulse" />
                ) : (
                  <span className="font-semibold text-error-crimson tabular-nums">
                    -{formatPaise(metrics.cashOutflowsPaise)}
                  </span>
                )}
              </div>
              <div className="h-px bg-outline-border my-1" />
              <div className="flex items-center justify-between">
                <span className="font-bold text-on-surface">Expected Drawer</span>
                {isInitialHydrating ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-outline">
                    <span className="inline-block h-5 w-16 rounded bg-surface-container-high animate-pulse" />
                    <span>Loading...</span>
                  </span>
                ) : (
                  <span className="font-display text-base font-extrabold text-primary-container tabular-nums">
                    {formatPaise(Math.max(0, metrics.expectedCashDrawerPaise))}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setView('DAILY_CLOSE')}
              className="w-full min-h-[40px] py-2 rounded-full bg-surface hover:bg-surface-container-high border border-outline-border text-on-surface text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5"
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-primary-container" />
              <span>Update Float Count</span>
            </button>
          </div>

          {/* Quick Cash Action Block */}
          <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-border/80 shadow-[0_18px_38px_-12px_rgba(11,16,33,0.06)] space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-display text-sm font-bold text-on-surface">
                Quick Cash Action
              </span>
              <span className="px-2 py-0.5 rounded-full bg-status-confirmed-bg text-status-confirmed-text text-[10px] font-bold">
                Instant
              </span>
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              Log sales, stock purchases, or private household draws with automatic UPI / Cash
              segregation.
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => openAddModal('INCOME')}
                className="w-full min-h-[44px] bg-primary-container hover:bg-primary-deep text-on-primary rounded-full flex items-center justify-center gap-2 text-xs font-semibold shadow-sm transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Add Ledger Entry</span>
              </button>
              <button
                type="button"
                onClick={() => openAddModal('BUSINESS_EXPENSE')}
                className="w-full min-h-[42px] bg-surface hover:bg-surface-container-high border border-outline-border text-on-surface rounded-full flex items-center justify-center gap-2 text-xs font-semibold transition-colors"
              >
                <Receipt className="w-4 h-4 text-secondary" />
                <span>Log Expense / Draw</span>
              </button>
            </div>

            <div className="p-3 bg-surface rounded-xl border border-outline-border/70 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-status-confirmed-bg text-status-confirmed-text flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-on-surface">Household Firewall On</p>
                <p className="text-[11px] text-outline leading-snug whitespace-normal">
                  Personal draws masked from lenders
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* GUIDED 3-STEP ADD ENTRY MODAL */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-midnight-surface/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!submittingEntry) closeAddModal();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-entry-modal-title"
            className="bg-surface-container-lowest border border-outline-border rounded-2xl max-w-lg w-full p-6 space-y-5 max-h-[92vh] overflow-y-auto shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3.5 border-b border-outline-border">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-container">
                  Step {addStep} of 3 · Direct Ledger
                </p>
                <h3
                  id="add-entry-modal-title"
                  className="font-display text-lg font-bold text-on-surface mt-0.5"
                >
                  {addStep === 1
                    ? 'Choose Entry Type'
                    : addStep === 2
                      ? 'Enter Transaction Details'
                      : 'Review Classification & Save'}
                </h3>
              </div>
              <button
                type="button"
                disabled={submittingEntry}
                onClick={() => {
                  if (!submittingEntry) closeAddModal();
                }}
                className="p-2 rounded-full text-outline hover:text-on-surface hover:bg-surface disabled:opacity-50"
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
                        ? 'border-primary-container bg-status-confirmed-bg'
                        : 'border-outline-border hover:border-primary-container bg-surface-container-lowest'
                    }`}
                  >
                    <p className="text-sm font-bold text-on-surface">{opt.title}</p>
                    <p className="text-xs text-on-surface-variant mt-0.5">{opt.desc}</p>
                  </button>
                ))}
              </div>
            )}

            {addStep === 2 && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1">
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
                      className="w-full min-h-[44px] px-3 py-2 text-sm tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {[100, 500, 1000, 5000].map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setAmountRupees(String((Number(amountRupees) || 0) + chip))}
                          className="px-2 py-0.5 rounded-full bg-surface-container-low hover:bg-primary-fixed/40 text-[11px] font-semibold tabular-nums text-primary-container"
                        >
                          +₹{chip.toLocaleString('en-IN')}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm tabular-nums bg-surface-container-lowest border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Payment Mode
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {(['UPI', 'CASH', 'BANK_TRANSFER', 'CREDIT'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMode(m)}
                        className={`min-h-[40px] px-2 py-1.5 text-xs font-semibold rounded-xl border transition-colors ${
                          paymentMode === m
                            ? 'bg-primary-container text-on-primary border-primary-container'
                            : 'bg-surface text-on-surface-variant border-outline-border hover:border-primary-container'
                        }`}
                      >
                        {m === 'BANK_TRANSFER' ? 'Bank' : m}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Category
                  </label>
                  <select
                    value={categoryName}
                    onChange={(e) => setCategoryName(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-outline-border rounded-xl bg-surface-container-lowest focus:outline-none focus:border-primary-container"
                  >
                    {CATEGORY_SUGGESTIONS[entryType].map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Description
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g., Festival saree orders"
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-surface-container-lowest border border-outline-border rounded-xl focus:outline-none focus:border-primary-container"
                  />
                </div>

                {entryType === 'INCOME' && paymentMode === 'CREDIT' && (
                  <div className="grid grid-cols-2 gap-3 p-3 bg-surface border border-outline-border rounded-xl">
                    <div>
                      <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                        Credit Customer Name
                      </label>
                      <input
                        type="text"
                        value={creditCustomerName}
                        onChange={(e) => setCreditCustomerName(e.target.value)}
                        placeholder="Customer name"
                        className="w-full min-h-[40px] px-2.5 py-1.5 text-xs bg-surface-container-lowest border border-outline-border rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                        Expected Collection Date
                      </label>
                      <input
                        type="date"
                        value={creditExpectedDate}
                        onChange={(e) => setCreditExpectedDate(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 text-xs tabular-nums bg-surface-container-lowest border border-outline-border rounded-lg"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Anomaly / Context Note (optional)
                  </label>
                  <input
                    type="text"
                    value={anomalyNote}
                    onChange={(e) => setAnomalyNote(e.target.value)}
                    placeholder="e.g., Heavy rain reduced afternoon footfall"
                    className="w-full min-h-[40px] px-3 py-1.5 text-xs bg-surface-container-lowest border border-outline-border rounded-xl"
                  />
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setAddStep(1)}
                    className="min-h-[44px] px-3 py-2 text-xs font-semibold text-on-surface-variant hover:text-on-surface inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    disabled={!amountRupees || Number(amountRupees) <= 0}
                    onClick={() => setAddStep(3)}
                    className="min-h-[44px] px-5 py-2 text-xs font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <span>Review Classification</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {addStep === 3 && (
              <div className="space-y-4">
                <div className="p-4 bg-surface border border-outline-border rounded-xl space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-outline">Ledger Bucket</span>
                    <span className="font-bold text-on-surface">{entryType}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-outline">Amount</span>
                    <span className="font-bold tabular-nums text-on-surface">
                      ₹{Number(amountRupees || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-outline">Channel &amp; Provenance</span>
                    <span className="font-semibold text-on-surface">
                      {paymentMode} · {paymentMode === 'UPI' ? 'CONFIRMED' : 'MANUAL'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-outline">Category &amp; Date</span>
                    <span className="font-semibold text-on-surface">
                      {categoryName} · {entryDate}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-outline">Lender Sharing Impact</span>
                    <span className="font-semibold text-status-confirmed-text">
                      {entryType === 'HOUSEHOLD_DRAW'
                        ? 'Private (Redacted from Lender)'
                        : 'Included in Consented Aggregates'}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-status-confirmed-bg border border-primary-fixed rounded-xl text-xs text-status-confirmed-text flex items-start gap-2">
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
                    className="min-h-[44px] px-3 py-2 text-xs font-semibold text-on-surface-variant inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Edit Details</span>
                  </button>
                  <button
                    type="button"
                    disabled={submittingEntry}
                    onClick={handleSaveEntry}
                    className="min-h-[44px] px-5 py-2 text-xs font-semibold text-on-primary bg-primary-container hover:bg-primary-deep rounded-full disabled:opacity-60"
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

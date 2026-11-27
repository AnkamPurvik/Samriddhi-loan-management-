import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FilePlus2,
  Filter,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  UserCog,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useSamriddhi } from '../context/SamriddhiContext';
import {
  CollateralType,
  LoanStatus,
  LoanStructureType,
  PaymentMode,
  RepaymentStatus,
  RiskAlertLevel,
  TransactionCategory,
  TransactionType,
} from '../types/domain';
import {
  calculateFiveCsScorecard,
  calculateLoanDisclosure,
  formatINR,
  generateDenialRecoveryPlan,
} from '../utils/calculations';
import { HELP_TOOLTIPS, HelpTooltip } from './HelpTooltip';
import { ProfileSettingsView } from './ProfileSettingsView';

export const VendorPortal: React.FC = () => {
  const {
    currentUser,
    route,
    navigate,
    getTransactionsByUserId,
    getLoansByUserId,
    vendorFinancials,
    currentVendorConsent,
    vendorAuditLogs,
    addTransaction,
    applyForLoan,
    payInstallment,
    requestInstallmentGrace,
    toggleConsentPermission,
  } = useSamriddhi();

  // Modal states (Strictly Direct Logging: Single Item Entry & Direct Daily Sheet — No Reverse Drawer Math)
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalTab, setTxModalTab] = useState<'QUICK_ENTRY' | 'DAILY_SHEET'>('QUICK_ENTRY');
  const [loanModalOpen, setLoanModalOpen] = useState(false);

  // Ledger filtering state
  const [ledgerFilter, setLedgerFilter] = useState<
    'ALL' | 'UPI' | 'CASH' | 'STOCK' | 'RENT' | 'HOUSEHOLD' | 'LOAN_LIABILITY'
  >('ALL');
  const [ledgerSearch, setLedgerSearch] = useState('');

  // Tab 1: Single Entry form state
  const [txAmount, setTxAmount] = useState('');
  const [txDescription, setTxDescription] = useState('');
  const [txAnomalyNote, setTxAnomalyNote] = useState('');
  const [txType, setTxType] = useState<TransactionType>(TransactionType.BUSINESS_EXPENSE);
  const [txCategory, setTxCategory] = useState<TransactionCategory>('Stock/Raw Materials');
  const [txPaymentMode, setTxPaymentMode] = useState<PaymentMode>(PaymentMode.CASH);
  const [txIsHousehold, setTxIsHousehold] = useState(false);
  const [txError, setTxError] = useState('');

  // Tab 2: Direct Daily Expense & Sales Sheet (Real-world itemized vendor logging)
  const [sheetCashSales, setSheetCashSales] = useState('');
  const [sheetUpiSales, setSheetUpiSales] = useState('');
  const [sheetStockAmt, setSheetStockAmt] = useState('');
  const [sheetStockMode, setSheetStockMode] = useState<PaymentMode>(PaymentMode.CASH);
  const [sheetTransportAmt, setSheetTransportAmt] = useState('');
  const [sheetTransportMode, setSheetTransportMode] = useState<PaymentMode>(PaymentMode.CASH);
  const [sheetFoodMiscAmt, setSheetFoodMiscAmt] = useState('');
  const [sheetFoodMiscMode, setSheetFoodMiscMode] = useState<PaymentMode>(PaymentMode.CASH);
  const [sheetRentBillsAmt, setSheetRentBillsAmt] = useState('');
  const [sheetRentBillsMode, setSheetRentBillsMode] = useState<PaymentMode>(PaymentMode.UPI);
  const [sheetHomeDrawAmt, setSheetHomeDrawAmt] = useState('');
  const [sheetHomeDrawMode, setSheetHomeDrawMode] = useState<PaymentMode>(PaymentMode.CASH);
  const [sheetError, setSheetError] = useState('');

  // Apply for Loan form state (with Structure, Collateral, Itemized Use-of-Funds, & Smart Disclosure Box)
  const [loanPurpose, setLoanPurpose] = useState('');
  const [loanAmount, setLoanAmount] = useState('20000');
  const [loanTenure, setLoanTenure] = useState('6');
  const [loanLender, setLoanLender] = useState('Janakalyan Mahila Sahakari Bank');
  const [loanStructure, setLoanStructure] = useState<LoanStructureType>('MICROLOAN');
  const [collateralType, setCollateralType] = useState<CollateralType>('UNSECURED');
  const [collateralDescription, setCollateralDescription] = useState('');
  const [uofEquipment, setUofEquipment] = useState('8000');
  const [uofInventory, setUofInventory] = useState('9000');
  const [uofBuffer, setUofBuffer] = useState('3000');
  const [loanError, setLoanError] = useState('');

  // Expanded loan schedule state
  const [expandedLoanIds, setExpandedLoanIds] = useState<Record<string, boolean>>({});

  // Strictly scoped queries by userId
  const vendorTransactions = useMemo(
    () => (currentUser ? getTransactionsByUserId(currentUser.userId) : []),
    [currentUser, getTransactionsByUserId]
  );

  const vendorLoans = useMemo(
    () => (currentUser ? getLoansByUserId(currentUser.userId) : []),
    [currentUser, getLoansByUserId]
  );

  const fiveCsScorecard = useMemo(
    () =>
      calculateFiveCsScorecard(
        vendorFinancials,
        vendorLoans,
        currentUser?.operatingYears ?? 1,
        currentUser?.initialWorkingCapital ?? 0
      ),
    [vendorFinancials, vendorLoans, currentUser]
  );

  const filteredTransactions = useMemo(() => {
    return vendorTransactions.filter((tx) => {
      if (ledgerFilter === 'UPI' && tx.paymentMode !== PaymentMode.UPI) return false;
      if (ledgerFilter === 'CASH' && tx.paymentMode !== PaymentMode.CASH) return false;
      if (
        ledgerFilter === 'STOCK' &&
        tx.category !== 'Stock Purchase' &&
        tx.category !== 'Stock/Raw Materials' &&
        tx.category !== 'Daily Stock Batch'
      ) {
        return false;
      }
      if (
        ledgerFilter === 'RENT' &&
        tx.category !== 'Shop Rent' &&
        tx.category !== 'Shop Rent/Fee' &&
        tx.category !== 'Electricity & Utility' &&
        tx.category !== 'Electricity/Fuel'
      ) {
        return false;
      }
      if (
        ledgerFilter === 'HOUSEHOLD' &&
        !tx.isHouseholdDraw &&
        tx.type !== TransactionType.HOUSEHOLD_DRAW
      ) {
        return false;
      }
      if (
        ledgerFilter === 'LOAN_LIABILITY' &&
        tx.type !== TransactionType.LOAN_DISBURSAL &&
        tx.type !== TransactionType.LOAN_REPAYMENT
      ) {
        return false;
      }
      if (ledgerSearch.trim()) {
        const q = ledgerSearch.toLowerCase();
        return (
          tx.description.toLowerCase().includes(q) ||
          tx.category.toLowerCase().includes(q) ||
          tx.paymentMode.toLowerCase().includes(q) ||
          (tx.anomalyNote && tx.anomalyNote.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [vendorTransactions, ledgerFilter, ledgerSearch]);

  const nextUpcomingInstallment = useMemo(() => {
    for (const loan of vendorLoans) {
      if (loan.status === LoanStatus.DISBURSED) {
        const inst = loan.schedule.find(
          (s) => s.status === RepaymentStatus.UPCOMING || s.status === RepaymentStatus.OVERDUE
        );
        if (inst) return { loan, inst };
      }
    }
    return null;
  }, [vendorLoans]);

  /**
   * CHART INTEGRITY INVARIANT:
   * Strictly plots earned operational revenue (`TransactionType.INCOME`) against operating expenses
   * and debt obligations. NEVER plots `TransactionType.LOAN_DISBURSAL` as an income spike!
   */
  const chartData = useMemo(() => {
    const operationalTxs = vendorTransactions.filter(
      (tx) =>
        tx.type === TransactionType.INCOME || tx.type === TransactionType.BUSINESS_EXPENSE
    );
    if (operationalTxs.length === 0) {
      return [];
    }
    const groupedByDate: Record<string, { income: number; operatingExpense: number }> = {};
    for (const tx of operationalTxs) {
      const label = tx.date.slice(5); // MM-DD
      if (!groupedByDate[label]) {
        groupedByDate[label] = { income: 0, operatingExpense: 0 };
      }
      if (tx.type === TransactionType.INCOME) {
        groupedByDate[label].income += tx.amount;
      } else if (tx.type === TransactionType.BUSINESS_EXPENSE) {
        groupedByDate[label].operatingExpense += tx.amount;
      }
    }

    return Object.entries(groupedByDate)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, vals]) => ({
        day,
        income: vals.income,
        operatingExpense: vals.operatingExpense,
        debtObligation: vendorFinancials.upcoming7DayDues,
      }));
  }, [vendorTransactions, vendorFinancials.upcoming7DayDues]);

  const liveLoanDisclosure = useMemo(() => {
    const principal = Math.max(0, Number(loanAmount) || 0);
    const months = Math.max(1, Number(loanTenure) || 6);
    const rate = loanLender.includes('Pragati') ? 16.5 : 17.5;
    return calculateLoanDisclosure(principal, rate, months, 2.0);
  }, [loanAmount, loanTenure, loanLender]);

  if (!currentUser) return null;

  const toggleLoanExpand = (id: string) => {
    setExpandedLoanIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openQuickEntryModal = (initialType: TransactionType = TransactionType.BUSINESS_EXPENSE) => {
    setTxModalTab('QUICK_ENTRY');
    setTxType(initialType);
    if (initialType === TransactionType.INCOME) {
      setTxIsHousehold(false);
      setTxCategory('Daily Sales');
      setTxPaymentMode(PaymentMode.UPI);
    } else if (initialType === TransactionType.HOUSEHOLD_DRAW) {
      setTxIsHousehold(true);
      setTxCategory('Home Food / Groceries');
      setTxPaymentMode(PaymentMode.CASH);
    } else {
      setTxIsHousehold(false);
      setTxCategory('Stock/Raw Materials');
      setTxPaymentMode(PaymentMode.CASH);
    }
    setTxError('');
    setTxModalOpen(true);
  };

  const openDailySheetModal = () => {
    setTxModalTab('DAILY_SHEET');
    setSheetError('');
    setTxModalOpen(true);
  };

  const handleQuickChipAdd = (increment: number) => {
    const current = Number(txAmount) || 0;
    setTxAmount(String(current + increment));
    setTxError('');
  };

  const handleCreateTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmt = Number(txAmount);
    if (!numericAmt || numericAmt <= 0) {
      setTxError('Please enter or tap a valid amount greater than ₹0.');
      return;
    }

    const effectiveType = txIsHousehold ? TransactionType.HOUSEHOLD_DRAW : txType;
    const defaultLabel =
      effectiveType === TransactionType.HOUSEHOLD_DRAW
        ? `${txCategory} (Family Withdrawal)`
        : effectiveType === TransactionType.BUSINESS_EXPENSE
          ? `${txCategory} — Shop Expense`
          : `${txCategory} — Shop Sale`;

    const finalDescription = txDescription.trim() || defaultLabel;

    await addTransaction({
      description: finalDescription,
      amount: numericAmt,
      type: effectiveType,
      category: txCategory,
      paymentMode: txPaymentMode,
      isHouseholdDraw: effectiveType === TransactionType.HOUSEHOLD_DRAW,
      anomalyNote: txAnomalyNote.trim() || undefined,
      isAnomalyFlagged: Boolean(txAnomalyNote.trim()),
    });

    setTxAmount('');
    setTxDescription('');
    setTxAnomalyNote('');
    setTxError('');
    setTxModalOpen(false);
  };

  // Tab 2: Direct Daily Expense & Sales Sheet Calculations & Handlers
  const sheetCashSalesNum = Math.max(0, Number(sheetCashSales) || 0);
  const sheetUpiSalesNum = Math.max(0, Number(sheetUpiSales) || 0);
  const sheetStockNum = Math.max(0, Number(sheetStockAmt) || 0);
  const sheetTransportNum = Math.max(0, Number(sheetTransportAmt) || 0);
  const sheetFoodMiscNum = Math.max(0, Number(sheetFoodMiscAmt) || 0);
  const sheetRentBillsNum = Math.max(0, Number(sheetRentBillsAmt) || 0);
  const sheetHomeDrawNum = Math.max(0, Number(sheetHomeDrawAmt) || 0);

  const sheetTotalSales = sheetCashSalesNum + sheetUpiSalesNum;
  const sheetTotalShopExpenses =
    sheetStockNum + sheetTransportNum + sheetFoodMiscNum + sheetRentBillsNum;
  const sheetTotalOutflow = sheetTotalShopExpenses + sheetHomeDrawNum;
  const sheetNetImpact = sheetTotalSales - sheetTotalOutflow;

  const handleLoadVendorSheetExample = () => {
    setSheetCashSales('');
    setSheetUpiSales('');
    setSheetStockAmt('400');
    setSheetStockMode(PaymentMode.CASH);
    setSheetTransportAmt('100');
    setSheetTransportMode(PaymentMode.CASH);
    setSheetFoodMiscAmt('200');
    setSheetFoodMiscMode(PaymentMode.CASH);
    setSheetRentBillsAmt('');
    setSheetHomeDrawAmt('');
    setSheetError('');
  };

  const handleSaveDailySheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sheetTotalSales === 0 && sheetTotalOutflow === 0) {
      setSheetError('Please enter at least one daily expense or sale item to save.');
      return;
    }

    if (sheetCashSalesNum > 0) {
      await addTransaction({
        description: 'Daily Cash Counter Sales (Physical Drawer)',
        amount: sheetCashSalesNum,
        type: TransactionType.INCOME,
        category: 'Daily Sales',
        paymentMode: PaymentMode.CASH,
        isHouseholdDraw: false,
      });
    }

    if (sheetUpiSalesNum > 0) {
      await addTransaction({
        description: 'Daily UPI QR Sales (Bank Account)',
        amount: sheetUpiSalesNum,
        type: TransactionType.INCOME,
        category: 'Daily Sales',
        paymentMode: PaymentMode.UPI,
        isHouseholdDraw: false,
      });
    }

    if (sheetStockNum > 0) {
      await addTransaction({
        description: 'Vegetables, Stock & Raw Materials',
        amount: sheetStockNum,
        type: TransactionType.BUSINESS_EXPENSE,
        category: 'Stock/Raw Materials',
        paymentMode: sheetStockMode,
        isHouseholdDraw: false,
      });
    }

    if (sheetTransportNum > 0) {
      await addTransaction({
        description: 'Petrol, Auto & Transport',
        amount: sheetTransportNum,
        type: TransactionType.BUSINESS_EXPENSE,
        category: 'Transport',
        paymentMode: sheetTransportMode,
        isHouseholdDraw: false,
      });
    }

    if (sheetFoodMiscNum > 0) {
      await addTransaction({
        description: 'Tea, Lunch & Daily Shop Sundries',
        amount: sheetFoodMiscNum,
        type: TransactionType.BUSINESS_EXPENSE,
        category: 'Daily Misc/Refreshments',
        paymentMode: sheetFoodMiscMode,
        isHouseholdDraw: false,
      });
    }

    if (sheetRentBillsNum > 0) {
      await addTransaction({
        description: 'Shop Rent, Electricity & Utility Bills',
        amount: sheetRentBillsNum,
        type: TransactionType.BUSINESS_EXPENSE,
        category: 'Electricity/Fuel',
        paymentMode: sheetRentBillsMode,
        isHouseholdDraw: false,
      });
    }

    if (sheetHomeDrawNum > 0) {
      await addTransaction({
        description: 'Home Groceries & Family Needs (Personal Withdrawal)',
        amount: sheetHomeDrawNum,
        type: TransactionType.HOUSEHOLD_DRAW,
        category: 'Home Food / Groceries',
        paymentMode: sheetHomeDrawMode,
        isHouseholdDraw: true,
      });
    }

    setSheetCashSales('');
    setSheetUpiSales('');
    setSheetStockAmt('');
    setSheetTransportAmt('');
    setSheetFoodMiscAmt('');
    setSheetRentBillsAmt('');
    setSheetHomeDrawAmt('');
    setSheetError('');
    setTxModalOpen(false);
  };

  const handleLoanAmountChange = (val: string) => {
    setLoanAmount(val);
    const num = Math.max(0, Number(val) || 0);
    const eq = Math.round(num * 0.4);
    const inv = Math.round(num * 0.45);
    const buf = Math.max(0, num - eq - inv);
    setUofEquipment(String(eq));
    setUofInventory(String(inv));
    setUofBuffer(String(buf));
    setLoanError('');
  };

  const handleCreateLoanApp = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(loanAmount);
    if (!loanPurpose.trim()) {
      setLoanError('Please specify the business purpose for this facility.');
      return;
    }
    if (!amt || amt < 5000) {
      setLoanError('Minimum microloan application amount is ₹5,000.');
      return;
    }

    const eqNum = Math.max(0, Number(uofEquipment) || 0);
    const invNum = Math.max(0, Number(uofInventory) || 0);
    const bufNum = Math.max(0, Number(uofBuffer) || 0);
    if (eqNum + invNum + bufNum !== amt) {
      setLoanError(
        `Itemized Use-of-Funds (${formatINR(eqNum + invNum + bufNum)}) must equal the Requested Principal (${formatINR(amt)}).`
      );
      return;
    }

    await applyForLoan({
      loanPurpose,
      requestedAmount: amt,
      tenureMonths: Number(loanTenure) || 6,
      lenderName: loanLender,
      loanStructure,
      collateralType,
      collateralDescription: collateralDescription.trim() || undefined,
      useOfFundsBreakdown: {
        equipmentAmount: eqNum,
        inventoryAmount: invNum,
        workingCapitalBufferAmount: bufNum,
      },
      processingFeePct: 2.0,
    });

    setLoanPurpose('');
    setLoanError('');
    setLoanModalOpen(false);
    navigate('/app/loans');
  };

  const activeDisbursedLoans = vendorLoans.filter((l) => l.status === LoanStatus.DISBURSED);
  const rejectedLoans = vendorLoans.filter((l) => l.status === LoanStatus.REJECTED);

  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (vendorFinancials.installmentReadinessPct / 100) * circumference;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24 md:pb-12">
      {/* Dynamic Business Header & Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 mb-8 border-b border-[#E5E3DC]">
        <div>
          <p className="text-xs text-[#5A655E]">
            {currentUser.businessCategory} · {currentUser.location} · {currentUser.badgeCode}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#17211C] mt-0.5">
            {currentUser.businessName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openQuickEntryModal(TransactionType.BUSINESS_EXPENSE)}
            className="px-4 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>+ Record Daily Entry</span>
          </button>
          <button
            type="button"
            onClick={openDailySheetModal}
            className="px-3.5 py-2.5 text-xs font-semibold text-[#7C3A00] bg-[#FFF8F1] border border-[#F5D0A9] hover:border-[#D9822B] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Clock className="w-4 h-4 text-[#D9822B]" />
            <span>Fast Daily Expense Sheet</span>
          </button>
          <button
            type="button"
            onClick={() => setLoanModalOpen(true)}
            className="px-4 py-2.5 text-xs font-semibold text-[#0F4C3A] bg-white border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>Apply for Loan</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/profile')}
            className="px-3.5 py-2.5 text-xs font-semibold text-[#4A5550] bg-[#FBFBF9] border border-[#E5E3DC] hover:border-[#0F4C3A] hover:text-[#0F4C3A] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <UserCog className="w-4 h-4" />
            <span>Shop Settings</span>
          </button>
        </div>
      </div>

      {/* VIEW 6: PROFILE & SHOP SETTINGS */}
      {route === '/app/profile' && <ProfileSettingsView />}

      {/* VIEW 1: OVERVIEW */}
      {route === '/app/overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left 8 cols: Operational Cash in Business (Strictly Isolated from Disbursed Loan Capital) */}
            <div className="lg:col-span-8 bg-white border border-[#E5E3DC] rounded-xl p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-4 mb-2">
                  <span className="text-xs font-semibold text-[#0F4C3A] tracking-wider inline-flex items-center">
                    <span>Available Cash in Business (Earned Operational Surplus)</span>
                    <HelpTooltip
                      label="Available Cash in Business"
                      content={HELP_TOOLTIPS.availableCash}
                    />
                  </span>
                  <span className="text-xs text-[#5A655E]">Owner: {currentUser.name}</span>
                </div>

                <div className="flex flex-wrap items-baseline gap-4 my-3">
                  <motion.span
                    key={vendorFinancials.availableCash}
                    initial={{ opacity: 0.6, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`text-4xl sm:text-5xl font-bold font-mono-num tracking-tight ${
                      vendorFinancials.availableCash < 0 ? 'text-[#C62828]' : 'text-[#0F4C3A]'
                    }`}
                  >
                    {formatINR(vendorFinancials.availableCash)}
                  </motion.span>
                  <span className="text-xs text-[#5A655E]">
                    {vendorFinancials.availableCash < 0
                      ? 'CRITICAL_DEFICIT: Operating expenses + household draws exceeded earned income'
                      : `After isolating ${formatINR(vendorFinancials.totalHouseholdDraws)} in household draws`}
                    {currentUser.initialWorkingCapital !== 0
                      ? ` (includes ${formatINR(currentUser.initialWorkingCapital)} opening cash float)`
                      : ''}
                  </span>
                </div>

                {/* Explicit Separation of Physical Cash Box, UPI Bank Account, & Reserved Loan Capital Liability */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-4 p-3.5 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] text-xs">
                  <div className="flex flex-col justify-between">
                    <span className="text-[#4A5550] font-medium">
                      Physical Cash in Drawer:
                    </span>
                    <span className="font-mono-num font-bold text-sm text-[#17211C] mt-1">
                      {vendorFinancials.physicalCashBalance < 0
                        ? `₹0 (${formatINR(vendorFinancials.physicalCashBalance)} Udhaar)`
                        : formatINR(vendorFinancials.physicalCashBalance)}
                    </span>
                  </div>
                  <div className="flex flex-col justify-between sm:border-l sm:border-[#E5E3DC] sm:pl-3">
                    <span className="text-[#4A5550] font-medium">
                      UPI / Bank Account:
                    </span>
                    <span
                      className={`font-mono-num font-bold text-sm mt-1 ${
                        vendorFinancials.upiBankBalance < 0 ? 'text-[#C62828]' : 'text-[#0F4C3A]'
                      }`}
                    >
                      {formatINR(vendorFinancials.upiBankBalance)}
                    </span>
                  </div>
                  <div className="flex flex-col justify-between sm:border-l sm:border-[#E5E3DC] sm:pl-3">
                    <span className="text-[#4A5550] font-medium inline-flex items-center">
                      <span>Reserved Loan Funds:</span>
                      <HelpTooltip
                        label="Disbursed Loan Capital (Liability)"
                        content={HELP_TOOLTIPS.disbursedLoanCapital}
                      />
                    </span>
                    <span className="font-mono-num font-bold text-sm text-[#7C3A00] mt-1">
                      {formatINR(vendorFinancials.reservedLoanFunds)}{' '}
                      <span className="text-[10px] font-normal text-[#5A655E]">
                        (Liability · Not Income)
                      </span>
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[#4A5550] leading-relaxed max-w-2xl inline-flex flex-wrap items-center gap-1">
                  <span>
                    Net Business Cash Flow ({formatINR(vendorFinancials.netBusinessCashFlow)} ={' '}
                    {formatINR(vendorFinancials.totalBusinessIncome)} Earned Sales &minus;{' '}
                    {formatINR(vendorFinancials.totalBusinessExpenses)} Operating Expenses)
                  </span>
                  <HelpTooltip
                    label="Net Business Cash Flow"
                    content={HELP_TOOLTIPS.netBusinessCashFlow}
                  />
                  <span>
                    &minus; Household Draws ({formatINR(vendorFinancials.totalHouseholdDraws)}).
                  </span>
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6 pt-6 border-t border-[#E5E3DC]">
                <div>
                  <p className="text-xs text-[#5A655E] inline-flex items-center">
                    <span>Earned Business Income</span>
                    <HelpTooltip
                      label="UPI vs Cash Split"
                      content={HELP_TOOLTIPS.upiVsCashSplit}
                    />
                  </p>
                  <p className="text-xl font-bold text-[#2E7D32] font-mono-num mt-1">
                    +{formatINR(vendorFinancials.totalBusinessIncome)}
                  </p>
                  <p className="text-[11px] text-[#5A655E] mt-0.5">
                    {vendorFinancials.operationalTxCount > 0
                      ? `${formatINR(vendorFinancials.upiIncome)} UPI Bank · ${formatINR(vendorFinancials.cashIncome)} Cash Box`
                      : 'No earned sales logged yet'}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[#5A655E] inline-flex items-center">
                    <span>Operating Business Expenses</span>
                    <HelpTooltip
                      label="Operating Business Expenses"
                      content={HELP_TOOLTIPS.operatingExpenses}
                    />
                  </p>
                  <p className="text-xl font-bold text-[#17211C] font-mono-num mt-1">
                    -{formatINR(vendorFinancials.totalBusinessExpenses)}
                  </p>
                  <p
                    className={`text-[11px] mt-0.5 font-medium ${
                      vendorFinancials.netBusinessCashFlow < 0 ? 'text-[#C62828]' : 'text-[#5A655E]'
                    }`}
                  >
                    Net Operating Profit: {formatINR(vendorFinancials.netBusinessCashFlow)}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[#5A655E] inline-flex items-center">
                    <span>Household Draw / Withdrawal</span>
                    <HelpTooltip
                      label="Household Draw / Withdrawal"
                      content={HELP_TOOLTIPS.householdDraw}
                    />
                  </p>
                  <p className="text-xl font-bold text-[#D9822B] font-mono-num mt-1">
                    -{formatINR(vendorFinancials.totalHouseholdDraws)}
                  </p>
                  <p className="text-[11px] text-[#5A655E] mt-0.5">
                    Isolated · Private from Lenders
                  </p>
                </div>
              </div>
            </div>

            {/* Right 4 cols: Installment Readiness Dial & DSCR Guard */}
            <div className="lg:col-span-4 bg-white border border-[#E5E3DC] rounded-xl p-6 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#17211C] font-sans inline-flex items-center">
                    <span>Installment Readiness</span>
                    <HelpTooltip
                      label="Installment Readiness / Debt Burden"
                      content={HELP_TOOLTIPS.installmentReadiness}
                    />
                  </h2>
                  <p className="text-xs text-[#5A655E]">DSCR &amp; Schedule Coverage</p>
                </div>
                <Clock className="w-4 h-4 text-[#0F4C3A]" />
              </div>

              {!vendorFinancials.hasSufficientData ? (
                <div className="my-5 p-4 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] text-center space-y-2">
                  <span className="inline-block px-2.5 py-0.5 text-[11px] font-semibold bg-[#F4F3EE] text-[#5A655E] rounded">
                    INSUFFICIENT_DATA
                  </span>
                  <p className="text-xs font-semibold text-[#17211C]">
                    {vendorFinancials.riskStatusLabel}
                  </p>
                  <p className="text-[11px] text-[#5A655E]">
                    Log your daily sales and operating expenses to calculate DSCR and debt coverage.
                  </p>
                  <button
                    type="button"
                    onClick={() => openQuickEntryModal(TransactionType.INCOME)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0F4C3A] rounded-md"
                  >
                    + Log First Sale
                  </button>
                </div>
              ) : activeDisbursedLoans.length === 0 ? (
                <div className="my-6 p-4 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] text-center space-y-2">
                  <p className="text-xs font-medium text-[#4A5550]">
                    No active disbursed loans. DSCR: <strong>{vendorFinancials.dscrLabel}</strong>
                  </p>
                  <button
                    type="button"
                    onClick={() => setLoanModalOpen(true)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-[#0F4C3A] bg-white border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-md"
                  >
                    Apply for Loan
                  </button>
                </div>
              ) : (
                <>
                  <div className="my-3 flex items-center justify-center">
                    <div className="relative w-32 h-32 flex items-center justify-center">
                      <svg className="w-full h-full -rotate-90" viewBox="0 0 128 128">
                        <circle
                          cx="64"
                          cy="64"
                          r={radius}
                          fill="transparent"
                          stroke="#E5E3DC"
                          strokeWidth="10"
                        />
                        <circle
                          cx="64"
                          cy="64"
                          r={radius}
                          fill="transparent"
                          stroke={
                            vendorFinancials.installmentReadinessPct >= 100
                              ? '#2E7D32'
                              : vendorFinancials.installmentReadinessPct >= 75
                                ? '#D9822B'
                                : '#E65100'
                          }
                          strokeWidth="10"
                          strokeDasharray={circumference}
                          strokeDashoffset={strokeDashoffset}
                          strokeLinecap="round"
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-2xl font-bold text-[#17211C] font-mono-num">
                          {vendorFinancials.installmentReadinessPct}%
                        </span>
                        <span className="text-[11px] text-[#5A655E]">Covered</span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-3 border-t border-[#E5E3DC] text-xs">
                    <div className="flex justify-between items-center">
                      <span className="text-[#5A655E] inline-flex items-center">
                        <span>DSCR (Debt Coverage):</span>
                        <HelpTooltip label="DSCR" content={HELP_TOOLTIPS.dscr} />
                      </span>
                      <span className="font-mono-num font-semibold text-[#0F4C3A]">
                        {vendorFinancials.dscrLabel}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[#5A655E]">Repayment Burden:</span>
                      <span
                        className={`font-mono-num font-semibold ${
                          vendorFinancials.riskLevel === RiskAlertLevel.CRITICAL_DEFICIT
                            ? 'text-[#C62828]'
                            : 'text-[#17211C]'
                        }`}
                      >
                        {vendorFinancials.repaymentBurdenLabel}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5A655E]">Upcoming Repayments:</span>
                      <span className="font-mono-num font-semibold text-[#17211C]">
                        {formatINR(vendorFinancials.upcoming7DayDues)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[#5A655E] inline-flex items-center">
                        <span>Repayment Gap (Clamped &ge; ₹0):</span>
                        <HelpTooltip label="Repayment Gap" content={HELP_TOOLTIPS.repaymentGap} />
                      </span>
                      <span
                        className={`font-mono-num font-semibold ${
                          vendorFinancials.repaymentGap > 0 ? 'text-[#C62828]' : 'text-[#2E7D32]'
                        }`}
                      >
                        {formatINR(vendorFinancials.repaymentGap)}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Actionable Denial Recovery Banner if any application was declined */}
          {rejectedLoans.map((rejLoan) => {
            const recovery = generateDenialRecoveryPlan(
              rejLoan.denialReasonCode || 'INSUFFICIENT_DSCR'
            );
            return (
              <div
                key={rejLoan.id}
                className="bg-[#FFF8F1] border border-[#F5D0A9] rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-[#E65100] shrink-0" />
                    <h3 className="text-sm font-semibold text-[#7C3A00]">
                      Turn a &ldquo;No&rdquo; into a &ldquo;Yes&rdquo; — Path-to-Approval Plan for{' '}
                      {rejLoan.id}
                    </h3>
                  </div>
                  <span className="text-xs font-mono-num font-semibold px-2.5 py-1 rounded bg-white border border-[#F5D0A9] text-[#7C3A00]">
                    Reason Code: {rejLoan.denialReasonCode || 'INSUFFICIENT_DSCR'}
                  </span>
                </div>
                <p className="text-xs text-[#7C3A00] font-medium">
                  {rejLoan.rejectionReason || recovery.headline}
                </p>
                <ul className="space-y-1.5 text-xs text-[#17211C] list-disc list-inside bg-white/80 p-3.5 rounded-lg border border-[#F5D0A9]">
                  {(rejLoan.denialRecoveryPlan || recovery.steps).map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ul>
              </div>
            );
          })}

          {/* Early Financial Distress Banner if Repayment Gap > 0 */}
          {vendorFinancials.repaymentGap > 0 && (
            <div className="bg-[#FFF8F1] border border-[#F5D0A9] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <AlertTriangle className="w-5 h-5 text-[#E65100] shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-[#7C3A00] font-sans inline-flex items-center">
                    <span>
                      {formatINR(vendorFinancials.repaymentGap)} shortfall predicted for upcoming
                      installment ({formatINR(vendorFinancials.upcoming7DayDues)} due vs{' '}
                      {formatINR(vendorFinancials.availableCash)} cash available)
                    </span>
                    <HelpTooltip
                      label="Repayment Gap"
                      content={HELP_TOOLTIPS.repaymentGap}
                    />
                  </h3>
                  <p className="text-xs text-[#7C3A00]/90 mt-1">
                    Suggested action: Hold off on non-essential stock purchases or request an
                    installment grace period before incurring penalties.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setTxModalOpen(true)}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-[#E65100] hover:bg-[#c94500] rounded-lg transition-colors whitespace-nowrap"
                >
                  + Record Daily Entry
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/app/health')}
                  className="px-3.5 py-2 text-xs font-semibold text-[#7C3A00] bg-white border border-[#F5D0A9] hover:border-[#E65100] rounded-lg transition-colors whitespace-nowrap"
                >
                  Restructure Options
                </button>
              </div>
            </div>
          )}

          {/* Two-Column Split: Recent Ledger Stream + Active Microloan Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-xl p-6">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-[#E5E3DC]">
                <div>
                  <h2 className="text-base font-semibold text-[#17211C] font-sans">
                    Recent Cash-Flow Entries
                  </h2>
                  <p className="text-xs text-[#5A655E]">
                    Loans &amp; household draws strictly isolated from business income
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/app/ledger')}
                  className="text-xs font-semibold text-[#0F4C3A] hover:underline"
                >
                  Open Full Ledger
                </button>
              </div>

              {vendorTransactions.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-sm font-medium text-[#4A5550]">
                    No transactions logged yet today. Tap &lsquo;+ Record Daily Entry&rsquo; to
                    track your first sale or stock purchase.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTxModalOpen(true)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors"
                  >
                    + Record Daily Entry
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#E5E3DC]">
                  {vendorTransactions.slice(0, 5).map((tx) => (
                    <div
                      key={tx.id}
                      className="py-3.5 flex items-center justify-between gap-4 text-sm"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                            tx.type === TransactionType.INCOME
                              ? 'bg-[#2E7D32]/10 text-[#2E7D32]'
                              : tx.type === TransactionType.LOAN_DISBURSAL
                                ? 'bg-[#0F4C3A]/10 text-[#0F4C3A]'
                                : tx.isHouseholdDraw
                                  ? 'bg-[#D9822B]/15 text-[#D9822B]'
                                  : 'bg-[#17211C]/5 text-[#17211C]'
                          }`}
                        >
                          {tx.type === TransactionType.INCOME ||
                          tx.type === TransactionType.LOAN_DISBURSAL ? (
                            <ArrowUpRight className="w-4 h-4" />
                          ) : (
                            <ArrowDownRight className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-[#17211C] truncate">{tx.description}</p>
                          <p className="text-xs text-[#5A655E] mt-0.5">
                            {tx.date} · {tx.category} · {tx.paymentMode}
                            {tx.type === TransactionType.LOAN_DISBURSAL
                              ? ' · Loan Capital Liability (Not Income)'
                              : tx.isHouseholdDraw
                                ? ' · Private Household Draw'
                                : ''}
                          </p>
                          {tx.anomalyNote && (
                            <p className="text-[11px] text-[#7C3A00] bg-[#FFF8F1] border border-[#F5D0A9] rounded px-2 py-0.5 mt-1 inline-block">
                              Borrower Note: {tx.anomalyNote}
                            </p>
                          )}
                        </div>
                      </div>
                      <span
                        className={`font-mono-num font-semibold shrink-0 ${
                          tx.type === TransactionType.INCOME
                            ? 'text-[#2E7D32]'
                            : tx.type === TransactionType.LOAN_DISBURSAL
                              ? 'text-[#0F4C3A]'
                              : tx.isHouseholdDraw
                                ? 'text-[#D9822B]'
                                : 'text-[#17211C]'
                        }`}
                      >
                        {tx.type === TransactionType.INCOME ||
                        tx.type === TransactionType.LOAN_DISBURSAL
                          ? '+'
                          : '-'}
                        {formatINR(tx.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-[#E5E3DC] rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-[#E5E3DC]">
                  <div>
                    <h2 className="text-base font-semibold text-[#17211C] font-sans inline-flex items-center">
                      <span>Microloan Facilities</span>
                      <HelpTooltip
                        label="Principal Amount vs. Outstanding Balance"
                        content={HELP_TOOLTIPS.principalVsBalance}
                      />
                    </h2>
                    <p className="text-xs text-[#5A655E] inline-flex items-center">
                      <span>Repayment Burden: {vendorFinancials.repaymentBurdenLabel}</span>
                      <HelpTooltip
                        label="Installment Readiness / Debt Burden"
                        content={HELP_TOOLTIPS.installmentReadiness}
                      />
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/app/loans')}
                    className="text-xs font-semibold text-[#0F4C3A] hover:underline"
                  >
                    Manage Loans
                  </button>
                </div>

                {vendorLoans.length === 0 ? (
                  <div className="py-8 text-center space-y-3">
                    <p className="text-sm text-[#4A5550]">
                      No active microloans. Use &lsquo;Apply for Loan&rsquo; when you need working
                      capital.
                    </p>
                    <button
                      type="button"
                      onClick={() => setLoanModalOpen(true)}
                      className="px-4 py-2 text-xs font-semibold text-[#0F4C3A] bg-[#FBFBF9] border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-lg"
                    >
                      Apply for Loan
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {vendorLoans.map((loan) => (
                      <div
                        key={loan.id}
                        className="p-4 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs text-[#5A655E]">
                          <span>
                            {loan.id} · {loan.lenderName}
                          </span>
                          <span className="font-semibold text-[#0F4C3A]">
                            {loan.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#17211C]">{loan.loanPurpose}</p>
                        <div className="grid grid-cols-3 gap-2 pt-2 text-[11px] border-t border-[#E5E3DC]">
                          <div>
                            <span className="text-[#5A655E] block">Sanctioned:</span>
                            <strong className="font-mono-num text-[#17211C]">
                              {formatINR(loan.sanctionedAmount)}
                            </strong>
                          </div>
                          <div>
                            <span className="text-[#5A655E] block">Net Disbursed:</span>
                            <strong className="font-mono-num text-[#0F4C3A]">
                              {formatINR(loan.disbursedAmount)}
                            </strong>
                          </div>
                          <div>
                            <span className="text-[#5A655E] block">Outstanding:</span>
                            <strong className="font-mono-num text-[#17211C]">
                              {loan.status === LoanStatus.DISBURSED ||
                              loan.status === LoanStatus.CLOSED
                                ? formatINR(loan.remainingPrincipal)
                                : '— (Not Disbursed)'}
                            </strong>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-6 pt-4 border-t border-[#E5E3DC] flex items-center justify-between text-xs text-[#5A655E]">
                <span className="inline-flex items-center">
                  <span>Consented Data Sharing: Active</span>
                  <HelpTooltip
                    label="Consented Data Sharing"
                    content={HELP_TOOLTIPS.consentedDataSharing}
                  />
                </span>
                <button
                  type="button"
                  onClick={() => navigate('/app/privacy')}
                  className="font-semibold text-[#0F4C3A] hover:underline"
                >
                  Configure Consent
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: INTERACTIVE CASH-FLOW LEDGER */}
      {route === '/app/ledger' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
              <p className="text-xs text-[#5A655E] inline-flex items-center">
                <span>Net Business Cash Flow</span>
                <HelpTooltip
                  label="Net Business Cash Flow"
                  content={HELP_TOOLTIPS.netBusinessCashFlow}
                />
              </p>
              <p
                className={`text-xl font-bold font-mono-num mt-1 ${
                  vendorFinancials.netBusinessCashFlow < 0 ? 'text-[#C62828]' : 'text-[#2E7D32]'
                }`}
              >
                {formatINR(vendorFinancials.netBusinessCashFlow)}
              </p>
            </div>
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
              <p className="text-xs text-[#5A655E] inline-flex items-center">
                <span>Business Operating Cost</span>
                <HelpTooltip
                  label="Operating Business Expenses"
                  content={HELP_TOOLTIPS.operatingExpenses}
                />
              </p>
              <p className="text-xl font-bold text-[#17211C] font-mono-num mt-1">
                -{formatINR(vendorFinancials.totalBusinessExpenses)}
              </p>
            </div>
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
              <p className="text-xs text-[#5A655E] inline-flex items-center">
                <span>Household Draw</span>
                <HelpTooltip label="Household Draw" content={HELP_TOOLTIPS.householdDraw} />
              </p>
              <p className="text-xl font-bold text-[#D9822B] font-mono-num mt-1">
                -{formatINR(vendorFinancials.totalHouseholdDraws)}
              </p>
            </div>
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
              <p className="text-xs text-[#5A655E] inline-flex items-center">
                <span>Available Cash</span>
                <HelpTooltip label="Available Cash" content={HELP_TOOLTIPS.availableCash} />
              </p>
              <p
                className={`text-xl font-bold font-mono-num mt-1 ${
                  vendorFinancials.availableCash < 0 ? 'text-[#C62828]' : 'text-[#0F4C3A]'
                }`}
              >
                {formatINR(vendorFinancials.availableCash)}
              </p>
            </div>
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-4">
              <p className="text-xs text-[#5A655E] inline-flex items-center">
                <span>Reserved Loan Funds</span>
                <HelpTooltip
                  label="Disbursed Loan Capital"
                  content={HELP_TOOLTIPS.disbursedLoanCapital}
                />
              </p>
              <p className="text-xl font-bold text-[#7C3A00] font-mono-num mt-1">
                {formatINR(vendorFinancials.reservedLoanFunds)}
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#E5E3DC] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
              <Filter className="w-4 h-4 text-[#5A655E] mr-1 shrink-0" />
              {(
                [
                  { id: 'ALL', label: 'All Entries' },
                  { id: 'UPI', label: 'UPI Only' },
                  { id: 'CASH', label: 'Cash Counter' },
                  { id: 'STOCK', label: 'Stock Purchase' },
                  { id: 'RENT', label: 'Rent & Utility' },
                  { id: 'HOUSEHOLD', label: 'Household Draws' },
                  { id: 'LOAN_LIABILITY', label: 'Loan Capital & Repayments' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLedgerFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    ledgerFilter === tab.id
                      ? 'bg-[#0F4C3A] text-white'
                      : 'bg-[#F4F3EE] text-[#4A5550] hover:text-[#17211C]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-[#5A655E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search ledger entries"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Search description, note, or category..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
              />
            </div>
          </div>

          <div className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden">
            {vendorTransactions.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <p className="text-sm font-medium text-[#17211C]">
                  No transactions logged yet today. Tap &lsquo;+ Record Daily Entry&rsquo; to track
                  your first sale or stock purchase.
                </p>
                <button
                  type="button"
                  onClick={() => setTxModalOpen(true)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] rounded-lg"
                >
                  + Record Daily Entry
                </button>
              </div>
            ) : filteredTransactions.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <p className="text-sm font-semibold text-[#17211C]">
                  No ledger transactions match the current filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setLedgerFilter('ALL');
                    setLedgerSearch('');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] rounded-lg"
                >
                  Reset Ledger Filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5E3DC] bg-[#FBFBF9] text-[11px] font-semibold text-[#5A655E]">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Description &amp; Borrower Note</th>
                      <th className="py-3 px-4">Category &amp; Accounting Classification</th>
                      <th className="py-3 px-4">Mode</th>
                      <th className="py-3 px-4 text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E3DC] text-sm">
                    {filteredTransactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-[#FBFBF9] transition-colors">
                        <td className="py-3.5 px-4 font-mono-num text-xs text-[#5A655E] whitespace-nowrap">
                          {tx.date}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-[#17211C]">
                          <div>{tx.description}</div>
                          {tx.anomalyNote && (
                            <span className="mt-1 inline-block text-[11px] text-[#7C3A00] bg-[#FFF8F1] border border-[#F5D0A9] rounded px-2 py-0.5">
                              Underwriting Note: {tx.anomalyNote}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#4A5550]">
                          <span>{tx.category}</span>
                          <span className="mx-1.5">·</span>
                          <span
                            className={
                              tx.type === TransactionType.LOAN_DISBURSAL
                                ? 'text-[#0F4C3A] font-semibold'
                                : tx.type === TransactionType.LOAN_REPAYMENT
                                  ? 'text-[#7C3A00] font-semibold'
                                  : tx.isHouseholdDraw
                                    ? 'text-[#D9822B] font-medium'
                                    : tx.type === TransactionType.INCOME
                                      ? 'text-[#2E7D32] font-medium'
                                      : 'text-[#5A655E]'
                            }
                          >
                            {tx.type === TransactionType.LOAN_DISBURSAL
                              ? 'Liability: Disbursed Loan Capital (Excluded from Income)'
                              : tx.type === TransactionType.LOAN_REPAYMENT
                                ? 'Debt Service: Loan Installment Outflow'
                                : tx.isHouseholdDraw
                                  ? 'Isolated Household Draw'
                                  : tx.type === TransactionType.INCOME
                                    ? 'Earned Business Revenue'
                                    : 'Operating Business Expense'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono-num text-[#4A5550]">
                          {tx.paymentMode}
                        </td>
                        <td
                          className={`py-3.5 px-4 text-right font-mono-num font-semibold whitespace-nowrap ${
                            tx.type === TransactionType.INCOME
                              ? 'text-[#2E7D32]'
                              : tx.type === TransactionType.LOAN_DISBURSAL
                                ? 'text-[#0F4C3A]'
                                : tx.isHouseholdDraw
                                  ? 'text-[#D9822B]'
                                  : 'text-[#17211C]'
                          }`}
                        >
                          {tx.type === TransactionType.INCOME ||
                          tx.type === TransactionType.LOAN_DISBURSAL
                            ? '+'
                            : '-'}
                          {formatINR(tx.amount)}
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

      {/* VIEW 3: MICROLOAN MANAGER */}
      {route === '/app/loans' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
              <p className="text-xs text-[#5A655E]">Active Disbursed Facilities</p>
              <p className="text-2xl font-bold text-[#17211C] font-mono-num mt-1">
                {activeDisbursedLoans.length}
              </p>
            </div>
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
              <p className="text-xs text-[#5A655E] inline-flex items-center">
                <span>Sanctioned Principal (Active)</span>
                <HelpTooltip
                  label="Principal Amount vs. Outstanding Balance"
                  content={HELP_TOOLTIPS.principalVsBalance}
                />
              </p>
              <p className="text-2xl font-bold text-[#17211C] font-mono-num mt-1">
                {formatINR(
                  activeDisbursedLoans.reduce((acc, l) => acc + l.sanctionedAmount, 0)
                )}
              </p>
            </div>
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
              <p className="text-xs text-[#5A655E] inline-flex items-center">
                <span>Net Disbursed Cash Received</span>
                <HelpTooltip label="APR & Fees" content={HELP_TOOLTIPS.aprAndCost} />
              </p>
              <p className="text-2xl font-bold text-[#0F4C3A] font-mono-num mt-1">
                {formatINR(
                  activeDisbursedLoans.reduce((acc, l) => acc + l.disbursedAmount, 0)
                )}
              </p>
            </div>
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-5">
              <p className="text-xs text-[#5A655E] inline-flex items-center">
                <span>Outstanding Principal Debt</span>
                <HelpTooltip
                  label="Principal Amount vs. Outstanding Balance"
                  content={HELP_TOOLTIPS.principalVsBalance}
                />
              </p>
              <p className="text-2xl font-bold text-[#D9822B] font-mono-num mt-1">
                {formatINR(vendorFinancials.totalOutstandingDebt)}
              </p>
            </div>
          </div>

          {vendorLoans.length === 0 ? (
            <div className="bg-white border border-[#E5E3DC] rounded-xl p-12 text-center space-y-3">
              <p className="text-sm font-medium text-[#17211C]">
                No active microloans. Use &lsquo;Apply for Loan&rsquo; when you need working
                capital.
              </p>
              <button
                type="button"
                onClick={() => setLoanModalOpen(true)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] rounded-lg"
              >
                Apply for Loan
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {vendorLoans.map((loan) => {
                const isExpanded = expandedLoanIds[loan.id] ?? true;
                const isDisbursed = loan.status === LoanStatus.DISBURSED;
                const isClosed = loan.status === LoanStatus.CLOSED;
                const isRejected = loan.status === LoanStatus.REJECTED;
                const disclosure = calculateLoanDisclosure(
                  loan.sanctionedAmount,
                  loan.interestRateAnnual,
                  loan.tenureMonths,
                  loan.processingFeePct ?? 2.0
                );

                return (
                  <div
                    key={loan.id}
                    className="bg-white border border-[#E5E3DC] rounded-xl overflow-hidden"
                  >
                    <div className="p-6 space-y-4">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A655E]">
                            <span className="font-mono-num font-semibold text-[#0F4C3A]">
                              {loan.id}
                            </span>
                            <span>·</span>
                            <span>{loan.lenderName}</span>
                            <span>·</span>
                            <span className="px-2 py-0.5 rounded bg-[#F4F3EE] text-[#17211C] font-medium">
                              {(loan.loanStructure || 'MICROLOAN').replace('_', ' ')}
                            </span>
                            <span>·</span>
                            <span className="px-2 py-0.5 rounded bg-[#F4F3EE] text-[#4A5550]">
                              {(loan.collateralType || 'UNSECURED').replace('_', ' ')}
                            </span>
                            <span>·</span>
                            <span className="font-semibold text-[#17211C]">
                              Status: {loan.status.replace('_', ' ')}
                            </span>
                          </div>
                          <h3 className="text-lg font-semibold text-[#17211C] font-sans">
                            {loan.loanPurpose}
                          </h3>
                        </div>

                        {isDisbursed && loan.schedule.length > 0 && (
                          <button
                            type="button"
                            onClick={() => toggleLoanExpand(loan.id)}
                            className="px-4 py-2 text-xs font-semibold text-[#0F4C3A] bg-[#FBFBF9] border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-lg transition-colors inline-flex items-center gap-1.5 self-start"
                          >
                            <span>
                              {isExpanded ? 'Hide Schedule' : 'View Schedule'} (
                              {loan.schedule.length})
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>
                        )}
                      </div>

                      {/* Smart Disclosure Box (Truth-in-Lending Summary) */}
                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 p-4 rounded-xl bg-[#FBFBF9] border border-[#E5E3DC] text-xs">
                        <div>
                          <span className="text-[#5A655E] block">Sanctioned Principal</span>
                          <strong className="font-mono-num text-sm text-[#17211C]">
                            {formatINR(loan.sanctionedAmount)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#5A655E] block">
                            Upfront Fee ({disclosure.processingFeePct}%)
                          </span>
                          <strong className="font-mono-num text-sm text-[#C62828]">
                            -{formatINR(disclosure.processingFeeAmount)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#5A655E] block">Net Disbursed Cash</span>
                          <strong className="font-mono-num text-sm text-[#0F4C3A]">
                            {isDisbursed || isClosed
                              ? formatINR(loan.disbursedAmount)
                              : `${formatINR(disclosure.netDisbursedCash)} (Est.)`}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#5A655E] block">Effective APR</span>
                          <strong className="font-mono-num text-sm text-[#17211C]">
                            {disclosure.effectiveAprPct}% p.a.
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#5A655E] block">Total Payback</span>
                          <strong className="font-mono-num text-sm text-[#17211C]">
                            {formatINR(disclosure.totalPaybackAmount)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#5A655E] block">Outstanding Principal</span>
                          <strong className="font-mono-num text-sm text-[#D9822B]">
                            {isDisbursed || isClosed
                              ? formatINR(loan.remainingPrincipal)
                              : '₹0 (Not Disbursed)'}
                          </strong>
                        </div>
                      </div>

                      {/* Lifecycle Guard Notice for Non-Disbursed Loans */}
                      {!isDisbursed && !isClosed && !isRejected && (
                        <div className="p-3.5 rounded-lg bg-[#F4F3EE] border border-[#E5E3DC] text-xs text-[#4A5550] flex items-center justify-between">
                          <span>
                            <strong>Lifecycle Guard:</strong> This application is currently in{' '}
                            <strong>{loan.status}</strong> status. Repayment schedules and debt
                            obligations activate only after lender sanction and disbursal (
                            <code>DISBURSED</code>).
                          </span>
                          <span className="font-mono-num text-[11px] text-[#0F4C3A] font-semibold">
                            Prepayment Penalty: ₹0
                          </span>
                        </div>
                      )}

                      {/* Actionable Denial Recovery Card if Rejected */}
                      {isRejected && (
                        <div className="p-4 rounded-xl bg-[#FFF8F1] border border-[#F5D0A9] space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-[#7C3A00]">
                              Application Declined · Actionable Recovery Plan
                            </span>
                            <span className="text-[11px] font-mono-num font-semibold text-[#C62828]">
                              Code: {loan.denialReasonCode || 'INSUFFICIENT_DSCR'}
                            </span>
                          </div>
                          <p className="text-xs text-[#7C3A00]">{loan.rejectionReason}</p>
                          <ul className="list-disc list-inside text-xs text-[#17211C] space-y-1">
                            {(
                              loan.denialRecoveryPlan ||
                              generateDenialRecoveryPlan(
                                loan.denialReasonCode || 'INSUFFICIENT_DSCR'
                              ).steps
                            ).map((step, i) => (
                              <li key={i}>{step}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    {/* Active Schedule Table — Strictly only rendered for DISBURSED or CLOSED loans */}
                    {isExpanded && (isDisbursed || isClosed) && loan.schedule.length > 0 && (
                      <div className="border-t border-[#E5E3DC] bg-[#FBFBF9] p-4 sm:p-6">
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-xs font-semibold text-[#5A655E] inline-flex items-center">
                            <span>Repayment Schedule (Two-Step Reconciliation)</span>
                            <HelpTooltip
                              label="Payment Reconciliation"
                              content={HELP_TOOLTIPS.reconciliationStatus}
                            />
                          </h4>
                          <span className="text-[11px] text-[#5A655E]">
                            Principal reduces only after Lender Officer confirms PAID status
                          </span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-[#E5E3DC] text-[#5A655E]">
                                <th className="py-2.5 px-3">#</th>
                                <th className="py-2.5 px-3">Due Date</th>
                                <th className="py-2.5 px-3 text-right">Principal</th>
                                <th className="py-2.5 px-3 text-right">Interest</th>
                                <th className="py-2.5 px-3 text-right">Total EMI</th>
                                <th className="py-2.5 px-3">Reconciliation Status</th>
                                <th className="py-2.5 px-3 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E5E3DC]">
                              {loan.schedule.map((inst) => (
                                <tr key={inst.id} className="bg-white">
                                  <td className="py-3 px-3 font-mono-num font-semibold">
                                    #{inst.installmentNumber}
                                  </td>
                                  <td className="py-3 px-3 font-mono-num text-[#17211C]">
                                    {inst.dueDate}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono-num">
                                    {formatINR(inst.principalAmount)}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono-num text-[#5A655E]">
                                    {formatINR(inst.interestAmount)}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono-num font-semibold text-[#17211C]">
                                    {formatINR(inst.totalAmount)}
                                  </td>
                                  <td className="py-3 px-3">
                                    <span
                                      className={`font-semibold ${
                                        inst.status === RepaymentStatus.PAID
                                          ? 'text-[#2E7D32]'
                                          : inst.status === RepaymentStatus.AWAITING_CONFIRMATION
                                            ? 'text-[#D9822B]'
                                            : inst.status === RepaymentStatus.OVERDUE
                                              ? 'text-[#C62828]'
                                              : 'text-[#4A5550]'
                                      }`}
                                    >
                                      {inst.status === RepaymentStatus.AWAITING_CONFIRMATION
                                        ? 'AWAITING LENDER CONFIRMATION'
                                        : inst.status.replace('_', ' ')}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 text-right">
                                    {isDisbursed &&
                                      (inst.status === RepaymentStatus.UPCOMING ||
                                        inst.status === RepaymentStatus.OVERDUE) && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            payInstallment(loan.id, inst.id, PaymentMode.UPI)
                                          }
                                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-md transition-colors whitespace-nowrap"
                                        >
                                          Make Payment ({formatINR(inst.totalAmount)})
                                        </button>
                                      )}
                                    {inst.status === RepaymentStatus.AWAITING_CONFIRMATION && (
                                      <button
                                        type="button"
                                        disabled
                                        className="px-3 py-1.5 text-[11px] font-semibold text-[#7C3A00] bg-[#FFF8F1] border border-[#F5D0A9] rounded-md cursor-not-allowed whitespace-nowrap"
                                      >
                                        Submitted · Pending Lender Reconciliation
                                      </button>
                                    )}
                                    {inst.status === RepaymentStatus.PAID && (
                                      <span className="text-[11px] text-[#2E7D32] font-semibold">
                                        Reconciled &amp; PAID ({inst.paymentMode || 'UPI'})
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 4: FINANCIAL HEALTH, 5 C's SCORECARD & RISK WARNINGS */}
      {route === '/app/health' && (
        <div className="space-y-8">
          <div
            className={`rounded-xl border p-6 ${
              vendorFinancials.repaymentGap > 0
                ? 'bg-[#FFF8F1] border-[#F5D0A9]'
                : 'bg-white border-[#E5E3DC]'
            }`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2 max-w-3xl">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {!vendorFinancials.hasSufficientData ? (
                    <span className="text-[#5A655E]">
                      Incomplete Data Guard · {vendorFinancials.riskStatusLabel}
                    </span>
                  ) : vendorFinancials.repaymentGap > 0 ? (
                    <span className="text-[#E65100] inline-flex items-center">
                      <span>Early Financial Distress Engine · Shortfall Detected</span>
                      <HelpTooltip label="Repayment Gap" content={HELP_TOOLTIPS.repaymentGap} />
                    </span>
                  ) : (
                    <span className="text-[#2E7D32] inline-flex items-center">
                      <span>
                        Early Financial Distress Engine · {vendorFinancials.riskStatusLabel}
                      </span>
                      <HelpTooltip label="DSCR" content={HELP_TOOLTIPS.dscr} />
                    </span>
                  )}
                </div>
                <h2 className="text-xl font-semibold text-[#17211C] font-sans">
                  {!vendorFinancials.hasSufficientData
                    ? 'Insufficient transaction data to assess risk. Log your daily sales and expenses first.'
                    : activeDisbursedLoans.length === 0
                      ? "No active disbursed microloans. Use 'Apply for Loan' when you need working capital."
                      : vendorFinancials.repaymentGap > 0
                        ? `${formatINR(vendorFinancials.repaymentGap)} shortfall predicted. Hold off on non-essential stock purchases or request a 5-day installment grace period.`
                        : `Available Cash (${formatINR(vendorFinancials.availableCash)}) covers 100% of upcoming debt obligations (${formatINR(vendorFinancials.upcoming7DayDues)}).`}
                </h2>
                <p className="text-xs text-[#4A5550] leading-relaxed">
                  DSCR: <strong>{vendorFinancials.dscrLabel}</strong> · Repayment Burden:{' '}
                  <strong>{vendorFinancials.repaymentBurdenLabel}</strong> · Repayment Gap = max(0,
                  Upcoming Repayments {formatINR(vendorFinancials.upcoming7DayDues)} &minus;
                  Available Cash {formatINR(vendorFinancials.availableCash)}) ={' '}
                  <strong>{formatINR(vendorFinancials.repaymentGap)}</strong>.
                </p>
              </div>

              {nextUpcomingInstallment && (
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() =>
                        requestInstallmentGrace(
                          nextUpcomingInstallment.loan.id,
                          nextUpcomingInstallment.inst.id
                        )
                      }
                      className="px-4 py-2.5 text-xs font-semibold text-[#0F4C3A] bg-white border border-[#0F4C3A] hover:bg-[#0F4C3A]/5 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Request 5-Day Grace Period
                    </button>
                    <HelpTooltip
                      label="Grace Period Request"
                      content={HELP_TOOLTIPS.gracePeriodRequest}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 5 C's of Credit Borrower Self-Audit Scorecard */}
          <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E5E3DC]">
              <div>
                <h3 className="text-base font-semibold text-[#17211C] font-sans inline-flex items-center">
                  <span>5 C&apos;s of Credit — Borrower Self-Audit &amp; Underwriting Scorecard</span>
                  <HelpTooltip
                    label="5 C's of Credit"
                    content={HELP_TOOLTIPS.fiveCsOfCredit}
                  />
                </h3>
                <p className="text-xs text-[#5A655E]">
                  Inspect the exact commercial underwriting metrics lenders evaluate before you apply
                </p>
              </div>
              <div className="px-3.5 py-1.5 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] text-xs font-mono-num">
                Composite Readiness: <strong>{fiveCsScorecard.overallScore}/100</strong> (
                {fiveCsScorecard.readinessVerdict.replace('_', ' ')})
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              {(
                [
                  {
                    title: '1. Capacity',
                    score: fiveCsScorecard.capacityScore,
                    summary: fiveCsScorecard.capacitySummary,
                  },
                  {
                    title: '2. Character',
                    score: fiveCsScorecard.characterScore,
                    summary: fiveCsScorecard.characterSummary,
                  },
                  {
                    title: '3. Capital',
                    score: fiveCsScorecard.capitalScore,
                    summary: fiveCsScorecard.capitalSummary,
                  },
                  {
                    title: '4. Collateral',
                    score: fiveCsScorecard.collateralScore,
                    summary: fiveCsScorecard.collateralSummary,
                  },
                  {
                    title: '5. Conditions',
                    score: fiveCsScorecard.conditionsScore,
                    summary: fiveCsScorecard.conditionsSummary,
                  },
                ] as const
              ).map((item) => (
                <div
                  key={item.title}
                  className="p-4 rounded-xl bg-[#FBFBF9] border border-[#E5E3DC] flex flex-col justify-between space-y-2"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold text-[#17211C]">
                      <span>{item.title}</span>
                      <span className="font-mono-num text-[#0F4C3A]">{item.score}/100</span>
                    </div>
                    <p className="text-[11px] text-[#5A655E] mt-1.5 leading-relaxed">
                      {item.summary}
                    </p>
                  </div>
                  <div className="w-full h-1.5 bg-[#E5E3DC] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F4C3A]"
                      style={{ width: `${Math.min(100, Math.max(0, item.score))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#E5E3DC] rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-6 mb-6 border-b border-[#E5E3DC]">
              <div>
                <h3 className="text-base font-semibold text-[#17211C] font-sans">
                  Earned Business Income vs. Operating Costs &amp; Debt Service
                </h3>
                <p className="text-xs text-[#5A655E]">
                  Strictly plots earned operational sales (loan disbursements are never plotted as
                  revenue)
                </p>
              </div>
              <div className="text-xs font-mono-num text-[#5A655E] inline-flex items-center">
                <span>
                  Repayment Burden: <strong>{vendorFinancials.repaymentBurdenLabel}</strong>
                </span>
                <HelpTooltip
                  label="Installment Readiness / Debt Burden"
                  content={HELP_TOOLTIPS.installmentReadiness}
                />
              </div>
            </div>

            {chartData.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm text-[#4A5550]">
                  No operational sales or expenses logged yet. Tap &lsquo;+ Record Daily Entry&rsquo;
                  to track your first sale or stock purchase.
                </p>
                <button
                  type="button"
                  onClick={() => setTxModalOpen(true)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F4C3A] rounded-lg"
                >
                  + Record Daily Entry
                </button>
              </div>
            ) : (
              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0F4C3A" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#0F4C3A" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="debtGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#D9822B" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#D9822B" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E3DC" />
                    <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#5A655E' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#5A655E' }} />
                    <Tooltip
                      formatter={(value) => [formatINR(Number(value ?? 0)), '']}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E5E3DC',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Area
                      type="monotone"
                      dataKey="income"
                      name="Earned Business Income (₹)"
                      stroke="#0F4C3A"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#incomeGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="operatingExpense"
                      name="Operating Cost (₹)"
                      stroke="#4A5550"
                      strokeWidth={2}
                      fillOpacity={0}
                    />
                    <Area
                      type="monotone"
                      dataKey="debtObligation"
                      name="Installment Obligation (₹)"
                      stroke="#D9822B"
                      strokeWidth={2}
                      strokeDasharray="5 5"
                      fillOpacity={1}
                      fill="url(#debtGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 5: CONSENT & PRIVACY VAULT */}
      {route === '/app/privacy' && currentVendorConsent && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-6">
            <div className="pb-4 border-b border-[#E5E3DC]">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F4C3A] mb-1">
                <ShieldCheck className="w-4 h-4" />
                <span>DPDP Act 2023 Self-Sovereign Data Vault</span>
              </div>
              <h2 className="text-lg font-semibold text-[#17211C] font-sans inline-flex items-center">
                <span>Consented Data Sharing Permissions</span>
                <HelpTooltip
                  label="Consented Data Sharing"
                  content={HELP_TOOLTIPS.consentedDataSharing}
                />
              </h2>
              <p className="text-xs text-[#5A655E] mt-1">
                Control which aggregates lenders can inspect when reviewing {currentUser.businessName}.
              </p>
            </div>

            <div className="divide-y divide-[#E5E3DC]">
              {(
                [
                  {
                    key: 'share30DayAggregatedRevenue',
                    title: 'Share 30-Day Aggregated Business Revenue',
                    desc: 'Allows lenders to verify monthly sales volume without viewing individual entries.',
                  },
                  {
                    key: 'shareBusinessExpenseBreakdown',
                    title: 'Share Shop Operating Expense Ratio',
                    desc: 'Shares aggregate stock and rent expenses to validate net business margin.',
                  },
                  {
                    key: 'shareHouseholdWithdrawalDetails',
                    title: 'Share Household Withdrawal Details (Food, Medical, School)',
                    desc: 'Kept OFF by default so personal family draws remain strictly private.',
                  },
                  {
                    key: 'shareRepaymentHistory',
                    title: 'Share Verified Installment Repayment History',
                    desc: 'Builds portable credit history across community lenders.',
                  },
                  {
                    key: 'allowAutomatedEarlyWarningAlerts',
                    title: 'Allow Early Shortfall Restructure Alerts',
                    desc: 'Enables penalty-free grace period recommendations before an installment due date.',
                  },
                ] as const
              ).map((item) => {
                const isEnabled = currentVendorConsent[item.key];
                return (
                  <div
                    key={item.key}
                    className="py-4 flex items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#17211C]">{item.title}</p>
                      <p className="text-xs text-[#5A655E] mt-0.5">{item.desc}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isEnabled}
                      aria-label={item.title}
                      onClick={() => toggleConsentPermission(item.key)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 ${
                        isEnabled
                          ? 'bg-[#0F4C3A] text-white'
                          : 'bg-[#F4F3EE] text-[#5A655E] border border-[#E5E3DC]'
                      }`}
                    >
                      {isEnabled ? 'ON · Shared' : 'OFF · Private'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-[#E5E3DC] rounded-xl p-6">
            <div className="pb-4 mb-4 border-b border-[#E5E3DC]">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#D9822B] mb-1">
                <Lock className="w-4 h-4" />
                <span>Immutable Access Ledger</span>
              </div>
              <h2 className="text-lg font-semibold text-[#17211C] font-sans inline-flex items-center">
                <span>Profile View &amp; Consent Audit Trail</span>
                <HelpTooltip
                  label="Immutable Access Audit Log"
                  content={HELP_TOOLTIPS.immutableAuditLog}
                />
              </h2>
              <p className="text-xs text-[#5A655E] mt-1">
                Logs every lender dossier inspection and permission change for your account.
              </p>
            </div>

            {vendorAuditLogs.length === 0 ? (
              <p className="text-xs text-[#5A655E] py-8 text-center">
                No institutional profile views recorded for this account yet.
              </p>
            ) : (
              <div className="space-y-3 max-h-[460px] overflow-y-auto">
                {vendorAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3.5 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between font-semibold text-[#17211C]">
                      <span>{log.viewerName}</span>
                      <span className="font-mono-num text-[11px] font-normal text-[#5A655E]">
                        {log.timestamp}
                      </span>
                    </div>
                    <p className="text-[#5A655E]">{log.viewerInstitution}</p>
                    <p className="text-[#0F4C3A] font-medium">{log.action}</p>
                    {log.blockedFields.length > 0 && (
                      <p className="text-[11px] text-[#D9822B]">
                        Masked by Vault: {log.blockedFields.join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sticky Mobile Bottom Action Bar (< 768px) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-20 bg-white border-t border-[#E5E3DC] px-4 py-2.5 flex items-center gap-3">
        <button
          type="button"
          onClick={() => openQuickEntryModal(TransactionType.BUSINESS_EXPENSE)}
          className="flex-1 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] rounded-lg text-center whitespace-nowrap"
        >
          + Record Entry
        </button>
        <button
          type="button"
          onClick={openDailySheetModal}
          className="flex-1 py-2.5 text-xs font-semibold text-[#7C3A00] bg-[#FFF8F1] border border-[#F5D0A9] rounded-lg text-center whitespace-nowrap"
        >
          Daily Expense Sheet
        </button>
      </div>

      {/* MODAL 1: DIRECT DAILY CASH-FLOW LEDGER (SINGLE ITEM + DIRECT EXPENSE SHEET) */}
      <AnimatePresence>
        {txModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              transition={{ type: 'spring', stiffness: 300, damping: 28 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="modal-add-tx-title"
              className="w-full max-w-2xl bg-white border border-[#E5E3DC] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 space-y-5 max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#E5E3DC]">
                <div>
                  <h2 id="modal-add-tx-title" className="text-lg font-semibold text-[#17211C] font-sans">
                    Record Direct Daily Cash-Flow
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5A655E] mt-1">
                    <span>
                      Physical Cash Box:{' '}
                      <strong className="font-mono-num text-[#17211C]">
                        {formatINR(Math.max(0, vendorFinancials.physicalCashBalance))}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      UPI Bank Account:{' '}
                      <strong className="font-mono-num text-[#0F4C3A]">
                        {formatINR(vendorFinancials.upiBankBalance)}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      Available Business Cash:{' '}
                      <strong
                        className={`font-mono-num ${
                          vendorFinancials.availableCash < 0 ? 'text-[#C62828]' : 'text-[#0F4C3A]'
                        }`}
                      >
                        {formatINR(vendorFinancials.availableCash)}
                      </strong>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close transaction modal"
                  onClick={() => setTxModalOpen(false)}
                  className="p-1.5 text-[#5A655E] hover:text-[#17211C]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 2-Tab Direct Mode Switcher (No Reverse Drawer Math) */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F4F3EE] rounded-lg border border-[#E5E3DC]">
                <button
                  type="button"
                  onClick={() => {
                    setTxModalTab('QUICK_ENTRY');
                    setTxError('');
                  }}
                  className={`py-2 px-2.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    txModalTab === 'QUICK_ENTRY'
                      ? 'bg-white text-[#17211C] shadow-xs'
                      : 'text-[#5A655E] hover:text-[#17211C]'
                  }`}
                >
                  1. Single Item Entry (1-Tap Tally Chips)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTxModalTab('DAILY_SHEET');
                    setSheetError('');
                  }}
                  className={`py-2 px-2.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    txModalTab === 'DAILY_SHEET'
                      ? 'bg-white text-[#0F4C3A] shadow-xs'
                      : 'text-[#5A655E] hover:text-[#17211C]'
                  }`}
                >
                  2. Direct Daily Expense &amp; Sales Sheet
                </button>
              </div>

              {txModalTab === 'QUICK_ENTRY' && (
                <form onSubmit={handleCreateTransaction} className="space-y-4">
                  {/* 1. Prominent 3-Way Segmented Control */}
                  <div>
                    <span className="block text-[11px] font-semibold text-[#5A655E] mb-1.5">
                      Select Entry Type
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTxType(TransactionType.INCOME);
                          setTxIsHousehold(false);
                          setTxCategory('Daily Sales');
                          setTxPaymentMode(PaymentMode.UPI);
                          setTxError('');
                        }}
                        className={`py-2.5 px-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                          txType === TransactionType.INCOME && !txIsHousehold
                            ? 'bg-[#2E7D32] text-white border-[#2E7D32]'
                            : 'bg-[#FBFBF9] text-[#17211C] border-[#E5E3DC] hover:border-[#2E7D32]'
                        }`}
                      >
                        + Money In (Sale)
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setTxType(TransactionType.BUSINESS_EXPENSE);
                          setTxIsHousehold(false);
                          setTxCategory('Stock/Raw Materials');
                          setTxPaymentMode(PaymentMode.CASH);
                          setTxError('');
                        }}
                        className={`py-2.5 px-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                          txType === TransactionType.BUSINESS_EXPENSE && !txIsHousehold
                            ? 'bg-[#C62828] text-white border-[#C62828]'
                            : 'bg-[#FBFBF9] text-[#17211C] border-[#E5E3DC] hover:border-[#C62828]'
                        }`}
                      >
                        - Business Expense
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setTxType(TransactionType.HOUSEHOLD_DRAW);
                          setTxIsHousehold(true);
                          setTxCategory('Home Food / Groceries');
                          setTxPaymentMode(PaymentMode.CASH);
                          setTxError('');
                        }}
                        className={`py-2.5 px-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                          txIsHousehold || txType === TransactionType.HOUSEHOLD_DRAW
                            ? 'bg-[#D9822B] text-white border-[#D9822B]'
                            : 'bg-[#FBFBF9] text-[#17211C] border-[#E5E3DC] hover:border-[#D9822B]'
                        }`}
                      >
                        - Household Draw
                      </button>
                    </div>
                  </div>

                  {/* Contextual Banner when Household Draw is active */}
                  {(txIsHousehold || txType === TransactionType.HOUSEHOLD_DRAW) && (
                    <div className="p-3 rounded-lg bg-[#FFF8F1] border border-[#F5D0A9]">
                      <p className="text-xs font-semibold text-[#7C3A00] inline-flex items-center">
                        <span>Non-Operating Family Withdrawal (Home Food, Medical, School Fees)</span>
                        <HelpTooltip label="Household Draw" content={HELP_TOOLTIPS.householdDraw} />
                      </p>
                      <p className="text-[11px] text-[#7C3A00]/85 mt-0.5">
                        Subtracts from Available Cash without warping your shop&apos;s operating
                        profit. Hidden from lenders by default.
                      </p>
                    </div>
                  )}

                  {/* 2. Amount Input + 1-Tap Quick-Add Tally Chips */}
                  <div className="p-4 rounded-xl bg-[#FBFBF9] border border-[#E5E3DC] space-y-3">
                    <div className="flex items-center justify-between">
                      <label htmlFor="tx-amount" className="text-xs font-semibold text-[#17211C]">
                        Amount (₹) — Type or Tap Tally Chips
                      </label>
                      {Number(txAmount) > 0 && (
                        <button
                          type="button"
                          onClick={() => setTxAmount('')}
                          className="text-[11px] font-semibold text-[#C62828] hover:underline"
                        >
                          Reset ₹0
                        </button>
                      )}
                    </div>

                    <input
                      id="tx-amount"
                      type="number"
                      inputMode="numeric"
                      autoFocus
                      min={1}
                      value={txAmount}
                      onChange={(e) => {
                        setTxAmount(e.target.value);
                        setTxError('');
                      }}
                      placeholder="0"
                      className="w-full px-3.5 py-2.5 text-xl font-bold bg-white border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A] font-mono-num text-[#17211C]"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-medium text-[#5A655E] mr-1">
                        1-Tap Add:
                      </span>
                      {[50, 100, 200, 400, 500, 1000].map((chipVal) => (
                        <button
                          key={chipVal}
                          type="button"
                          onClick={() => handleQuickChipAdd(chipVal)}
                          className="px-2.5 py-1.5 text-xs font-semibold font-mono-num bg-white hover:bg-[#0F4C3A] text-[#17211C] hover:text-white border border-[#E5E3DC] rounded-lg transition-colors cursor-pointer"
                        >
                          +₹{chipVal}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3. Category Selection */}
                  <div>
                    <label
                      htmlFor="tx-category"
                      className="block text-xs font-semibold text-[#17211C] mb-1.5"
                    >
                      {txIsHousehold || txType === TransactionType.HOUSEHOLD_DRAW
                        ? 'Family Withdrawal Category'
                        : txType === TransactionType.BUSINESS_EXPENSE
                          ? 'What did you pay for?'
                          : 'Sale / Income Category'}
                    </label>

                    {txType === TransactionType.BUSINESS_EXPENSE && !txIsHousehold ? (
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            'Stock/Raw Materials',
                            'Transport',
                            'Daily Misc/Refreshments',
                            'Shop Rent/Fee',
                            'Electricity/Fuel',
                            'Daily Stock Batch',
                            'Daily Sundry & Travel',
                          ] as TransactionCategory[]
                        ).map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setTxCategory(cat)}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                              txCategory === cat
                                ? 'bg-[#0F4C3A] text-white border-[#0F4C3A]'
                                : 'bg-[#FBFBF9] text-[#4A5550] border-[#E5E3DC] hover:border-[#0F4C3A]'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    ) : txIsHousehold || txType === TransactionType.HOUSEHOLD_DRAW ? (
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            'Home Food / Groceries',
                            'Medical & Health',
                            'School Fees',
                            'Family Support',
                          ] as TransactionCategory[]
                        ).map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setTxCategory(cat)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                              txCategory === cat
                                ? 'bg-[#D9822B] text-white border-[#D9822B]'
                                : 'bg-[#FBFBF9] text-[#4A5550] border-[#E5E3DC] hover:border-[#D9822B]'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          ['Daily Sales', 'Custom Stitching', 'Bulk Order'] as TransactionCategory[]
                        ).map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setTxCategory(cat)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                              txCategory === cat
                                ? 'bg-[#2E7D32] text-white border-[#2E7D32]'
                                : 'bg-[#FBFBF9] text-[#4A5550] border-[#E5E3DC] hover:border-[#2E7D32]'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 4. Payment Mode (Physical Cash Drawer vs UPI Bank Account) & Description */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <span className="block text-xs font-semibold text-[#17211C] mb-1.5">
                        Payment Channel (Strictly Separated)
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setTxPaymentMode(PaymentMode.CASH)}
                          className={`py-2 px-2.5 text-xs font-semibold rounded-lg border transition-colors ${
                            txPaymentMode === PaymentMode.CASH
                              ? 'bg-[#17211C] text-white border-[#17211C]'
                              : 'bg-[#FBFBF9] text-[#4A5550] border-[#E5E3DC]'
                          }`}
                        >
                          Physical Cash
                        </button>
                        <button
                          type="button"
                          onClick={() => setTxPaymentMode(PaymentMode.UPI)}
                          className={`py-2 px-2.5 text-xs font-semibold rounded-lg border transition-colors ${
                            txPaymentMode === PaymentMode.UPI
                              ? 'bg-[#17211C] text-white border-[#17211C]'
                              : 'bg-[#FBFBF9] text-[#4A5550] border-[#E5E3DC]'
                          }`}
                        >
                          UPI / Digital
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="tx-desc"
                        className="block text-xs font-semibold text-[#17211C] mb-1.5"
                      >
                        Item Description{' '}
                        <span className="font-normal text-[#5A655E]">(Optional)</span>
                      </label>
                      <input
                        id="tx-desc"
                        type="text"
                        value={txDescription}
                        onChange={(e) => setTxDescription(e.target.value)}
                        placeholder={`Auto: ${txCategory}`}
                        className="w-full px-3.5 py-2 text-xs bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                      />
                    </div>
                  </div>

                  {/* 5. Underwriting Anomaly / Context Note */}
                  <div>
                    <label
                      htmlFor="tx-anomaly-note"
                      className="text-xs font-semibold text-[#17211C] mb-1 inline-flex items-center"
                    >
                      <span>Underwriting Context / Anomaly Note (Optional)</span>
                      <HelpTooltip label="Anomaly Note" content={HELP_TOOLTIPS.anomalyNote} />
                    </label>
                    <input
                      id="tx-anomaly-note"
                      type="text"
                      value={txAnomalyNote}
                      onChange={(e) => setTxAnomalyNote(e.target.value)}
                      placeholder="e.g., Closed 2 days for medical emergency, or Bulk festive stock purchase"
                      className="w-full px-3.5 py-2 text-xs bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                    />
                  </div>

                  {txError && (
                    <p role="alert" className="text-xs text-[#C62828] font-medium">
                      {txError}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E5E3DC]">
                    <button
                      type="button"
                      onClick={() => setTxModalOpen(false)}
                      className="px-4 py-2 text-xs font-semibold text-[#5A655E] hover:text-[#17211C]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors"
                    >
                      {txType === TransactionType.INCOME && !txIsHousehold
                        ? 'Save Sale (+ Money In)'
                        : txIsHousehold || txType === TransactionType.HOUSEHOLD_DRAW
                          ? 'Save Household Draw (- Cash)'
                          : 'Save Business Expense (- Cash)'}
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 2: DIRECT DAILY EXPENSE & SALES SHEET */}
              {txModalTab === 'DAILY_SHEET' && (
                <form onSubmit={handleSaveDailySheet} className="space-y-4">
                  <div className="p-3.5 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#17211C] inline-flex items-center">
                        <span>Direct Daily Expense &amp; Sales Sheet</span>
                        <HelpTooltip
                          label="Direct Daily Expense Sheet"
                          content={HELP_TOOLTIPS.dailyItemChecklist}
                        />
                      </span>
                      <button
                        type="button"
                        onClick={handleLoadVendorSheetExample}
                        className="px-2.5 py-1 text-[11px] font-semibold text-[#0F4C3A] bg-white border border-[#0F4C3A]/30 rounded-md hover:bg-[#0F4C3A] hover:text-white transition-colors"
                      >
                        Load Example (₹400 Vegetables/Stock + ₹100 Petrol + ₹200 Lunch)
                      </button>
                    </div>
                    <p className="text-[11px] text-[#5A655E] leading-relaxed">
                      Enter the exact items you paid for today and choose whether each came from your{' '}
                      <strong>Physical Cash Drawer</strong> or <strong>UPI Bank Account</strong>.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <span className="block text-xs font-semibold text-[#17211C]">
                      1. Today&apos;s Direct Expenses &amp; Family Draws
                    </span>

                    {/* Row A: Stock */}
                    <div className="p-3 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <div className="sm:col-span-5">
                        <label
                          htmlFor="sheet-stock"
                          className="block text-xs font-semibold text-[#17211C]"
                        >
                          Stock / Vegetables / Raw Materials
                        </label>
                      </div>
                      <div className="sm:col-span-4">
                        <input
                          id="sheet-stock"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={sheetStockAmt}
                          onChange={(e) => setSheetStockAmt(e.target.value)}
                          placeholder="₹0 (e.g. 400)"
                          className="w-full px-3 py-1.5 text-sm font-mono-num font-bold bg-white border border-[#E5E3DC] rounded-lg"
                        />
                      </div>
                      <div className="sm:col-span-3 flex gap-1">
                        {(['CASH', 'UPI'] as PaymentMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setSheetStockMode(m)}
                            className={`flex-1 py-1.5 text-[11px] font-semibold rounded border ${
                              sheetStockMode === m
                                ? 'bg-[#17211C] text-white border-[#17211C]'
                                : 'bg-white text-[#5A655E] border-[#E5E3DC]'
                            }`}
                          >
                            {m === 'CASH' ? 'Cash Box' : 'UPI Bank'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Row B: Transport */}
                    <div className="p-3 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <div className="sm:col-span-5">
                        <label
                          htmlFor="sheet-transport"
                          className="block text-xs font-semibold text-[#17211C]"
                        >
                          Petrol / Auto / Transport
                        </label>
                      </div>
                      <div className="sm:col-span-4">
                        <input
                          id="sheet-transport"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={sheetTransportAmt}
                          onChange={(e) => setSheetTransportAmt(e.target.value)}
                          placeholder="₹0 (e.g. 100)"
                          className="w-full px-3 py-1.5 text-sm font-mono-num font-bold bg-white border border-[#E5E3DC] rounded-lg"
                        />
                      </div>
                      <div className="sm:col-span-3 flex gap-1">
                        {(['CASH', 'UPI'] as PaymentMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setSheetTransportMode(m)}
                            className={`flex-1 py-1.5 text-[11px] font-semibold rounded border ${
                              sheetTransportMode === m
                                ? 'bg-[#17211C] text-white border-[#17211C]'
                                : 'bg-white text-[#5A655E] border-[#E5E3DC]'
                            }`}
                          >
                            {m === 'CASH' ? 'Cash Box' : 'UPI Bank'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Row C: Lunch / Misc */}
                    <div className="p-3 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <div className="sm:col-span-5">
                        <label
                          htmlFor="sheet-food"
                          className="block text-xs font-semibold text-[#17211C]"
                        >
                          Lunch, Tea &amp; Shop Sundries
                        </label>
                      </div>
                      <div className="sm:col-span-4">
                        <input
                          id="sheet-food"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={sheetFoodMiscAmt}
                          onChange={(e) => setSheetFoodMiscAmt(e.target.value)}
                          placeholder="₹0 (e.g. 200)"
                          className="w-full px-3 py-1.5 text-sm font-mono-num font-bold bg-white border border-[#E5E3DC] rounded-lg"
                        />
                      </div>
                      <div className="sm:col-span-3 flex gap-1">
                        {(['CASH', 'UPI'] as PaymentMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setSheetFoodMiscMode(m)}
                            className={`flex-1 py-1.5 text-[11px] font-semibold rounded border ${
                              sheetFoodMiscMode === m
                                ? 'bg-[#17211C] text-white border-[#17211C]'
                                : 'bg-white text-[#5A655E] border-[#E5E3DC]'
                            }`}
                          >
                            {m === 'CASH' ? 'Cash Box' : 'UPI Bank'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Row D: Household Draw */}
                    <div className="p-3 rounded-lg bg-[#FFF8F1] border border-[#F5D0A9] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <div className="sm:col-span-5">
                        <label
                          htmlFor="sheet-home"
                          className="block text-xs font-semibold text-[#7C3A00]"
                        >
                          Taken Home for Family / Groceries
                        </label>
                        <span className="block text-[10px] text-[#7C3A00]/80">
                          Isolated from shop profit · Private
                        </span>
                      </div>
                      <div className="sm:col-span-4">
                        <input
                          id="sheet-home"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={sheetHomeDrawAmt}
                          onChange={(e) => setSheetHomeDrawAmt(e.target.value)}
                          placeholder="₹0 (e.g. 200)"
                          className="w-full px-3 py-1.5 text-sm font-mono-num font-bold bg-white border border-[#F5D0A9] rounded-lg"
                        />
                      </div>
                      <div className="sm:col-span-3 flex gap-1">
                        {(['CASH', 'UPI'] as PaymentMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setSheetHomeDrawMode(m)}
                            className={`flex-1 py-1.5 text-[11px] font-semibold rounded border ${
                              sheetHomeDrawMode === m
                                ? 'bg-[#7C3A00] text-white border-[#7C3A00]'
                                : 'bg-white text-[#7C3A00] border-[#F5D0A9]'
                            }`}
                          >
                            {m === 'CASH' ? 'Cash Box' : 'UPI Bank'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Separate Physical Cash Sales vs UPI Bank Sales */}
                  <div className="pt-2">
                    <span className="block text-xs font-semibold text-[#17211C] mb-2">
                      2. Optional: Today&apos;s Sales (Strictly Separated — Cash Box vs UPI Bank)
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC]">
                        <label
                          htmlFor="sheet-cash-sales"
                          className="block text-[11px] font-semibold text-[#17211C] mb-1"
                        >
                          + Physical Cash Sales (Notes in Drawer) ₹
                        </label>
                        <input
                          id="sheet-cash-sales"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={sheetCashSales}
                          onChange={(e) => setSheetCashSales(e.target.value)}
                          placeholder="0"
                          className="w-full px-3 py-1.5 text-sm font-mono-num font-bold bg-white border border-[#E5E3DC] rounded-lg"
                        />
                      </div>
                      <div className="p-3 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC]">
                        <label
                          htmlFor="sheet-upi-sales"
                          className="block text-[11px] font-semibold text-[#0F4C3A] mb-1"
                        >
                          + UPI QR Sales (PhonePe/GPay in Bank) ₹
                        </label>
                        <input
                          id="sheet-upi-sales"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={sheetUpiSales}
                          onChange={(e) => setSheetUpiSales(e.target.value)}
                          placeholder="0"
                          className="w-full px-3 py-1.5 text-sm font-mono-num font-bold bg-white border border-[#E5E3DC] rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#F4F3EE] border border-[#E5E3DC] space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#4A5550]">Total Direct Shop Expenses:</span>
                      <span className="font-mono-num font-bold text-[#C62828]">
                        -{formatINR(sheetTotalShopExpenses)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#4A5550]">Total Family / Household Draw:</span>
                      <span className="font-mono-num font-bold text-[#D9822B]">
                        -{formatINR(sheetHomeDrawNum)}
                      </span>
                    </div>
                    <div className="pt-1.5 border-t border-[#E5E3DC] flex justify-between font-semibold">
                      <span className="text-[#17211C]">Available Cash After Saving:</span>
                      <span className="font-mono-num text-[#0F4C3A]">
                        {formatINR(vendorFinancials.availableCash)} &rarr;{' '}
                        {formatINR(vendorFinancials.availableCash + sheetNetImpact)}
                      </span>
                    </div>
                  </div>

                  {sheetError && (
                    <p role="alert" className="text-xs text-[#C62828] font-medium">
                      {sheetError}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E5E3DC]">
                    <button
                      type="button"
                      onClick={() => setTxModalOpen(false)}
                      className="px-4 py-2 text-xs font-semibold text-[#5A655E] hover:text-[#17211C]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors"
                    >
                      Save Daily Sheet Items
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 2: APPLY FOR MICROLOAN WITH SMART DISCLOSURE BOX & ITEMIZED USE-OF-FUNDS */}
      <AnimatePresence>
        {loanModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              transition={{ type: 'spring', stiffness: 300, damping: 28 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="modal-apply-loan-title"
              className="w-full max-w-2xl bg-white border border-[#E5E3DC] rounded-t-2xl sm:rounded-xl p-6 space-y-5 max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#E5E3DC]">
                <div>
                  <h2
                    id="modal-apply-loan-title"
                    className="text-lg font-semibold text-[#17211C] font-sans"
                  >
                    Apply for Working Capital Facility
                  </h2>
                  <p className="text-xs text-[#5A655E]">
                    Includes Borrowers&apos; Bill of Rights Smart Disclosure &amp; 5 C&apos;s
                    Pre-Check
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close loan application modal"
                  onClick={() => setLoanModalOpen(false)}
                  className="p-1.5 text-[#5A655E] hover:text-[#17211C]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Pre-Application Self-Audit Gate */}
              <div className="p-3.5 rounded-xl bg-[#FBFBF9] border border-[#E5E3DC] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#0F4C3A]" />
                  <span className="font-semibold text-[#17211C]">
                    Borrower Self-Audit Readiness: {fiveCsScorecard.overallScore}/100
                  </span>
                </div>
                <span className="font-mono-num text-[#5A655E]">
                  Current DSCR: <strong>{vendorFinancials.dscrLabel}</strong> · Burden:{' '}
                  <strong>{vendorFinancials.repaymentBurdenLabel}</strong>
                </span>
              </div>

              <form onSubmit={handleCreateLoanApp} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="loan-structure"
                      className="block text-xs font-medium text-[#17211C] mb-1"
                    >
                      Facility Structure
                    </label>
                    <select
                      id="loan-structure"
                      value={loanStructure}
                      onChange={(e) => setLoanStructure(e.target.value as LoanStructureType)}
                      className="w-full px-3.5 py-2 text-xs bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg"
                    >
                      <option value="MICROLOAN">Microloan (Short-Term Working Capital)</option>
                      <option value="TERM_LOAN">Term Loan (Fixed Amortization Schedule)</option>
                      <option value="REVOLVING_CREDIT">
                        Revolving Credit Line (Draw &amp; Replenish)
                      </option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="loan-collateral"
                      className="block text-xs font-medium text-[#17211C] mb-1"
                    >
                      Collateral / Guarantee Type
                    </label>
                    <select
                      id="loan-collateral"
                      value={collateralType}
                      onChange={(e) => setCollateralType(e.target.value as CollateralType)}
                      className="w-full px-3.5 py-2 text-xs bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg"
                    >
                      <option value="UNSECURED">Unsecured (Cash-Flow Underwritten)</option>
                      <option value="GROUP_GUARANTEE">SHG / Joint Liability Group Guarantee</option>
                      <option value="SECURED_EQUIPMENT">Secured by Shop Equipment / Asset</option>
                    </select>
                  </div>
                </div>

                {collateralType !== 'UNSECURED' && (
                  <div>
                    <label
                      htmlFor="collateral-desc"
                      className="block text-xs font-medium text-[#17211C] mb-1"
                    >
                      Pledged Asset / SHG Reference Details
                    </label>
                    <input
                      id="collateral-desc"
                      type="text"
                      value={collateralDescription}
                      onChange={(e) => setCollateralDescription(e.target.value)}
                      placeholder="e.g., 2 Jack F4 Industrial Sewing Machines or SHG Group Code"
                      className="w-full px-3.5 py-2 text-xs bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="loan-purpose"
                    className="block text-xs font-medium text-[#17211C] mb-1"
                  >
                    Working Capital / Equipment Purpose
                  </label>
                  <input
                    id="loan-purpose"
                    type="text"
                    value={loanPurpose}
                    onChange={(e) => setLoanPurpose(e.target.value)}
                    placeholder="Enter business purpose for this facility"
                    className="w-full px-3.5 py-2 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="loan-amount"
                      className="text-xs font-medium text-[#17211C] mb-1 inline-flex items-center"
                    >
                      <span>Requested Principal (₹)</span>
                      <HelpTooltip
                        label="Principal Amount vs. Outstanding Balance"
                        content={HELP_TOOLTIPS.principalVsBalance}
                      />
                    </label>
                    <input
                      id="loan-amount"
                      type="number"
                      min={5000}
                      max={200000}
                      step={1000}
                      value={loanAmount}
                      onChange={(e) => handleLoanAmountChange(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A] font-mono-num"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="loan-tenure"
                      className="block text-xs font-medium text-[#17211C] mb-1"
                    >
                      Tenure (Months)
                    </label>
                    <select
                      id="loan-tenure"
                      value={loanTenure}
                      onChange={(e) => setLoanTenure(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                    >
                      <option value="3">3 Months</option>
                      <option value="6">6 Months</option>
                      <option value="12">12 Months</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="loan-lender"
                      className="text-xs font-medium text-[#17211C] mb-1 inline-flex items-center"
                    >
                      <span>Community Lender</span>
                      <HelpTooltip
                        label="Annual Interest Rate"
                        content={HELP_TOOLTIPS.annualInterestRate}
                      />
                    </label>
                    <select
                      id="loan-lender"
                      value={loanLender}
                      onChange={(e) => setLoanLender(e.target.value)}
                      className="w-full px-3.5 py-2 text-xs bg-[#FBFBF9] border border-[#E5E3DC] rounded-lg focus:outline-none focus:border-[#0F4C3A]"
                    >
                      <option value="Janakalyan Mahila Sahakari Bank">
                        Janakalyan Sahakari (17.5% p.a.)
                      </option>
                      <option value="Pragati Microfinance Foundation">
                        Pragati MFI (16.5% p.a.)
                      </option>
                    </select>
                  </div>
                </div>

                {/* Itemized Use-of-Funds Builder */}
                <div className="p-3.5 rounded-xl bg-[#FBFBF9] border border-[#E5E3DC] space-y-2.5">
                  <span className="block text-xs font-semibold text-[#17211C]">
                    Itemized Use-of-Funds Breakdown (Must Sum to {formatINR(Number(loanAmount) || 0)}
                    )
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="uof-eq" className="block text-[11px] text-[#5A655E] mb-1">
                        Equipment / Tools (₹)
                      </label>
                      <input
                        id="uof-eq"
                        type="number"
                        min={0}
                        value={uofEquipment}
                        onChange={(e) => setUofEquipment(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-white border border-[#E5E3DC] rounded"
                      />
                    </div>
                    <div>
                      <label htmlFor="uof-inv" className="block text-[11px] text-[#5A655E] mb-1">
                        Initial Inventory / Stock (₹)
                      </label>
                      <input
                        id="uof-inv"
                        type="number"
                        min={0}
                        value={uofInventory}
                        onChange={(e) => setUofInventory(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-white border border-[#E5E3DC] rounded"
                      />
                    </div>
                    <div>
                      <label htmlFor="uof-buf" className="block text-[11px] text-[#5A655E] mb-1">
                        Working Capital Buffer (₹)
                      </label>
                      <input
                        id="uof-buf"
                        type="number"
                        min={0}
                        value={uofBuffer}
                        onChange={(e) => setUofBuffer(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-white border border-[#E5E3DC] rounded"
                      />
                    </div>
                  </div>
                </div>

                {/* Smart Disclosure Box (Borrowers' Bill of Rights) */}
                <div className="p-4 rounded-xl bg-[#F4F3EE] border border-[#E5E3DC] space-y-2 text-xs">
                  <div className="flex items-center justify-between font-semibold text-[#0F4C3A]">
                    <span className="inline-flex items-center">
                      <span>Smart Disclosure Box — True Cost of Credit</span>
                      <HelpTooltip label="APR & Cost" content={HELP_TOOLTIPS.aprAndCost} />
                    </span>
                    <span>Prepayment Penalty: ₹0</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#E5E3DC]">
                    <div>
                      <span className="text-[#5A655E] block">Sanctioned Principal:</span>
                      <strong className="font-mono-num text-[#17211C]">
                        {formatINR(liveLoanDisclosure.sanctionedPrincipal)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#5A655E] block">
                        Upfront Processing Fee ({liveLoanDisclosure.processingFeePct}%):
                      </span>
                      <strong className="font-mono-num text-[#C62828]">
                        -{formatINR(liveLoanDisclosure.processingFeeAmount)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#5A655E] block">Net Disbursed Cash to You:</span>
                      <strong className="font-mono-num text-[#0F4C3A]">
                        {formatINR(liveLoanDisclosure.netDisbursedCash)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#5A655E] block">Monthly Installment (EMI):</span>
                      <strong className="font-mono-num text-[#17211C]">
                        {formatINR(liveLoanDisclosure.monthlyInstallment)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#5A655E] block">Total Interest + Effective APR:</span>
                      <strong className="font-mono-num text-[#17211C]">
                        {formatINR(liveLoanDisclosure.totalInterestPayable)} (
                        {liveLoanDisclosure.effectiveAprPct}% APR)
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#5A655E] block">Total Payback Amount:</span>
                      <strong className="font-mono-num text-[#17211C]">
                        {formatINR(liveLoanDisclosure.totalPaybackAmount)}
                      </strong>
                    </div>
                  </div>
                </div>

                {loanError && (
                  <p role="alert" className="text-xs text-[#C62828] font-medium">
                    {loanError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E5E3DC]">
                  <button
                    type="button"
                    onClick={() => setLoanModalOpen(false)}
                    className="px-4 py-2 text-xs font-semibold text-[#5A655E] hover:text-[#17211C]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors"
                  >
                    Submit Consented Application
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';

export const HELP_TOOLTIPS = {
  availableCash:
    "This is the actual earned cash your shop has left after paying today's shop operating expenses and taking out personal grocery money. It is the money available to buy new stock or pay your loan.",
  netBusinessCashFlow:
    'Total earned shop sales minus what you spent on goods, rent, and shop bills. Loan disbursements are never counted as income here—it shows strictly whether your shop operations made a profit before taking any money home.',
  householdDraw:
    'Money taken out for personal and family needs (like home food, medicine, or school fees). Keeping this separate protects your shop from running out of working capital.',
  repaymentGap:
    'The difference between what you owe on your next loan payment and the earned cash you have saved (clamped at ₹0 when you have a surplus). A gap means you need to collect more money before the due date.',
  installmentReadiness:
    'Shows how easily your daily shop earnings can cover your upcoming loan payment without putting your business at risk.',
  dscr:
    'Debt Service Coverage Ratio (DSCR) compares your Net Business Cash Flow to your monthly loan installment. A ratio of 1.25x or higher means your shop earns at least 25% more profit than needed to pay your debt.',
  aprAndCost:
    'Effective Annual Percentage Rate (APR) and Total Cost of Capital show the true yearly cost of borrowing—including both interest and any upfront processing fees deducted from your disbursed cash.',
  principalVsBalance:
    'Sanctioned Principal is the original loan amount approved. Net Disbursed Cash is what you actually receive after upfront fees. Outstanding Principal is what is still left to repay after confirmed payments.',
  disbursedLoanCapital:
    'Borrowed loan funds held for your shop equipment or inventory. Because a loan is a liability you must repay—not earned sales revenue—it is tracked separately so it never falsely inflates your business profit.',
  reconciliationStatus:
    'When you pay an installment, it first shows as Awaiting Confirmation. Once your lender verifies the transfer, it becomes Confirmed (PAID) and reduces your Outstanding Principal.',
  fiveCsOfCredit:
    'Real-world lenders evaluate your business across 5 areas: Capacity (cash flow vs. debt), Character (regular ledger logging & on-time payments), Capital (cash reserves), Collateral (equipment or group backing), and Conditions (productive use of funds).',
  anomalyNote:
    'A short note explaining an unusual drop in sales or a large one-time stock purchase (e.g., "Closed 3 days for family health" or "Bulk festival fabric purchase"). Helps your loan officer understand the context instead of rejecting your application.',
  consentedDataSharing:
    'The business numbers you have agreed to let your loan officer see. Lenders never see your private family expenses.',
  startingCashFloat:
    "The physical cash you already had in your shop's drawer before logging daily entries here.",
  operatingExpenses:
    'Money spent strictly to run your shop—like buying raw materials, vegetables/stock, paying stall rent, electricity, petrol, or tea/lunch.',
  upiVsCashSplit:
    'Separates digital UPI QR payments (which go straight into your bank account via PhonePe/GPay/Paytm) from physical currency notes in your shop drawer.',
  annualInterestRate:
    'The yearly nominal interest rate charged by the microfinance institution. Always compare this with the Effective APR in the Smart Disclosure Box.',
  gracePeriodRequest:
    'Asking your loan officer for a few extra days to pay an upcoming installment when shop sales are temporarily slow, so you avoid late penalties.',
  immutableAuditLog:
    'A permanent, tamper-proof visitor book showing the exact date, time, and name of every loan officer who viewed your shared business numbers.',
  collectionEfficiency:
    'The percentage of scheduled installment money actually confirmed and collected on time across all active disbursed borrowers.',
  earlyShortfallWatch:
    'Borrowers whose current earned cash in hand is lower than their next upcoming installment, giving field officers early notice to offer support.',
  dailyItemChecklist:
    'Log your real daily items (like ₹400 for stock/vegetables, ₹100 for petrol, ₹200 for lunch/tea, or ₹300 for home groceries) and choose whether each was paid from your Physical Cash Drawer or UPI Bank Account.',
} as const;

interface HelpTooltipProps {
  content: string;
  label?: string;
}

export const HelpTooltip: React.FC<HelpTooltipProps> = ({ content, label }) => {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <span
      ref={wrapperRef}
      className="relative inline-flex items-center align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label ? `Explain ${label}` : 'Explain this term'}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="min-w-[44px] min-h-[44px] -my-3 -mx-1.5 text-stone-400 hover:text-stone-700 transition-colors cursor-pointer inline-flex items-center justify-center ml-0.5 focus:outline-none"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>

      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 sm:w-72 bg-[#18191B] text-[#FBFBF9] text-xs font-normal leading-relaxed p-2.5 rounded-lg shadow-lg max-w-xs border border-stone-700 z-50 text-left pointer-events-auto"
        >
          {content}
        </span>
      )}
    </span>
  );
};

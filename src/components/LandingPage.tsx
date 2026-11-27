import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  EyeOff,
  FileCheck2,
  Lock,
  ShieldCheck,
  Store,
  TrendingUp,
  Users,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { HELP_TOOLTIPS, HelpTooltip } from './HelpTooltip';

export const LandingPage: React.FC = () => {
  const { navigate, loginWithDemoRole, isAuthenticated, user } = usePlatform();

  // Demo Mode Quarantine: Only accessible on the public homepage when no real user is authenticated
  const canLaunchTestDemo = !isAuthenticated || Boolean(user?.isDemo);

  return (
    <div className="min-h-screen bg-[#FBFBF9] text-[#17211C] flex flex-col">
      {/* Top Bar Contract: Zone 1 Brand | Zone 2 Nav Links | Zone 3 Primary Action */}
      <header className="sticky top-0 z-30 bg-[#FBFBF9]/95 backdrop-blur-sm border-b border-[#E5E3DC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="text-xl font-bold tracking-tight text-[#0F4C3A] font-editorial whitespace-nowrap shrink-0"
          >
            Samriddhi
          </a>

          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4A5550]"
          >
            <a
              href="#problem"
              className="hover:text-[#0F4C3A] transition-colors whitespace-nowrap shrink-0"
            >
              Core Problem
            </a>
            <a
              href="#two-sided"
              className="hover:text-[#0F4C3A] transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#bill-of-rights"
              className="hover:text-[#0F4C3A] transition-colors whitespace-nowrap shrink-0"
            >
              Borrowers&rsquo; Bill of Rights
            </a>
            <a
              href="#trust-privacy"
              className="hover:text-[#0F4C3A] transition-colors whitespace-nowrap shrink-0"
            >
              DPDP Compliance
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="px-3.5 py-2 text-sm font-medium text-[#0F4C3A] hover:bg-[#0F4C3A]/5 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => navigate('/signup')}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Create Account
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section: Strictly Informational & Architectural (No hardcoded user profiles or live dashboards) */}
        <section className="py-12 md:py-20 border-b border-[#E5E3DC]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              {/* Left Column: Value Proposition & Primary Actions */}
              <div className="lg:col-span-7 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-semibold tracking-wider text-[#D9822B] mb-4">
                    Two-Sided Financial Health Partner · Micro-Entrepreneurs &amp; Community Lenders
                  </p>
                  <h1
                    className="text-3xl sm:text-4xl lg:text-[46px] font-semibold text-[#17211C] leading-[1.15] tracking-tight mb-6"
                    style={{ textWrap: 'balance' }}
                  >
                    Dignified Cash-Flow Intelligence for Vendors. Verifiable Portfolio Health for
                    Lenders.
                  </h1>
                  <p className="text-base sm:text-lg text-[#4A5550] leading-relaxed max-w-2xl mb-8">
                    Samriddhi acts as a smart financial health partner rather than a debt-collection
                    tracker—isolating personal household draws and loan liabilities from earned shop
                    revenue while giving microfinance institutions early repayment risk signals
                    without invading borrower privacy.
                  </p>

                  <div className="flex flex-wrap items-center gap-4 mb-10">
                    <button
                      type="button"
                      onClick={() => navigate('/signup')}
                      className="px-6 py-3.5 text-sm font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <span>Create Account</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/login')}
                      className="px-5 py-3.5 text-sm font-semibold text-[#0F4C3A] bg-white border border-[#E5E3DC] hover:border-[#0F4C3A] rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Sign In to Workspace
                    </button>
                  </div>
                </div>

                {/* View Test Demo (Quarantined strictly to unauthenticated visitors) */}
                {canLaunchTestDemo && (
                  <div className="pt-6 border-t border-[#E5E3DC]">
                    <p className="text-xs font-medium text-[#5A655E] mb-3">
                      Quarantined Demo Sandbox (Available while unauthenticated):
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => void loginWithDemoRole('VENDOR')}
                        className="px-4 py-2 text-xs font-semibold bg-white border border-[#E5E3DC] hover:border-[#0F4C3A] text-[#0F4C3A] rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        View Test Demo (Vendor)
                      </button>
                      <button
                        type="button"
                        onClick={() => void loginWithDemoRole('LENDER_OFFICER')}
                        className="px-4 py-2 text-xs font-semibold bg-[#0F4C3A]/5 border border-[#0F4C3A]/30 hover:border-[#0F4C3A] text-[#0F4C3A] rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        View Test Demo (Lender Officer)
                      </button>
                      <button
                        type="button"
                        onClick={() => void loginWithDemoRole('PLATFORM_ADMIN')}
                        className="px-4 py-2 text-xs font-semibold bg-[#F4F3EE] border border-[#E5E3DC] hover:border-[#0F4C3A] text-[#17211C] rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        View Test Demo (Platform Admin)
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Architectural Formula & Firewall Specification Card */}
              <div className="lg:col-span-5 flex">
                <div
                  id="distress-engine"
                  className="w-full bg-white border border-[#E5E3DC] rounded-xl p-6 flex flex-col justify-between space-y-6"
                >
                  <div>
                    <div className="pb-4 mb-5 border-b border-[#E5E3DC]">
                      <p className="text-xs font-semibold text-[#0F4C3A]">
                        Audited Accounting &amp; Risk Engine
                      </p>
                      <h2 className="text-lg font-semibold text-[#17211C] font-sans mt-0.5">
                        Zero-Contamination Cash Firewall &amp; DSCR Math
                      </h2>
                    </div>

                    <div className="space-y-4">
                      <div className="p-4 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] space-y-1.5">
                        <p className="text-xs font-semibold text-[#0F4C3A] flex items-center">
                          <span>01 · Loans Are Liabilities, Never Income</span>
                          <HelpTooltip
                            label="Disbursed Loan Capital"
                            content={HELP_TOOLTIPS.disbursedLoanCapital}
                          />
                        </p>
                        <p className="text-sm font-mono-num font-semibold text-[#17211C]">
                          Net Business Cash Flow = Earned Sales &minus; Operating Expenses
                        </p>
                        <p className="text-xs text-[#5A655E]">
                          Loan disbursements are tracked as Reserved Loan Funds (liabilities) and
                          never inflate earned shop revenue or profit margins.
                        </p>
                      </div>

                      <div className="p-4 rounded-lg bg-[#FBFBF9] border border-[#E5E3DC] space-y-1.5">
                        <p className="text-xs font-semibold text-[#D9822B] flex items-center">
                          <span>02 · The Household Expense Firewall</span>
                          <HelpTooltip label="Household Draw" content={HELP_TOOLTIPS.householdDraw} />
                        </p>
                        <p className="text-sm font-mono-num font-semibold text-[#17211C]">
                          Available Cash = Net Business Flow &minus; Household Draws
                        </p>
                        <p className="text-xs text-[#5A655E]">
                          Isolates family groceries, medicine, and school fees from operating profit
                          while keeping private family line items hidden from lenders.
                        </p>
                      </div>

                      <div className="p-4 rounded-lg bg-[#FFF8F1] border border-[#F5D0A9] space-y-1.5">
                        <p className="text-xs font-semibold text-[#E65100] flex items-center">
                          <span>03 · DSCR &amp; Clamped Repayment Gap</span>
                          <HelpTooltip label="DSCR" content={HELP_TOOLTIPS.dscr} />
                        </p>
                        <p className="text-sm font-mono-num font-semibold text-[#7C3A00]">
                          Repayment Gap = max(0, Upcoming Repayment &minus; Available Cash)
                        </p>
                        <p className="text-xs text-[#7C3A00]/90">
                          Flags projected installment shortfalls days before a due date so vendors
                          can pause non-essential stock purchases or request a 5-day grace window.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[#E5E3DC] flex items-center justify-between text-xs text-[#5A655E]">
                    <span>Normalized Relational Persistence</span>
                    <span>DPDP Act 2023 Consent Gate</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Real-World Problem Statement Strip */}
            <div
              id="problem"
              className="mt-12 pt-8 border-t border-[#E5E3DC] grid grid-cols-1 md:grid-cols-2 gap-8"
            >
              <div className="bg-white border border-[#E5E3DC] rounded-xl p-6">
                <div className="flex items-center gap-2.5 text-xs font-semibold text-[#E65100] mb-2">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Problem 01 · The Vendor&rsquo;s Cash Trap</span>
                </div>
                <h3 className="text-base font-semibold text-[#17211C] font-sans mb-2">
                  Mixing Household Draws with Working Capital
                </h3>
                <p className="text-sm text-[#4A5550] leading-relaxed">
                  Informal enterprises routinely mix family groceries, medical bills, and school
                  fees directly with shop cash. A vendor may generate strong daily sales, assume
                  they are liquid, spend cash at home, and find themselves short when a loan
                  installment falls due.
                </p>
              </div>

              <div className="bg-white border border-[#E5E3DC] rounded-xl p-6">
                <div className="flex items-center gap-2.5 text-xs font-semibold text-[#0F4C3A] mb-2">
                  <EyeOff className="w-4 h-4" />
                  <span>Problem 02 · The Lender&rsquo;s Blind Spot</span>
                </div>
                <h3 className="text-base font-semibold text-[#17211C] font-sans mb-2">
                  Zero Visibility Until After a Payment Default
                </h3>
                <p className="text-sm text-[#4A5550] leading-relaxed">
                  Community lenders and MFIs traditionally lack visibility into day-to-day business
                  health, discovering borrower distress only after a missed repayment triggers
                  penalties. Consented cash-flow aggregates replace reactive collection with early
                  restructuring.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Two-Sided Feature Grid */}
        <section id="two-sided" className="py-16 md:py-20 border-b border-[#E5E3DC]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl mb-12">
              <p className="text-xs font-semibold text-[#0F4C3A] tracking-wider mb-2">
                01. How It Works
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold text-[#17211C]">
                Two Linked Interfaces Sharing One Audited Relational Engine
              </h2>
              <p className="text-sm sm:text-base text-[#4A5550] mt-3">
                Vendors manage direct daily cash flow and privacy permissions, while lenders review
                consented 5 C&rsquo;s underwriting scorecards and reconcile installments.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Vendor Column */}
              <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-5 mb-6 border-b border-[#E5E3DC]">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-[#0F4C3A]/10 text-[#0F4C3A] flex items-center justify-center">
                        <Store className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold text-[#17211C] font-sans">
                          For the Vendor (Direct Daily Cash-Flow Ledger)
                        </h3>
                        <p className="text-xs text-[#5A655E]">
                          Tailors · Kirana Shops · Street Vendors · Handloom Artisans
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-5">
                    <div className="flex items-start gap-3.5">
                      <TrendingUp className="w-5 h-5 text-[#0F4C3A] shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-sm font-semibold text-[#17211C]">
                          Direct Daily Cash Flow &amp; Household Firewall
                        </h4>
                        <p className="text-sm text-[#4A5550] mt-1">
                          Record daily earnings (strictly separated by UPI Bank vs. Physical Cash)
                          and operating expenses while isolating personal household draws.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5">
                      <CheckCircle2 className="w-5 h-5 text-[#2E7D32] shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-sm font-semibold text-[#17211C]">
                          5 C&rsquo;s Self-Audit &amp; Smart Disclosure Box
                        </h4>
                        <p className="text-sm text-[#4A5550] mt-1">
                          Inspect your DSCR and 5 C&rsquo;s readiness before applying, view upfront
                          fee deductions and Effective APR, and receive actionable recovery steps if
                          declined.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5">
                      <EyeOff className="w-5 h-5 text-[#D9822B] shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-sm font-semibold text-[#17211C]">
                          Granular Privacy Control Vault
                        </h4>
                        <p className="text-sm text-[#4A5550] mt-1">
                          Consent to share 30-day revenue summaries with lenders while keeping
                          personal household spending private and inspecting every profile access
                          log.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-8 pt-5 border-t border-[#E5E3DC] flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/signup')}
                    className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#135D43] rounded-lg transition-colors inline-flex items-center gap-2"
                  >
                    <span>Register as Vendor</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Lender Column */}
              <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-5 mb-6 border-b border-[#E5E3DC]">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-[#D9822B]/15 text-[#D9822B] flex items-center justify-center">
                        <Users className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold text-[#17211C] font-sans">
                          For the Lender (Institutional Risk Portal)
                        </h3>
                        <p className="text-xs text-[#5A655E]">
                          Microfinance Institutions · Cooperative Banks · Credit Officers
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-5">
                    <div className="flex items-start gap-3.5">
                      <FileCheck2 className="w-5 h-5 text-[#0F4C3A] shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-sm font-semibold text-[#17211C]">
                          5 C&rsquo;s Underwriting &amp; Anomaly Notes
                        </h4>
                        <p className="text-sm text-[#4A5550] mt-1">
                          Evaluate Capacity (DSCR), Character, Capital, Collateral, and Conditions
                          alongside borrower-annotated explanations for temporary cash dips.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5">
                      <ShieldCheck className="w-5 h-5 text-[#2E7D32] shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-sm font-semibold text-[#17211C]">
                          Two-Step Installment Reconciliation
                        </h4>
                        <p className="text-sm text-[#4A5550] mt-1">
                          Verify vendor-submitted installment payments (
                          <code>AWAITING_CONFIRMATION</code>) before marking them <code>PAID</code>{' '}
                          and reducing outstanding principal.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5">
                      <Lock className="w-5 h-5 text-[#D9822B] shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-sm font-semibold text-[#17211C]">
                          State-Machine Guarded Disbursal Pipeline
                        </h4>
                        <p className="text-sm text-[#4A5550] mt-1">
                          Enforces strict transitions from <code>SUBMITTED</code> to{' '}
                          <code>DISBURSED</code> and <code>CLOSED</code>, or provides structured
                          denial recovery plans.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-8 pt-5 border-t border-[#E5E3DC] flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/signup')}
                    className="px-5 py-2.5 text-xs font-semibold text-[#0F4C3A] bg-[#0F4C3A]/10 hover:bg-[#0F4C3A]/15 rounded-lg transition-colors inline-flex items-center gap-2"
                  >
                    <span>Register as Lender Officer</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Borrowers' Bill of Rights & True Cost of Credit Section */}
        <section id="bill-of-rights" className="py-16 md:py-20 border-b border-[#E5E3DC]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl mb-10">
              <p className="text-xs font-semibold text-[#D9822B] tracking-wider mb-2">
                02. Responsible Lending Guardrails
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold text-[#17211C]">
                Small Business Borrowers&rsquo; Bill of Rights
              </h2>
              <p className="text-sm sm:text-base text-[#4A5550] mt-2">
                Every loan facility on Samriddhi enforces transparent Smart Disclosure Box pricing,
                upfront fee clarity, and zero prepayment penalties.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-2">
                <p className="text-xs font-semibold text-[#0F4C3A]">
                  Right 01 · Net Disbursed Cash Clarity
                </p>
                <h3 className="text-base font-semibold text-[#17211C]">
                  Sanctioned Principal vs. Net Disbursed Cash
                </h3>
                <p className="text-sm text-[#4A5550] leading-relaxed">
                  Upfront origination and processing fees are disclosed before submission so
                  borrowers know the exact net cash credited to their account versus the principal
                  amortized.
                </p>
              </div>

              <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-2">
                <p className="text-xs font-semibold text-[#0F4C3A]">
                  Right 02 · Effective APR &amp; Zero Prepayment Penalty
                </p>
                <h3 className="text-base font-semibold text-[#17211C]">
                  True Cost of Capital in Rupees &amp; APR
                </h3>
                <p className="text-sm text-[#4A5550] leading-relaxed">
                  Every Smart Disclosure Box displays Total Interest Payable, Effective Annual
                  Percentage Rate (APR), Total Payback Amount, and a guaranteed ₹0 early repayment
                  penalty.
                </p>
              </div>

              <div className="bg-white border border-[#E5E3DC] rounded-xl p-6 space-y-2">
                <p className="text-xs font-semibold text-[#0F4C3A]">
                  Right 03 · Actionable Denial Recovery
                </p>
                <h3 className="text-base font-semibold text-[#17211C]">
                  Turn a &ldquo;No&rdquo; into a &ldquo;Yes&rdquo;
                </h3>
                <p className="text-sm text-[#4A5550] leading-relaxed">
                  Applications are never declined with a dead-end rejection. Structured denial reason
                  codes generate a step-by-step Path-to-Approval plan for the borrower.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Trust & Privacy Section */}
        <section id="trust-privacy" className="py-16 bg-white border-b border-[#E5E3DC]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div>
                <p className="text-xs font-semibold text-[#0F4C3A] mb-2">
                  01 · DPDP Act 2023 Alignment
                </p>
                <h3 className="text-base font-semibold text-[#17211C] font-sans mb-2">
                  Purpose-Bound Consent Architecture
                </h3>
                <p className="text-sm text-[#4A5550] leading-relaxed">
                  Vendors act as Data Principals with explicit, revocable toggles over 30-day
                  revenue summaries, expense ratios, and repayment logs.
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#0F4C3A] mb-2">
                  02 · RBI Digital Lending Guidelines
                </p>
                <h3 className="text-base font-semibold text-[#17211C] font-sans mb-2">
                  Transparent Key Fact Statements
                </h3>
                <p className="text-sm text-[#4A5550] leading-relaxed">
                  Every microloan facility displays clear annual percentage rates, principal-interest
                  splits, and penalty-free grace window options for temporary cash-flow dips.
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#0F4C3A] mb-2">
                  03 · Tamper-Evident Access Logs
                </p>
                <h3 className="text-base font-semibold text-[#17211C] font-sans mb-2">
                  Every Lender View is Recorded
                </h3>
                <p className="text-sm text-[#4A5550] leading-relaxed">
                  Whenever a credit officer opens a borrower dossier, the vendor’s Privacy Vault
                  logs the exact timestamp, officer name, and masked fields.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#FBFBF9] py-10 text-xs text-[#5A655E]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <p className="font-semibold text-[#0F4C3A] text-sm font-editorial">Samriddhi</p>
            <p className="mt-1">
              Aligned with Digital Personal Data Protection (DPDP) Act 2023 &amp; RBI Fair Practices
              Code for Microfinance Institutions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="hover:text-[#0F4C3A] transition-colors"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => navigate('/signup')}
              className="hover:text-[#0F4C3A] transition-colors"
            >
              Create Account
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};

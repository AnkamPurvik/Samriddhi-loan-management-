# Lender Command Console Overhaul & Midnight Sapphire Vault Boot

Transform the Samriddhi Lender Workspace from sparse summary cards into a high-craft institutional underwriting, early-distress, and portfolio-intelligence command console backed by 6 diverse micro-entrepreneurs across real risk tiers in PostgreSQL, paired with an animated Midnight Sapphire Vault Boot experience whenever launching a workspace.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> All core scope and experience choices below were confirmed during discovery and govern this plan. Please review and click **Proceed** to execute, or request any adjustments before code changes begin.

- **Confirmed Decision 1 — Rich Multi-Tier Portfolio Data**: Enrich the idempotent PostgreSQL demo portfolio with **6 distinct micro-entrepreneurs** across Jaipur & surrounding markets (spanning `ON_TRACK`, `ATTENTION`, `POTENTIAL_SHORTFALL`, and `CONSENT_REVOKED` states), multiple active microloans & equipment term loans, 4 credit applications across pipeline stages, realistic installment schedules (including upcoming 14-day dues and overdue/exception items), and consent-access audit events—while preserving Ananya Devi's existing Vendor workspace intact.
- **Confirmed Decision 2 — Full Lender Command Suite**: Rework every single tab of the Lender Console (**Overview**, **Borrower Queue**, **Applications**, **Reconciliation**, and **Portfolio Reports**) with meaningful microlending analytics: early-distress radar, 14-day repayment calendar, consent-gated 5 C's Underwriting Scorecard, Key Fact Statement (KFS) & "Path to Yes" recovery workflows, side-by-side settlement variance workbench, and PAR (Portfolio at Risk) aging + sector exposure analytics.
- **Confirmed Decision 3 — Animated Midnight Sapphire Vault Boot**: Replace the static loading placeholder with a tactile Midnight Sapphire Vault Boot screen featuring animated Cobalt/Violet ledger pulse bars, role-specific cryptographic/tenant readiness checks (Vendor Ledger, Lender Desk, Platform Admin), and smooth compositor-only entrance transitions (`prefers-reduced-motion` compliant).

---

## 1. Overview & Core Concept

- **What It Does**: Gives microfinance credit officers and branch managers a genuine, high-signal decision console tailored to Samriddhi's mission—*spotting borrower cashflow stress early without invading household privacy*. Instead of hollow KPI counters, every tab connects real PostgreSQL cashbook intelligence, DPDP Act 2023 consent gates, amortization schedules, and payment reconciliation state machines into actionable workflows.
- **Target Audience / Persona**: Branch Credit Officers, Microfinance Underwriting Analysts, and Portfolio Risk Managers at community lending institutions (e.g., Sankalp Microfinance Collective) reviewing small shopkeepers, artisans, dairy/kirana vendors, and tailors.
- **Key Value**:
  - **Proactive Risk Intervention**: Surfaces early cashflow strain (`ATTENTION` / `POTENTIAL_SHORTFALL`) *before* an installment bounces, enabling supportive restructuring instead of punitive recovery.
  - **Privacy-Preserving Underwriting**: Proves DPDP compliance visually and structurally—showing consented revenue, operating expense ratios, 3-scenario headroom, and the 5 C's scorecard while visibly locking out private household withdrawals.
  - **Zero-Ambiguity Reconciliation & Portfolio Health**: Gives officers instant clarity on Vendor Reported vs. Provider Settled discrepancies, PAR aging buckets, and sector concentration across the active loan book.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Workspace Launch (`Midnight Sapphire Vault Boot`)**:
   - Clicking any workspace launch button (Vendor, Lender Officer, or Platform Admin on the Landing Page or Login screen) transitions smoothly into a full-viewport Midnight Sapphire Vault screen.
   - Displays role-aware branding (e.g., *Sankalp Microfinance Collective · Lender Desk*), an animated Cobalt-to-Violet cashflow pulse equalizer, and 3 crisp progressive readiness checks (*Verifying Tenant Scope → Enforcing DPDP Consent Gate → Hydrating Live Portfolio Ledger*) before revealing the dashboard seamlessly.
2. **Tab 1 — Institutional Command Overview (`/lender/overview`)**:
   - **Hero Portfolio Strip**: 4 high-signal KPI cards (Midnight Sapphire Active Principal Outstanding spotlight with collection velocity sparkline, Repayment Readiness Health split, Pending Underwriting Pipeline value, and Open Reconciliation Exceptions with urgent action CTA).
   - **Early Distress & Readiness Radar**: Visual risk-tier distribution bar (`On Track` Cobalt / `Watch` Champagne Gold / `Shortfall Risk` Crimson / `Consent Locked` Slate) plus an actionable **Priority Intervention Queue** listing borrowers whose conservative 30-day cashflow shows strain, with 1-click *Inspect Dossier* drill-down.
   - **Upcoming 14-Day Repayment Calendar**: Chronological feed of contractual installments due across the portfolio in the next 14 days (showing borrower, loan code, due date, amount, and live payment status: `Scheduled`, `Vendor Reported`, `Needs Review`, `Confirmed`).
   - **Live Consent & Audit Pulse**: Recent DPDP consent access events showing allowed scopes vs. redacted household draws.
3. **Tab 2 — Consented Borrower Queue & 5 C's Underwriting Dossier (`/lender/borrowers`)**:
   - **Filterable Left Queue**: Filter chips (`All`, `Shortfall Risk`, `Watch`, `On Track`, `Consent Locked`) + instant search across 6 borrowers with readiness indicator, active principal, and consent status.
   - **Consent-Gated Right Dossier**:
     - If consent is revoked/expired: Crisp Crimson DPDP Consent Gate Lock panel explaining zero data leaked and showing the audit trail entry.
     - If consent is active: Full **5 C's Underwriting Scorecard** (*Capacity* via net cashflow & DSCR coverage, *Character* via confirmed repayment ratio, *Capital* via operating margin & reserve discipline, *Conditions* via 14-day data confidence & operating history, and *Consent Scope* badge showing Household Draws strictly `REDACTED`), plus a **UPI vs. Physical Cash Revenue Split Bar**, **3-Scenario Stress Headroom Comparison** (Expected / Conservative / Optimistic), **Active Loans & Repayment Track Record**, and a 1-click *Start Review / Open Applications* shortcut.
4. **Tab 3 — Credit Applications & KFS Pipeline (`/lender/applications`)**:
   - **Pipeline Stage Strip**: Interactive filter tabs across `All`, `Under Review`, `Docs Required`, `Approved / Sanctioned`, and `Disbursed / Closed`.
   - **Rich Application Cards**: Itemized **Use of Funds** visual breakdown bar (Equipment vs. Inventory vs. Working Capital), verified Private Vault document viewer (via short-lived HMAC signed URLs), live **Key Fact Statement (KFS) Smart Disclosure Preview** (editable interest rate & processing fee dynamically computing Upfront Fee, Net Disbursed Cash, Monthly EMI, Total Interest, and Effective APR), and full state-machine actions (`Request Docs`, `Approve`, `Sanction`, `Disburse` — strictly recording `LOAN_DISBURSAL` as liability, never income).
   - **Structured "Turn a No into a Path to Yes" Drawer/Panel**: Rejecting an application requires selecting a transparent reason code (`Insufficient DSCR`, `High Existing Debt`, `Short Track Record`, `Unexplained Cash Drop`) and generates a constructive 30-day recovery pathway for the vendor.
5. **Tab 4 — Repayment Reconciliation Workbench (`/lender/reconciliation`)**:
   - **Queue Health Strip**: Instant summary counts & rupee totals for `Needs Review (Exceptions)`, `Awaiting Provider Callback`, and `Confirmed Settled`, paired with interactive status filter tabs.
   - **Split Workbench**: Filterable queue on the left + focused **Variance Resolution Inspector** on the right displaying a clear side-by-side diff (*Vendor Claimed Amount* vs. *Provider Confirmed Amount* vs. *Schedule Due* + variance delta), officer resolution actions (`Confirm Full`, `Approve Partial`, `Reject & Reopen`), and the collapsible/tabbed **Provider Payment Callback Simulator** (Exact Match, Partial, Mismatch, Duplicate Idempotency test) with live audit response feedback.
6. **Tab 5 — Portfolio Reports & PAR Analytics (`/lender/reports`)**:
   - **Top Executive Metrics**: Total Sanctioned, Net Disbursed, Confirmed Collections, Portfolio Collection Efficiency %, and Active PAR > 0% exposure.
   - **PAR (Portfolio at Risk) Aging Breakdown**: Visual horizontal breakdown across `Current (PAR 0)`, `Early Watch (1–15d / Unreconciled)`, `PAR 1–30 Days`, and `PAR 31+ Days` derived directly from live PostgreSQL repayment schedules.
   - **Sector Exposure & Risk Mix**: Interactive visual bar chart breaking down principal outstanding and borrower count by trade sector (Tailoring & Apparel, Kirana & Grocery, Dairy & Sweets, Handloom & Crafts, Hardware, Street Food/Catering).
   - **Active Loan Book Ledger**: Full sortable/searchable institutional table showing Loan Code, Borrower, Sector, Sanctioned vs. Outstanding Principal, Repaid Progress Bar, APR, Next Due Date, Readiness Tier, and Status—plus a **1-Click Export Portfolio CSV** download button.

### Visual Identity & Theme

- **Aesthetic Direction**: Strictly continues Samriddhi's **Cobalt Ledger** institutional fintech aesthetic (Midnight Sapphire `#0B1021` / `#10162F` command surfaces, Porcelain `#F8F9FD` workspace canvas, crisp white `#FFFFFF` single-elevation containers with hairline `#E2E6F0` borders). Zero green/teal, zero nested card clutter, zero fake telemetry tickers.
- **Color Allocation (60-30-10)**:
  - **60% Canvas**: Porcelain (`--color-surface`) & elevated white cards (`--color-surface-container-lowest`).
  - **30% Structure**: Midnight Sapphire persistent left rail, cool slate dividers, crisp dark slate ink (`--color-on-surface`).
  - **10% Semantic Accents**: Electric Cobalt (`--color-primary-container`) for primary actions & healthy/confirmed status; Royal Violet (`--color-secondary`) exclusively for predictive 3-scenario intelligence & 5 C's synthesis; Champagne Gold (`--color-tertiary-soft`) strictly for watch states, reserves & pending review; Crimson Coral (`--color-error-crimson`) strictly for shortfall risk, PAR/overdue alerts, reconciliation variances, and revoked consents.
- **Typography & Tabular Discipline**: Existing `Plus Jakarta Sans` display headings + `DM Sans` body copy paired strictly with `tabular-nums` on every rupee amount, percentage, APR, date, UTR code, and PAR metric. High-density data grids use compact `40px`–`44px` rows with left-aligned text and right-aligned numeric columns.
- **Interactive Feedback & Motion**:
  - Compositor-only (`transform`, `opacity`) animations settling in `<= 200ms` for tab transitions, filter switches, progress bars, and action confirmations.
  - Vault Boot loading screen uses smooth CSS keyframe pulse bars and stepped check reveals with full `prefers-reduced-motion` support and zero layout shift.
  - Complete loading skeletons, empty states with actionable CTAs, and inline dismissible confirmation/error banners across all 5 tabs.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Idempotent Portfolio Enrichment vs. Destructive Reset**:
  - *Chosen Approach*: Upgrade the database seed service so it checks for the expanded multi-borrower cohort (by unique demo vendor mobiles) and idempotently seeds the 5 additional micro-entrepreneurs (totaling 6 borrowers with varied risk tiers, 5 active loans, 4 applications, 10+ payment records, and 1 revoked consent) automatically on first Lender/Admin/Vendor demo boot without wiping any existing real user accounts or altering Ananya Devi's existing ledger.
  - *Why*: Users clicking "Lender officer" immediately see a rich, authentic microfinance portfolio rather than an empty 1-row demo, while existing data remains 100% safe.
  - *Alternatives Considered*: Hardcoding mock frontend data inside the Lender UI—rejected because every number, filter, reconciliation action, application disbursement, and CSV export must remain 100% live against Cloud SQL PostgreSQL.

- **Decision 2 — Aggregating Rich Analytics on Existing `/api/v1/lender/*` Endpoints**:
  - *Chosen Approach*: Extend the existing Lender overview, borrowers, summary, and portfolio-report REST responses to return real PostgreSQL-computed risk tier counts, 14-day upcoming schedule calendar items, recent consent audit logs, 5 C's dossier indicators (operating margin, DSCR coverage, confirmed payment rate, 3-scenario headroom), PAR aging buckets, and sector exposure breakdowns.
  - *Why*: Keeps all business logic server-authoritative inside the modular monolith, enforces DPDP consent rules strictly on the backend (never leaking household draws to the client), and minimizes extra round-trips on tab switches.
  - *Alternatives Considered*: Firing dozens of per-borrower requests from the browser—rejected to avoid N+1 database queries and keep Cloud SQL Auth Proxy traffic lean.

- **Decision 3 — Smooth Vault Boot Transition Timing**:
  - *Chosen Approach*: Render the Midnight Sapphire Vault Boot component during `isLoadingSession` with role-aware messaging (`pendingRole` tracked in context before the API resolves) and a brief smooth settle window (`~650ms` minimum visual transition on demo/role launch) so the animation feels deliberate and premium rather than flashing abruptly for 40ms.
  - *Why*: Gives instant tactile feedback when clicking dummy/role logins while keeping total perceived launch latency fast and responsive.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                     Browser SPA (React + Tailwind v4)                        │
│                                                                              │
│  ┌──────────────────────────────┐     ┌───────────────────────────────────┐  │
│  │  Platform Context & Router   │────▶│  Midnight Sapphire Vault Boot     │  │
│  │  (pendingRole, session,      │     │  (Role-aware animated loader,     │  │
│  │   smooth launch transition)  │     │   ledger pulse & security checks) │  │
│  └──────────────┬───────────────┘     └───────────────────────────────────┘  │
│                 │                                                            │
│                 ▼                                                            │
│  ┌────────────────────────────────────────────────────────────────────────┐  │
│  │                     Lender Command Console Shell                       │  │
│  │   (Midnight Sapphire Left Rail · Global Search · Refresh · Banners)    │  │
│  ├──────────────┬───────────────┬──────────────┬─────────────┬────────────┤  │
│  │ Overview Tab │ Borrower      │ Applications │ Reconcil.   │ Portfolio  │  │
│  │ - KPI Strip  │ Queue Tab     │ Pipeline Tab │ Workbench   │ Reports    │  │
│  │ - Risk Radar │ - Filter Rail │ - Stage Tabs │ - Variance  │ - PAR      │  │
│  │ - 14d Due    │ - 5 C's Card  │ - KFS Live   │   Diff View │   Aging    │  │
│  │   Calendar   │ - 3-Scenario  │   Calculator │ - Officer   │ - Sector   │  │
│  │ - Consent    │   Headroom    │ - Path to    │   Actions   │   Exposure │  │
│  │   Pulse      │ - DPDP Gate   │   Yes Denial │ - Callback  │ - Loan     │  │
│  │              │   Lock State  │ - Vault Docs │   Simulator │   Ledger & │  │
│  │              │               │              │             │   CSV Exp. │  │
│  └──────┬───────┴───────┬───────┴──────┬───────┴──────┬──────┴─────┬──────┘  │
└─────────┼───────────────┼──────────────┼──────────────┼────────────┼─────────┘
          │               │              │              │            │
          ▼               ▼              ▼              ▼            ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                Express Modular Monolith (/api/v1/lender/*)                   │
│  ┌────────────────────┐  ┌─────────────────────┐  ┌───────────────────────┐  │
│  │ Tenant & Role Guard│─▶│ DPDP Consent Guard  │─▶│ Financial Engine &    │  │
│  │ (Sankalp MFI scope)│  │ (Redacts household  │  │ PAR / 5 C's Aggregator│  │
│  │                    │  │  + logs audit event)│  │ (Integer Paise Math)  │  │
│  └────────────────────┘  └─────────────────────┘  └───────────┬───────────┘  │
│                                                               │              │
│  ┌────────────────────────────────────────────────────────────▼───────────┐  │
│  │          Cloud SQL PostgreSQL (Drizzle ORM + Idempotent Seeder)        │  │
│  │  6 Borrowers · 5 Active Loans · 4 Applications · 10+ Payments · Audits │  │
│  └────────────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Data Model & Seeded Portfolio Cohort (6 Diverse Borrowers)

1. **Ananya Textiles & Tailoring** *(Jaipur · Tailoring & Apparel)* — **On Track** (`ACTIVE` consent, existing `LN-SK-2026-01` ₹24,000 + `APP-2026-409` ₹35,000 Under Review + 1 `NEEDS_REVIEW` + 1 `VENDOR_REPORTED` payment).
2. **Ramesh Dairy & Sweets** *(Sanganer · Dairy & Sweets)* — **On Track** (`ACTIVE` consent, ₹40,000 working capital loan, high UPI share, strong DSCR, upcoming installment due in 4 days).
3. **Kavita General & Kirana** *(Mansarovar · Kirana & Grocery)* — **Attention / Watch** (`ACTIVE` consent, ₹30,000 loan, tighter conservative margin, 1 pending `VENDOR_REPORTED` installment awaiting callback, plus new ₹20,000 restock application in `SUBMITTED`).
4. **Imran Brass & Handloom Craft** *(Bapu Bazaar · Handloom Artisan)* — **Potential Shortfall** (`ACTIVE` consent, ₹45,000 equipment loan, seasonal revenue dip creating a conservative shortfall + 1 overdue/exception installment in `NEEDS_REVIEW`, surfacing on the Early Distress Radar for proactive restructuring).
5. **Suresh Electricals & Hardware** *(Vaishali Nagar · Hardware & Electrical)* — **On Track** (`ACTIVE` consent, ₹60,000 term loan, clean payment record, plus ₹50,000 expansion application in `APPROVED` ready to Sanction/Disburse).
6. **Deepa Street Kitchen & Tiffin** *(Malviya Nagar · Food & Catering)* — **Consent Revoked** (`REVOKED` consent, ₹18,000 active loan — demonstrates the live DPDP Consent Gate blocking financial summaries while logging an immutable `DENY` audit event, plus a `DOCUMENTS_REQUIRED` application).

### Interactive Component & State Mapping

- **Workspace Launch Flow**: `loginWithDemoRole(role)` / `loginWithGoogle(role)` sets `pendingLaunchRole` before invoking the backend session endpoint and renders the animated Midnight Sapphire Vault Boot overlay until both data hydration and the smooth visual transition complete.
- **Overview Tab**: Fetches enriched `/lender/overview` payload (KPIs, readiness distribution counts, early-distress priority list, 14-day upcoming schedule calendar, recent consent access stream). Clicking any borrower in Early Distress Radar or Upcoming Calendar navigates directly to `/lender/borrowers` with that borrower pre-selected, or `/lender/reconciliation` for exception items.
- **Borrower Queue Tab**: Combines `/lender/borrowers` (enriched with latest `readinessLevel` and `nextDueDate`) with consent-gated `/lender/borrowers/:id/summary` (enriched with 5 C's metrics, operating margin, DSCR coverage, UPI/Cash split, and 3-scenario headroom). Filter chips and top search dynamically narrow the queue; clicking any borrower fetches fresh consent-checked data and logs the `ALLOW`/`DENY` event.
- **Applications Tab**: Renders filterable stage tabs (`All`, `Action Needed`, `Approved / Sanctioned`, `Closed`). Selecting an application opens an inline KFS calculator (interest rate & fee inputs update net disbursed cash, EMI, and APR in real time), signed Vault document previews, stage progression buttons, and a structured "Path to Yes" rejection panel with mandatory reason codes.
- **Reconciliation Tab**: Status filter chips narrow the queue; selecting any payment populates the right-hand Variance Diff Inspector (Vendor Claimed vs. Provider Confirmed vs. Schedule Due) and synchronizes the target payment inside the Callback Simulator. Executing an officer resolution or simulated callback refreshes all portfolio counters and displays a clear status banner.
- **Portfolio Reports Tab**: Renders PAR aging distribution bars, sector exposure chart, and a searchable/sortable Active Loan Book table from the enriched `/lender/portfolio-reports` endpoint, plus a client-side RFC-4180 CSV export generator for instant institutional reporting.

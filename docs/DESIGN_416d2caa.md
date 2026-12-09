---
name: Cobalt Ledger
colors:
  surface: '#f8f9fd'
  surface-dim: '#d9dade'
  surface-bright: '#f8f9fd'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#F1F5F9'
  surface-container: '#FFFFFF'
  surface-container-high: '#e7e8ec'
  surface-container-highest: '#e1e2e6'
  on-surface: '#0B1021'
  on-surface-variant: '#475569'
  inverse-surface: '#2e3134'
  inverse-on-surface: '#eff1f5'
  outline: '#737686'
  outline-variant: '#c3c6d7'
  surface-tint: '#0053db'
  primary: '#004ac6'
  on-primary: '#FFFFFF'
  primary-container: '#2563eb'
  on-primary-container: '#eeefff'
  inverse-primary: '#b4c5ff'
  secondary: '#712ae2'
  on-secondary: '#FFFFFF'
  secondary-container: '#8a4cfc'
  on-secondary-container: '#fffbff'
  tertiary: '#784b00'
  on-tertiary: '#0B1021'
  tertiary-container: '#996100'
  on-tertiary-container: '#ffeedd'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#dbe1ff'
  primary-fixed-dim: '#b4c5ff'
  on-primary-fixed: '#00174b'
  on-primary-fixed-variant: '#003ea8'
  secondary-fixed: '#eaddff'
  secondary-fixed-dim: '#d2bbff'
  on-secondary-fixed: '#25005a'
  on-secondary-fixed-variant: '#5a00c6'
  tertiary-fixed: '#ffddb8'
  tertiary-fixed-dim: '#ffb95f'
  on-tertiary-fixed: '#2a1700'
  on-tertiary-fixed-variant: '#653e00'
  background: '#f8f9fd'
  on-background: '#191c1f'
  surface-variant: '#e1e2e6'
  primary-deep: '#4F46E5'
  tertiary-soft: '#FBBF24'
  midnight-surface: '#0B1021'
  midnight-container: '#141A33'
  midnight-container-low: '#0F1530'
  midnight-border: '#2A3358'
  midnight-text-primary: '#F7F8FC'
  midnight-text-variant: '#A5B0CC'
  error-crimson: '#BE123C'
  outline-border: '#E4E7F2'
  status-confirmed-text: '#1D4ED8'
  status-confirmed-bg: '#EFF6FF'
  status-reported-text: '#B45309'
  status-reported-bg: '#FFFBEB'
  status-shortfall-text: '#BE123C'
  status-shortfall-bg: '#FFF1F2'
  status-draft-text: '#475569'
  status-draft-bg: '#F1F5F9'
typography:
  display-kpi:
    fontFamily: Plus Jakarta Sans
    fontSize: 40px
    fontWeight: '800'
    lineHeight: 44px
    letterSpacing: -0.02em
  display-kpi-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: '800'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 28px
    fontWeight: '800'
    lineHeight: 32px
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 28px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 20px
    fontWeight: '700'
    lineHeight: 26px
  headline-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '700'
    lineHeight: 22px
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 18px
  ledger-amount:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 20px
  label-lg:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 16px
  label-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 14px
    letterSpacing: 0.04em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1.5rem
  gutter-mobile: 0.75rem
  margin: 2rem
  margin-mobile: 1rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

This design system embodies a calm, precise neo-fintech aesthetic tailored for Indian MSME vendors, small shopkeepers, and lender compliance staff. The visual posture communicates high financial competence without clinical detachment. It delivers clarity, scannability, and calm reassurance to high-velocity cash businesses while maintaining analytical rigor for desktop underwriting.

### Visual Style
- **Porcelain & Midnight Contrast:** A clean porcelain light canvas dominates operational spaces, punctuated by high-impact midnight-sapphire spotlight cards that command focus for key metrics.
- **Luminescent Depth:** Controlled radial mesh glows in electric cobalt and royal violet cast subtle backlights behind key cards and interactive states without muddying text contrast.
- **Frosted Floating Chrome:** Floating bottom docks and interactive modals utilize heavy frosted blur treatments (`backdrop-filter: blur(20px)`), keeping chrome decoupled from data layers.
- **Strict Color Semantics:** Absolutely no green or teal is permitted across the interface. Cobalt represents active forward progress, royal violet powers AI projections and reason codes, and champagne gold is reserved exclusively for reserve milestones, streaks, and balanced reconciliations.

### Voice & Content
- **Tone:** Grounded, respectful, reassuring, and precise. It acts as an elite digital munshi or private financial officer.
- **Empathy-First Nomenclature:** Avoid accusatory credit phrasing. Never use words like "default", "delinquent", or "failed". Replace with "Potential shortfall", "Vendor reported", and "Needs review".
- **Rupee Conventions:** Tabular figures (`tnum`) must format currency via the Indian numbering system (e.g., ₹1,25,000 using lakhs and crores, never ₹125,000). Household withdrawals are masked as "Private" by default across all lender-shared contexts.

## Colors

The palette establishes clear operational hierarchy by cleanly separating standard actions, machine intelligence, and rare celebratory milestones.

### Functional Roles
- **Electric Cobalt (`#2563EB`):** The primary engine of the platform. Used for primary calls-to-action, navigation selection states, interactive sliders, confirmed states, and focused inputs. Deepens to `#4F46E5` on pressed states.
- **Royal Violet (`#7C3AED`):** Dedicated exclusively to AI forecasting, scenario reason codes, predictive simulations, and generative liquidity guidance. Never used for generic secondary buttons.
- **Champagne Gold (`#F59E0B` / `#FBBF24`):** A precious accent reserved solely for completed reserve thresholds, consecutive daily-close streaks, and "Balanced ✓" states. Always paired with dark text (`#0B1021`); never placed as small yellow text on a light background.
- **Porcelain Neutral (`#F7F8FC`):** The default root canvas, providing an airy, distraction-free environment that softens eye fatigue during high-volume entries.
- **Midnight Sapphire (`#0B1021`):** Applied to high-contrast hero spotlight cards and the lender workstation navigation spine to anchor critical monetary insights against the light canvas.
- **Crimson Coral (`#BE123C`):** Denotes shortfalls, missed projections, or items requiring manual reconciliation.

### Status Indicators
Status values must combine color, a distinct label, and a companion icon:
- **Confirmed / On Track:** `#1D4ED8` text on `#EFF6FF` container with checkmark.
- **Vendor Reported / Awaiting Proof:** `#B45309` text on `#FFFBEB` container with clock icon.
- **Potential Shortfall / Needs Review:** `#BE123C` text on `#FFF1F2` container with alert diamond.
- **Draft / Incomplete:** `#475569` text on `#F1F5F9` container with hollow dot.

## Typography

The typography system pairs **Plus Jakarta Sans** for expressive, authoritative headlines with **Inter** for dense transactional tables, data forms, and navigation labels.

### Numerical Integrity & Indian Rupee Formatting
- All currencies, quantities, dates, and percentages must enable OpenType tabular figures (`font-feature-settings: "tnum" 1, "cv05" 1`).
- Numerals in tables and ledger listings must be strictly right-aligned to maintain horizontal scanning anchors across decimal points and rupee symbols.
- Numbers follow Indian grouping standard: `₹1,25,000` (thousands, lakhs, crores) rather than Western thousands grouping (`₹125,000`).

### Multilingual Support (Hindi / Devanagari)
- When switched to Hindi (via the header EN / अ toggle), fonts dynamically map to Noto Sans Devanagari at matching point sizes, with line heights elevated by a factor of 1.15x (minimum `line-height: 1.6`) to accommodate matras and conjunct glyph ascenders/descenders.

### Hierarchy Guidelines
- **KPI Metrics:** Rendered in `display-kpi` with tight tracking. Inside spotlight cards, apply a subtle silver-to-light-blue gradient text clipping on supported viewports.
- **Labels:** Strictly sentence case. Avoid all-caps styling outside of minute micro-overlines (`label-sm`).

## Layout & Spacing

The layout adapts between a dense, thumb-friendly mobile operational canvas and an expansive, multi-pane desktop underwriting workspace.

### Grid Foundations
- **Mobile (390px - 767px):** 4-column fluid grid, `12px` gutters, `16px` outer canvas margins. Bento cards collapse into a stacked single-column flow prioritizing the hero liquid cash card followed directly by the repayment gauge.
- **Tablet (768px - 1023px):** 8-column fluid grid, `16px` gutters, `24px` margins. Bento arranges into 2-column stacked modules.
- **Desktop (1024px - 1440px+):** 12-column grid, `24px` gutters, `32px` margins with an inner max-width container capped at `1280px`. The dashboard renders as an asymmetrical Bento grid (3x2 and 2x1 modules) with a persistent desktop left rail.

### Touch Ergonomics (Lower 40% Rule)
On mobile devices, all primary transactional triggers—such as the floating `+ Add Entry` command pill and tab switches—are pinned within the bottom 40% screen zone to guarantee effortless one-handed thumb access during active shopkeeping.

## Elevation & Depth

Visual separation relies on physical surface layering, illuminated chromatic glows, and frosted boundary planes rather than traditional muddy dropshadows.

### Surface Tiers
- **Canvas Base (`#F7F8FC`):** Level 0 flat porcelain surface. On mobile hero containers, an ultra-faint dot-grid mask (4% opacity) provides tactile grounding.
- **Elevated White Cards (`#FFFFFF`):** Level 1 content blocks. Defined by a crisp 1px hairline border in `#E4E7F2` paired with an ambient soft-tint shadow: `0 18px 38px -12px rgba(11, 16, 33, 0.06)`.
- **Spotlight Cards (`#0B1021`):** Level 2 focal blocks. Midnight-sapphire surface hosting two intersecting soft radial gradient meshes: an electric cobalt bloom (`#2563EB`, 30% opacity, 120px blur) top-right and a royal violet pool (`#7C3AED`, 25% opacity, 100px blur) bottom-left. Outlined by a subtle 1px iridescent stroke transitioning from cobalt to dark champagne.
- **Frosted Chrome (Glassmorphic):** Level 3 overlays. The mobile bottom navigation dock, drawer headers, and contextual sheets use `rgba(255, 255, 255, 0.72)` (or `rgba(11, 16, 33, 0.65)` in dark contexts) paired with `backdrop-filter: blur(20px)` and a 1px translucent hairline border. Dense data tables and financial input fields never receive glass backdrops; they remain on solid white for legibility.

## Shapes

The design system maintains a refined, geometric shape language that blends approachable rounded surfaces with structured corner radii.

### Shape Taxonomy
- **Standard UI Cards & Containers:** Medium-large radius (`20px` / `rounded-lg`).
- **Spotlight Hero Cards:** Extra-large radius (`28px` / `rounded-xl`).
- **Interactive Form Inputs:** Smooth utility radius (`12px` / `rounded-md`).
- **Interactive Pills, CTA Buttons & Badges:** Continuous pill treatment (`9999px` / fully rounded).
- **Loan Stacks:** Stacked loan cards feature `24px` corners with a deliberate `12px` vertical physical offset when nested, mimicking physical currency wallets.

Sharp unrounded corners (`0px`) are strictly prohibited to sustain visual warmth across the platform.

## Components

### Buttons & Interactive Controls
- **Primary Button:** 48px height, fully rounded pill. Solid Electric Cobalt (`#2563EB`) with `#FFFFFF` text in `label-lg`. Hover/press transitions into a Vibrant Indigo gradient (`#4F46E5`).
- **AI / Forecasting Button:** 40px height, fully rounded pill. Solid Royal Violet (`#7C3AED`) with `#FFFFFF` text. Used exclusively for running stress simulations and generating automated repayment predictions.
- **Secondary / Ghost Button:** 48px height, fully rounded pill. `#FFFFFF` background, 1px `#E4E7F2` border, `#0B1021` label.
- **Floating Command Pill (`+ Add Entry`):** Glides above the frosted navigation dock at the bottom-right. Solid cobalt glow pill with an icon-plus-label layout. Tap triggers a spring-driven sheet morph.

### Chips & Status Badges
- **Category Chips:** 36px height, fully rounded, `#F1F5F9` background with `#0B1021` text and duotone category icons (UPI Sale, Cash Sale, Stock, Rent, Payable, Household). Selected state transitions to an ice-blue fill (`#EFF6FF`) with a 1.5px `#2563EB` border.
- **Status Pills:** Pill containers featuring a 6px status dot, uppercase tracking, and accompanying icon. Never convey status via naked text or color alone.

### Cards & Data Modules
- **Liquid Cash Hero Card:** Midnight-sapphire container housing the 40px `display-kpi` amount, a percentage movement pill, a live SVG sparkline chart, and an interactive radial Data Confidence Ring (e.g., "94% Verified").
- **Loan Repayment Stack:** Visual layered wallet showing lender logo, remaining principal progress bar, and next installment due date. Tapping expands an itemized timeline with status beads.
- **Scenario Lab Slider:** Custom range control with a cobalt track, crisp white knob, floating current ₹ bubble, and a Champagne Gold pip marking the user's mandatory Reserve Floor.

### Forms & Ledger Tables
- **Rupee Input Field:** 52px height, 12px corner radius, `#FFFFFF` surface, 1px `#E4E7F2` border. Affixed with a permanent `₹` prefix in `#475569`. Focused state uses a 2px `#2563EB` ring with zero shadow blur.
- **Underwriting Queue Rows (Lender Console):** Compact 56px rows, featuring borrower identity, consent-scope tag, right-aligned tabular currency cells, and an expand drawer trigger. Household expenses are locked with a padlock glyph and marked "Private".

### Navigation Chrome
- **Mobile Dock:** Floating 64px frosted glass pill docked 16px above the display edge. Hosts five core routes with a gliding cobalt active indicator dot.
- **Desktop Rail:** Collapsible 240px navigation bar. For vendor views, uses a light porcelain surface with cobalt markers; for lender console views, uses Midnight Sapphire (`#0B1021`) with high-contrast active icons.
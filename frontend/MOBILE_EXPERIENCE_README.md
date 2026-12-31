# Vadsak Parivar Khatavahi — Mobile Experience Guide (`< 768px`)

This guide documents the mobile-first design tokens, dedicated mobile components (`< 768px` via `useIsMobile()`), and layout rules so every new screen stays fast, thumb-friendly, and consistent with the desktop UI (`>= 1024px`).

---

## 1. Mobile Design Tokens (`@media (max-width: 767px)` in `src/styles/tokens.css`)

| Token | Value | Purpose |
| :--- | :--- | :--- |
| `--mobile-gutter` | `16px` (`12px` at `<= 340px`) | Page side padding |
| `--mobile-card-pad` | `12px` | Card & dense row padding |
| `--mobile-card-radius` | `14px` | Cards & grouped list surfaces |
| `--mobile-control-radius` | `10px` | Inputs, buttons, filter pills |
| `--mobile-appbar-height` | `52px` (+ `safe-area-inset-top`) | Sticky top app bar |
| `--mobile-bottom-nav-height` | `56px` (+ `safe-area-inset-bottom`) | Bottom 5-tab bar |
| `--mobile-font-body` | `0.875rem` (`14px`) | Body copy (`line-height: 1.5`) |
| `--mobile-font-secondary` | `0.8125rem` (`13px`) | Secondary metadata |
| `--mobile-font-caption` | `0.75rem` (`12px`) | Minimum caption size |
| `--mobile-font-input` | `1rem` (`16px`) | All `<input>` / `<textarea>` fields (prevents iOS focus zoom) |
| `--mobile-font-appbar` | `1.0625rem` (`17px`) | Sub-screen app bar title |
| `--mobile-font-title` | `1.25rem` (`20px`) | In-page screen heading |
| `--mobile-font-hero` | `1.75rem` (`28px`) | Home Net Position hero figure |
| `--mobile-font-kpi` | `1.125rem` (`18px`) | Mobile KPI strip values |

---

## 2. Mobile Component Library (`src/components/mobile/`)

| Component | Responsibility |
| :--- | :--- |
| `MobileHeaderContext` | Lets sub-screens configure the Back button, 1-line title, caption, and `...` overflow bottom sheet inside `MobileAppBar`. |
| `MobileAppBar` | `52px` sticky header with root mode (logo + brand, ghost Search, Bell w/ unread dot, 32px Avatar opening `MobileAccountSheet`) and sub-screen mode (Back, title/caption, `...` overflow). |
| `MobileBottomNav` | `56px` 5-tab bar (`હોમ / ધંધો / પરિવાર / કેશબુક / વધુ`). Auto-hides whenever an overlay (`OverlayStackContext`) or mobile soft keyboard (`visualViewport`) is active. |
| `MobileAccountSheet` | Avatar & More bottom sheet containing user role chip, GU/EN segmented switcher, Light/Dark/System segmented switcher, Admin link, and Sign out. |
| `MobileSearchSheet` | Full-screen search drawer with `localStorage` recent searches and quick navigation across modules, businesses, and family members. |
| `MobileFab` | `52px` bottom-right primary action FAB that collapses its label into a compact circle while scrolling down and hides when overlays open. |
| `KpiStrip` | Horizontal snap-scroll KPI strip (`142x74px` tiles) and balanced 2-column grid (5th odd tile spans full width). Short mobile labels from `dictionary.ts` prevent ellipsis clipping. |
| `FilterSheet` | 1-row search input + active-count Filter trigger opening a `Drawer` bottom sheet with 48px tappable options and sticky Reset/Apply buttons, paired with `MobileFilterChipRow`. |
| `VoucherRow` & `MobileMonthHeader` | Dense `~74px` business voucher row with sticky month headers and 3-col inline Sales/Purchase/Expense (empty production/custom fields hidden). |
| `ExpenseRow` | Dense `~64px` family expense row without redundant `Dr` pills, keyword highlight, and a single merged Auto/Manual + account line. |
| `AccountSheet` | Indented `46px+` mobile Cashbook tree rows connecting directly to `AccountStatementDrawer`. |

---

## 3. Rules for Adding a New Mobile Screen

1. **Branch via `useIsMobile()` (`< 768px`)**: Compose native-style mobile components rather than shrinking desktop multi-column tables/cards with CSS alone. Keep desktop `>= 1024px` markup intact.
2. **Short i18n Strings**: Add short Gujarati/English keys in `src/i18n/dictionary.ts` for tabs, KPI titles, and bottom nav labels—never truncate labels mid-word or mix Gujarati + English in one badge.
3. **Overlay & Picker Discipline**: Never render native `<select>` dropdowns on mobile; `<Select>` and `<Popover>` automatically mount inside `#overlay-portal-root` as bottom sheets (`48px` touch rows).
4. **Touch, Contrast & Safe-Area**: Ensure `>= 44x44px` hit targets, `16px` inputs, `:focus-visible` outlines only (no sticky focus shadow on tap), `-webkit-tap-highlight-color: transparent`, `tabular-nums` for amounts, and zero horizontal overflow at `320px`.
5. **Save-Data Awareness**: Check `isSaveDataEnabled()` (`src/lib/format.ts`) before rendering animated SVGs/charts so `Save-Data` mode skips sparkline animations cleanly.

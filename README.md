# Vadsak Parivar Khatavahi — Architecture, Design System & Caching Guide

## 1. Design System ("Modern Heritage Finance")

All design tokens live in [frontend/src/styles/tokens.css](frontend/src/styles/tokens.css) using CSS custom properties for seamless Light and Dark themes (`[data-theme="light"]` and `[data-theme="dark"]`).

### Key Color Tokens
- **Ink / Primary Dark:** `--ink` (`#0F2A33`) — sidebar surface, hero gradient, primary typography contrast
- **Brand Gold:** `--gold` (`#B8893A`, hover `#A5772D`, tint `#F6EEDC`) — primary actions & active indicators
- **Maroon Crest:** `--maroon` (`#7A2433`) — family emblem & rare emphasis
- **Background & Surfaces:** `--bg-app` (`#F6F7F5`), `--bg-surface` (`#FFFFFF`), `--border` (`#E7E9E4`)
- **Semantic Finance:** `--income` (`#0F8A5F`), `--expense` (`#D1433F`), `--asset` (`#2563EB`), `--liability` (`#B45309`), `--equity` (`#6D4BC4`)

### Typography & Currency Rules
- Headings: `'Anek Gujarati', 'Inter', sans-serif`
- Body & Gujarati: `'Noto Sans Gujarati', 'Inter', sans-serif` (`line-height: 1.6`)
- Numbers & Tables: `.tabular-nums` (`font-variant-numeric: tabular-nums`)
- Currency Formatter (`frontend/src/lib/format.ts`):
  - `formatINR(amount)` uses `Intl.NumberFormat('en-IN')`, strips trailing `.00`, and prefixes `+` or `-` without brackets.
  - `formatCompactINR(amount)` renders compact KPIs (`₹36.3 L`, `₹1.52 Cr`) with full exact values in `title` / `aria-label`.

### Reusable Component Library
See [frontend/OVERLAYS_README.md](frontend/OVERLAYS_README.md) for the portal overlay stack and z-index architecture.
- **Primitives:** `Button`, `IconButton`, `Input`, `Select`, `DatePicker`, `DateRange`, `SearchableCombobox`, `AmountInput`, `Badge`, `Avatar`, `Skeleton`, `EmptyState`, `InlineBanner`, `Tooltip`
- **Finance & Data:** `KpiTile`, `DataTable` (sorting, column visibility, density toggle, CSV export, `@tanstack/react-virtual` virtualization), `VoucherCard`, `AccountTreeRow`, `Charts` (`Sparkline`, `DonutChart`, `BarComparisonChart`, `WaterfallChart`)
- **Overlays & Navigation:** `Drawer` (desktop side drawer / mobile bottom sheet), `ConfirmDialog` (supports typed confirmation words), `DropdownMenu`, `Popover`, `LoadingOverlay`, `CommandPalette` (`⌘K` / `Ctrl+K`), `AppShell` (`Sidebar`, `TopBar`, `BottomNav`)

### Internationalization (`i18n`)
All UI copy resides in [frontend/src/i18n/dictionary.ts](frontend/src/i18n/dictionary.ts) and is accessed via `const { t, language, toggleLanguage } = useLanguage()`. Avoid mixing Gujarati and English inside the same label string.

---

## 2. Data-Caching & Performance Layer

### Frontend (`TanStack Query v5`)
- **Client Config:** [frontend/src/lib/queryClient.ts](frontend/src/lib/queryClient.ts) (`staleTime: 60s`, `gcTime: 15m`, `refetchOnWindowFocus: false`).
- **Hooks & Mutations:** [frontend/src/hooks/useLedgerQueries.ts](frontend/src/hooks/useLedgerQueries.ts) provides typed queries, hover/focus prefetch helpers (`prefetchBusinessDetail`, `prefetchMemberExpenses`, `prefetchConsolidatedPortal`, `prefetchAccountStatement`), and optimistic mutations with instant rollback on failure.
- **Instant Shell:** `AuthContext` hydrates the cached user snapshot immediately so navigation never blocks behind a blank logo splash.

### Backend (`FastAPI + SQLAlchemy + TTL Cache`)
- **In-Memory TTL Cache:** [backend/cache_utils.py](backend/cache_utils.py) caches `user` lookups (`30s`), `consolidated` statements/trees (`180s`), and entity lists (`120s`), and invalidates targeted keys on every write (`POST`/`PUT`/`PATCH`/`DELETE`).
- **Query & Index Optimization:**
  - `get_account_statement_data` uses `selectinload(ConsolidatedTransaction.splits)` + an in-memory `ConsolidatedAccount` map (3 queries total instead of 1,022 N+1 queries).
  - Composite indexes on `(family_member_id, date)`, `(business_id, date)`, `(date, id)`, `(financial_year, date)`, and `(transaction_id)` are declared in `models.py` and ensured idempotently at startup in `main.py`.
  - `GZipMiddleware(minimum_size=500)` compresses JSON payloads by ~93%.

---

## 3. How to Add a New Screen

1. **Create the Page:** Add `frontend/src/pages/MyNewPage.tsx` using `PageSkeleton`, `KpiTile`, `DataTable`, and `Drawer` from `src/components/ui/`.
2. **Add i18n Keys:** Add `gu` and `en` entries in `frontend/src/i18n/dictionary.ts`.
3. **Add Query Keys & Hooks:** Register a key in `src/lib/queryClient.ts` and hook/prefetcher in `src/hooks/useLedgerQueries.ts`.
4. **Register Lazy Route:** Add `const MyNewPage = lazy(() => import('./pages/MyNewPage'))` and a `<Route>` wrapped in `<ProtectedRoute>` inside `frontend/src/App.tsx`.
5. **Add Navigation Entry:** Add the route link to `navItems` in `frontend/src/components/layout/AppShell.tsx` and `CommandPalette.tsx`.

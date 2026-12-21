# Admin Console Layout Pattern

All administrative features in **Vadsak Parivar Khatavahi** follow a unified, two-pane responsive settings console defined in [AdminPage.tsx](src/pages/AdminPage.tsx) and [components.css](src/styles/components.css).

## Responsive Shell Breakpoints
- **Desktop (`>= 1024px`)**: `max-width: 1280px` container with a sticky `240px` left `.admin-subnav` and fluid right `.admin-content-pane` (`960px` max via `.admin-content-narrow` for settings/forms; full width for data tables).
- **Tablet (`768px – 1023px`)**: Left sidebar collapses into a horizontal scrollable `.admin-tablet-tabs` strip directly under the console header.
- **Mobile (`< 768px`)**: `/dashboard/admin` renders a clean clickable index list (`.admin-mobile-list`); tapping any section routes to `/dashboard/admin/:section` with a top Back button (`ArrowLeft`), full-page mobile cards, and bottom-sheet drawers (`>= 44px` touch targets).

## How to Add a New Admin Section
1. Create a lazy-loaded section component in `src/components/admin/` following:
   - Header (`admin-header-row`): `h2.admin-section-title`, muted `p.admin-section-desc`, and **one** primary `Button` (`variant="primary"`) on the right.
   - Desktop `DataTable` + mobile card fallback (`useIsMobile()`), both wired to row-click / `DropdownMenu` actions and an `EmptyState` CTA.
   - Forms in `<Drawer>` with `isSnapshotDirty` unsaved-changes guard and `<ConfirmDialog>` for destructive/role-changing actions.
2. Add the section key to `VALID_SECTIONS`, `navItems`, and `renderSection()` in `src/pages/AdminPage.tsx`.
3. Add localized strings in both `gu` and `en` inside `src/i18n/dictionary.ts` (one label per UI element, zero mixed-language strings).
4. Enforce `auth.get_current_admin` on every corresponding FastAPI route and call `_write_audit(...)` so changes appear automatically in **Overview** and **Audit log**.

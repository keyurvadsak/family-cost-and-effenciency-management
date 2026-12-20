# Unified Overlay & Feedback System — Developer Guide

All overlays in **Vadsak Parivar Khatavahi** render into `#overlay-portal-root` on `document.body` via `OverlayStackContext`. Never render custom `position: fixed` modals/menus inline inside pages, cards, transformed animations, or overflow containers.

---

## 1. Z-Index Scale (`src/styles/tokens.css`)

| Token | Value | Purpose |
| --- | --- | --- |
| `--z-base` | `1` | Normal document flow |
| `--z-sticky` | `20` | Top bar, sticky table headers |
| `--z-chrome` | `40` | Sidebar & mobile bottom navigation |
| `--z-drawer-scrim` | `100` | Drawer / BottomSheet backdrop (`+ 20 * depth`) |
| `--z-drawer` | `110` | Drawer / BottomSheet panel (`+ 20 * depth`) |
| `--z-dialog-scrim` | `200` | ConfirmDialog / CommandPalette backdrop (`+ 15 * depth`) |
| `--z-dialog` | `210` | ConfirmDialog / CommandPalette surface (`+ 15 * depth`) |
| `--z-popover` | `250` | Desktop Popovers (DropdownMenu, Select, Combobox, DatePicker) |
| `--z-loading` | `280` | Blocking critical-save `LoadingOverlay` |
| `--z-toast` | `300` | Floating notification stack (always above dialogs & bottom nav) |
| `--z-tooltip` | `400` | Desktop hover/focus `Tooltip` |

---

## 2. How to Open Overlays Correctly

### BottomSheet / Drawer (`src/components/ui/Drawer.tsx`)
```tsx
<Drawer
  open={open}
  onClose={requestClose}
  title={t('voucherEntry')}
  stickyTop={stickySummary}
  footer={<><Button variant="secondary" onClick={requestClose}>{t('cancel')}</Button><Button type="submit" form="my-form">{t('save')}</Button></>}
>
  ...
</Drawer>
```
- **Stacking Rule:** If closing requires a "Discard unsaved changes?" confirmation, **do NOT set `open={false}` on `<Drawer>`** before `<ConfirmDialog>` closes. Keep `<Drawer>` open; `OverlayStackContext` automatically dims it underneath (`.mh-overlay-underneath`) and traps `Esc` / Browser `Back` to close only the topmost `ConfirmDialog`.

### ConfirmDialog (`src/components/ui/ConfirmDialog.tsx`)
```tsx
<ConfirmDialog
  open={confirmOpen}
  onClose={() => setConfirmOpen(false)}
  onConfirm={handleConfirm}
  title={t('deleteEntryTitle')}
  description={`${t('deleteEntryDescPrefix')} "VCH-6987" (₹10,00,000, 01 Oct 2026)? ${t('deleteIrreversibleNote')}`}
  confirmLabel={t('delete')}
  cancelLabel={t('cancel')}
/>
```
- Always include the affected item identifier, formatted amount, date, and reversibility.
- Never add a third close (`X`) button to two-button confirms.

### Toasts (`useToast()` from `src/context/ToastContext.tsx`)
- **Success / Undo:** `showToast('VCH-5417 saved · +₹3,40,000', 'success', { actionLabel: t('undo'), onAction: undoFn })`
- **Actionable Error:** `showToast(formatApiError(err, t), 'error', { retryLabel: t('retry'), onRetry: retryFn })`
- Errors stay visible until dismissed (`aria-live="assertive"`), non-errors auto-dismiss after 4s and pause on hover/focus/touch.

### Menus, Selects, Comboboxes & DatePicker (`FormControls.tsx`, `DropdownMenu.tsx`)
- `<DropdownMenu>`, `<Select>`, `<SearchableCombobox>`, `<DatePicker>`, and `<DateRange>` automatically render as collision-aware **portaled Popovers** on desktop and **BottomSheets** on `< 768px` mobile.
- Never use raw `<input type="date">`, native `<select>`, `window.alert()`, `window.confirm()`, or `window.prompt()`.

### Banners, Tooltips & Blocking Loaders
- Page-level offline / session / validation / info notices: use `<InlineBanner tone="offline" | "session" | "error" | ... />`.
- Hover hints: wrap trigger in `<Tooltip content="...">...</Tooltip>` (auto-converts to tap-to-reveal on touch devices).
- Critical saves/uploads/resets only: `<LoadingOverlay open={busy} label="..." />`.

---

## 3. Dirty-State Tracking Rule (`src/lib/dirtyState.ts`)
Never track dirty state with ad-hoc `setDirty(true)` booleans. Store `initialSnapshot` when opening the form and compute:
```ts
const isDirty = isSnapshotDirty(initialSnapshot, currentSnapshot, {
  ignoreKeys: ['voucherNo'],
  numericKeys: ['revenue', 'cost', 'expenses'],
});
```
This guarantees untouched forms (`""` vs `"0"` vs `"0.00"` or auto-generated IDs) close immediately with zero false warnings.

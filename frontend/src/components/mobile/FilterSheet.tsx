import React from 'react';
import { ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Drawer';

interface MobileSearchFilterRowProps {
  search: string;
  onSearchChange: (val: string) => void;
  searchPlaceholder: string;
  activeFilterCount: number;
  onOpenFilters: () => void;
  rightSlot?: React.ReactNode;
}

export function MobileSearchFilterRow({
  search,
  onSearchChange,
  searchPlaceholder,
  activeFilterCount,
  onOpenFilters,
  rightSlot,
}: MobileSearchFilterRowProps) {
  const { t } = useLanguage();

  return (
    <div className="mobile-toolbar-row">
      <div className="mh-input-wrap" style={{ flex: 1, minWidth: 0 }}>
        <span className="mh-input-icon" style={{ left: 11 }}>
          <Search size={16} />
        </span>
        <input
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder}
          className="mh-input"
          style={{
            minHeight: 40,
            height: 40,
            paddingLeft: 34,
            paddingRight: search ? 34 : 10,
            borderRadius: 'var(--mobile-control-radius)',
          }}
        />
        {search && (
          <button
            type="button"
            aria-label={t('close')}
            onClick={() => onSearchChange('')}
            style={{
              position: 'absolute',
              right: 2,
              width: 34,
              height: 34,
              border: 'none',
              background: 'transparent',
              color: 'var(--text-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={15} />
          </button>
        )}
      </div>

      {rightSlot}

      <button
        type="button"
        aria-label={t('filtersTitle')}
        onClick={onOpenFilters}
        style={{
          position: 'relative',
          minWidth: 44,
          height: 40,
          padding: '0 10px',
          borderRadius: 'var(--mobile-control-radius)',
          border: `1px solid ${activeFilterCount > 0 ? 'var(--gold-border)' : 'var(--border)'}`,
          background: activeFilterCount > 0 ? 'var(--gold-tint)' : 'var(--bg-surface)',
          color: activeFilterCount > 0 ? 'var(--gold)' : 'var(--text-primary)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 5,
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        <SlidersHorizontal size={17} strokeWidth={1.85} />
        {activeFilterCount > 0 && (
          <span
            className="tabular-nums"
            style={{
              minWidth: 18,
              height: 18,
              padding: '0 5px',
              borderRadius: 'var(--radius-full)',
              background: 'var(--primary)',
              color: 'var(--text-on-primary)',
              fontSize: '0.72rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {activeFilterCount}
          </span>
        )}
      </button>
    </div>
  );
}

export interface MobileChipItem {
  id: string;
  label: string;
  active?: boolean;
  hasDropdown?: boolean;
  onClick: () => void;
  onRemove?: () => void;
}

export function MobileFilterChipRow({
  chips,
  rightSlot,
}: {
  chips: MobileChipItem[];
  rightSlot?: React.ReactNode;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <div className="mobile-chip-row" style={{ flex: 1, minWidth: 0 }}>
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`mobile-filter-chip ${c.active ? 'active' : ''}`}
            onClick={c.onClick}
          >
            <span>{c.label}</span>
            {c.hasDropdown && <ChevronDown size={13} />}
            {c.onRemove && (
              <span
                role="button"
                aria-label="Remove filter"
                onClick={(e) => {
                  e.stopPropagation();
                  c.onRemove?.();
                }}
                style={{ display: 'inline-flex', marginLeft: 2 }}
              >
                <X size={12} />
              </span>
            )}
          </button>
        ))}
      </div>
      {rightSlot}
    </div>
  );
}

interface FilterSheetProps {
  open: boolean;
  onClose: () => void;
  onReset: () => void;
  onApply: () => void;
  title?: string;
  children: React.ReactNode;
}

export function FilterSheet({
  open,
  onClose,
  onReset,
  onApply,
  title,
  children,
}: FilterSheetProps) {
  const { t } = useLanguage();

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={title || t('filtersTitle')}
      footer={
        <>
          <Button variant="secondary" size="lg" onClick={onReset}>
            {t('resetFilters')}
          </Button>
          <Button variant="primary" size="lg" onClick={onApply}>
            {t('applyFilters')}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {children}
      </div>
    </Drawer>
  );
}

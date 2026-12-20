import React from 'react';

export interface TabOption<T extends string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

interface SegmentedTabsProps<T extends string> {
  options: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel = 'Sections',
}: SegmentedTabsProps<T>) {
  return (
    <div className="mh-tabs-bar" role="tablist" aria-label={ariaLabel}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            className={`mh-tab-btn ${active ? 'active' : ''}`}
            onClick={() => onChange(opt.value)}
          >
            {opt.icon}
            <span>{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className="tabular-nums"
                style={{
                  fontSize: '0.72rem',
                  padding: '1px 7px',
                  borderRadius: 'var(--radius-full)',
                  background: active ? 'var(--gold-tint)' : 'var(--bg-surface)',
                  color: active ? 'var(--gold)' : 'var(--text-muted)',
                }}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

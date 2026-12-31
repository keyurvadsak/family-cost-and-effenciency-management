import { useState } from 'react';
import { formatCompactINR } from '../../lib/format';
import { Badge } from '../ui/Badge';

export interface MobileKpiItem {
  id: string;
  label: string;
  value: number;
  displayOverride?: string;
  isCurrency?: boolean;
  showSign?: boolean;
  valueColor?: string;
  deltaLabel?: string;
  deltaTone?: 'neutral' | 'gold' | 'income' | 'expense' | 'asset' | 'liability' | 'equity';
}

interface KpiStripProps {
  items: MobileKpiItem[];
  variant?: 'strip' | 'grid';
}

export function KpiStrip({ items, variant = 'strip' }: KpiStripProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const isOddCount = items.length % 2 === 1;

  return (
    <div className={variant === 'strip' ? 'mobile-kpi-strip' : 'mobile-kpi-grid'}>
      {items.map((item, idx) => {
        const isCurrency = item.isCurrency !== false;
        const { compact, full } = isCurrency
          ? formatCompactINR(item.value, { showSign: item.showSign })
          : { compact: String(item.value), full: String(item.value) };
        const shownValue =
          item.displayOverride ?? (expandedId === item.id ? full : compact);
        const spanTwo = variant === 'grid' && isOddCount && idx === items.length - 1;

        return (
          <button
            key={item.id}
            type="button"
            title={full}
            onClick={() => setExpandedId((cur) => (cur === item.id ? null : item.id))}
            className={`${variant === 'strip' ? 'mobile-kpi-tile' : 'mobile-kpi-grid-tile'} ${spanTwo ? 'span-2' : ''}`}
            style={{ textAlign: 'left', cursor: 'pointer' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, width: '100%' }}>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  lineHeight: 1.35,
                  color: 'var(--text-secondary)',
                  overflowWrap: 'anywhere',
                }}
              >
                {item.label}
              </span>
              {item.deltaLabel && (
                <Badge tone={item.deltaTone || 'neutral'} style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
                  {item.deltaLabel}
                </Badge>
              )}
            </div>
            <div
              className="tabular-nums"
              style={{
                fontSize: 'var(--mobile-font-kpi)',
                fontWeight: 700,
                lineHeight: 1.25,
                color: item.valueColor || 'var(--text-primary)',
                whiteSpace: 'nowrap',
              }}
            >
              {shownValue}
            </div>
          </button>
        );
      })}
    </div>
  );
}

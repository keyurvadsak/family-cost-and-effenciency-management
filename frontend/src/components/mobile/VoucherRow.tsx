import { MoreHorizontal } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { formatDisplayDate, formatINR, formatPaiseINR, toPaise } from '../../lib/format';

export interface MobileVoucherRowData {
  id: number;
  date: string;
  revenue: number;
  cost: number;
  expenses: number;
  profit: number;
  margin: number;
  production: number;
  profitPerProduction: number | null;
  extraEntries: { key: string; value: string }[];
  verified?: boolean;
}

interface VoucherRowProps {
  row: MobileVoucherRowData;
  canManage: boolean;
  onInspect: () => void;
  onOpenMenu?: () => void;
}

const qtyFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

export function MobileMonthHeader({
  label,
  count,
  rightText,
  rightColor,
}: {
  label: string;
  count?: number;
  rightText?: string;
  rightColor?: string;
}) {
  return (
    <div className="mobile-month-header">
      <span>
        {label}
        {count !== undefined ? ` (${count})` : ''}
      </span>
      {rightText && (
        <span className="tabular-nums" style={{ color: rightColor || 'var(--text-primary)' }}>
          {rightText}
        </span>
      )}
    </div>
  );
}

export function VoucherRow({ row, canManage, onInspect, onOpenMenu }: VoucherRowProps) {
  const { t, language } = useLanguage();
  const hasExtras = row.production > 0 || row.extraEntries.length > 0;

  return (
    <div
      className="mobile-entry-row"
      role="button"
      tabIndex={0}
      onClick={onInspect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onInspect();
        }
      }}
      style={{ cursor: 'pointer', minHeight: 74 }}
    >
      {/* Line 1: Date + Verified dot (left) | Profit + Margin + Menu (right) */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
            {formatDisplayDate(row.date, language)}
          </span>
          {row.verified && (
            <span
              aria-hidden="true"
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: 'var(--verified)',
                flexShrink: 0,
              }}
            />
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <span
            className="tabular-nums"
            style={{
              fontWeight: 700,
              fontSize: '0.88rem',
              color: row.profit >= 0 ? 'var(--income)' : 'var(--expense)',
              whiteSpace: 'nowrap',
            }}
          >
            {formatINR(row.profit, { showSign: true })}
          </span>
          <span
            className="tabular-nums"
            style={{
              fontSize: '0.72rem',
              fontWeight: 600,
              padding: '1px 6px',
              borderRadius: 'var(--radius-full)',
              background: row.profit >= 0 ? 'var(--income-tint)' : 'var(--expense-tint)',
              color: row.profit >= 0 ? 'var(--income)' : 'var(--expense)',
            }}
          >
            {row.margin.toFixed(0)}%
          </span>
          {canManage && onOpenMenu && (
            <button
              type="button"
              aria-label={t('actions')}
              onClick={(e) => {
                e.stopPropagation();
                onOpenMenu();
              }}
              style={{
                width: 32,
                height: 32,
                marginRight: -6,
                border: 'none',
                background: 'transparent',
                color: 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                borderRadius: 'var(--radius-full)',
              }}
            >
              <MoreHorizontal size={17} />
            </button>
          )}
        </div>
      </div>

      {/* Line 2: 3 inline mini values: Sales | Purchase | Expense */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.25 }}>
            {t('colSalesShort')}
          </div>
          <div className="tabular-nums" style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--income)', whiteSpace: 'nowrap' }}>
            {row.revenue > 0 ? formatINR(row.revenue) : '–'}
          </div>
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.25 }}>
            {t('colPurchaseShort')}
          </div>
          <div className="tabular-nums" style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
            {row.cost > 0 ? formatINR(row.cost) : '–'}
          </div>
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.25 }}>
            {t('colExpenseShort')}
          </div>
          <div className="tabular-nums" style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--expense)', whiteSpace: 'nowrap' }}>
            {row.expenses > 0 ? formatINR(row.expenses) : '–'}
          </div>
        </div>
      </div>

      {/* Line 3: ONLY render production / custom fields if present & non-empty */}
      {hasExtras && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 10px', fontSize: '0.75rem', color: 'var(--text-secondary)', paddingTop: 2 }}>
          {row.production > 0 && (
            <span className="tabular-nums">
              {t('colProductionShort')}: <strong>{qtyFormatter.format(row.production)}</strong>
              {row.profitPerProduction !== null && (
                <> · {formatPaiseINR(toPaise(row.profitPerProduction), { showSign: true })}</>
              )}
            </span>
          )}
          {row.extraEntries.map((ex) => (
            <span key={ex.key} style={{ overflowWrap: 'anywhere' }}>
              {ex.key}: <strong>{ex.value}</strong>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

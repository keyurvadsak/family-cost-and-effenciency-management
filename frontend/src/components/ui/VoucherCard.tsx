import { Edit3, Trash2 } from 'lucide-react';
import { formatDisplayDate } from '../../lib/format';
import { formatPaiseINR, toPaise } from '../../lib/money';
import { Badge } from './Badge';
import { DropdownMenu, type DropdownItem } from './DropdownMenu';

export interface VoucherCardProps {
  date: string;
  sales: number;
  purchase: number;
  expense: number;
  production?: number;
  profitPerProduction?: number | null;
  netProfit: number;
  marginPct: number;
  extraFields?: { key: string; value: string }[];
  salesLabel: string;
  purchaseLabel: string;
  expenseLabel: string;
  productionLabel: string;
  profitPerProductionLabel: string;
  netLabel: string;
  canManage?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onClick?: () => void;
  editLabel?: string;
  deleteLabel?: string;
}

const qtyFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

export function VoucherCard({
  date,
  sales,
  purchase,
  expense,
  production = 0,
  profitPerProduction = null,
  netProfit,
  marginPct,
  extraFields = [],
  salesLabel,
  purchaseLabel,
  expenseLabel,
  productionLabel,
  profitPerProductionLabel,
  netLabel,
  canManage,
  onEdit,
  onDelete,
  onClick,
  editLabel = 'Edit',
  deleteLabel = 'Delete',
}: VoucherCardProps) {
  const menuItems: DropdownItem[] = [];
  if (onEdit) {
    menuItems.push({
      label: editLabel,
      icon: <Edit3 size={15} strokeWidth={1.75} />,
      onClick: onEdit,
    });
  }
  if (onDelete) {
    menuItems.push({
      label: deleteLabel,
      icon: <Trash2 size={15} strokeWidth={1.75} />,
      danger: true,
      onClick: onDelete,
    });
  }

  return (
    <div
      className={`mh-card ${onClick ? 'mh-card-interactive' : ''}`}
      onClick={onClick}
      style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      {/* Top Row: Date + Actions Menu */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
          {formatDisplayDate(date)}
        </span>

        {canManage && menuItems.length > 0 && <DropdownMenu items={menuItems} />}
      </div>

      {/* 3-Column Financial Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: 10,
          paddingTop: 10,
          paddingBottom: 10,
          borderTop: '1px solid var(--border)',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--income)' }} />
            <span>{salesLabel}</span>
          </div>
          <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--income)', whiteSpace: 'nowrap' }}>
            {sales > 0 ? formatPaiseINR(toPaise(sales)) : '–'}
          </div>
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--liability)' }} />
            <span>{purchaseLabel}</span>
          </div>
          <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
            {purchase > 0 ? formatPaiseINR(toPaise(purchase)) : '–'}
          </div>
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--expense)' }} />
            <span>{expenseLabel}</span>
          </div>
          <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--expense)', whiteSpace: 'nowrap' }}>
            {expense > 0 ? formatPaiseINR(toPaise(expense)) : '–'}
          </div>
        </div>
      </div>

      {/* 2-Column Production Metrics Row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 10,
          paddingBottom: extraFields.length > 0 ? 10 : 0,
          borderBottom: extraFields.length > 0 ? '1px solid var(--border)' : 'none',
        }}
      >
        <div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{productionLabel}</div>
          <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
            {production > 0 ? qtyFormatter.format(production) : '–'}
          </div>
        </div>
        <div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{profitPerProductionLabel}</div>
          <div
            className="tabular-nums"
            style={{
              fontWeight: 700,
              fontSize: '0.9rem',
              color:
                profitPerProduction === null
                  ? 'var(--text-muted)'
                  : profitPerProduction >= 0
                  ? 'var(--income)'
                  : 'var(--expense)',
            }}
          >
            {profitPerProduction !== null
              ? formatPaiseINR(toPaise(profitPerProduction), { showSign: true })
              : '–'}
          </div>
        </div>
      </div>

      {/* Custom / Extra Fields Chips */}
      {extraFields.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {extraFields.map((f) => (
            <Badge key={f.key} tone="neutral">
              <span style={{ opacity: 0.72 }}>{f.key}:</span>&nbsp;<strong>{f.value}</strong>
            </Badge>
          ))}
        </div>
      )}

      {/* Footer: Net Profit + Margin */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingTop: 10,
          borderTop: '1px solid var(--border)',
        }}
      >
        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>{netLabel}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Badge tone={netProfit >= 0 ? 'income' : 'expense'}>
            {marginPct.toFixed(1)}%
          </Badge>
          <span
            className="amt-cell"
            style={{
              fontWeight: 800,
              fontSize: '1rem',
              color: netProfit >= 0 ? 'var(--income)' : 'var(--expense)',
            }}
          >
            {formatPaiseINR(toPaise(netProfit), { showSign: true })}
          </span>
        </div>
      </div>
    </div>
  );
}

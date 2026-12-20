import { CheckCircle2, Clock, Edit3, Trash2 } from 'lucide-react';
import { formatDisplayDate } from '../../lib/format';
import { formatPaiseINR, toPaise } from '../../lib/money';
import { Badge } from './Badge';
import { DropdownMenu, type DropdownItem } from './DropdownMenu';

export interface VoucherCardProps {
  date: string;
  voucherNo: string;
  particulars: string;
  sales: number;
  purchase: number;
  expense: number;
  netProfit: number;
  marginPct: number;
  status: string;
  paymentMode?: string;
  salesLabel: string;
  purchaseLabel: string;
  expenseLabel: string;
  netLabel: string;
  verifiedLabel: string;
  pendingLabel: string;
  canManage?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onClick?: () => void;
  editLabel?: string;
  deleteLabel?: string;
}

export function VoucherCard({
  date,
  voucherNo,
  particulars,
  sales,
  purchase,
  expense,
  netProfit,
  marginPct,
  status,
  paymentMode,
  salesLabel,
  purchaseLabel,
  expenseLabel,
  netLabel,
  verifiedLabel,
  pendingLabel,
  canManage,
  onEdit,
  onDelete,
  onClick,
  editLabel = 'Edit',
  deleteLabel = 'Delete',
}: VoucherCardProps) {
  const isVerified = status === 'ચૂકવેલ' || status.toLowerCase() === 'verified';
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
      {/* Top Row: Date + VCH + Verified + Menu */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, fontSize: '0.875rem', color: 'var(--text-primary)' }}>
            {formatDisplayDate(date)}
          </span>
          <Badge tone="neutral">{voucherNo}</Badge>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Badge tone={isVerified ? 'income' : 'liability'}>
            {isVerified ? <CheckCircle2 size={12} /> : <Clock size={12} />}
            {isVerified ? verifiedLabel : pendingLabel}
          </Badge>
          {canManage && menuItems.length > 0 && <DropdownMenu items={menuItems} />}
        </div>
      </div>

      {/* Particulars */}
      <div
        className="clamp-2"
        title={particulars || paymentMode || ''}
        style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 500, minHeight: 20 }}
      >
        {particulars || paymentMode || '–'}
      </div>

      {/* 3-Column Clean Financial Grid (No grey inner boxes) */}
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

      {/* Footer: Net Profit + Margin */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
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

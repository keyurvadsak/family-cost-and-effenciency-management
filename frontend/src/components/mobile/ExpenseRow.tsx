import { BookOpen, Trash2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { formatDisplayDate, formatPaiseINR, toPaise } from '../../lib/format';

export interface MobileExpenseRowData {
  rowKey: string;
  id: number;
  date: string;
  amount: number;
  description: string;
  source: 'manual' | 'cashbook';
  accountGujaratiName?: string;
  matchedKeyword?: string;
  addedBy?: number;
}

interface ExpenseRowProps {
  row: MobileExpenseRowData;
  canDelete: boolean;
  onDelete: () => void;
  onTap?: () => void;
}

function HighlightText({ text, keyword }: { text: string; keyword?: string }) {
  if (!text) return <span>–</span>;
  if (!keyword) return <span>{text}</span>;
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(re);
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === keyword.toLowerCase() ? (
          <mark
            key={i}
            style={{
              background: 'var(--gold-tint)',
              color: 'var(--text-primary)',
              borderRadius: 4,
              padding: '0 3px',
              fontWeight: 700,
            }}
          >
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

export function ExpenseRow({ row, canDelete, onDelete, onTap }: ExpenseRowProps) {
  const { t, language } = useLanguage();

  return (
    <div
      className="mobile-entry-row"
      role={onTap ? 'button' : undefined}
      tabIndex={onTap ? 0 : undefined}
      onClick={onTap}
      onKeyDown={
        onTap
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onTap();
              }
            }
          : undefined
      }
      style={{ cursor: onTap ? 'pointer' : 'default', minHeight: 64 }}
    >
      {/* Line 1: Date (left) | Right-aligned amount without Dr pill + optional delete */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontWeight: 700, fontSize: '0.82rem', color: 'var(--text-primary)' }}>
          {formatDisplayDate(row.date, language)}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <span
            className="tabular-nums text-debit"
            style={{ fontWeight: 800, fontSize: '0.94rem', whiteSpace: 'nowrap' }}
          >
            {formatPaiseINR(toPaise(row.amount))}
          </span>
          {canDelete && (
            <button
              type="button"
              aria-label={t('delete')}
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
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
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Line 2: Particulars (max 2 lines, matched keyword highlighted) */}
      <div className="clamp-2" style={{ fontSize: '0.875rem', lineHeight: 1.45, color: 'var(--text-primary)' }}>
        <HighlightText text={row.description} keyword={row.matchedKeyword} />
      </div>

      {/* Line 3: Single merged source line (Auto + Account or Manual) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          fontSize: '0.75rem',
          color: 'var(--text-muted)',
          minWidth: 0,
        }}
      >
        {row.source === 'cashbook' ? (
          <>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                color: 'var(--asset)',
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              <BookOpen size={11} />
              {t('autoWord')}
            </span>
            <span>·</span>
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {row.accountGujaratiName || t('cashbookAutoBadge')}
            </span>
          </>
        ) : (
          <span>{t('manualWord')}</span>
        )}
      </div>
    </div>
  );
}

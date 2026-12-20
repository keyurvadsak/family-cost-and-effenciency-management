import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Download,
  RefreshCw,
  Search,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { AccountStatementData, AccountStatementTx } from '../../api';
import { useLanguage } from '../../context/LanguageContext';
import { useIsMobile } from '../../hooks/useMediaQuery';
import {
  computeLedgerStatement,
  formatAccountBalance,
  formatCompactPaiseINR,
  formatLedgerDate,
  formatMonthHeading,
  formatPaiseINR,
  toPaise,
} from '../../lib/money';
import { exportToCSV } from '../../lib/format';
import { Drawer } from '../ui/Drawer';
import { Badge, accountTypeTone } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Input } from '../ui/FormControls';
import { Skeleton } from '../ui/Skeleton';
import { Tooltip } from '../ui/Tooltip';
import EmptyState from '../ui/EmptyState';

function useDebouncedValue<T>(value: T, delayMs = 180): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

function HighlightText({ text, query }: { text: string; query: string }) {
  if (!query.trim() || !text) return <>{text}</>;
  const q = query.trim();
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark
        style={{
          background: 'var(--gold-tint)',
          color: 'var(--text-primary)',
          borderRadius: 3,
          padding: '0 2px',
        }}
      >
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

interface AccountStatementDrawerProps {
  accountMeta: {
    fullName: string;
    gujaratiName?: string;
    balance?: number;
    rootType?: string;
  } | null;
  statement?: AccountStatementData;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onClose: () => void;
}

export function AccountStatementDrawer({
  accountMeta,
  statement,
  isLoading,
  isError,
  onRetry,
  onClose,
}: AccountStatementDrawerProps) {
  const { t, language } = useLanguage();
  const isMobile = useIsMobile();
  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebouncedValue(searchText, 180);
  const [expandedTxId, setExpandedTxId] = useState<number | null>(null);
  const [showFullTileValues, setShowFullTileValues] = useState(false);
  const [showReconcileDetail, setShowReconcileDetail] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(120);
  const [focusedRowIdx, setFocusedRowIdx] = useState<number>(-1);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSearchText('');
    setExpandedTxId(null);
    setShowReconcileDetail(false);
    setVisibleLimit(120);
    setFocusedRowIdx(-1);
  }, [accountMeta?.fullName]);

  const rootType = statement?.root_type || accountMeta?.rootType || 'ASSET';
  const rawTxs: AccountStatementTx[] = statement?.transactions || [];

  // Compute full chronological ledger in integer paise
  const fullLedger = useMemo(
    () => computeLedgerStatement(rawTxs, rootType, toPaise(statement?.opening_balance || 0)),
    [rawTxs, rootType, statement?.opening_balance]
  );

  // Detect if all entries share the exact same contra account
  const sharedContraLabel = useMemo(() => {
    if (rawTxs.length === 0) return null;
    const first = rawTxs[0].transfer_account_label || rawTxs[0].transfer_account;
    if (!first || first === '-') return null;
    const allSame = rawTxs.every(
      (tx) => (tx.transfer_account_label || tx.transfer_account) === first
    );
    return allSame ? first : null;
  }, [rawTxs]);

  // Filter rows by debounced search (preserving exact computed running balance per transaction)
  const filteredRows = useMemo(() => {
    if (!debouncedSearch.trim()) return fullLedger.rows;
    const q = debouncedSearch.trim().toLowerCase();
    return fullLedger.rows.filter(({ raw }) => {
      const dateFmt = formatLedgerDate(raw.date, language).toLowerCase();
      return (
        (raw.description || '').toLowerCase().includes(q) ||
        (raw.notes || '').toLowerCase().includes(q) ||
        (raw.date || '').toLowerCase().includes(q) ||
        dateFmt.includes(q) ||
        (raw.transfer_account_label || '').toLowerCase().includes(q) ||
        (raw.transfer_account || '').toLowerCase().includes(q)
      );
    });
  }, [fullLedger.rows, debouncedSearch, language]);

  // Slice for 1,000+ entries without nested scrollbars
  const visibleRows = useMemo(
    () => filteredRows.slice(0, visibleLimit),
    [filteredRows, visibleLimit]
  );

  // Group visible rows by month chronologically with month subtotals
  const monthGroups = useMemo(() => {
    const map = new Map<string, typeof visibleRows>();
    visibleRows.forEach((r) => {
      const arr = map.get(r.monthKey);
      if (arr) arr.push(r);
      else map.set(r.monthKey, [r]);
    });
    return Array.from(map.entries()).map(([monthKey, rows]) => {
      const fullGroup = fullLedger.monthGroups.find((g) => g.monthKey === monthKey);
      return {
        monthKey,
        rows,
        monthDebitPaise: rows.reduce((s, r) => s + r.debitPaise, 0),
        monthCreditPaise: rows.reduce((s, r) => s + r.creditPaise, 0),
        monthEndDisplay:
          fullGroup?.monthEndDisplay || rows[rows.length - 1]?.runningDisplay || '',
      };
    });
  }, [visibleRows, fullLedger.monthGroups]);

  // Summary tile numbers (instant fallback from tree data while loading)
  const fallbackBalPaise = toPaise(accountMeta?.balance ?? 0);
  const summaryCreditPaise = statement
    ? fullLedger.totalCreditPaise
    : 0;
  const summaryDebitPaise = statement
    ? fullLedger.totalDebitPaise
    : 0;
  const summaryClosingPaise = statement
    ? fullLedger.closingPaise
    : fallbackBalPaise;

  const closingMeta = formatAccountBalance(summaryClosingPaise, rootType);
  const creditCompact = formatCompactPaiseINR(summaryCreditPaise);
  const debitCompact = formatCompactPaiseINR(summaryDebitPaise);

  const isFiltered = Boolean(debouncedSearch.trim());
  const visibleDebitPaise = filteredRows.reduce((s, r) => s + r.debitPaise, 0);
  const visibleCreditPaise = filteredRows.reduce((s, r) => s + r.creditPaise, 0);
  const reconciledOk =
    !statement ||
    ((statement.reconciled ?? true) &&
      fullLedger.reconciled &&
      Math.abs(toPaise(statement.closing_signed ?? statement.closing_balance ?? 0)) ===
        Math.abs(fullLedger.closingPaise));

  // Keyboard navigation on desktop rows
  const handleRowKeyDown = (e: React.KeyboardEvent, idx: number, txId: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = Math.min(visibleRows.length - 1, idx + 1);
      setFocusedRowIdx(next);
      rowRefs.current[next]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = Math.max(0, idx - 1);
      setFocusedRowIdx(prev);
      rowRefs.current[prev]?.focus();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      setExpandedTxId((cur) => (cur === txId ? null : txId));
    }
  };

  const title =
    accountMeta?.gujaratiName ||
    statement?.gujarati_name ||
    accountMeta?.fullName?.split(':').pop() ||
    '';

  const breadcrumbSubtitle = accountMeta?.fullName
    ? `${accountMeta.fullName}${sharedContraLabel ? ` · ${t('contraSharedLabel')}: ${sharedContraLabel}` : ''}`
    : undefined;

  const stickySummaryHeader = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* 3 Equal Summary Tiles (Container Query Responsive) */}
      <div
        className="summary-tiles-wrap"
        onClick={() => isMobile && setShowFullTileValues((v) => !v)}
      >
        <div className="summary-tiles-grid">
          <div className="summary-tile" title={creditCompact.full}>
            <div className="summary-tile-label">
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: 'var(--income)',
                  flexShrink: 0,
                }}
              />
              <span>{t('totalCredit')}</span>
            </div>
            <div className="summary-tile-value" style={{ color: 'var(--text-primary)' }}>
              {isLoading ? (
                <Skeleton width={70} height={18} />
              ) : isMobile && !showFullTileValues ? (
                creditCompact.compact
              ) : (
                formatPaiseINR(isFiltered ? visibleCreditPaise : summaryCreditPaise)
              )}
            </div>
          </div>

          <div className="summary-tile" title={debitCompact.full}>
            <div className="summary-tile-label">
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: 'var(--expense)',
                  flexShrink: 0,
                }}
              />
              <span>{t('totalDebit')}</span>
            </div>
            <div className="summary-tile-value" style={{ color: 'var(--text-primary)' }}>
              {isLoading ? (
                <Skeleton width={70} height={18} />
              ) : isMobile && !showFullTileValues ? (
                debitCompact.compact
              ) : (
                formatPaiseINR(isFiltered ? visibleDebitPaise : summaryDebitPaise)
              )}
            </div>
          </div>

          <div className="summary-tile" title={closingMeta.formatted}>
            <div className="summary-tile-label">
              <span>{t('closingBalance')}</span>
            </div>
            <div
              className="summary-tile-value"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                color: closingMeta.isFlipped ? 'var(--expense)' : 'var(--income)',
              }}
            >
              <span>
                {isMobile && !showFullTileValues
                  ? closingMeta.compact.replace(/\s+(Dr|Cr)$/, '')
                  : closingMeta.formatted.replace(/\s+(Dr|Cr)$/, '')}
              </span>
              <span
                style={{
                  fontSize: '0.68em',
                  fontWeight: 700,
                  padding: '1px 5px',
                  borderRadius: 6,
                  border: '1px solid var(--border-strong)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text-secondary)',
                }}
              >
                {closingMeta.side}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Reconciliation Warning Chip (only if mismatch) */}
      {!reconciledOk && (
        <div>
          <button
            type="button"
            onClick={() => setShowReconcileDetail((s) => !s)}
            className="mh-badge mh-badge-liability"
            style={{ border: '1px solid var(--border-strong)', cursor: 'pointer' }}
          >
            <AlertTriangle size={13} />
            <span>{t('totalsNotReconciled')}</span>
          </button>
          {showReconcileDetail && (
            <div className="type-caption" style={{ marginTop: 6 }}>
              Unbalanced transactions: {statement?.unbalanced_count ?? 0} · Ledger sum check:{' '}
              {fullLedger.reconciled ? 'OK' : 'Mismatch'}
            </div>
          )}
        </div>
      )}

      {/* Search Bar */}
      <Input
        value={searchText}
        onChange={(e) => {
          setSearchText(e.target.value);
          setVisibleLimit(120);
        }}
        placeholder={t('searchVouchers')}
        leftIcon={<Search size={15} />}
      />
    </div>
  );

  return (
    <Drawer
      open={Boolean(accountMeta)}
      onClose={onClose}
      title={title}
      subtitle={breadcrumbSubtitle}
      maxWidth={720}
      bodyRef={bodyRef}
      headerBadge={<Badge tone={accountTypeTone(rootType)}>{rootType}</Badge>}
      headerActions={
        statement && (
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Download size={14} />}
            onClick={() =>
              exportToCSV(
                `${accountMeta?.fullName || 'account'}.csv`,
                [
                  t('colDate'),
                  t('particulars'),
                  t('transferAccount'),
                  t('debit'),
                  t('credit'),
                  t('runningBalance'),
                ],
                filteredRows.map((r) => [
                  r.raw.date,
                  r.raw.description,
                  r.raw.transfer_account_label || r.raw.transfer_account || '',
                  r.debitPaise / 100,
                  r.creditPaise / 100,
                  r.runningDisplay,
                ])
              )
            }
          >
            {!isMobile ? 'CSV' : null}
          </Button>
        )
      }
      stickyTop={stickySummaryHeader}
      footer={
        <>
          <span className="type-caption tabular-nums">
            {filteredRows.length.toLocaleString('en-IN')} {t('entriesCountLabel')}
            {sharedContraLabel && isMobile ? ` · ${sharedContraLabel}` : ''}
          </span>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('close')}
          </Button>
        </>
      }
    >
      {/* Inline Error State */}
      {isError && (
        <div
          className="mh-card"
          style={{
            padding: 16,
            marginTop: 8,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            borderColor: 'var(--expense)',
            background: 'var(--expense-tint)',
          }}
        >
          <span style={{ color: 'var(--expense)', fontWeight: 600, fontSize: '0.9rem' }}>
            {t('errorRetry')}
          </span>
          <Button variant="secondary" size="sm" leftIcon={<RefreshCw size={14} />} onClick={onRetry}>
            {t('retry')}
          </Button>
        </div>
      )}

      {/* 8 Skeleton Rows while loading */}
      {isLoading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 6 }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '10px 0',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                <Skeleton width="32%" height={12} />
                <Skeleton width="76%" height={15} />
              </div>
              <Skeleton width={88} height={18} />
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !isError && filteredRows.length === 0 && (
        <EmptyState icon={BookOpen} message={t('noEntriesYet')} />
      )}

      {/* DESKTOP & TABLET TABLE (>= 768px) */}
      {!isLoading && !isError && filteredRows.length > 0 && !isMobile && (
        <div style={{ margin: '0 -22px' }}>
          <table className="mh-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th style={{ width: 118 }}>{t('colDate')}</th>
                <th>{t('particulars')}</th>
                <th className="amt-cell" style={{ width: 120 }}>{t('debit')}</th>
                <th className="amt-cell" style={{ width: 120 }}>{t('credit')}</th>
                <th className="amt-cell" style={{ width: 148 }}>{t('runningBalance')}</th>
              </tr>
            </thead>

            <tbody>
              {/* Opening Balance Row */}
              <tr style={{ background: 'var(--bg-subtle)' }}>
                <td className="type-caption">—</td>
                <td style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {t('openingBalance')}
                </td>
                <td className="amt-cell type-caption">–</td>
                <td className="amt-cell type-caption">–</td>
                <td className="amt-cell" style={{ fontWeight: 700 }}>
                  {formatAccountBalance(fullLedger.openingPaise, rootType).formatted}
                </td>
              </tr>

              {monthGroups.map((group) => (
                <React.Fragment key={group.monthKey}>
                  {/* Sticky Month Group Header + Subtotal */}
                  <tr className="ledger-month-row">
                    <td colSpan={2}>{formatMonthHeading(group.monthKey, language)}</td>
                    <td className="amt-cell">
                      {group.monthDebitPaise > 0 ? formatPaiseINR(group.monthDebitPaise) : '–'}
                    </td>
                    <td className="amt-cell">
                      {group.monthCreditPaise > 0 ? formatPaiseINR(group.monthCreditPaise) : '–'}
                    </td>
                    <td className="amt-cell">{group.monthEndDisplay}</td>
                  </tr>

                  {group.rows.map((item) => {
                    const globalIdx = visibleRows.indexOf(item);
                    const isExpanded = expandedTxId === item.raw.id;
                    const contraLabel = item.raw.transfer_account_label || item.raw.transfer_account;
                    const showContraLine = Boolean(contraLabel && !sharedContraLabel);

                    return (
                      <React.Fragment key={item.raw.id}>
                        <tr
                          ref={(el) => {
                            if (globalIdx >= 0) rowRefs.current[globalIdx] = el;
                          }}
                          tabIndex={0}
                          className="ledger-desktop-row"
                          aria-selected={focusedRowIdx === globalIdx}
                          onKeyDown={(e) => handleRowKeyDown(e, globalIdx, item.raw.id)}
                          onClick={() =>
                            setExpandedTxId((cur) => (cur === item.raw.id ? null : item.raw.id))
                          }
                          style={{ cursor: 'pointer' }}
                          title={item.raw.description}
                        >
                          <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {formatLedgerDate(item.raw.date, language)}
                          </td>
                          <td>
                            <Tooltip content={item.raw.description}>
                              <div className="clamp-2" style={{ fontWeight: 500, lineHeight: 1.35 }}>
                                <HighlightText text={item.raw.description} query={debouncedSearch} />
                              </div>
                            </Tooltip>
                            {showContraLine && (
                              <div className="type-caption" style={{ fontSize: '0.72rem' }}>
                                <HighlightText text={contraLabel || ''} query={debouncedSearch} />
                              </div>
                            )}
                          </td>
                          <td className="amt-cell" style={{ fontWeight: 600 }}>
                            {item.debitPaise > 0 ? formatPaiseINR(item.debitPaise) : (
                              <span style={{ color: 'var(--text-muted)' }}>–</span>
                            )}
                          </td>
                          <td className="amt-cell" style={{ fontWeight: 600 }}>
                            {item.creditPaise > 0 ? formatPaiseINR(item.creditPaise) : (
                              <span style={{ color: 'var(--text-muted)' }}>–</span>
                            )}
                          </td>
                          <td
                            className="amt-cell"
                            style={{
                              fontWeight: 700,
                              color:
                                item.runningNormalPaise < 0
                                  ? 'var(--expense)'
                                  : 'var(--text-primary)',
                            }}
                          >
                            {item.runningDisplay}
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr style={{ background: 'var(--bg-subtle)' }}>
                            <td colSpan={5} style={{ padding: '10px 16px' }}>
                              <div style={{ fontSize: '0.84rem', fontWeight: 600, marginBottom: 4 }}>
                                {item.raw.description}
                              </div>
                              {item.raw.notes && (
                                <div className="type-caption" style={{ marginBottom: 6 }}>
                                  {item.raw.notes}
                                </div>
                              )}
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                {item.raw.splits.map((sp, i) => (
                                  <Badge key={i} tone={sp.amount >= 0 ? 'asset' : 'income'}>
                                    {sp.account_name}:{' '}
                                    {formatPaiseINR(Math.abs(toPaise(sp.amount)))}{' '}
                                    {sp.amount >= 0 ? 'Dr' : 'Cr'}
                                  </Badge>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </React.Fragment>
              ))}

              {/* Closing Balance Row */}
              <tr style={{ background: 'var(--bg-subtle)', fontWeight: 700 }}>
                <td className="type-caption">—</td>
                <td>{t('closingBalance')}</td>
                <td className="amt-cell">{formatPaiseINR(visibleDebitPaise)}</td>
                <td className="amt-cell">{formatPaiseINR(visibleCreditPaise)}</td>
                <td
                  className="amt-cell"
                  style={{ color: closingMeta.isFlipped ? 'var(--expense)' : 'var(--income)' }}
                >
                  {closingMeta.formatted}
                </td>
              </tr>
            </tbody>
          </table>

          {filteredRows.length > visibleLimit && (
            <div style={{ padding: 14, display: 'flex', justifyContent: 'center' }}>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setVisibleLimit((l) => l + 120)}
              >
                {t('loadMore')} ({filteredRows.length - visibleLimit})
              </Button>
            </div>
          )}
        </div>
      )}

      {/* MOBILE CARDS (< 768px) — One scroll container, no Contra clutter */}
      {!isLoading && !isError && filteredRows.length > 0 && isMobile && (
        <div style={{ margin: '0 -14px' }}>
          {/* Opening Row */}
          <div
            style={{
              padding: '9px 14px',
              background: 'var(--bg-subtle)',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.82rem',
              fontWeight: 600,
              color: 'var(--text-secondary)',
            }}
          >
            <span>{t('openingBalance')}</span>
            <span className="tabular-nums">
              {formatAccountBalance(fullLedger.openingPaise, rootType).formatted}
            </span>
          </div>

          {monthGroups.map((group) => (
            <React.Fragment key={group.monthKey}>
              <div
                style={{
                  position: 'sticky',
                  top: 0,
                  zIndex: 2,
                  padding: '7px 14px',
                  background: 'var(--bg-subtle)',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  color: 'var(--text-secondary)',
                }}
              >
                <span>{formatMonthHeading(group.monthKey, language)}</span>
                <span className="tabular-nums">{group.monthEndDisplay}</span>
              </div>

              {group.rows.map((item) => {
                const isDebit = item.debitPaise > 0;
                const movePaise = isDebit ? item.debitPaise : item.creditPaise;
                const sideChip = isDebit ? 'Dr' : 'Cr';
                const isExpanded = expandedTxId === item.raw.id;

                return (
                  <div
                    key={item.raw.id}
                    className="ledger-mobile-card"
                    onClick={() =>
                      setExpandedTxId((cur) => (cur === item.raw.id ? null : item.raw.id))
                    }
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                        {formatLedgerDate(item.raw.date, language)}
                      </span>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <Badge tone={isDebit ? 'expense' : 'income'}>{sideChip}</Badge>
                        <span
                          className="amt-cell"
                          style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--text-primary)' }}
                        >
                          {formatPaiseINR(movePaise)}
                        </span>
                      </div>
                    </div>

                    <div
                      className={isExpanded ? undefined : 'clamp-2'}
                      style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text-primary)', lineHeight: 1.45 }}
                    >
                      <HighlightText text={item.raw.description} query={debouncedSearch} />
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.76rem',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span className="tabular-nums">
                        {t('runningBalance')}: {item.runningDisplay}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      </span>
                    </div>

                    {isExpanded && item.raw.splits.length > 0 && (
                      <div
                        style={{
                          paddingTop: 6,
                          marginTop: 2,
                          borderTop: '1px dashed var(--border)',
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 6,
                        }}
                      >
                        {item.raw.splits.map((sp, i) => (
                          <Badge key={i} tone="neutral">
                            {sp.account_name}: {formatPaiseINR(Math.abs(toPaise(sp.amount)))}{' '}
                            {sp.amount >= 0 ? 'Dr' : 'Cr'}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </React.Fragment>
          ))}

          {/* Closing Row */}
          <div
            style={{
              padding: '11px 14px',
              background: 'var(--bg-subtle)',
              borderTop: '1px solid var(--border-strong)',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.88rem',
              fontWeight: 700,
            }}
          >
            <span>{t('closingBalance')}</span>
            <span
              className="tabular-nums"
              style={{ color: closingMeta.isFlipped ? 'var(--expense)' : 'var(--income)' }}
            >
              {closingMeta.formatted}
            </span>
          </div>

          {filteredRows.length > visibleLimit && (
            <div style={{ padding: 14, display: 'flex', justifyContent: 'center' }}>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setVisibleLimit((l) => l + 120)}
              >
                {t('loadMore')} ({filteredRows.length - visibleLimit})
              </Button>
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}

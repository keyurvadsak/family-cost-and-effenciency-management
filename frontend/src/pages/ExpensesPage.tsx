import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Trash2,
  Search,
  Printer,
  LayoutGrid,
  Table as TableIcon,
  User as UserIcon,
  ChevronRight,
  RefreshCw,
  BookOpen,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { useIsMobile } from '../hooks/useMediaQuery';
import {
  useFamilyMembersQuery,
  useFamilyExpenseFeedQuery,
  useBhegaExpenseFeedQuery,
  useNotificationsQuery,
  useCreateExpenseMutation,
  useDeleteExpenseMutation,
  prefetchMemberExpenses,
  prefetchBhegaExpenses,
  useFinancialYearsQuery,
} from '../hooks/useLedgerQueries';
import { getDefaultCurrentFinancialYear, isDateWithinBounds, type PeriodSelection } from '../lib/dateFilters';
import { PeriodFilterControl, usePeriodFilterState } from '../components/ui/PeriodFilterControl';
import {
  exportToCSV,
  formatCompactINR,
  formatDisplayDate,
  formatFyLabel,
  formatPaiseINR,
  fromPaise,
  formatRelativeTime,
  toPaise,
} from '../lib/format';
import { isSnapshotDirty } from '../lib/dirtyState';
import { getIstTodayIso } from '../lib/dateInput';
import { useNowTick } from '../hooks/useNowTick';
import { Button, IconButton } from '../components/ui/Button';
import {
  AmountInput,
  DatePickerWithPresets,
  DateRange,
  Input,
  Select,
} from '../components/ui/FormControls';
import {
  ExpenseRow,
  FilterSheet,
  MobileFab,
  MobileFilterChipRow,
  MobileSearchFilterRow,
  useMobileHeader,
} from '../components/mobile';
import { Badge } from '../components/ui/Badge';
import { Avatar } from '../components/ui/Avatar';
import { KpiTile } from '../components/ui/KpiTile';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import { Drawer } from '../components/ui/Drawer';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DropdownMenu } from '../components/ui/DropdownMenu';
import { InlineBanner } from '../components/ui/Banner';
import { PageSkeleton } from '../components/ui/Skeleton';
import { BrandLogo } from '../components/ui/BrandLogo';
import EmptyState from '../components/ui/EmptyState';
import { formatApiError, notificationApi } from '../api';
import { queryClient, queryKeys } from '../lib/queryClient';

export interface UnifiedExpenseRow {
  rowKey: string;
  source: 'manual' | 'cashbook';
  id: number;
  date: string;
  description: string;
  amount: number;
  addedBy?: number | null;
  // Cashbook match provenance
  matchedKeyword?: string;
  accountName?: string;
  accountGujaratiName?: string;
  contraAccount?: string;
}

function HighlightKeyword({ text, keyword }: { text: string; keyword?: string }) {
  if (!keyword || !text) return <>{text}</>;
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return (
    <>
      {parts.map((p, idx) =>
        p.toLowerCase() === keyword.toLowerCase() ? (
          <mark
            key={idx}
            style={{
              background: 'var(--gold-tint)',
              color: 'var(--text-primary)',
              borderRadius: 4,
              padding: '0 3px',
              fontWeight: 700,
            }}
          >
            {p}
          </mark>
        ) : (
          <React.Fragment key={idx}>{p}</React.Fragment>
        )
      )}
    </>
  );
}

export default function ExpensesPage() {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const { t, language } = useLanguage();
  const isMobile = useIsMobile();
  const nowMs = useNowTick();
  const { setSubHeader } = useMobileHeader();
  const [searchParams, setSearchParams] = useSearchParams();
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [draftPeriod, setDraftPeriod] = useState<PeriodSelection>('all');
  const [draftStart, setDraftStart] = useState('');
  const [draftEnd, setDraftEnd] = useState('');
  const [draftSource, setDraftSource] = useState<'all' | 'cashbook' | 'manual'>('all');
  const [draftAccount, setDraftAccount] = useState('all');
  const [draftView, setDraftView] = useState<'cards' | 'table'>('cards');

  const membersQ = useFamilyMembersQuery();
  const members = membersQ.data || [];

  const memberParam = searchParams.get('member');
  const addParam = searchParams.get('add');
  const isBhegaMode = memberParam === 'bhega';
  const selectedMember =
    !isBhegaMode && memberParam
      ? members.find((m) => m.id === parseInt(memberParam, 10)) || null
      : null;

  const feedQ = useFamilyExpenseFeedQuery(selectedMember?.id ?? null);
  const bhegaFeedQ = useBhegaExpenseFeedQuery(isBhegaMode);
  const activeFeedQ = isBhegaMode ? bhegaFeedQ : feedQ;
  const notificationsQ = useNotificationsQuery(Boolean(user));
  const fyQ = useFinancialYearsQuery();
  const feed = activeFeedQ.data;
  const manualExpenses = feed?.manual_expenses || [];
  const cashbookExpenses = feed?.cashbook_expenses || [];
  const activeKeywords = isBhegaMode ? [] : feed?.mention_keywords || selectedMember?.mention_keywords || [];
  const ledgerName = isBhegaMode ? t('bhegaKharchName') : selectedMember?.name || '';

  const createMut = useCreateExpenseMutation(selectedMember?.id || 0);
  const deleteMut = useDeleteExpenseMutation(selectedMember?.id || 0);

  // Filters & view state
  const [searchQuery, setSearchQuery] = useState('');
  const {
    selection: periodFilter,
    setSelection: setPeriodFilter,
    customStart: filterStartDate,
    setCustomStart: setFilterStartDate,
    customEnd: filterEndDate,
    setCustomEnd: setFilterEndDate,
    latestFourFys,
    bounds: activeBounds,
  } = usePeriodFilterState(fyQ.data);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'cashbook' | 'manual'>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'table'
  );

  useEffect(() => {
    setViewMode(isMobile ? 'cards' : 'table');
  }, [isMobile]);

  // Add Expense Drawer & Delete Confirm
  const [showExpenseDrawer, setShowExpenseDrawer] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [expenseDate, setExpenseDate] = useState(() => getIstTodayIso());
  const [initialExpenseSnap, setInitialExpenseSnap] = useState<{
    date: string;
    amount: string;
    description: string;
  } | null>(null);
  const [expenseError, setExpenseError] = useState<string | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const isExpenseDirty = useMemo(
    () =>
      isSnapshotDirty(
        initialExpenseSnap,
        { date: expenseDate, amount, description },
        { numericKeys: ['amount'] }
      ),
    [initialExpenseSnap, expenseDate, amount, description]
  );

  const selectMember = (id: number) => {
    setAccountFilter('all');
    setSearchParams({ member: id.toString() });
  };
  const selectBhega = () => {
    setAccountFilter('all');
    setSearchParams({ member: 'bhega' });
  };

  const canAddExpense =
    !isBhegaMode && (isAdmin || (selectedMember?.allowed_user_ids || []).includes(user?.id as number));

  // Unread reminder banner if admin mentioned this user for this member
  const memberReminder = useMemo(() => {
    if (!selectedMember) return null;
    return (notificationsQ.data || []).find(
      (n) => !n.is_read && n.kind === 'add_expense_reminder' && n.family_member_id === selectedMember.id
    ) || null;
  }, [notificationsQ.data, selectedMember]);

  const openNewExpenseDrawer = () => {
    const today = getIstTodayIso();
    setAmount('');
    setDescription('');
    setExpenseDate(today);
    setInitialExpenseSnap({
      date: today,
      amount: '',
      description: '',
    });
    setExpenseError(null);
    setShowExpenseDrawer(true);
  };

  // Auto-open Add drawer if user navigated via reminder notification (?add=1)
  useEffect(() => {
    if (addParam === '1' && selectedMember && canAddExpense) {
      openNewExpenseDrawer();
      setSearchParams({ member: selectedMember.id.toString() }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addParam, selectedMember?.id, canAddExpense]);

  // Unified rows: Cashbook Auto-Matched + Manual Entries
  const unifiedRows = useMemo<UnifiedExpenseRow[]>(() => {
    const rows: UnifiedExpenseRow[] = [];
    manualExpenses.forEach((e) => {
      rows.push({
        rowKey: `m-${e.id}`,
        source: 'manual',
        id: e.id,
        date: e.date,
        description: e.description || e.category || '',
        amount: e.amount,
        addedBy: e.added_by,
      });
    });
    cashbookExpenses.forEach((c) => {
      rows.push({
        rowKey: `c-${c.tx_id}`,
        source: 'cashbook',
        id: c.tx_id,
        date: c.date,
        description: c.description,
        amount: c.amount,
        matchedKeyword: c.matched_keyword,
        accountName: c.account_name,
        accountGujaratiName: c.account_gujarati_name,
        contraAccount: c.contra_account,
      });
    });
    return rows.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  }, [manualExpenses, cashbookExpenses]);

  const filteredRows = useMemo(() => {
    let res = [...unifiedRows];
    if (activeBounds) {
      res = res.filter((e) => isDateWithinBounds(e.date, activeBounds));
    }

    if (!isBhegaMode && sourceFilter !== 'all') {
      res = res.filter((e) => e.source === sourceFilter);
    }

    if (accountFilter !== 'all') {
      res = res.filter((e) => e.source === 'cashbook' && e.accountName === accountFilter);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      res = res.filter(
        (e) =>
          e.description.toLowerCase().includes(q) ||
          (e.accountName || '').toLowerCase().includes(q) ||
          (e.accountGujaratiName || '').toLowerCase().includes(q) ||
          (e.matchedKeyword || '').toLowerCase().includes(q) ||
          e.amount.toString().includes(q) ||
          e.date.includes(q)
      );
    }

    return res;
  }, [unifiedRows, activeBounds, sourceFilter, isBhegaMode, accountFilter, searchQuery]);

  const availableCashbookAccounts = useMemo(() => {
    const map = new Map<string, string>();
    cashbookExpenses.forEach((c) => {
      if (c.account_name && !map.has(c.account_name)) {
        map.set(c.account_name, c.account_gujarati_name || c.account_name);
      }
    });
    return Array.from(map.entries())
      .map(([fullName, label]) => ({ fullName, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [cashbookExpenses]);

  const totalSpentPaise = useMemo(
    () => filteredRows.reduce((s, e) => s + toPaise(e.amount), 0),
    [filteredRows]
  );
  const avgExpensePaise =
    filteredRows.length > 0 ? Math.round(totalSpentPaise / filteredRows.length) : 0;
  const maxExpensePaise =
    filteredRows.length > 0 ? Math.max(...filteredRows.map((e) => toPaise(e.amount))) : 0;
  const totalSpent = fromPaise(totalSpentPaise);
  const avgExpense = fromPaise(avgExpensePaise);
  const maxExpense = fromPaise(maxExpensePaise);

  const cashbookMatchCount = filteredRows.filter((r) => r.source === 'cashbook').length;
  const manualMatchCount = filteredRows.length - cashbookMatchCount;

  const activePeriodChipLabel = useMemo(() => {
    if (periodFilter === 'all') return t('periodAll');
    if (periodFilter === 'by_date') {
      if (filterStartDate && filterEndDate) {
        return `${formatDisplayDate(filterStartDate, language)} - ${formatDisplayDate(filterEndDate, language)}`;
      }
      return t('periodByDate');
    }
    if (periodFilter.startsWith('fy:')) {
      const fyId = Number(periodFilter.slice(3));
      const fy = latestFourFys.find((x) => x.id === fyId);
      if (fy) return formatFyLabel(fy.label);
    }
    return t('periodFilterTitle');
  }, [periodFilter, filterStartDate, filterEndDate, latestFourFys, language, t]);

  useEffect(() => {
    if (isMobile && (selectedMember || isBhegaMode)) {
      setSubHeader({
        title: ledgerName,
        subtitle: isBhegaMode ? t('bhegaKharchBadge') : t('navFamilyShort'),
        onBack: () => setSearchParams({}),
        overflowActions: [
          {
            label: t('refresh'),
            icon: <RefreshCw size={17} />,
            onClick: () => void activeFeedQ.refetch(),
          },
          {
            label: t('print'),
            icon: <Printer size={17} />,
            onClick: () => window.print(),
          },
          {
            label: t('exportCsv'),
            icon: <BookOpen size={17} />,
            onClick: () =>
              exportToCSV(
                `${ledgerName}-expenses.csv`,
                [t('colDate'), t('mentionedIn'), t('particulars'), t('balance')],
                filteredRows.map((e) => [
                  e.date,
                  e.source === 'cashbook' ? `${e.accountGujaratiName} (${e.accountName})` : t('manualEntryBadge'),
                  e.description || '',
                  e.amount,
                ])
              ),
          },
        ],
      });
      return () => setSubHeader(null);
    }
    setSubHeader(null);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile, selectedMember?.id, isBhegaMode, ledgerName, language]);

  const requestCloseExpenseDrawer = () => {
    if (isExpenseDirty && !createMut.isPending) {
      setShowDiscardConfirm(true);
      return;
    }
    setShowExpenseDrawer(false);
  };

  const submitExpense = async () => {
    if (!selectedMember) return;
    const amtPaise = toPaise(amount);
    if (!expenseDate) {
      setExpenseError(t('requiredField'));
      return;
    }
    if (amtPaise <= 0) {
      setExpenseError(t('amountInvalid'));
      return;
    }
    setExpenseError(null);

    try {
      await createMut.mutateAsync({
        family_member_id: selectedMember.id,
        amount: fromPaise(amtPaise),
        category: 'ઘરખર્ચ',
        description: description.trim() || undefined,
        date: expenseDate,
      });
      const savedAmt = formatPaiseINR(amtPaise);
      if (memberReminder) {
        void notificationApi.markRead(memberReminder.id).catch(() => {});
        queryClient.setQueryData(queryKeys.notifications, (old: any) =>
          (old || []).map((n: any) => (n.id === memberReminder.id ? { ...n, is_read: true } : n))
        );
      }
      setAmount('');
      setDescription('');
      setExpenseDate(getIstTodayIso());
      setInitialExpenseSnap(null);
      setShowExpenseDrawer(false);
      showToast(`${selectedMember.name} · ${savedAmt} ${t('savedLabel')}`);
    } catch (err: any) {
      const msg = formatApiError(err, t);
      setExpenseError(msg);
      showToast(msg, 'error', { retryLabel: t('retry'), onRetry: () => void submitExpense() });
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitExpense();
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteId || !selectedMember) return;
    const backup = manualExpenses.find((x) => x.id === confirmDeleteId);
    try {
      await deleteMut.mutateAsync(confirmDeleteId);
      setConfirmDeleteId(null);
      showToast(
        `${backup?.description || selectedMember.name} (${formatPaiseINR(toPaise(backup?.amount || 0))}) — ${t('delete')}`,
        'success',
        backup
          ? {
              actionLabel: t('undo'),
              onAction: async () => {
                await createMut.mutateAsync({
                  family_member_id: selectedMember.id,
                  amount: backup.amount,
                  category: backup.category || 'ઘરખર્ચ',
                  description: backup.description || undefined,
                  date: backup.date,
                });
              },
            }
          : undefined
      );
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const columns = useMemo<ColumnDef<UnifiedExpenseRow>[]>(() => [
    {
      key: 'date',
      header: t('colDate'),
      sortValue: (e) => e.date,
      render: (e) => (
        <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
          {formatDisplayDate(e.date, language)}
        </span>
      ),
      footerRender: () => <span>{t('totalsRow')}</span>,
    },
    {
      key: 'source',
      header: t('mentionedIn'),
      sortValue: (e) => (e.source === 'cashbook' ? e.accountGujaratiName || e.accountName || '' : 'manual'),
      render: (e) =>
        e.source === 'cashbook' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Badge tone="asset">
                <BookOpen size={11} /> {t('cashbookAutoBadge')}
              </Badge>
              {e.matchedKeyword && <Badge tone="gold">{e.matchedKeyword}</Badge>}
            </div>
            <span className="type-caption" style={{ fontSize: '0.74rem' }}>
              {e.accountGujaratiName} ({e.accountName})
            </span>
          </div>
        ) : (
          <Badge tone="neutral">{t('manualEntryBadge')}</Badge>
        ),
    },
    {
      key: 'description',
      header: t('particulars'),
      render: (e) => (
        <span className="clamp-2" title={e.description || ''} style={{ color: 'var(--text-primary)' }}>
          {e.description ? (
            <HighlightKeyword text={e.description} keyword={e.matchedKeyword} />
          ) : (
            '–'
          )}
        </span>
      ),
    },
    {
      key: 'amount',
      header: t('balance'),
      align: 'right',
      sortValue: (e) => e.amount,
      render: (e) => (
        <span className="amt-cell text-debit" style={{ fontWeight: 700 }}>
          {formatPaiseINR(toPaise(e.amount))}
        </span>
      ),
      footerRender: (rows) => (
        <span className="amt-cell text-debit">
          {formatPaiseINR(rows.reduce((s, r) => s + toPaise(r.amount), 0))}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('actions'),
      render: (e) => {
        if (e.source === 'cashbook') {
          return (
            <span className="type-caption" style={{ fontSize: '0.74rem' }}>
              {e.contraAccount || '—'}
            </span>
          );
        }
        const canDel = isAdmin || e.addedBy === user?.id;
        return canDel ? (
          <DropdownMenu
            items={[
              {
                label: t('delete'),
                icon: <Trash2 size={14} />,
                danger: true,
                onClick: () => setConfirmDeleteId(e.id),
              },
            ]}
          />
        ) : (
          <span className="type-caption">—</span>
        );
      },
    },
  ], [t, language, isAdmin, user?.id]);

  if (membersQ.isLoading) {
    return <PageSkeleton cards={3} rows={5} />;
  }

  // Member Selection Grid if none picked
  if (!selectedMember && !isBhegaMode) {
    if (isMobile) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 'var(--mobile-font-title)', fontWeight: 700, lineHeight: 1.3 }}>
              {t('familyPortalTitle')}
            </h1>
            <p className="type-caption" style={{ fontSize: '0.8125rem' }}>{t('syncedAndManualSubtitle')}</p>
          </div>
          <div className="mobile-list-surface">
            {members.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => selectMember(m.id)}
                className="mobile-entry-row"
                style={{
                  width: '100%',
                  textAlign: 'left',
                  borderTop: 'none',
                  borderLeft: 'none',
                  borderRight: 'none',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  minHeight: 62,
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                  <Avatar name={m.name} size={36} tone="gold" />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--text-primary)' }}>{m.name}</div>
                    <div className="type-caption" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {(m.mention_keywords || []).length > 0
                        ? `${t('autoMatchShort')}: ${(m.mention_keywords || []).join(', ')}`
                        : t('navFamilyShort')}
                    </div>
                  </div>
                </div>
                <ChevronRight size={18} color="var(--text-muted)" />
              </button>
            ))}
            <button
              type="button"
              onClick={selectBhega}
              className="mobile-entry-row"
              style={{
                width: '100%',
                textAlign: 'left',
                borderTop: 'none',
                borderLeft: 'none',
                borderRight: 'none',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                minHeight: 62,
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                <Avatar name={t('bhegaKharchName')} size={36} tone="ink" />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--text-primary)' }}>{t('bhegaKharchName')}</div>
                  <div className="type-caption" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {t('bhegaKharchSubtitle')}
                  </div>
                </div>
              </div>
              <ChevronRight size={18} color="var(--text-muted)" />
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="page-stack animate-fade-in">
        <div>
          <h1 className="type-h1">{t('familyPortalTitle')}</h1>
          <p className="type-caption">{t('syncedAndManualSubtitle')}</p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
            gap: 16,
          }}
        >
          {members.map((m) => (
            <div
              key={m.id}
              className="mh-card mh-card-interactive"
              onClick={() => selectMember(m.id)}
              onMouseEnter={() => prefetchMemberExpenses(m.id)}
              onFocus={() => prefetchMemberExpenses(m.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && selectMember(m.id)}
              style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <Avatar name={m.name} size={46} tone="gold" />
                <div style={{ minWidth: 0 }}>
                  <h2 className="type-h2">{m.name}</h2>
                  <span className="type-caption">
                    {(m.mention_keywords || []).length > 0
                      ? `${(m.mention_keywords || []).join(', ')}`
                      : t('navFamily')}
                  </span>
                </div>
              </div>
              <div
                style={{
                  paddingTop: 12,
                  borderTop: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  color: 'var(--primary)',
                  fontWeight: 600,
                  fontSize: '0.86rem',
                }}
              >
                <span>{t('openLedger')}</span>
                <ChevronRight size={16} />
              </div>
            </div>
          ))}

          {/* Built-in Bhega Kharch Card (Unmatched Cashbook Expenses) */}
          <div
            className="mh-card mh-card-interactive"
            onClick={selectBhega}
            onMouseEnter={prefetchBhegaExpenses}
            onFocus={prefetchBhegaExpenses}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && selectBhega()}
            style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <Avatar name={t('bhegaKharchName')} size={46} tone="ink" />
              <div style={{ minWidth: 0 }}>
                <h2 className="type-h2">{t('bhegaKharchName')}</h2>
                <span className="type-caption">{t('bhegaKharchSubtitle')}</span>
              </div>
            </div>
            <div
              style={{
                paddingTop: 12,
                borderTop: '1px solid var(--border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                color: 'var(--primary)',
                fontWeight: 600,
                fontSize: '0.86rem',
              }}
            >
              <span>{t('openLedger')}</span>
              <ChevronRight size={16} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-stack animate-fade-in">
      {/* Print Letterhead */}
      <div className="print-only print-letterhead">
        <div className="print-letterhead-brand">
          <BrandLogo size={36} />
          <div>
            <h1>{ledgerName} · {t('familyPortalTitle')}</h1>
            <p>{t('brandFull')}</p>
          </div>
        </div>
        <div style={{ fontSize: '8.5pt', color: '#4B5A63' }}>
          {formatDisplayDate(getIstTodayIso(), language)}
        </div>
      </div>

      {/* Header + Member Switcher Chips (Desktop / Tablet only; Mobile uses MobileAppBar + compact strip) */}
      {!isMobile && (
      <div className="toolbar-row no-print">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Avatar name={ledgerName} size={40} tone="ink" />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1 className="type-h1">{ledgerName}</h1>
              {isBhegaMode && <Badge tone="asset">{t('bhegaKharchBadge')}</Badge>}
              {activeKeywords.map((kw) => (
                <Badge key={kw} tone="gold">{kw}</Badge>
              ))}
            </div>
            <p className="type-caption">{isBhegaMode ? t('bhegaKharchSubtitle') : t('syncedAndManualSubtitle')}</p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {activeFeedQ.dataUpdatedAt > 0 && (
            <span className="type-caption hide-on-mobile">
              {formatRelativeTime(activeFeedQ.dataUpdatedAt, language, { mode: 'updated', nowMs })}
            </span>
          )}
          <IconButton label={t('refresh')} onClick={() => void activeFeedQ.refetch()}>
            <RefreshCw size={16} className={activeFeedQ.isFetching ? 'animate-spin' : ''} />
          </IconButton>
          <Button variant="secondary" size="sm" leftIcon={<Printer size={15} />} onClick={() => window.print()}>
            {t('print')}
          </Button>
          {canAddExpense && (
            <Button variant="primary" size="sm" leftIcon={<Plus size={15} />} onClick={openNewExpenseDrawer}>
              {t('newExpense')}
            </Button>
          )}
        </div>
      </div>
      )}

      {isMobile ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {/* Compact 1-line Auto-Match caption + Hidden-scrollbar Member Switcher */}
          {activeKeywords.length > 0 && (
            <div
              className="type-caption"
              style={{
                fontSize: '0.75rem',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {t('autoMatchShort')}: <strong>{activeKeywords.join(', ')}</strong>
            </div>
          )}

          <div
            className="mobile-tabs-scroller no-print"
            style={{ gap: 6, padding: 0 }}
          >
            {members.map((m) => {
              const active = !isBhegaMode && m.id === selectedMember?.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => selectMember(m.id)}
                  className={`mobile-filter-chip ${active ? 'active' : ''}`}
                  style={{ minHeight: 32, padding: '0 10px 0 5px', gap: 5 }}
                >
                  <Avatar name={m.name} size={20} tone={active ? 'gold' : 'ink'} />
                  <span>{m.name}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={selectBhega}
              className={`mobile-filter-chip ${isBhegaMode ? 'active' : ''}`}
              style={{ minHeight: 32, padding: '0 10px 0 5px', gap: 5 }}
            >
              <Avatar name={t('bhegaKharchName')} size={20} tone={isBhegaMode ? 'gold' : 'ink'} />
              <span>{t('bhegaKharchName')}</span>
            </button>
          </div>

          {memberReminder && (
            <InlineBanner
              tone="info"
              title={memberReminder.title}
              message={memberReminder.message}
              actionLabel={canAddExpense ? t('newExpense') : undefined}
              onAction={canAddExpense ? openNewExpenseDrawer : undefined}
              onDismiss={() => {
                void notificationApi.markRead(memberReminder.id).catch(() => {});
                queryClient.setQueryData(queryKeys.notifications, (old: any) =>
                  (old || []).map((n: any) => (n.id === memberReminder.id ? { ...n, is_read: true } : n))
                );
              }}
            />
          )}

          {activeFeedQ.isLoading ? (
            <PageSkeleton cards={1} rows={5} />
          ) : (
            <>
              {/* ONE Compact Summary Card */}
              <div className="mh-card" style={{ padding: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="type-caption" style={{ fontSize: '0.75rem' }}>{t('totalSpent')}</div>
                    <div
                      className="tabular-nums text-debit"
                      style={{ fontSize: '1.45rem', fontWeight: 800, lineHeight: 1.2 }}
                    >
                      {formatPaiseINR(totalSpentPaise)}
                    </div>
                  </div>
                  <div className="type-caption tabular-nums" style={{ fontSize: '0.75rem', textAlign: 'right' }}>
                    <span>{cashbookMatchCount} {t('autoWord')}</span>
                    <span style={{ margin: '0 4px' }}>·</span>
                    <span>{manualMatchCount} {t('manualWord')}</span>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: 8,
                    marginTop: 8,
                    paddingTop: 8,
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  <div>
                    <div className="type-caption" style={{ fontSize: '0.75rem' }}>{t('entriesWord')}</div>
                    <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                      {filteredRows.length}
                    </div>
                  </div>
                  <div>
                    <div className="type-caption" style={{ fontSize: '0.75rem' }}>{t('avgPerVoucher')}</div>
                    <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                      {formatCompactINR(avgExpense).compact}
                    </div>
                  </div>
                  <div>
                    <div className="type-caption" style={{ fontSize: '0.75rem' }}>{t('biggestExpense')}</div>
                    <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                      {formatCompactINR(maxExpense).compact}
                    </div>
                  </div>
                </div>
              </div>

              {/* 1-Row Search + Filter Button */}
              <MobileSearchFilterRow
                search={searchQuery}
                onSearchChange={setSearchQuery}
                searchPlaceholder={t('searchExpenses')}
                activeFilterCount={
                  (sourceFilter !== 'all' ? 1 : 0) +
                  (accountFilter !== 'all' ? 1 : 0) +
                  (viewMode === 'table' ? 1 : 0)
                }
                onOpenFilters={() => {
                  setDraftPeriod(periodFilter);
                  setDraftStart(filterStartDate);
                  setDraftEnd(filterEndDate);
                  setDraftSource(sourceFilter);
                  setDraftAccount(accountFilter);
                  setDraftView(viewMode);
                  setMobileFilterOpen(true);
                }}
              />

              <MobileFilterChipRow
                chips={[
                  {
                    id: 'period',
                    label: activePeriodChipLabel,
                    active: true,
                    hasDropdown: true,
                    onClick: () => {
                      setDraftPeriod(periodFilter);
                      setDraftStart(filterStartDate);
                      setDraftEnd(filterEndDate);
                      setDraftSource(sourceFilter);
                      setDraftAccount(accountFilter);
                      setDraftView(viewMode);
                      setMobileFilterOpen(true);
                    },
                  },
                  ...(sourceFilter !== 'all'
                    ? [
                        {
                          id: 'src',
                          label: sourceFilter === 'cashbook' ? t('autoWord') : t('manualWord'),
                          active: true,
                          onClick: () => setSourceFilter('all'),
                          onRemove: () => setSourceFilter('all'),
                        },
                      ]
                    : []),
                  ...(accountFilter !== 'all'
                    ? [
                        {
                          id: 'acc',
                          label:
                            availableCashbookAccounts.find((a) => a.fullName === accountFilter)?.label ||
                            accountFilter,
                          active: true,
                          onClick: () => setAccountFilter('all'),
                          onRemove: () => setAccountFilter('all'),
                        },
                      ]
                    : []),
                ]}
                rightSlot={
                  <div className="mh-segmented-pill" style={{ padding: 2, flexShrink: 0 }}>
                    <button
                      type="button"
                      aria-label={t('viewCards')}
                      className={`mh-segmented-pill-btn ${viewMode === 'cards' ? 'active' : ''}`}
                      style={{ minHeight: 28, padding: '0 8px' }}
                      onClick={() => setViewMode('cards')}
                    >
                      <LayoutGrid size={14} />
                    </button>
                    <button
                      type="button"
                      aria-label={t('viewTable')}
                      className={`mh-segmented-pill-btn ${viewMode === 'table' ? 'active' : ''}`}
                      style={{ minHeight: 28, padding: '0 8px' }}
                      onClick={() => setViewMode('table')}
                    >
                      <TableIcon size={14} />
                    </button>
                  </div>
                }
              />

              {/* Dense Mobile Expense List or Horizontal Table */}
              {filteredRows.length === 0 ? (
                <div className="mh-card">
                  <EmptyState icon={UserIcon} message={t('noResults')} />
                </div>
              ) : viewMode === 'cards' ? (
                <div className="mobile-list-surface">
                  {filteredRows.map((e) => {
                    const canDel = e.source === 'manual' && (isAdmin || e.addedBy === user?.id);
                    return (
                      <ExpenseRow
                        key={e.rowKey}
                        row={{
                          rowKey: e.rowKey,
                          id: e.id,
                          date: e.date,
                          amount: e.amount,
                          description: e.description,
                          source: e.source,
                          accountGujaratiName: e.accountGujaratiName,
                          matchedKeyword: e.matchedKeyword,
                          addedBy: e.addedBy ?? undefined,
                        }}
                        canDelete={canDel}
                        onDelete={() => setConfirmDeleteId(e.id)}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="mobile-h-table-wrap">
                  <table className="mobile-h-table">
                    <thead>
                      <tr>
                        <th>{t('colDate')}</th>
                        <th>{t('particulars')}</th>
                        <th>{t('mentionedIn')}</th>
                        <th style={{ textAlign: 'right' }}>{t('balance')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map((e) => (
                        <tr key={e.rowKey}>
                          <td style={{ fontWeight: 600 }}>{formatDisplayDate(e.date, language)}</td>
                          <td style={{ maxWidth: 220, whiteSpace: 'normal' }}>{e.description || '–'}</td>
                          <td>
                            {e.source === 'cashbook'
                              ? e.accountGujaratiName || t('autoWord')
                              : t('manualWord')}
                          </td>
                          <td className="tabular-nums text-debit" style={{ textAlign: 'right', fontWeight: 700 }}>
                            {formatPaiseINR(toPaise(e.amount))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {canAddExpense && (
            <MobileFab label={t('newExpense')} onClick={openNewExpenseDrawer} />
          )}

          <FilterSheet
            open={mobileFilterOpen}
            onClose={() => setMobileFilterOpen(false)}
            onReset={() => {
              const defFy = getDefaultCurrentFinancialYear(latestFourFys) || latestFourFys[0];
              setPeriodFilter(defFy ? (`fy:${defFy.id}` as PeriodSelection) : 'all');
              setFilterStartDate('');
              setFilterEndDate('');
              setSourceFilter('all');
              setAccountFilter('all');
              setViewMode('cards');
              setMobileFilterOpen(false);
            }}
            onApply={() => {
              setPeriodFilter(draftPeriod);
              setFilterStartDate(draftStart);
              setFilterEndDate(draftEnd);
              setSourceFilter(draftSource);
              setAccountFilter(draftAccount);
              setViewMode(draftView);
              setMobileFilterOpen(false);
            }}
          >
            <div>
              <div className="mh-label" style={{ marginBottom: 8 }}>{t('periodFilterTitle')}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {latestFourFys.map((fy) => {
                  const key = `fy:${fy.id}` as PeriodSelection;
                  return (
                    <button
                      key={fy.id}
                      type="button"
                      className={`mh-menu-item mh-option-row ${draftPeriod === key ? 'active' : ''}`}
                      onClick={() => setDraftPeriod(key)}
                    >
                      <span>{formatFyLabel(fy.label)}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={`mh-menu-item mh-option-row ${draftPeriod === 'all' ? 'active' : ''}`}
                  onClick={() => setDraftPeriod('all')}
                >
                  <span>{t('periodAll')}</span>
                </button>
                <button
                  type="button"
                  className={`mh-menu-item mh-option-row ${draftPeriod === 'by_date' ? 'active' : ''}`}
                  onClick={() => {
                    if (!draftStart && !draftEnd) {
                      const today = getIstTodayIso();
                      setDraftStart(`${today.slice(0, 8)}01`);
                      setDraftEnd(today);
                    }
                    setDraftPeriod('by_date');
                  }}
                >
                  <span>{t('periodByDate')}</span>
                </button>
              </div>
              {draftPeriod === 'by_date' && (
                <div style={{ marginTop: 10 }}>
                  <DateRange
                    startDate={draftStart}
                    endDate={draftEnd}
                    onStartChange={setDraftStart}
                    onEndChange={setDraftEnd}
                    fromLabel={t('fyStartLabel')}
                    toLabel={t('fyEndLabel')}
                  />
                </div>
              )}
            </div>

            {!isBhegaMode && (
              <div>
                <div className="mh-label" style={{ marginBottom: 8 }}>{t('mentionedIn')}</div>
                <div className="mh-segmented-pill">
                  {(
                    [
                      { val: 'all', lbl: t('filterAllSources') },
                      { val: 'cashbook', lbl: t('autoWord') },
                      { val: 'manual', lbl: t('manualWord') },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      className={`mh-segmented-pill-btn ${draftSource === opt.val ? 'active' : ''}`}
                      onClick={() => setDraftSource(opt.val)}
                    >
                      {opt.lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {availableCashbookAccounts.length > 1 && (
              <div>
                <div className="mh-label" style={{ marginBottom: 8 }}>{t('allExpenseAccountsFilter')}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <button
                    type="button"
                    className={`mh-menu-item mh-option-row ${draftAccount === 'all' ? 'active' : ''}`}
                    onClick={() => setDraftAccount('all')}
                  >
                    <span>{t('allExpenseAccountsFilter')}</span>
                  </button>
                  {availableCashbookAccounts.map((acc) => (
                    <button
                      key={acc.fullName}
                      type="button"
                      className={`mh-menu-item mh-option-row ${draftAccount === acc.fullName ? 'active' : ''}`}
                      onClick={() => setDraftAccount(acc.fullName)}
                    >
                      <span>{acc.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </FilterSheet>
        </div>
      ) : (
        <>
      {/* Member Switcher Chips */}
      <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
        {members.map((m) => {
          const active = !isBhegaMode && m.id === selectedMember?.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => selectMember(m.id)}
              onMouseEnter={() => prefetchMemberExpenses(m.id)}
              onFocus={() => prefetchMemberExpenses(m.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '6px 12px 6px 7px',
                borderRadius: 'var(--radius-full)',
                border: `1px solid ${active ? 'var(--gold-border)' : 'var(--border)'}`,
                background: active ? 'var(--gold-tint)' : 'var(--bg-surface)',
                color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                fontWeight: active ? 700 : 500,
                fontSize: '0.84rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              <Avatar name={m.name} size={22} tone={active ? 'gold' : 'ink'} />
              <span>{m.name}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={selectBhega}
          onMouseEnter={prefetchBhegaExpenses}
          onFocus={prefetchBhegaExpenses}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            padding: '6px 12px 6px 7px',
            borderRadius: 'var(--radius-full)',
            border: `1px solid ${isBhegaMode ? 'var(--gold-border)' : 'var(--border)'}`,
            background: isBhegaMode ? 'var(--gold-tint)' : 'var(--bg-surface)',
            color: isBhegaMode ? 'var(--text-primary)' : 'var(--text-secondary)',
            fontWeight: isBhegaMode ? 700 : 500,
            fontSize: '0.84rem',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          <Avatar name={t('bhegaKharchName')} size={22} tone={isBhegaMode ? 'gold' : 'ink'} />
          <span>{t('bhegaKharchName')}</span>
        </button>
      </div>

      {/* Unread Admin Add-Expense Reminder Banner */}
      {memberReminder && (
        <div className="no-print">
          <InlineBanner
            tone="info"
            title={memberReminder.title}
            message={memberReminder.message}
            actionLabel={canAddExpense ? t('newExpense') : undefined}
            onAction={canAddExpense ? openNewExpenseDrawer : undefined}
            onDismiss={() => {
              void notificationApi.markRead(memberReminder.id).catch(() => {});
              queryClient.setQueryData(queryKeys.notifications, (old: any) =>
                (old || []).map((n: any) => (n.id === memberReminder.id ? { ...n, is_read: true } : n))
              );
            }}
          />
        </div>
      )}

      {activeFeedQ.isLoading ? (
        <PageSkeleton cards={3} rows={5} />
      ) : (
        <>
          {/* 3 Clean KPI Tiles (No Chart / No Hardcoded Categories) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 14 }}>
            <KpiTile
              label={t('totalSpent')}
              value={totalSpent}
              deltaLabel={`${filteredRows.length} (${cashbookMatchCount} ${t('cashbookAutoBadge')})`}
              deltaTone="expense"
              valueColor="var(--expense)"
            />
            <KpiTile label={t('avgPerVoucher')} value={avgExpense} />
            <KpiTile label={t('biggestExpense')} value={maxExpense} />
          </div>

          {/* Filter Toolbar */}
          <div className="mh-card no-print" style={{ padding: 12, display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, flex: 1 }}>
              <div style={{ flex: '1 1 200px', maxWidth: 280 }}>
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('searchExpenses')}
                  leftIcon={<Search size={15} />}
                />
              </div>
              {!isBhegaMode && (
                <div style={{ minWidth: 165 }}>
                  <Select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value as any)}>
                    <option value="all">{t('filterAllSources')}</option>
                    <option value="cashbook">{t('filterCashbookOnly')}</option>
                    <option value="manual">{t('filterManualOnly')}</option>
                  </Select>
                </div>
              )}
              {availableCashbookAccounts.length > 1 && (
                <div style={{ minWidth: 185 }}>
                  <Select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)}>
                    <option value="all">{t('allExpenseAccountsFilter')}</option>
                    {availableCashbookAccounts.map((acc) => (
                      <option key={acc.fullName} value={acc.fullName}>
                        {acc.label}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              <PeriodFilterControl
                selection={periodFilter}
                customStart={filterStartDate}
                customEnd={filterEndDate}
                onSelectionChange={setPeriodFilter}
                onCustomStartChange={setFilterStartDate}
                onCustomEndChange={setFilterEndDate}
                financialYears={latestFourFys}
                allLabel={t('periodAll')}
                byDateLabel={t('periodByDate')}
                fromLabel={t('fyStartLabel')}
                toLabel={t('fyEndLabel')}
              />
            </div>

            <SegmentedTabs
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: 'table', label: t('viewTable'), icon: <TableIcon size={14} /> },
                { value: 'cards', label: t('viewCards'), icon: <LayoutGrid size={14} /> },
              ]}
            />
          </div>

          {viewMode === 'table' ? (
            <DataTable
              rows={filteredRows}
              columns={columns}
              getRowKey={(e) => e.rowKey}
              showToolbar
              columnsLabel={t('columns')}
              exportLabel={t('exportCsv')}
              onExport={() =>
                exportToCSV(
                  `${ledgerName}-expenses.csv`,
                  [t('colDate'), t('mentionedIn'), t('particulars'), t('balance')],
                  filteredRows.map((e) => [
                    e.date,
                    e.source === 'cashbook' ? `${e.accountGujaratiName} (${e.accountName})` : t('manualEntryBadge'),
                    e.description || '',
                    e.amount,
                  ])
                )
              }
              emptyState={<EmptyState icon={UserIcon} message={t('noResults')} />}
            />
          ) : filteredRows.length === 0 ? (
            <div className="mh-card">
              <EmptyState icon={UserIcon} message={t('noResults')} />
            </div>
          ) : isMobile ? (
            <div className="mh-card" style={{ overflow: 'hidden' }}>
              {filteredRows.map((e) => {
                const canDel = e.source === 'manual' && (isAdmin || e.addedBy === user?.id);
                return (
                  <div key={e.rowKey} className="ledger-mobile-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                        {formatDisplayDate(e.date, language)}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Badge tone="expense">Dr</Badge>
                        <span className="amt-cell text-debit" style={{ fontWeight: 800, fontSize: '0.96rem' }}>
                          {formatPaiseINR(toPaise(e.amount))}
                        </span>
                        {canDel && (
                          <DropdownMenu
                            items={[
                              {
                                label: t('delete'),
                                icon: <Trash2 size={14} />,
                                danger: true,
                                onClick: () => setConfirmDeleteId(e.id),
                              },
                            ]}
                          />
                        )}
                      </div>
                    </div>
                    <div className="clamp-2" style={{ color: 'var(--text-primary)', fontSize: '0.86rem' }}>
                      {e.description ? (
                        <HighlightKeyword text={e.description} keyword={e.matchedKeyword} />
                      ) : (
                        '–'
                      )}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {e.source === 'cashbook' ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <Badge tone="asset">
                            <BookOpen size={11} /> {e.accountGujaratiName}
                          </Badge>
                          {e.matchedKeyword && <Badge tone="gold">{e.matchedKeyword}</Badge>}
                        </div>
                      ) : (
                        <Badge tone="neutral">{t('manualEntryBadge')}</Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 12 }}>
              {filteredRows.map((e) => {
                const canDel = e.source === 'manual' && (isAdmin || e.addedBy === user?.id);
                return (
                  <div key={e.rowKey} className="mh-card" style={{ padding: 14, minHeight: 64, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontWeight: 700, fontSize: '0.86rem' }}>{formatDisplayDate(e.date, language)}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {e.source === 'cashbook' ? (
                          <Badge tone="asset">
                            <BookOpen size={11} /> {t('cashbookAutoBadge')}
                          </Badge>
                        ) : (
                          <Badge tone="neutral">{t('manualEntryBadge')}</Badge>
                        )}
                        {e.matchedKeyword && <Badge tone="gold">{e.matchedKeyword}</Badge>}
                        {canDel && (
                          <DropdownMenu
                            items={[
                              {
                                label: t('delete'),
                                icon: <Trash2 size={14} />,
                                danger: true,
                                onClick: () => setConfirmDeleteId(e.id),
                              },
                            ]}
                          />
                        )}
                      </div>
                    </div>
                    <div className="clamp-2" title={e.description || ''} style={{ color: 'var(--text-primary)', fontSize: '0.9rem' }}>
                      {e.description ? (
                        <HighlightKeyword text={e.description} keyword={e.matchedKeyword} />
                      ) : (
                        '–'
                      )}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTop: '1px solid var(--border)', gap: 8 }}>
                      <span className="type-caption" style={{ fontSize: '0.75rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {e.source === 'cashbook'
                          ? `${t('mentionedIn')}: ${e.accountGujaratiName} (${e.accountName})`
                          : ledgerName}
                      </span>
                      <span className="amt-cell text-debit" style={{ fontWeight: 800, fontSize: '1rem' }}>
                        {formatPaiseINR(toPaise(e.amount))}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
        </>
      )}

      {/* New Expense Drawer (Simplified, no Category chart clutter) */}
      <Drawer
        open={showExpenseDrawer}
        onClose={requestCloseExpenseDrawer}
        title={`${t('newExpense')} · ${ledgerName}`}
        maxWidth={500}
        footer={
          <>
            <Button variant="secondary" onClick={requestCloseExpenseDrawer}>
              {t('cancel')}
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={createMut.isPending}
              onClick={() => void submitExpense()}
            >
              {t('save')}
            </Button>
          </>
        }
      >
        <form
          onSubmit={handleAddExpense}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              void submitExpense();
            }
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
        >
          {expenseError && <InlineBanner tone="error" message={expenseError} />}

          <div className="form-section-title">{t('basicInfo')}</div>
          <DatePickerWithPresets
            label={t('colDate')}
            value={expenseDate}
            onChange={(v) => setExpenseDate(v)}
            todayLabel={t('today')}
            yesterdayLabel={t('yesterday')}
            required
          />

          <div className="form-section-title">{t('amountsAndPayment')}</div>
          <AmountInput
            label={t('balance')}
            value={amount}
            onChangeValue={(v) => setAmount(v)}
            required
          />
          <Input
            large
            label={t('particulars')}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={language === 'gu' ? 'ખર્ચની વિગત લખો...' : 'Describe the expense...'}
          />

          {/* Live impact preview strip */}
          <div
            className="mh-card"
            style={{
              padding: '12px 14px',
              background: 'var(--bg-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <span className="type-caption">{t('totalSpent')}</span>
            <span className="amt-cell text-debit" style={{ fontWeight: 700, fontSize: '0.96rem' }}>
              {formatPaiseINR(totalSpentPaise + toPaise(amount || '0'))}
            </span>
          </div>
        </form>
      </Drawer>

      <ConfirmDialog
        open={confirmDeleteId !== null}
        onClose={() => setConfirmDeleteId(null)}
        onConfirm={handleConfirmDelete}
        title={t('deleteEntryTitle')}
        description={(() => {
          const exp = manualExpenses.find((x) => x.id === confirmDeleteId);
          return exp
            ? `${t('deleteEntryDescPrefix')} "${exp.description || exp.category}" (${formatPaiseINR(toPaise(exp.amount))}, ${formatDisplayDate(exp.date, language)})? ${t('deleteIrreversibleNote')}`
            : t('deleteIrreversibleNote');
        })()}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        loading={deleteMut.isPending}
      />

      <ConfirmDialog
        open={showDiscardConfirm}
        onClose={() => setShowDiscardConfirm(false)}
        onConfirm={() => {
          setShowDiscardConfirm(false);
          setInitialExpenseSnap(null);
          setShowExpenseDrawer(false);
        }}
        title={t('discardTitle')}
        description={t('discardDesc')}
        confirmLabel={t('discardConfirm')}
        cancelLabel={t('keepEditing')}
      />
    </div>
  );
}

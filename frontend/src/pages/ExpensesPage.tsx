import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Trash2,
  Search,
  Printer,
  CheckCircle2,
  LayoutGrid,
  Table as TableIcon,
  User as UserIcon,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { useIsMobile } from '../hooks/useMediaQuery';
import {
  useFamilyMembersQuery,
  useFamilyExpensesQuery,
  useCreateExpenseMutation,
  useDeleteExpenseMutation,
  prefetchMemberExpenses,
} from '../hooks/useLedgerQueries';
import {
  exportToCSV,
  formatDisplayDate,
  formatPaiseINR,
  fromPaise,
  formatRelativeTime,
  toPaise,
} from '../lib/format';
import { Button, IconButton } from '../components/ui/Button';
import {
  AmountInput,
  DatePickerWithPresets,
  Input,
  SearchableCombobox,
  Select,
} from '../components/ui/FormControls';
import { Badge } from '../components/ui/Badge';
import { Avatar } from '../components/ui/Avatar';
import { KpiTile } from '../components/ui/KpiTile';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import { Drawer } from '../components/ui/Drawer';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DropdownMenu } from '../components/ui/DropdownMenu';
import { PageSkeleton } from '../components/ui/Skeleton';
import { DonutChart } from '../components/ui/Charts';
import { BrandLogo } from '../components/ui/BrandLogo';
import EmptyState from '../components/ui/EmptyState';
import { formatApiError } from '../api';
import type { FamilyExpense } from '../api';
import { isSnapshotDirty } from '../lib/dirtyState';
import { getIstTodayIso } from '../lib/dateInput';

const CATEGORIES = [
  'કરિયાણું',
  'બિલ (લાઈટ/ફોન)',
  'શિક્ષણ',
  'તબીબી / દવાઓ',
  'રોકાણ',
  'મનોરંજન / જમવું',
  'અન્ય ખર્ચ',
];

const CATEGORY_COLORS: Record<string, string> = {
  'કરિયાણું': '#B8893A',
  'બિલ (લાઈટ/ફોન)': '#2563EB',
  'શિક્ષણ': '#6D4BC4',
  'તબીબી / દવાઓ': '#0F8A5F',
  'રોકાણ': '#D97706',
  'મનોરંજન / જમવું': '#D1433F',
  'અન્ય ખર્ચ': '#64748B',
};

export default function ExpensesPage() {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const { t, language } = useLanguage();
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();

  const membersQ = useFamilyMembersQuery();
  const members = membersQ.data || [];

  const memberParam = searchParams.get('member');
  const selectedMember = memberParam
    ? members.find((m) => m.id === parseInt(memberParam, 10)) || null
    : null;

  const expensesQ = useFamilyExpensesQuery(selectedMember?.id ?? null);
  const expenses = expensesQ.data || [];

  const createMut = useCreateExpenseMutation(selectedMember?.id || 0);
  const deleteMut = useDeleteExpenseMutation(selectedMember?.id || 0);

  // Filters & view state
  const [searchQuery, setSearchQuery] = useState('');
  const [periodFilter, setPeriodFilter] = useState<'all' | 'this_month' | 'last_month' | 'this_year'>('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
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
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [expenseDate, setExpenseDate] = useState(() => getIstTodayIso());
  const [initialExpenseSnap, setInitialExpenseSnap] = useState<{
    date: string;
    category: string;
    amount: string;
    description: string;
  } | null>(null);
  const [expenseError, setExpenseError] = useState<string | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const isExpenseDirty = useMemo(
    () =>
      isSnapshotDirty(
        initialExpenseSnap,
        { date: expenseDate, category, amount, description },
        { numericKeys: ['amount'] }
      ),
    [initialExpenseSnap, expenseDate, category, amount, description]
  );

  const selectMember = (id: number) => setSearchParams({ member: id.toString() });

  const canAddExpense =
    isAdmin || (selectedMember?.allowed_user_ids || []).includes(user?.id as number);

  const availableCategories = useMemo(() => {
    const seen = new Set<string>(CATEGORIES);
    const list = [...CATEGORIES];
    expenses.forEach((e) => {
      if (e.category && !seen.has(e.category)) {
        seen.add(e.category);
        list.push(e.category);
      }
    });
    return list;
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;
    const prevMonth = curMonth === 1 ? 12 : curMonth - 1;
    const prevYear = curMonth === 1 ? curYear - 1 : curYear;
    let res = [...expenses];

    const parseYMD = (raw: string) => {
      const clean = (raw || '').split('T')[0];
      const parts = clean.split('-').map(Number);
      return { y: parts[0] || 0, m: parts[1] || 0 };
    };

    if (periodFilter === 'this_month') {
      res = res.filter((e) => {
        const { y, m } = parseYMD(e.date);
        return m === curMonth && y === curYear;
      });
    } else if (periodFilter === 'last_month') {
      res = res.filter((e) => {
        const { y, m } = parseYMD(e.date);
        return m === prevMonth && y === prevYear;
      });
    } else if (periodFilter === 'this_year') {
      res = res.filter((e) => parseYMD(e.date).y === curYear);
    }

    if (selectedCategoryFilter !== 'all') {
      res = res.filter((e) => e.category === selectedCategoryFilter);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      res = res.filter(
        (e) =>
          e.category.toLowerCase().includes(q) ||
          (e.description && e.description.toLowerCase().includes(q)) ||
          e.amount.toString().includes(q) ||
          e.date.includes(q)
      );
    }

    return res;
  }, [expenses, periodFilter, selectedCategoryFilter, searchQuery]);

  const totalSpentPaise = useMemo(
    () => filteredExpenses.reduce((s, e) => s + toPaise(e.amount), 0),
    [filteredExpenses]
  );
  const avgExpensePaise =
    filteredExpenses.length > 0 ? Math.round(totalSpentPaise / filteredExpenses.length) : 0;
  const maxExpensePaise =
    filteredExpenses.length > 0 ? Math.max(...filteredExpenses.map((e) => toPaise(e.amount))) : 0;
  const totalSpent = fromPaise(totalSpentPaise);
  const avgExpense = fromPaise(avgExpensePaise);
  const maxExpense = fromPaise(maxExpensePaise);

  const categoryBreakdown = useMemo(() => {
    const map: Record<string, { totalPaise: number; count: number }> = {};
    filteredExpenses.forEach((exp) => {
      if (!map[exp.category]) map[exp.category] = { totalPaise: 0, count: 0 };
      map[exp.category].totalPaise += toPaise(exp.amount);
      map[exp.category].count += 1;
    });
    return Object.entries(map)
      .map(([name, data]) => {
        const total = fromPaise(data.totalPaise);
        return {
          name,
          total,
          totalPaise: data.totalPaise,
          count: data.count,
          percent: totalSpentPaise > 0 ? (data.totalPaise / totalSpentPaise) * 100 : 0,
          avg: data.count > 0 ? fromPaise(Math.round(data.totalPaise / data.count)) : 0,
          color: CATEGORY_COLORS[name] || '#64748B',
        };
      })
      .sort((a, b) => b.totalPaise - a.totalPaise);
  }, [filteredExpenses, totalSpentPaise]);

  const openNewExpenseDrawer = () => {
    const today = getIstTodayIso();
    setAmount('');
    setCategory(CATEGORIES[0]);
    setDescription('');
    setExpenseDate(today);
    setInitialExpenseSnap({
      date: today,
      category: CATEGORIES[0],
      amount: '',
      description: '',
    });
    setExpenseError(null);
    setShowExpenseDrawer(true);
  };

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
    if (!category.trim()) {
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
        category: category.trim(),
        description: description.trim() || undefined,
        date: expenseDate,
      });
      const savedAmt = formatPaiseINR(amtPaise);
      const savedCat = category.trim();
      setAmount('');
      setDescription('');
      setExpenseDate(getIstTodayIso());
      setInitialExpenseSnap(null);
      setShowExpenseDrawer(false);
      showToast(`${savedCat} · ${savedAmt} ${t('savedLabel')}`);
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
    const backup = expenses.find((x) => x.id === confirmDeleteId);
    try {
      await deleteMut.mutateAsync(confirmDeleteId);
      setConfirmDeleteId(null);
      showToast(
        language === 'gu' ? 'ખર્ચ એન્ટ્રી કાઢી નાખવામાં આવી.' : 'Expense deleted.',
        'success',
        backup
          ? {
              actionLabel: t('undo'),
              onAction: async () => {
                await createMut.mutateAsync({
                  family_member_id: selectedMember.id,
                  amount: backup.amount,
                  category: backup.category,
                  description: backup.description || undefined,
                  date: backup.date,
                });
              },
            }
          : undefined
      );
    } catch (err: any) {
      showToast(err.response?.data?.detail || t('errorRetry'), 'error');
    }
  };

  const columns = useMemo<ColumnDef<FamilyExpense>[]>(() => [
    {
      key: 'date',
      header: t('colDate'),
      sortValue: (e) => e.date,
      render: (e) => <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{formatDisplayDate(e.date, language)}</span>,
      footerRender: () => <span>{t('totalsRow')}</span>,
    },
    {
      key: 'category',
      header: t('accountType'),
      sortValue: (e) => e.category,
      render: (e) => <Badge tone="gold">{e.category}</Badge>,
    },
    {
      key: 'description',
      header: t('particulars'),
      render: (e) => (
        <span className="clamp-2" title={e.description || ''} style={{ color: 'var(--text-secondary)' }}>
          {e.description || '–'}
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
      key: 'status',
      header: t('colStatus'),
      render: (e) => {
        const canDel = isAdmin || e.added_by === user?.id;
        return (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Badge tone="income">
              <CheckCircle2 size={12} /> {t('statusPaid')}
            </Badge>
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
        );
      },
    },
  ], [t, language, isAdmin, user?.id]);

  if (membersQ.isLoading) {
    return <PageSkeleton cards={4} rows={5} />;
  }

  // Member Selection Grid if none picked
  if (!selectedMember) {
    return (
      <div className="page-stack animate-fade-in">
        <div>
          <h1 className="type-h1">{t('familyPortalTitle')}</h1>
          <p className="type-caption">{t('familyPortalSubtitle')}</p>
        </div>

        {members.length === 0 ? (
          <div className="mh-card">
            <EmptyState icon={UserIcon} message={t('noResults')} />
          </div>
        ) : (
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
                  <div>
                    <h2 className="type-h2">{m.name}</h2>
                    <span className="type-caption">{t('navFamily')}</span>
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
          </div>
        )}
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
            <h1>{selectedMember.name} · {t('familyPortalTitle')}</h1>
            <p>{t('brandFull')}</p>
          </div>
        </div>
        <div style={{ fontSize: '8.5pt', color: '#4B5A63' }}>
          {formatDisplayDate(new Date().toISOString().split('T')[0], language)}
        </div>
      </div>

      {/* Header + Member Switcher Chips */}
      <div className="toolbar-row no-print">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Avatar name={selectedMember.name} size={40} tone="ink" />
          <div>
            <h1 className="type-h1">{selectedMember.name}</h1>
            <p className="type-caption">{t('familyPortalSubtitle')}</p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {expensesQ.dataUpdatedAt > 0 && (
            <span className="type-caption hide-on-mobile">
              {formatRelativeTime(expensesQ.dataUpdatedAt, language)}
            </span>
          )}
          <IconButton label={t('refresh')} onClick={() => void expensesQ.refetch()}>
            <RefreshCw size={16} className={expensesQ.isFetching ? 'animate-spin' : ''} />
          </IconButton>
          <Button variant="secondary" size="sm" leftIcon={<Printer size={15} />} onClick={() => window.print()}>
            {!isMobile ? t('print') : null}
          </Button>
          {canAddExpense && (
            <Button variant="primary" size="sm" leftIcon={<Plus size={15} />} onClick={openNewExpenseDrawer}>
              {t('newExpense')}
            </Button>
          )}
        </div>
      </div>

      {/* Member Switcher Chips */}
      <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
        {members.map((m) => {
          const active = m.id === selectedMember.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => selectMember(m.id)}
              onMouseEnter={() => prefetchMemberExpenses(m.id)}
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
      </div>

      {expensesQ.isLoading ? (
        <PageSkeleton cards={4} rows={5} />
      ) : (
        <>
          {/* 4 KPI Tiles */}
          <div className="kpi-grid-4">
            <KpiTile
              label={t('totalSpent')}
              value={totalSpent}
              deltaLabel={`${filteredExpenses.length}`}
              deltaTone="expense"
              valueColor="var(--expense)"
            />
            <KpiTile label={t('avgPerVoucher')} value={avgExpense} />
            <KpiTile label={t('biggestExpense')} value={maxExpense} />
            <KpiTile
              label={t('activeCategories')}
              value={categoryBreakdown.length}
              isCurrency={false}
              subtext={`${CATEGORIES.length} total`}
            />
          </div>

          {/* Donut Chart + Category Allocation Table */}
          {categoryBreakdown.length > 0 && (
            <div
              className="mh-card"
              style={{
                padding: 20,
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))',
                gap: 24,
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                <h2 className="type-h2" style={{ alignSelf: 'flex-start' }}>{t('categoryAllocation')}</h2>
                <DonutChart
                  centerLabel={t('totalSpent')}
                  centerValue={formatPaiseINR(totalSpentPaise)}
                  slices={categoryBreakdown.map((c) => ({
                    label: c.name,
                    value: c.total,
                    color: c.color,
                  }))}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
                {categoryBreakdown.map((cat) => (
                  <div key={cat.name} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: '0.86rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span style={{ width: 9, height: 9, borderRadius: '50%', background: cat.color, flexShrink: 0 }} />
                        <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {cat.name}
                        </span>
                        <span className="type-caption">({cat.count})</span>
                      </div>
                      <div className="amt-cell" style={{ fontWeight: 700, flexShrink: 0 }}>
                        {formatPaiseINR(cat.totalPaise)}{' '}
                        <span className="type-caption">({cat.percent.toFixed(1)}%)</span>
                      </div>
                    </div>
                    <div
                      style={{
                        width: '100%',
                        height: 7,
                        borderRadius: 'var(--radius-full)',
                        background: 'var(--bg-subtle)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(2, cat.percent))}%`,
                          height: '100%',
                          background: cat.color,
                          borderRadius: 'var(--radius-full)',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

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
              <div style={{ minWidth: 155 }}>
                <Select value={selectedCategoryFilter} onChange={(e) => setSelectedCategoryFilter(e.target.value)}>
                  <option value="all">{t('allCategories')}</option>
                  {availableCategories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
              </div>
              <div style={{ minWidth: 150 }}>
                <Select value={periodFilter} onChange={(e) => setPeriodFilter(e.target.value as any)}>
                  <option value="all">{t('periodAll')}</option>
                  <option value="this_month">{t('periodThisMonth')}</option>
                  <option value="last_month">{t('periodLastMonth')}</option>
                  <option value="this_year">{t('periodThisYear')}</option>
                </Select>
              </div>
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
              rows={filteredExpenses}
              columns={columns}
              getRowKey={(e) => e.id}
              showToolbar
              columnsLabel={t('columns')}
              exportLabel={t('exportCsv')}
              onExport={() =>
                exportToCSV(
                  `${selectedMember.name}-expenses.csv`,
                  [t('colDate'), t('accountType'), t('particulars'), t('balance')],
                  filteredExpenses.map((e) => [e.date, e.category, e.description || '', e.amount])
                )
              }
              emptyState={<EmptyState icon={UserIcon} message={t('noResults')} />}
            />
          ) : filteredExpenses.length === 0 ? (
            <div className="mh-card">
              <EmptyState icon={UserIcon} message={t('noResults')} />
            </div>
          ) : isMobile ? (
            <div className="mh-card" style={{ overflow: 'hidden' }}>
              {filteredExpenses.map((e) => {
                const canDel = isAdmin || e.added_by === user?.id;
                return (
                  <div key={e.id} className="ledger-mobile-card">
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
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <span className="clamp-2" style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', flex: 1 }}>
                        {e.description || '–'}
                      </span>
                      <Badge tone="gold">{e.category}</Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))', gap: 12 }}>
              {filteredExpenses.map((e) => {
                const canDel = isAdmin || e.added_by === user?.id;
                return (
                  <div key={e.id} className="mh-card" style={{ padding: 14, minHeight: 64, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontWeight: 700, fontSize: '0.86rem' }}>{formatDisplayDate(e.date, language)}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Badge tone="gold">{e.category}</Badge>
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
                    <div className="clamp-2" title={e.description || ''} style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                      {e.description || '–'}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                      <Badge tone="income"><CheckCircle2 size={11} /> {t('statusPaid')}</Badge>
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

      {/* New Expense Drawer */}
      <Drawer
        open={showExpenseDrawer}
        onClose={requestCloseExpenseDrawer}
        title={`${t('newExpense')} · ${selectedMember.name}`}
        maxWidth={520}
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
          {expenseError && (
            <div className="mh-badge mh-badge-debit" style={{ padding: '8px 12px', borderRadius: 10 }}>
              {expenseError}
            </div>
          )}

          <div className="form-section-title">{t('basicInfo')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
            <DatePickerWithPresets
              label={t('colDate')}
              value={expenseDate}
              onChange={(v) => setExpenseDate(v)}
              todayLabel={t('today')}
              yesterdayLabel={t('yesterday')}
              required
            />
            <SearchableCombobox
              label={t('accountType')}
              value={category}
              onChange={(v) => setCategory(v)}
              options={availableCategories}
              required
            />
          </div>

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
          const exp = expenses.find((x) => x.id === confirmDeleteId);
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

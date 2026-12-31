import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Printer,
  RefreshCw,
  Calendar,
  TrendingUp,
  Scale,
  Search,
  Settings,
  Trash2,
  Upload,
  BookOpen,
  ChevronsDown,
  ChevronsUp,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { useIsMobile } from '../hooks/useMediaQuery';
import {
  consolidatedApi,
  formatApiError,
  type AccountTreeNode,
  type StatementItem,
} from '../api';
import {
  useConsolidatedSummaryQuery,
  useConsolidatedTreeQuery,
  useBalanceSheetQuery,
  useIncomeStatementQuery,
  useAccountStatementQuery,
  useInvalidateConsolidated,
  prefetchAccountStatement,
  useFinancialYearsQuery,
} from '../hooks/useLedgerQueries';
import {
  formatDisplayDate,
  formatFyLabel,
  formatINR,
  formatRelativeTime,
} from '../lib/format';
import { getDefaultCurrentFinancialYear, type PeriodSelection } from '../lib/dateFilters';
import { getIstTodayIso } from '../lib/dateInput';
import { useNowTick } from '../hooks/useNowTick';
import { Button, IconButton } from '../components/ui/Button';
import { DateRange, Input } from '../components/ui/FormControls';
import { PeriodFilterControl, usePeriodFilterState } from '../components/ui/PeriodFilterControl';
import {
  AccountSheet,
  FilterSheet,
  KpiStrip,
  MobileFilterChipRow,
} from '../components/mobile';
import { Badge } from '../components/ui/Badge';
import { KpiTile } from '../components/ui/KpiTile';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { AccountTreeRow } from '../components/ui/AccountTreeRow';
import { AccountStatementDrawer } from '../components/ledger/AccountStatementDrawer';
import { CashbookCsvUploadDrawer, CashbookManageAccountsDrawer } from '../components/admin/CashbookCsvDrawers';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DropdownMenu } from '../components/ui/DropdownMenu';
import { LoadingOverlay } from '../components/ui/LoadingOverlay';
import { PageSkeleton, Skeleton } from '../components/ui/Skeleton';
import { BrandLogo } from '../components/ui/BrandLogo';
import EmptyState from '../components/ui/EmptyState';

interface StatementRowProps {
  item: StatementItem;
  depth?: number;
  onSelectAccount: (fullName: string, gujaratiName?: string, balance?: number, rootType?: string) => void;
}

const StatementRow: React.FC<StatementRowProps> = ({ item, depth = 0, onSelectAccount }) => {
  const hasChildren = Boolean(item.children && item.children.length > 0);
  const label = item.gujarati_name && item.gujarati_name !== item.name ? item.gujarati_name : item.name;
  const helper = item.gujarati_name && item.gujarati_name !== item.name ? item.name : undefined;

  return (
    <>
      <tr
        onClick={() => onSelectAccount(item.full_name, item.gujarati_name, item.balance, item.root_type)}
        onMouseEnter={() => prefetchAccountStatement(item.full_name)}
        style={{
          cursor: 'pointer',
          background: hasChildren ? 'var(--bg-subtle)' : undefined,
        }}
      >
        <td style={{ paddingLeft: `${14 + depth * 18}px` }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontWeight: hasChildren ? 700 : 500, color: 'var(--text-primary)' }}>
              {label}
            </span>
            {helper && <span className="type-caption" style={{ fontSize: '0.72rem' }}>{helper}</span>}
          </div>
        </td>
        <td
          className="tabular-nums"
          style={{
            textAlign: 'right',
            fontWeight: hasChildren ? 700 : 600,
            color: item.balance < 0 ? 'var(--expense)' : 'var(--text-primary)',
            whiteSpace: 'nowrap',
          }}
        >
          {formatINR(item.balance)}
        </td>
      </tr>
      {hasChildren &&
        item.children!.map((child) => (
          <StatementRow
            key={child.full_name}
            item={child}
            depth={depth + 1}
            onSelectAccount={onSelectAccount}
          />
        ))}
    </>
  );
};

export default function ConsolidatedLedgerPage() {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const { t, language } = useLanguage();
  const isMobile = useIsMobile();
  const nowMs = useNowTick();
  const [searchParams, setSearchParams] = useSearchParams();
  const invalidateConsolidated = useInvalidateConsolidated();
  const canUploadCsv = isAdmin || Boolean(user?.can_upload_csv);

  const initialView = searchParams.get('view');
  const [viewMode, setViewMode] = useState<'tree' | 'balance_sheet' | 'income_statement'>(
    initialView === 'balance_sheet' || initialView === 'income_statement' ? initialView : 'tree'
  );

  const fyQ = useFinancialYearsQuery();
  const {
    selection: periodFilter,
    setSelection: setPeriodFilter,
    customStart: periodStartDate,
    setCustomStart: setPeriodStartDate,
    customEnd: periodEndDate,
    setCustomEnd: setPeriodEndDate,
    latestFourFys,
    bounds: periodBounds,
  } = usePeriodFilterState(fyQ.data);

  const filterStart = periodBounds?.startDate || '';
  const filterEnd = periodBounds?.endDate || '';

  const effectiveIncomeBounds = useMemo(() => {
    if (!periodBounds) {
      return { startDate: '2000-01-01', endDate: '2099-12-31' };
    }
    return {
      startDate: periodBounds.startDate || '2000-01-01',
      endDate: periodBounds.endDate || '2099-12-31',
    };
  }, [periodBounds]);

  // Queries (all dynamically filtered by the unified period filter; only fetch active tab)
  const queriesReady = !fyQ.isLoading;
  const summaryQ = useConsolidatedSummaryQuery(filterStart, filterEnd, queriesReady);
  const treeQ = useConsolidatedTreeQuery(viewMode === 'tree' && queriesReady, filterStart, filterEnd);
  const bsQ = useBalanceSheetQuery(filterStart, filterEnd, viewMode === 'balance_sheet' && queriesReady);
  const incQ = useIncomeStatementQuery(
    effectiveIncomeBounds.startDate,
    effectiveIncomeBounds.endDate,
    viewMode === 'income_statement' && queriesReady
  );

  const summary = summaryQ.data;
  const accountsTree = treeQ.data || [];
  const balanceSheet = bsQ.data;
  const incomeStatement = incQ.data;

  // Tree expansion & search
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});
  const [treeSearch, setTreeSearch] = useState('');

  useEffect(() => {
    if (accountsTree.length > 0 && Object.keys(expandedNodes).length === 0) {
      const init: Record<string, boolean> = {};
      accountsTree.forEach((n) => {
        init[n.full_name] = true;
      });
      setExpandedNodes(init);
    }
  }, [accountsTree]);

  // URL-synced Account Drawer State (Browser Back closes drawer & shareable links)
  const accountParam = searchParams.get('account');
  const savedScrollYRef = useRef(0);
  const [accountMetaOverride, setAccountMetaOverride] = useState<{
    fullName: string;
    gujaratiName?: string;
    balance?: number;
    rootType?: string;
  } | null>(null);

  const selectedAccountMeta = useMemo(() => {
    if (!accountParam) return null;
    if (accountMetaOverride && accountMetaOverride.fullName === accountParam) {
      return accountMetaOverride;
    }
    const findInTree = (nodes: AccountTreeNode[]): AccountTreeNode | null => {
      for (const n of nodes) {
        if (n.full_name === accountParam) return n;
        const found = findInTree(n.children || []);
        if (found) return found;
      }
      return null;
    };
    const node = findInTree(accountsTree);
    return {
      fullName: accountParam,
      gujaratiName: node?.gujarati_name,
      balance: node?.balance,
      rootType: node?.type,
    };
  }, [accountParam, accountMetaOverride, accountsTree]);

  const stmtQ = useAccountStatementQuery(
    selectedAccountMeta?.fullName ?? null,
    filterStart,
    filterEnd
  );
  const accountStatement = stmtQ.data;

  const uploadParam = searchParams.get('upload');
  const [showUploadDrawer, setShowUploadDrawer] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [draftPeriod, setDraftPeriod] = useState<PeriodSelection>('all');
  const [draftStart, setDraftStart] = useState('');
  const [draftEnd, setDraftEnd] = useState('');
  const [showManageAccounts, setShowManageAccounts] = useState(false);
  const [showResetDialog, setShowResetDialog] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

  useEffect(() => {
    if (uploadParam === '1' && canUploadCsv) {
      setShowUploadDrawer(true);
      setSearchParams({ view: viewMode }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadParam, canUploadCsv]);

  const handleResetAll = async () => {
    setResetLoading(true);
    try {
      const res = await consolidatedApi.resetAll();
      invalidateConsolidated();
      setShowResetDialog(false);
      showToast(res.message);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error', { retryLabel: t('retry'), onRetry: () => void handleResetAll() });
    } finally {
      setResetLoading(false);
    }
  };

  const handleOpenAccount = (
    fullName: string,
    gujaratiName?: string,
    balance?: number,
    rootType?: string
  ) => {
    savedScrollYRef.current = window.scrollY;
    setAccountMetaOverride({ fullName, gujaratiName, balance, rootType });
    setSearchParams({ view: viewMode, account: fullName });
  };

  const handleCloseAccount = () => {
    setSearchParams({ view: viewMode });
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: savedScrollYRef.current });
    });
  };

  const handleTabChange = (v: 'tree' | 'balance_sheet' | 'income_statement') => {
    setViewMode(v);
    setSearchParams({ view: v });
  };

  const handleExpandAll = () => {
    const next: Record<string, boolean> = {};
    const walk = (nodes: AccountTreeNode[]) => {
      nodes.forEach((n) => {
        if (n.has_children || n.children.length > 0) next[n.full_name] = true;
        walk(n.children);
      });
    };
    walk(accountsTree);
    setExpandedNodes(next);
  };

  const handleCollapseAll = () => setExpandedNodes({});

  const filterTree = (nodes: AccountTreeNode[], q: string): AccountTreeNode[] => {
    if (!q.trim()) return nodes;
    const term = q.trim().toLowerCase();
    return nodes
      .map((n) => {
        const filteredChildren = filterTree(n.children, q);
        const matchesSelf =
          n.name.toLowerCase().includes(term) ||
          n.full_name.toLowerCase().includes(term) ||
          (n.gujarati_name || '').toLowerCase().includes(term);
        if (matchesSelf || filteredChildren.length > 0) {
          return { ...n, children: filteredChildren };
        }
        return null;
      })
      .filter((x): x is AccountTreeNode => x !== null);
  };

  const visibleTree = useMemo(() => filterTree(accountsTree, treeSearch), [accountsTree, treeSearch]);

  const isAnyFetching = summaryQ.isFetching || treeQ.isFetching || bsQ.isFetching || incQ.isFetching;
  const updatedAt = Math.max(summaryQ.dataUpdatedAt || 0, treeQ.dataUpdatedAt || 0);

  if (summaryQ.isLoading && treeQ.isLoading) {
    return <PageSkeleton cards={4} rows={8} />;
  }

  return (
    <div className="page-stack animate-fade-in">
      {/* Print Letterhead */}
      <div className="print-only print-letterhead">
        <div className="print-letterhead-brand">
          <BrandLogo size={36} />
          <div>
            <h1>{t('cashbookTitle')}</h1>
            <p>{t('brandFull')}</p>
          </div>
        </div>
        <div style={{ fontSize: '8.5pt', color: '#4B5A63' }}>
          {formatDisplayDate(getIstTodayIso(), language)}
        </div>
      </div>

      {/* Compact Header & Toolbar (Mobile uses streamlined 1-line bar + chip filter) */}
      {isMobile ? (
        <div className="no-print" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 'var(--mobile-font-title)', fontWeight: 700, lineHeight: 1.3 }}>
                  {t('cashbookTitle')}
                </h1>
                <Badge tone="gold">
                  {(summary?.total_count ?? 0).toLocaleString('en-IN')}
                </Badge>
              </div>
              {updatedAt > 0 && (
                <div className="type-caption" style={{ fontSize: '0.75rem' }}>
                  {formatRelativeTime(updatedAt, language, { mode: 'updated', nowMs })}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              {canUploadCsv && (
                <Button variant="primary" size="sm" leftIcon={<Upload size={14} />} onClick={() => setShowUploadDrawer(true)}>
                  {t('uploadCsv')}
                </Button>
              )}
              <DropdownMenu
                label={t('actions')}
                items={[
                  {
                    label: t('refresh'),
                    icon: <RefreshCw size={15} />,
                    onClick: () => {
                      void summaryQ.refetch();
                      void treeQ.refetch();
                      if (viewMode === 'balance_sheet') void bsQ.refetch();
                      if (viewMode === 'income_statement') void incQ.refetch();
                    },
                  },
                  {
                    label: t('print'),
                    icon: <Printer size={15} />,
                    onClick: () => window.print(),
                  },
                  ...(isAdmin
                    ? [
                        {
                          label: t('manageAccounts'),
                          icon: <Settings size={15} />,
                          onClick: () => setShowManageAccounts(true),
                        },
                        {
                          label: t('clearAllData'),
                          icon: <Trash2 size={15} />,
                          danger: true,
                          onClick: () => setShowResetDialog(true),
                        },
                      ]
                    : []),
                ]}
              />
            </div>
          </div>

          <MobileFilterChipRow
            chips={[
              {
                id: 'period',
                label: (() => {
                  if (periodFilter === 'all') return t('periodAll');
                  if (periodFilter === 'by_date' && filterStart && filterEnd) {
                    return `${formatDisplayDate(filterStart, language)} - ${formatDisplayDate(filterEnd, language)}`;
                  }
                  if (periodFilter.startsWith('fy:')) {
                    const fy = latestFourFys.find((f) => f.id === Number(periodFilter.slice(3)));
                    if (fy) return formatFyLabel(fy.label);
                  }
                  return t('periodFilterTitle');
                })(),
                active: true,
                hasDropdown: true,
                onClick: () => {
                  setDraftPeriod(periodFilter);
                  setDraftStart(periodStartDate);
                  setDraftEnd(periodEndDate);
                  setMobileFilterOpen(true);
                },
              },
            ]}
          />

          {summary && (
            <KpiStrip
              variant="strip"
              items={[
                {
                  id: 'cash',
                  label: t('cashOnHand'),
                  value: summary.net_cash_balance,
                  valueColor: summary.net_cash_balance >= 0 ? 'var(--income)' : 'var(--expense)',
                },
                {
                  id: 'assets',
                  label: t('totalAssets'),
                  value: summary.total_asset ?? 0,
                },
                {
                  id: 'liab',
                  label: t('totalLiabilities'),
                  value: summary.total_liability ?? 0,
                },
                {
                  id: 'net',
                  label: t('netWorth'),
                  value: summary.asset_liability_diff ?? 0,
                  showSign: true,
                  valueColor: (summary.asset_liability_diff ?? 0) >= 0 ? 'var(--income)' : 'var(--expense)',
                },
              ]}
            />
          )}

          <div className="mobile-tabs-scroller" role="tablist">
            {(
              [
                { value: 'tree', label: t('tabAccountsTree') },
                { value: 'balance_sheet', label: t('tabBalanceSheet') },
                { value: 'income_statement', label: t('tabIncomeStatement') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={viewMode === tab.value}
                className={`mobile-tab-pill ${viewMode === tab.value ? 'active' : ''}`}
                onClick={() => handleTabChange(tab.value)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <FilterSheet
            open={mobileFilterOpen}
            onClose={() => setMobileFilterOpen(false)}
            onReset={() => {
              const defFy = getDefaultCurrentFinancialYear(latestFourFys) || latestFourFys[0];
              setPeriodFilter(defFy ? (`fy:${defFy.id}` as PeriodSelection) : 'all');
              setPeriodStartDate('');
              setPeriodEndDate('');
              setMobileFilterOpen(false);
            }}
            onApply={() => {
              setPeriodFilter(draftPeriod);
              setPeriodStartDate(draftStart);
              setPeriodEndDate(draftEnd);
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
          </FilterSheet>
        </div>
      ) : (
      <>
      {/* Compact Header & Toolbar */}
      <div className="toolbar-row no-print">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 className="type-h1">{t('cashbookTitle')}</h1>
            <Badge tone="gold">
              {(summary?.total_count ?? 0).toLocaleString('en-IN')} {t('entries')}
            </Badge>
            {summary?.trial_balance_reconciled === false && (
              <Badge tone="liability">
                <AlertTriangle size={12} /> {t('totalsNotReconciled')} ({formatINR(summary.trial_balance_diff)})
              </Badge>
            )}
          </div>
          <p className="type-caption">{t('cashbookSubtitle')}</p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {updatedAt > 0 && (
            <span className="type-caption hide-on-mobile">
              {formatRelativeTime(updatedAt, language, { mode: 'updated', nowMs })}
            </span>
          )}

          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Printer size={15} />}
            onClick={() => window.print()}
          >
            <span className="hide-on-mobile">{t('print')}</span>
          </Button>

          <IconButton
            label={t('refresh')}
            onClick={() => {
              void summaryQ.refetch();
              void treeQ.refetch();
              if (viewMode === 'balance_sheet') void bsQ.refetch();
              if (viewMode === 'income_statement') void incQ.refetch();
            }}
          >
            <RefreshCw size={16} className={isAnyFetching ? 'animate-spin' : ''} />
          </IconButton>

          {canUploadCsv && (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Upload size={15} />}
              onClick={() => setShowUploadDrawer(true)}
            >
              {t('uploadCsv')}
            </Button>
          )}

          {isAdmin && (
            <DropdownMenu
              label={t('actions')}
              items={[
                {
                  label: t('manageAccounts'),
                  icon: <Settings size={15} />,
                  onClick: () => setShowManageAccounts(true),
                },
                {
                  label: t('clearAllData'),
                  icon: <Trash2 size={15} />,
                  danger: true,
                  onClick: () => setShowResetDialog(true),
                },
              ]}
            />
          )}
        </div>
      </div>

      {/* Unified Titled Date Filter Bar (Controls KPIs, Chart of Accounts, Balance Sheet & Income Statement) */}
      <div
        className="mh-card no-print"
        style={{
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--primary)', fontWeight: 700, fontSize: '0.88rem' }}>
            <Calendar size={16} />
            <span>{t('periodFilterTitle')}:</span>
          </div>
          <PeriodFilterControl
            selection={periodFilter}
            customStart={periodStartDate}
            customEnd={periodEndDate}
            onSelectionChange={setPeriodFilter}
            onCustomStartChange={setPeriodStartDate}
            onCustomEndChange={setPeriodEndDate}
            financialYears={latestFourFys}
            allLabel={t('periodAll')}
            byDateLabel={t('periodByDate')}
            fromLabel={t('fyStartLabel')}
            toLabel={t('fyEndLabel')}
          />
        </div>

        <span className="type-caption" style={{ fontWeight: 600 }}>
          {filterStart && filterEnd
            ? `${formatDisplayDate(filterStart, language)} → ${formatDisplayDate(filterEnd, language)}`
            : filterStart
              ? `${formatDisplayDate(filterStart, language)} →`
              : filterEnd
                ? `→ ${formatDisplayDate(filterEnd, language)}`
                : t('periodAll')}
        </span>
      </div>

      {/* 4 Executive KPI Tiles */}
      {summary && (
        <div className="kpi-grid-4">
          <KpiTile
            label={t('cashOnHand')}
            value={summary.net_cash_balance}
            deltaLabel="CASHBOOK"
            deltaTone={summary.net_cash_balance >= 0 ? 'income' : 'expense'}
            valueColor={summary.net_cash_balance >= 0 ? 'var(--income)' : 'var(--expense)'}
          />
          <KpiTile
            label={t('totalAssets')}
            value={summary.total_asset ?? 0}
            deltaLabel="ASSETS"
            deltaTone="asset"
          />
          <KpiTile
            label={t('totalLiabilities')}
            value={summary.total_liability ?? 0}
            deltaLabel="LIAB"
            deltaTone="liability"
          />
          <KpiTile
            label={t('netWorth')}
            value={summary.asset_liability_diff ?? 0}
            showSign
            deltaLabel="NET"
            deltaTone={(summary.asset_liability_diff ?? 0) >= 0 ? 'income' : 'expense'}
            valueColor={(summary.asset_liability_diff ?? 0) >= 0 ? 'var(--income)' : 'var(--expense)'}
          />
        </div>
      )}

      {/* Scrollable Tabs */}
      <div className="no-print">
        <SegmentedTabs
          value={viewMode}
          onChange={handleTabChange}
          options={[
            { value: 'tree', label: t('tabAccountsTree'), icon: <BookOpen size={15} /> },
            { value: 'balance_sheet', label: t('tabBalanceSheet'), icon: <Scale size={15} /> },
            { value: 'income_statement', label: t('tabIncomeStatement'), icon: <TrendingUp size={15} /> },
          ]}
        />
      </div>
      </>
      )}

      {/* ═══════ VIEW 1: CHART OF ACCOUNTS TREE ═══════ */}
      {viewMode === 'tree' && (
        isMobile ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Input
                  value={treeSearch}
                  onChange={(e) => setTreeSearch(e.target.value)}
                  placeholder={t('searchAccounts')}
                  leftIcon={<Search size={15} />}
                />
              </div>
              <Button variant="secondary" size="sm" onClick={handleExpandAll}>
                <ChevronsDown size={15} />
              </Button>
              <Button variant="secondary" size="sm" onClick={handleCollapseAll}>
                <ChevronsUp size={15} />
              </Button>
            </div>

            {treeQ.isLoading ? (
              <div className="mobile-list-surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} height={44} />
                ))}
              </div>
            ) : visibleTree.length === 0 ? (
              <div className="mh-card"><EmptyState icon={BookOpen} message={t('noResults')} /></div>
            ) : (
              <AccountSheet
                nodes={visibleTree}
                expandedFullNames={
                  new Set(
                    treeSearch.trim()
                      ? visibleTree.flatMap(function collect(n): string[] {
                          return [n.full_name, ...(n.children?.flatMap(collect) || [])];
                        })
                      : Object.keys(expandedNodes).filter((k) => expandedNodes[k])
                  )
                }
                onToggleExpand={(fn) =>
                  setExpandedNodes((prev) => ({ ...prev, [fn]: !prev[fn] }))
                }
                onSelectAccount={(node) =>
                  handleOpenAccount(node.full_name, node.gujarati_name, node.balance, node.type)
                }
              />
            )}
          </div>
        ) : (
        <div className="mh-card" style={{ overflow: 'hidden' }}>
          <div
            className="no-print"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              padding: '12px 16px',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <div style={{ flex: '1 1 220px', maxWidth: 320 }}>
              <Input
                value={treeSearch}
                onChange={(e) => setTreeSearch(e.target.value)}
                placeholder={t('searchAccounts')}
                leftIcon={<Search size={15} />}
              />
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <Button variant="secondary" size="sm" leftIcon={<ChevronsDown size={14} />} onClick={handleExpandAll}>
                {t('expandAll')}
              </Button>
              <Button variant="secondary" size="sm" leftIcon={<ChevronsUp size={14} />} onClick={handleCollapseAll}>
                {t('collapseAll')}
              </Button>
            </div>
          </div>

          {/* Sticky Column Headers */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) auto auto',
              gap: 12,
              padding: '10px 16px',
              background: 'var(--bg-subtle)',
              borderBottom: '1px solid var(--border)',
              fontSize: '0.75rem',
              fontWeight: 700,
              color: 'var(--text-secondary)',
            }}
          >
            <span>{t('accountName')}</span>
            <span>{t('accountType')}</span>
            <span style={{ textAlign: 'right', minWidth: isMobile ? 84 : 120 }}>{t('balance')}</span>
          </div>

          {treeQ.isLoading ? (
            <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} height={40} />
              ))}
            </div>
          ) : visibleTree.length === 0 ? (
            <EmptyState icon={BookOpen} message={t('noResults')} />
          ) : (
            <div>
              {visibleTree.map((rootNode) => {
                const renderNode = (node: AccountTreeNode, depth: number): React.ReactNode => {
                  const hasChildren = node.children && node.children.length > 0;
                  const isExpanded = Boolean(treeSearch.trim()) || Boolean(expandedNodes[node.full_name]);

                  return (
                    <React.Fragment key={node.full_name}>
                      <AccountTreeRow
                        name={node.name}
                        fullName={node.full_name}
                        gujaratiName={node.gujarati_name}
                        type={node.type}
                        balance={node.balance}
                        depth={depth}
                        hasChildren={hasChildren}
                        isExpanded={isExpanded}
                        isMobile={isMobile}
                        onToggle={() =>
                          setExpandedNodes((prev) => ({
                            ...prev,
                            [node.full_name]: !prev[node.full_name],
                          }))
                        }
                        onHover={() => prefetchAccountStatement(node.full_name, filterStart, filterEnd)}
                        onSelect={() =>
                          handleOpenAccount(node.full_name, node.gujarati_name, node.balance, node.type)
                        }
                      />
                      {isExpanded && node.children?.map((c) => renderNode(c, depth + 1))}
                    </React.Fragment>
                  );
                };
                return renderNode(rootNode, 0);
              })}
            </div>
          )}

          {summary && (
            <div className="mh-statement-total">
              <span>{t('netWorth')}</span>
              <span className="tabular-nums" style={{ color: (summary.asset_liability_diff ?? 0) >= 0 ? 'var(--income)' : 'var(--expense)' }}>
                {formatINR(summary.asset_liability_diff ?? 0, { showSign: true })}
              </span>
            </div>
          )}
        </div>
        )
      )}

      {/* ═══════ VIEW 2: BALANCE SHEET ═══════ */}
      {viewMode === 'balance_sheet' && (
        <div className="page-stack">
          {bsQ.isLoading || !balanceSheet ? (
            <PageSkeleton cards={2} rows={6} />
          ) : (
            <div className="statement-grid">
              {/* Left: Assets */}
              <div className="mh-statement-box">
                <div className="mh-statement-head">
                  <span>{t('assets')}</span>
                  <span>{balanceSheet.as_of_date_formatted}</span>
                </div>
                <table className="mh-table">
                  <tbody>
                    <tr>
                      <td style={{ fontWeight: 700 }}>{balanceSheet.assets.root_name}</td>
                      <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 700 }}>
                        {formatINR(balanceSheet.assets.root_total)}
                      </td>
                    </tr>
                    {balanceSheet.assets.children.map((item) => (
                      <StatementRow key={item.full_name} item={item} depth={1} onSelectAccount={handleOpenAccount} />
                    ))}
                    {balanceSheet.assets.standalone.map((item) => (
                      <StatementRow key={item.full_name} item={item} depth={0} onSelectAccount={handleOpenAccount} />
                    ))}
                  </tbody>
                </table>
                <div className="mh-statement-total">
                  <span>{t('totalAssets')}</span>
                  <span className="tabular-nums">{formatINR(balanceSheet.assets.total_asset)}</span>
                </div>
              </div>

              {/* Right: Liabilities + Equity */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="mh-statement-box">
                  <div className="mh-statement-head">
                    <span>{t('liabilities')}</span>
                    <span>{formatINR(balanceSheet.liabilities.total_liability)}</span>
                  </div>
                  <table className="mh-table">
                    <tbody>
                      {balanceSheet.liabilities.children.map((item) => (
                        <StatementRow key={item.full_name} item={item} depth={0} onSelectAccount={handleOpenAccount} />
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mh-statement-box">
                  <div className="mh-statement-head">
                    <span>{t('equity')}</span>
                    <span>{formatINR(balanceSheet.equity.total_equity)}</span>
                  </div>
                  <table className="mh-table">
                    <tbody>
                      {balanceSheet.equity.accounts?.map((acc) => (
                        <StatementRow key={acc.full_name} item={acc} depth={0} onSelectAccount={handleOpenAccount} />
                      ))}
                      <tr>
                        <td style={{ fontWeight: 600 }}>{t('retainedEarnings')}</td>
                        <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 700 }}>
                          {formatINR(balanceSheet.equity.retained_earnings)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <div className="mh-statement-total">
                    <span>{t('totalLiabilityAndEquity')}</span>
                    <span className="tabular-nums" style={{ color: 'var(--primary)' }}>
                      {formatINR(balanceSheet.total_liability_and_equity)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══════ VIEW 3: INCOME STATEMENT ═══════ */}
      {viewMode === 'income_statement' && (
        <div className="page-stack">
          {incQ.isLoading || !incomeStatement ? (
            <PageSkeleton cards={2} rows={6} />
          ) : (
            <>
              <div className="statement-grid">
                <div className="mh-statement-box">
                  <div className="mh-statement-head">
                    <span>{t('income')}</span>
                    <span>{formatINR(incomeStatement.income.total_income)}</span>
                  </div>
                  <table className="mh-table">
                    <tbody>
                      {incomeStatement.income.children.map((item) => (
                        <StatementRow key={item.full_name} item={item} depth={0} onSelectAccount={handleOpenAccount} />
                      ))}
                    </tbody>
                  </table>
                  <div className="mh-statement-total">
                    <span>{t('income')}</span>
                    <span className="tabular-nums text-credit">{formatINR(incomeStatement.income.total_income)}</span>
                  </div>
                </div>

                <div className="mh-statement-box">
                  <div className="mh-statement-head">
                    <span>{t('expense')}</span>
                    <span>{formatINR(incomeStatement.expense.total_expense)}</span>
                  </div>
                  <table className="mh-table">
                    <tbody>
                      {incomeStatement.expense.children.map((item) => (
                        <StatementRow key={item.full_name} item={item} depth={0} onSelectAccount={handleOpenAccount} />
                      ))}
                    </tbody>
                  </table>
                  <div className="mh-statement-total">
                    <span>{t('expense')}</span>
                    <span className="tabular-nums text-debit">{formatINR(incomeStatement.expense.total_expense)}</span>
                  </div>
                </div>
              </div>

              <div
                className="mh-card"
                style={{
                  padding: '16px 20px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span style={{ fontWeight: 700, fontSize: '1rem' }}>{t('netIncome')}</span>
                <span
                  className="tabular-nums"
                  style={{
                    fontWeight: 800,
                    fontSize: '1.25rem',
                    color: incomeStatement.net_income >= 0 ? 'var(--income)' : 'var(--expense)',
                  }}
                >
                  {formatINR(incomeStatement.net_income, { showSign: true })}
                </span>
              </div>
            </>
          )}
        </div>
      )}

      {/* ═══════ INSTANT ACCOUNT STATEMENT DRAWER (URL-Synced) ═══════ */}
      <AccountStatementDrawer
        accountMeta={selectedAccountMeta}
        statement={accountStatement}
        isLoading={stmtQ.isLoading}
        isError={stmtQ.isError}
        onRetry={() => void stmtQ.refetch()}
        onClose={handleCloseAccount}
      />

      {canUploadCsv && (
        <CashbookCsvUploadDrawer open={showUploadDrawer} onClose={() => setShowUploadDrawer(false)} />
      )}

      {isAdmin && (
        <>
          <CashbookManageAccountsDrawer open={showManageAccounts} onClose={() => setShowManageAccounts(false)} />
          <ConfirmDialog
            open={showResetDialog}
            onClose={() => setShowResetDialog(false)}
            onConfirm={handleResetAll}
            title={t('clearAllData')}
            description={`${t('clearAllPrompt')} ${t('deleteIrreversibleNote')}`}
            confirmLabel={t('clearAllData')}
            cancelLabel={t('cancel')}
            confirmWord="RESET"
            loading={resetLoading}
          />
          <LoadingOverlay open={resetLoading} label={t('clearingProgress')} />
        </>
      )}
    </div>
  );
}

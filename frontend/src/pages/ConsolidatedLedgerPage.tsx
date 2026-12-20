import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Upload,
  Printer,
  RefreshCw,
  Trash2,
  Calendar,
  TrendingUp,
  Scale,
  Settings,
  Search,
  BookOpen,
  ChevronsDown,
  ChevronsUp,
  Save,
  Edit3,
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
  type ConsolidatedUploadResponse,
  type StatementItem,
} from '../api';
import {
  useConsolidatedSummaryQuery,
  useConsolidatedTreeQuery,
  useBalanceSheetQuery,
  useIncomeStatementQuery,
  useAccountStatementQuery,
  useConsolidatedAccountsListQuery,
  useInvalidateConsolidated,
  useUpdateConsolidatedAccountMutation,
  prefetchAccountStatement,
} from '../hooks/useLedgerQueries';
import {
  formatDisplayDate,
  formatINR,
  formatRelativeTime,
} from '../lib/format';
import { formatPaiseINR, toPaise } from '../lib/money';
import { Button, IconButton } from '../components/ui/Button';
import { Input, DatePicker, DateRange } from '../components/ui/FormControls';
import { Badge, accountTypeTone } from '../components/ui/Badge';
import { KpiTile } from '../components/ui/KpiTile';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { AccountTreeRow } from '../components/ui/AccountTreeRow';
import { AccountStatementDrawer } from '../components/ledger/AccountStatementDrawer';
import { Drawer } from '../components/ui/Drawer';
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
  const { isAdmin } = useAuth();
  const { showToast } = useToast();
  const { t, language } = useLanguage();
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  const invalidateConsolidated = useInvalidateConsolidated();

  const initialView = searchParams.get('view');
  const [viewMode, setViewMode] = useState<'tree' | 'balance_sheet' | 'income_statement'>(
    initialView === 'balance_sheet' || initialView === 'income_statement' ? initialView : 'tree'
  );

  // Date filters for Statements
  const [balanceSheetDate, setBalanceSheetDate] = useState('2026-12-31');
  const [incomeStartDate, setIncomeStartDate] = useState('2025-11-01');
  const [incomeEndDate, setIncomeEndDate] = useState('2026-12-31');

  // Queries (only fetch active statement tab lazily)
  const summaryQ = useConsolidatedSummaryQuery();
  const treeQ = useConsolidatedTreeQuery(viewMode === 'tree');
  const bsQ = useBalanceSheetQuery(balanceSheetDate, viewMode === 'balance_sheet');
  const incQ = useIncomeStatementQuery(incomeStartDate, incomeEndDate, viewMode === 'income_statement');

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

  const stmtQ = useAccountStatementQuery(selectedAccountMeta?.fullName ?? null);
  const accountStatement = stmtQ.data;

  // CSV Upload Drawer + Client-side Preview
  const [showUploadDrawer, setShowUploadDrawer] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedTypeFile, setSelectedTypeFile] = useState<File | null>(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadResult, setUploadResult] = useState<ConsolidatedUploadResponse | null>(null);
  const [csvPreview, setCsvPreview] = useState<{
    rowCount: number;
    txCount: number;
    debitPaise: number;
    creditPaise: number;
    balanced: boolean;
    sampleRows: Array<{ date: string; account: string; desc: string; amount: number }>;
  } | null>(null);

  // Manage Accounts Drawer
  const [showManageAccounts, setShowManageAccounts] = useState(false);
  const accountsListQ = useConsolidatedAccountsListQuery(showManageAccounts);
  const updateAccMut = useUpdateConsolidatedAccountMutation();
  const [editingAccountId, setEditingAccountId] = useState<number | null>(null);
  const [editGujaratiName, setEditGujaratiName] = useState('');
  const [editBusinessStream, setEditBusinessStream] = useState('');

  // Clear All Confirmation
  const [showResetDialog, setShowResetDialog] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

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

  const parseCsvPreview = async (file: File | null) => {
    setSelectedFile(file);
    if (!file) {
      setCsvPreview(null);
      return;
    }
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        setCsvPreview(null);
        return;
      }
      const parseLine = (line: string) => {
        const cols: string[] = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') inQuotes = !inQuotes;
          else if (ch === ',' && !inQuotes) {
            cols.push(cur.trim());
            cur = '';
          } else cur += ch;
        }
        cols.push(cur.trim());
        return cols;
      };
      const headers = parseLine(lines[0]).map((h) => h.replace(/^\uFEFF/, '').toLowerCase());
      const idxDate = headers.findIndex((h) => h === 'date');
      const idxTx = headers.findIndex((h) => h === 'transaction id');
      const idxDesc = headers.findIndex((h) => h === 'description');
      const idxAcc = headers.findIndex((h) => h === 'full account name');
      const idxAmt = headers.findIndex((h) => h === 'amount num.');

      const txIds = new Set<string>();
      let debitPaise = 0;
      let creditPaise = 0;
      const sampleRows: Array<{ date: string; account: string; desc: string; amount: number }> = [];

      for (let i = 1; i < lines.length; i++) {
        const cols = parseLine(lines[i]);
        const txId = idxTx >= 0 ? cols[idxTx] : String(i);
        if (txId) txIds.add(txId);
        const amtNum = idxAmt >= 0 ? parseFloat((cols[idxAmt] || '0').replace(/,/g, '')) || 0 : 0;
        const p = toPaise(amtNum);
        if (p > 0) debitPaise += p;
        else if (p < 0) creditPaise += Math.abs(p);

        if (sampleRows.length < 5) {
          sampleRows.push({
            date: idxDate >= 0 ? cols[idxDate] || '' : '',
            account: idxAcc >= 0 ? cols[idxAcc] || '' : '',
            desc: idxDesc >= 0 ? cols[idxDesc] || '' : '',
            amount: amtNum,
          });
        }
      }

      setCsvPreview({
        rowCount: lines.length - 1,
        txCount: txIds.size,
        debitPaise,
        creditPaise,
        balanced: debitPaise === creditPaise,
        sampleRows,
      });
    } catch {
      setCsvPreview(null);
    }
  };

  const handleCsvUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setUploadLoading(true);
    setUploadResult(null);
    try {
      const res = await consolidatedApi.upload(selectedFile, selectedTypeFile);
      setUploadResult(res);
      await invalidateConsolidated();
      showToast(res.message);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error', { retryLabel: t('retry'), onRetry: () => void handleCsvUpload(e) });
    } finally {
      setUploadLoading(false);
    }
  };

  const handleResetAll = async () => {
    setResetLoading(true);
    try {
      const res = await consolidatedApi.resetAll();
      await invalidateConsolidated();
      setShowResetDialog(false);
      showToast(res.message);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error', { retryLabel: t('retry'), onRetry: () => void handleResetAll() });
    } finally {
      setResetLoading(false);
    }
  };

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
          {formatDisplayDate(new Date().toISOString().split('T')[0], language)}
        </div>
      </div>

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
              {formatRelativeTime(updatedAt, language)}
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

          <Button
            variant="primary"
            size="sm"
            leftIcon={<Upload size={15} />}
            onClick={() => {
              setUploadResult(null);
              setShowUploadDrawer(true);
            }}
          >
            {t('uploadCsv')}
          </Button>

          <DropdownMenu
            label={t('actions')}
            items={[
              {
                label: t('manageAccounts'),
                icon: <Settings size={15} />,
                onClick: () => setShowManageAccounts(true),
              },
              ...(isAdmin
                ? [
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

      {/* ═══════ VIEW 1: CHART OF ACCOUNTS TREE ═══════ */}
      {viewMode === 'tree' && (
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
                        onHover={() => prefetchAccountStatement(node.full_name)}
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
      )}

      {/* ═══════ VIEW 2: BALANCE SHEET ═══════ */}
      {viewMode === 'balance_sheet' && (
        <div className="page-stack">
          <div className="mh-card no-print" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calendar size={16} color="var(--primary)" />
              <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>{t('asOfDate')}:</span>
              <div style={{ minWidth: 164 }}>
                <DatePicker compact value={balanceSheetDate} onChange={setBalanceSheetDate} />
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setBalanceSheetDate('2026-12-31')}>
              {t('allTime')}
            </Button>
          </div>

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
          <div className="mh-card no-print" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <DateRange
              startDate={incomeStartDate}
              endDate={incomeEndDate}
              onStartChange={setIncomeStartDate}
              onEndChange={setIncomeEndDate}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setIncomeStartDate('2025-11-01');
                  setIncomeEndDate('2026-12-31');
                }}
              >
                {t('allTime')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setIncomeStartDate('2026-04-01');
                  setIncomeEndDate('2026-12-31');
                }}
              >
                FY 26-27
              </Button>
            </div>
          </div>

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

      {/* CSV Upload Drawer with Live Preview */}
      <Drawer
        open={showUploadDrawer}
        onClose={() => setShowUploadDrawer(false)}
        title={t('uploadCsv')}
        subtitle="type.csv + 1711.csv"
        maxWidth={560}
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowUploadDrawer(false)}>
              {t('close')}
            </Button>
            <Button
              type="submit"
              form="csv-upload-form"
              variant="primary"
              loading={uploadLoading}
              disabled={!selectedFile}
            >
              {t('uploadCsv')}
            </Button>
          </>
        }
      >
        <form id="csv-upload-form" onSubmit={handleCsvUpload} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="mh-field">
            <label className="mh-label">Account Types CSV (type.csv)</label>
            <input
              type="file"
              accept=".csv"
              className="mh-input mh-input-lg"
              onChange={(e) => setSelectedTypeFile(e.target.files?.[0] || null)}
            />
          </div>

          <div className="mh-field">
            <label className="mh-label">Transactions CSV (1711.csv) *</label>
            <input
              type="file"
              accept=".csv"
              className="mh-input mh-input-lg"
              onChange={(e) => void parseCsvPreview(e.target.files?.[0] || null)}
              required
            />
          </div>

          {csvPreview && (
            <div className="mh-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>{t('csvPreviewTitle')}</span>
                <Badge tone={csvPreview.balanced ? 'income' : 'liability'}>
                  {csvPreview.balanced ? t('balanced') : t('unbalanced')}
                </Badge>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                <div>
                  <div className="type-caption">{t('csvTransactionsDetected')}</div>
                  <div className="tabular-nums" style={{ fontWeight: 700 }}>{csvPreview.txCount}</div>
                </div>
                <div>
                  <div className="type-caption">{t('debit')}</div>
                  <div className="tabular-nums" style={{ fontWeight: 700 }}>{formatPaiseINR(csvPreview.debitPaise)}</div>
                </div>
                <div>
                  <div className="type-caption">{t('credit')}</div>
                  <div className="tabular-nums" style={{ fontWeight: 700 }}>{formatPaiseINR(csvPreview.creditPaise)}</div>
                </div>
              </div>
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {csvPreview.sampleRows.map((row, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: '0.78rem' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                      {row.date} · {row.account} · {row.desc}
                    </span>
                    <span className="amt-cell" style={{ fontWeight: 600 }}>{formatPaiseINR(toPaise(row.amount))}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {uploadResult && (
            <div className="mh-card" style={{ padding: 14, background: 'var(--income-tint)', color: 'var(--income)' }}>
              <div style={{ fontWeight: 700 }}>{uploadResult.message}</div>
              <div className="type-caption" style={{ color: 'inherit', marginTop: 4 }}>
                {uploadResult.new_transactions_added} entries · {uploadResult.date_min} → {uploadResult.date_max}
              </div>
            </div>
          )}
        </form>
      </Drawer>

      {/* Manage Accounts Drawer */}
      <Drawer
        open={showManageAccounts}
        onClose={() => {
          setShowManageAccounts(false);
          setEditingAccountId(null);
        }}
        title={t('manageAccounts')}
        maxWidth={680}
      >
        {accountsListQ.isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} height={48} />
            ))}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(accountsListQ.data || []).map((acc) => {
              const isEditing = editingAccountId === acc.id;
              return (
                <div key={acc.id} className="mh-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{acc.full_name}</div>
                      {!isEditing && (
                        <div className="type-caption">
                          {acc.gujarati_name || '—'} · {acc.business_stream || '—'}
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Badge tone={accountTypeTone(acc.root_type)}>{acc.root_type}</Badge>
                      {!isEditing && (
                        <IconButton
                          label={t('edit')}
                          onClick={() => {
                            setEditingAccountId(acc.id);
                            setEditGujaratiName(acc.gujarati_name || '');
                            setEditBusinessStream(acc.business_stream || '');
                          }}
                        >
                          <Edit3 size={14} />
                        </IconButton>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                      <div style={{ flex: 1, minWidth: 160 }}>
                        <Input label="Label" value={editGujaratiName} onChange={(e) => setEditGujaratiName(e.target.value)} />
                      </div>
                      <div style={{ flex: 1, minWidth: 160 }}>
                        <Input label="Stream" value={editBusinessStream} onChange={(e) => setEditBusinessStream(e.target.value)} />
                      </div>
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<Save size={14} />}
                        loading={updateAccMut.isPending}
                        onClick={async () => {
                          await updateAccMut.mutateAsync({
                            accountId: acc.id,
                            gujarati_name: editGujaratiName,
                            business_stream: editBusinessStream,
                          });
                          setEditingAccountId(null);
                          showToast(t('save') + ' ✓');
                        }}
                      >
                        {t('save')}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Drawer>

      {/* Typed Confirmation Dialog for Clear All */}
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

      <LoadingOverlay
        open={uploadLoading || resetLoading}
        label={resetLoading ? t('clearingProgress') : t('uploadingProgress')}
      />
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Briefcase,
  ChevronRight,
  Search,
  Printer,
  CheckCircle2,
  Clock,
  LayoutGrid,
  Table as TableIcon,
  UserCheck,
  TrendingUp,
  Calculator,
  Edit3,
  BookOpen,
  Coins,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { useIsMobile } from '../hooks/useMediaQuery';
import { businessApi, formatApiError, type Business, type BusinessRecord } from '../api';
import {
  useBusinessesQuery,
  useUsersQuery,
  useBusinessRecordsQuery,
  useBusinessInvestmentsQuery,
  useCreateBusinessMutation,
  useDeleteBusinessMutation,
  useSaveBusinessRecordMutation,
  useDeleteBusinessRecordMutation,
  useSaveInvestmentMutation,
  useDeleteInvestmentMutation,
  prefetchBusinessDetail,
} from '../hooks/useLedgerQueries';
import { queryClient, queryKeys } from '../lib/queryClient';
import {
  exportToCSV,
  formatDisplayDate,
  formatINR,
  formatRelativeTime,
} from '../lib/format';
import { formatPaiseINR, toPaise } from '../lib/money';
import { isSnapshotDirty } from '../lib/dirtyState';
import { getIstTodayIso } from '../lib/dateInput';
import { Button, IconButton } from '../components/ui/Button';
import {
  AmountInput,
  ChipSelector,
  DatePickerWithPresets,
  Input,
  SearchableCombobox,
  Select,
} from '../components/ui/FormControls';
import { Badge } from '../components/ui/Badge';
import { KpiTile } from '../components/ui/KpiTile';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { DataTable, type ColumnDef } from '../components/ui/DataTable';
import { VoucherCard } from '../components/ui/VoucherCard';
import { Drawer } from '../components/ui/Drawer';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DropdownMenu } from '../components/ui/DropdownMenu';
import { InlineBanner } from '../components/ui/Banner';
import { PageSkeleton } from '../components/ui/Skeleton';
import { BarComparisonChart, WaterfallChart } from '../components/ui/Charts';
import { BrandLogo } from '../components/ui/BrandLogo';
import EmptyState from '../components/ui/EmptyState';

type AccountantTab = 'ledger' | 'pl_statement' | 'capital' | 'ratios';

export default function BusinessPage() {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const { t, language } = useLanguage();
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();

  const bizIdParam = searchParams.get('biz');
  const selectedBizId = bizIdParam ? parseInt(bizIdParam, 10) : null;

  const businessesQ = useBusinessesQuery();
  const usersQ = useUsersQuery();
  const recordsQ = useBusinessRecordsQuery(selectedBizId);
  const investmentsQ = useBusinessInvestmentsQuery(selectedBizId);

  const businesses = businessesQ.data || [];
  const allUsers = usersQ.data || [];
  const currentBiz = selectedBizId
    ? businesses.find((b) => b.id === selectedBizId) || null
    : null;
  const records = recordsQ.data || [];
  const investments = investmentsQ.data || [];

  // Mutations
  const createBizMut = useCreateBusinessMutation();
  const deleteBizMut = useDeleteBusinessMutation();
  const saveRecordMut = useSaveBusinessRecordMutation(selectedBizId || 0);
  const deleteRecordMut = useDeleteBusinessRecordMutation(selectedBizId || 0);
  const saveInvMut = useSaveInvestmentMutation(selectedBizId || 0);
  const deleteInvMut = useDeleteInvestmentMutation(selectedBizId || 0);

  // Controls
  const [activeTab, setActiveTab] = useState<AccountantTab>('ledger');
  const [searchQuery, setSearchQuery] = useState('');
  const [periodFilter, setPeriodFilter] = useState<
    'all' | '30days' | '6months' | 'fy_current' | 'fy_prev'
  >('all');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'table'
  );

  useEffect(() => {
    setViewMode(isMobile ? 'cards' : 'table');
  }, [isMobile]);

  // Drawers & Dialogs
  const [showBizDrawer, setShowBizDrawer] = useState(false);
  const [showRecordDrawer, setShowRecordDrawer] = useState(false);
  const [inspectRecord, setInspectRecord] = useState<
    (BusinessRecord & { profit: number; margin: number; voucher: string; particulars: string; mode: string; status: string }) | null
  >(null);
  const [showInvDrawer, setShowInvDrawer] = useState(false);
  const [showAddColumnDrawer, setShowAddColumnDrawer] = useState(false);
  const [confirmDeleteBiz, setConfirmDeleteBiz] = useState<Business | null>(null);
  const [confirmDeleteRecId, setConfirmDeleteRecId] = useState<number | null>(null);
  const [confirmDeleteInvId, setConfirmDeleteInvId] = useState<number | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState<(() => void) | null>(null);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [invError, setInvError] = useState<string | null>(null);

  // Create business state
  const [bizName, setBizName] = useState('');
  const [bizDesc, setBizDesc] = useState('');
  const [bizManagerId, setBizManagerId] = useState('');
  const [initialBizSnap, setInitialBizSnap] = useState<Record<string, unknown> | null>(null);
  const [bizError, setBizError] = useState<string | null>(null);

  // Voucher form state
  const [editingRecordId, setEditingRecordId] = useState<number | null>(null);
  const [bizDate, setBizDate] = useState(() => getIstTodayIso());
  const [bizVoucherNo, setBizVoucherNo] = useState('');
  const [bizParticulars, setBizParticulars] = useState('');
  const [bizPaymentMode, setBizPaymentMode] = useState('રોકડ (Cash)');
  const [bizStatus, setBizStatus] = useState<'ચૂકવેલ' | 'બાકી'>('ચૂકવેલ');
  const [bizRevenue, setBizRevenue] = useState('');
  const [bizCost, setBizCost] = useState('');
  const [bizExpenses, setBizExpenses] = useState('');
  const [customFields, setCustomFields] = useState<{ key: string; value: string }[]>([]);
  const [globalCustomValues, setGlobalCustomValues] = useState<Record<string, string>>({});
  const [initialRecordSnap, setInitialRecordSnap] = useState<Record<string, unknown> | null>(null);
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldValue, setNewFieldValue] = useState('');
  const [newGlobalColumnName, setNewGlobalColumnName] = useState('');
  const [colSaving, setColSaving] = useState(false);

  // Investment form state
  const [invPersonName, setInvPersonName] = useState('');
  const [invDate, setInvDate] = useState(() => getIstTodayIso());
  const [invAmount, setInvAmount] = useState('');
  const [invType, setInvType] = useState<'INVESTMENT' | 'WITHDRAWAL'>('INVESTMENT');
  const [initialInvSnap, setInitialInvSnap] = useState<Record<string, unknown> | null>(null);

  const isBizDirty = useMemo(
    () => isSnapshotDirty(initialBizSnap, { name: bizName, desc: bizDesc, managerId: bizManagerId }),
    [initialBizSnap, bizName, bizDesc, bizManagerId]
  );

  const isVoucherDirty = useMemo(
    () =>
      isSnapshotDirty(
        initialRecordSnap,
        {
          date: bizDate,
          voucherNo: bizVoucherNo,
          particulars: bizParticulars,
          paymentMode: bizPaymentMode,
          status: bizStatus,
          revenue: bizRevenue,
          cost: bizCost,
          expenses: bizExpenses,
          customFields,
          globalCustomValues,
        },
        { ignoreKeys: ['voucherNo'], numericKeys: ['revenue', 'cost', 'expenses'] }
      ),
    [
      initialRecordSnap,
      bizDate,
      bizVoucherNo,
      bizParticulars,
      bizPaymentMode,
      bizStatus,
      bizRevenue,
      bizCost,
      bizExpenses,
      customFields,
      globalCustomValues,
    ]
  );

  const isInvDirty = useMemo(
    () =>
      isSnapshotDirty(
        initialInvSnap,
        { personName: invPersonName, date: invDate, amount: invAmount, type: invType },
        { numericKeys: ['amount'] }
      ),
    [initialInvSnap, invPersonName, invDate, invAmount, invType]
  );

  const canManage = isAdmin || currentBiz?.manager_id === user?.id;
  const selectBiz = (b: Business) => setSearchParams({ biz: b.id.toString() });
  const clearBiz = () => setSearchParams({});

  // Processed records
  const processedRecords = useMemo(() => {
    let result = records.map((rec) => {
      const profit = rec.revenue - (rec.cost + rec.expenses);
      const margin = rec.revenue > 0 ? (profit / rec.revenue) * 100 : 0;
      const voucher = rec.custom_data?.voucher_no || `VCH-${rec.id}`;
      const particulars = rec.custom_data?.particulars || '';
      const mode = rec.custom_data?.payment_mode || 'રોકડ (Cash)';
      const status = rec.custom_data?.status || 'ચૂકવેલ';

      return {
        ...rec,
        profit,
        margin,
        voucher,
        particulars,
        mode,
        status,
      };
    });

    const now = new Date();
    if (periodFilter === '30days') {
      const d30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      result = result.filter((r) => new Date(r.date) >= d30);
    } else if (periodFilter === '6months') {
      const m6 = new Date(now.getFullYear(), now.getMonth() - 6, 1);
      result = result.filter((r) => new Date(r.date) >= m6);
    } else if (periodFilter === 'fy_current') {
      const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      const fyStart = new Date(startYear, 3, 1);
      result = result.filter((r) => new Date(r.date) >= fyStart);
    } else if (periodFilter === 'fy_prev') {
      const startYear = (now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1) - 1;
      const fyStart = new Date(startYear, 3, 1);
      const fyEnd = new Date(startYear + 1, 2, 31, 23, 59, 59);
      result = result.filter((r) => {
        const d = new Date(r.date);
        return d >= fyStart && d <= fyEnd;
      });
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (r) =>
          r.voucher.toLowerCase().includes(q) ||
          r.particulars.toLowerCase().includes(q) ||
          r.mode.toLowerCase().includes(q) ||
          r.status.toLowerCase().includes(q) ||
          r.date.includes(q) ||
          r.revenue.toString().includes(q) ||
          r.cost.toString().includes(q)
      );
    }

    return result;
  }, [records, periodFilter, searchQuery]);

  // Aggregate metrics (unchanged business math)
  const totalRev = processedRecords.reduce((s, r) => s + r.revenue, 0);
  const totalPurchases = processedRecords.reduce((s, r) => s + r.cost, 0);
  const totalOperatingExp = processedRecords.reduce((s, r) => s + r.expenses, 0);
  const grossProfit = totalRev - totalPurchases;
  const grossMargin = totalRev > 0 ? (grossProfit / totalRev) * 100 : 0;
  const netProfit = totalRev - (totalPurchases + totalOperatingExp);
  const netMargin = totalRev > 0 ? (netProfit / totalRev) * 100 : 0;
  const opexRatio = totalRev > 0 ? (totalOperatingExp / totalRev) * 100 : 0;
  const avgMonthlyRev = processedRecords.length > 0 ? totalRev / processedRecords.length : 0;
  const maxMonthRevRecord =
    processedRecords.length > 0
      ? [...processedRecords].sort((a, b) => b.revenue - a.revenue)[0]
      : null;

  const totalInvested = investments
    .filter((i) => i.type === 'INVESTMENT')
    .reduce((s, i) => s + i.amount, 0);
  const totalWithdrawn = investments
    .filter((i) => i.type === 'WITHDRAWAL')
    .reduce((s, i) => s + i.amount, 0);
  const netCapitalInHand = totalInvested - totalWithdrawn;
  const totalWorkingBalance = netCapitalInHand + netProfit;

  const partnerBreakdown = useMemo(() => {
    const map: Record<string, { invested: number; withdrawn: number }> = {};
    investments.forEach((inv) => {
      if (!map[inv.person_name]) map[inv.person_name] = { invested: 0, withdrawn: 0 };
      if (inv.type === 'INVESTMENT') map[inv.person_name].invested += inv.amount;
      else map[inv.person_name].withdrawn += inv.amount;
    });
    return Object.entries(map).map(([name, data]) => ({
      name,
      invested: data.invested,
      withdrawn: data.withdrawn,
      net: data.invested - data.withdrawn,
    }));
  }, [investments]);

  const sparklineSales = useMemo(
    () => [...processedRecords].reverse().slice(-8).map((r) => r.revenue),
    [processedRecords]
  );
  const sparklineProfit = useMemo(
    () => [...processedRecords].reverse().slice(-8).map((r) => r.profit),
    [processedRecords]
  );

  // Handlers
  const openAddBusinessDrawer = () => {
    setBizName('');
    setBizDesc('');
    setBizManagerId('');
    setBizError(null);
    setInitialBizSnap({ name: '', desc: '', managerId: '' });
    setShowBizDrawer(true);
  };

  const submitCreateBusiness = async () => {
    if (!isAdmin) return;
    if (!bizName.trim()) {
      setBizError(t('requiredField'));
      return;
    }
    setBizError(null);
    try {
      const created = await createBizMut.mutateAsync({
        name: bizName.trim(),
        description: bizDesc.trim() || undefined,
        manager_id: bizManagerId ? parseInt(bizManagerId, 10) : undefined,
      });
      setBizName('');
      setBizDesc('');
      setBizManagerId('');
      setInitialBizSnap(null);
      setShowBizDrawer(false);
      selectBiz(created);
      showToast(`${created.name} ${t('savedLabel')}`);
    } catch (err: any) {
      const msg = formatApiError(err, t);
      setBizError(msg);
      showToast(msg, 'error', { retryLabel: t('retry'), onRetry: () => void submitCreateBusiness() });
    }
  };

  const handleCreateBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitCreateBusiness();
  };

  const requestCloseBizDrawer = () => {
    if (isBizDirty && !createBizMut.isPending) {
      setShowDiscardConfirm(() => () => {
        setInitialBizSnap(null);
        setBizError(null);
        setShowBizDrawer(false);
      });
      return;
    }
    setInitialBizSnap(null);
    setBizError(null);
    setShowBizDrawer(false);
  };

  const handleConfirmDeleteBiz = async () => {
    if (!confirmDeleteBiz) return;
    const removedName = confirmDeleteBiz.name;
    try {
      await deleteBizMut.mutateAsync(confirmDeleteBiz.id);
      if (selectedBizId === confirmDeleteBiz.id) clearBiz();
      setConfirmDeleteBiz(null);
      showToast(`${removedName} — ${t('delete')}`);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const handleOpenAddRecord = () => {
    const today = getIstTodayIso();
    const vNo = `VCH-${Math.floor(1000 + Math.random() * 9000)}`;
    setEditingRecordId(null);
    setBizDate(today);
    setBizVoucherNo(vNo);
    setBizParticulars('');
    setBizPaymentMode('રોકડ (Cash)');
    setBizStatus('ચૂકવેલ');
    setBizRevenue('');
    setBizCost('');
    setBizExpenses('');
    setCustomFields([]);
    setGlobalCustomValues({});
    setInitialRecordSnap({
      date: today,
      voucherNo: vNo,
      particulars: '',
      paymentMode: 'રોકડ (Cash)',
      status: 'ચૂકવેલ',
      revenue: '',
      cost: '',
      expenses: '',
      customFields: [],
      globalCustomValues: {},
    });
    setRecordError(null);
    setShowRecordDrawer(true);
  };

  const handleOpenEditRecord = (rec: BusinessRecord) => {
    const cData = rec.custom_data || {};
    const vNo = cData.voucher_no || `VCH-${rec.id}`;
    const part = cData.particulars || '';
    const mode = cData.payment_mode || 'રોકડ (Cash)';
    const st: 'ચૂકવેલ' | 'બાકી' = cData.status === 'બાકી' ? 'બાકી' : 'ચૂકવેલ';
    const revStr = rec.revenue ? rec.revenue.toString() : '';
    const costStr = rec.cost ? rec.cost.toString() : '';
    const expStr = rec.expenses ? rec.expenses.toString() : '';

    const globals: Record<string, string> = {};
    currentBiz?.custom_columns?.forEach((col) => {
      if (cData[col] !== undefined) globals[col] = String(cData[col]);
    });

    const reserved = new Set([
      'voucher_no',
      'particulars',
      'payment_mode',
      'status',
      ...(currentBiz?.custom_columns || []),
    ]);
    const extras: { key: string; value: string }[] = [];
    Object.keys(cData).forEach((k) => {
      if (!reserved.has(k)) extras.push({ key: k, value: String(cData[k]) });
    });

    setEditingRecordId(rec.id);
    setBizDate(rec.date);
    setBizRevenue(revStr);
    setBizCost(costStr);
    setBizExpenses(expStr);
    setBizVoucherNo(vNo);
    setBizParticulars(part);
    setBizPaymentMode(mode);
    setBizStatus(st);
    setGlobalCustomValues(globals);
    setCustomFields(extras);
    setInitialRecordSnap({
      date: rec.date,
      voucherNo: vNo,
      particulars: part,
      paymentMode: mode,
      status: st,
      revenue: revStr,
      cost: costStr,
      expenses: expStr,
      customFields: extras,
      globalCustomValues: globals,
    });
    setRecordError(null);
    setShowRecordDrawer(true);
  };

  const handleSaveRecord = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!currentBiz) return;

    if (!bizDate) {
      setRecordError(t('requiredField'));
      return;
    }

    const revPaise = toPaise(bizRevenue || '0');
    const costPaise = toPaise(bizCost || '0');
    const expPaise = toPaise(bizExpenses || '0');
    if (revPaise === 0 && costPaise === 0 && expPaise === 0) {
      setRecordError(t('amountInvalid'));
      return;
    }
    setRecordError(null);

    const customDataObj: Record<string, any> = {
      voucher_no: bizVoucherNo.trim() || `VCH-${Math.floor(1000 + Math.random() * 9000)}`,
      particulars: bizParticulars.trim(),
      payment_mode: bizPaymentMode,
      status: bizStatus,
    };

    currentBiz.custom_columns?.forEach((col) => {
      const val = globalCustomValues[col]?.trim();
      if (val) {
        const num = parseFloat(val);
        customDataObj[col] = Number.isNaN(num) ? val : num;
      }
    });
    customFields.forEach((f) => {
      const k = f.key.trim();
      if (k) {
        const num = parseFloat(f.value);
        customDataObj[k] = Number.isNaN(num) ? f.value : num;
      }
    });

    try {
      const savedVNo = String(customDataObj.voucher_no);
      const netProfitPaise = revPaise - (costPaise + expPaise);
      await saveRecordMut.mutateAsync({
        business_id: currentBiz.id,
        date: bizDate,
        cost: costPaise / 100,
        revenue: revPaise / 100,
        expenses: expPaise / 100,
        custom_data: customDataObj,
      });
      setInitialRecordSnap(null);
      setShowRecordDrawer(false);
      showToast(`${savedVNo} ${t('savedLabel')} · ${formatPaiseINR(netProfitPaise, { showSign: true })}`);
    } catch (err: any) {
      const msg = formatApiError(err, t);
      setRecordError(msg);
      showToast(msg, 'error', { retryLabel: t('retry'), onRetry: () => void handleSaveRecord() });
    }
  };

  const handleConfirmDeleteRecord = async () => {
    if (!confirmDeleteRecId || !currentBiz) return;
    const deletedBackup = records.find((r) => r.id === confirmDeleteRecId);
    const deletedProc = processedRecords.find((r) => r.id === confirmDeleteRecId);
    try {
      await deleteRecordMut.mutateAsync(confirmDeleteRecId);
      setConfirmDeleteRecId(null);
      if (inspectRecord?.id === confirmDeleteRecId) setInspectRecord(null);
      showToast(
        `${deletedProc?.voucher || t('colVoucher')} (${formatPaiseINR(toPaise(deletedProc?.revenue || deletedProc?.cost || deletedProc?.expenses || 0))}) — ${t('delete')}`,
        'success',
        deletedBackup
          ? {
              actionLabel: t('undo'),
              onAction: async () => {
                await saveRecordMut.mutateAsync({
                  business_id: currentBiz.id,
                  date: deletedBackup.date,
                  cost: deletedBackup.cost,
                  revenue: deletedBackup.revenue,
                  expenses: deletedBackup.expenses,
                  custom_data: deletedBackup.custom_data,
                });
              },
            }
          : undefined
      );
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const openNewInvDrawer = () => {
    const today = getIstTodayIso();
    setInvPersonName('');
    setInvDate(today);
    setInvAmount('');
    setInvType('INVESTMENT');
    setInvError(null);
    setInitialInvSnap({ personName: '', date: today, amount: '', type: 'INVESTMENT' });
    setShowInvDrawer(true);
  };

  const requestCloseInvDrawer = () => {
    if (isInvDirty && !saveInvMut.isPending) {
      setShowDiscardConfirm(() => () => {
        setInitialInvSnap(null);
        setInvError(null);
        setShowInvDrawer(false);
      });
      return;
    }
    setInitialInvSnap(null);
    setInvError(null);
    setShowInvDrawer(false);
  };

  const handleAddGlobalColumn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentBiz || !newGlobalColumnName.trim()) return;
    setColSaving(true);
    try {
      const updatedCols = [...(currentBiz.custom_columns || []), newGlobalColumnName.trim()];
      const updatedBiz = await businessApi.updateColumns(currentBiz.id, updatedCols);
      queryClient.setQueryData<Business[]>(queryKeys.businesses, (old) =>
        (old || []).map((b) => (b.id === updatedBiz.id ? updatedBiz : b))
      );
      setShowAddColumnDrawer(false);
      setNewGlobalColumnName('');
      showToast(`${updatedCols[updatedCols.length - 1]} ✓`);
    } catch {
      showToast(t('errorRetry'), 'error');
    } finally {
      setColSaving(false);
    }
  };

  const handleSaveInvestment = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!currentBiz) return;
    const amtPaise = toPaise(invAmount || '0');
    if (!invPersonName.trim()) {
      setInvError(t('requiredField'));
      return;
    }
    if (amtPaise <= 0) {
      setInvError(t('amountInvalid'));
      return;
    }
    setInvError(null);
    try {
      await saveInvMut.mutateAsync({
        business_id: currentBiz.id,
        person_name: invPersonName.trim(),
        date: invDate,
        amount: amtPaise / 100,
        type: invType,
      });
      setInvPersonName('');
      setInvAmount('');
      setInitialInvSnap(null);
      setShowInvDrawer(false);
      showToast(`${invPersonName.trim()} · ${formatPaiseINR(amtPaise)} ${t('savedLabel')}`);
    } catch (err: any) {
      const msg = formatApiError(err, t);
      setInvError(msg);
      showToast(msg, 'error', { retryLabel: t('retry'), onRetry: () => void handleSaveInvestment() });
    }
  };

  const handleConfirmDeleteInv = async () => {
    if (!confirmDeleteInvId) return;
    const removedInv = investments.find((i) => i.id === confirmDeleteInvId);
    try {
      await deleteInvMut.mutateAsync(confirmDeleteInvId);
      setConfirmDeleteInvId(null);
      showToast(
        removedInv
          ? `${removedInv.person_name} (${formatPaiseINR(toPaise(removedInv.amount))}) — ${t('delete')}`
          : t('delete')
      );
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  // Ledger table columns (8 essential default + optional columns)
  type ProcessedRec = (typeof processedRecords)[number];
  const ledgerColumns = useMemo<ColumnDef<ProcessedRec>[]>(() => {
    const cols: ColumnDef<ProcessedRec>[] = [
      {
        key: 'date',
        header: t('colDate'),
        sortValue: (r) => r.date,
        render: (r) => <span style={{ fontWeight: 600 }}>{formatDisplayDate(r.date, language)}</span>,
        footerRender: () => <span>{t('totalsRow')}</span>,
      },
      {
        key: 'voucher',
        header: t('colVoucher'),
        sortValue: (r) => r.voucher,
        render: (r) => <Badge tone="neutral">{r.voucher}</Badge>,
      },
      {
        key: 'particulars',
        header: t('colParticulars'),
        sortValue: (r) => r.particulars,
        render: (r) => (
          <span style={{ color: 'var(--text-secondary)', maxWidth: 220, display: 'inline-block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {r.particulars || '—'}
          </span>
        ),
      },
      {
        key: 'revenue',
        header: t('colSales'),
        align: 'right',
        sortValue: (r) => r.revenue,
        render: (r) => (
          <span className="amt-cell text-credit" style={{ fontWeight: 600 }}>
            {r.revenue > 0 ? formatPaiseINR(toPaise(r.revenue)) : '–'}
          </span>
        ),
        footerRender: (rows) => (
          <span className="amt-cell text-credit">
            {formatPaiseINR(rows.reduce((s, r) => s + toPaise(r.revenue), 0))}
          </span>
        ),
      },
      {
        key: 'cost',
        header: t('colPurchase'),
        align: 'right',
        sortValue: (r) => r.cost,
        render: (r) => (
          <span className="amt-cell">
            {r.cost > 0 ? formatPaiseINR(toPaise(r.cost)) : '–'}
          </span>
        ),
        footerRender: (rows) => (
          <span className="amt-cell">{formatPaiseINR(rows.reduce((s, r) => s + toPaise(r.cost), 0))}</span>
        ),
      },
      {
        key: 'expenses',
        header: t('colExpense'),
        align: 'right',
        sortValue: (r) => r.expenses,
        render: (r) => (
          <span className="amt-cell text-debit">
            {r.expenses > 0 ? formatPaiseINR(toPaise(r.expenses)) : '–'}
          </span>
        ),
        footerRender: (rows) => (
          <span className="amt-cell text-debit">
            {formatPaiseINR(rows.reduce((s, r) => s + toPaise(r.expenses), 0))}
          </span>
        ),
      },
      {
        key: 'profit',
        header: t('colNetProfit'),
        align: 'right',
        sortValue: (r) => r.profit,
        render: (r) => (
          <span
            className="amt-cell"
            style={{ fontWeight: 700, color: r.profit >= 0 ? 'var(--income)' : 'var(--expense)' }}
          >
            {formatPaiseINR(toPaise(r.profit), { showSign: true })}
          </span>
        ),
        footerRender: (rows) => {
          const sumPaise = rows.reduce((s, r) => s + toPaise(r.profit), 0);
          return (
            <span className="amt-cell" style={{ color: sumPaise >= 0 ? 'var(--income)' : 'var(--expense)' }}>
              {formatPaiseINR(sumPaise, { showSign: true })}
            </span>
          );
        },
      },
      {
        key: 'mode',
        header: t('colMode'),
        defaultHidden: true,
        render: (r) => <span className="type-caption">{r.mode}</span>,
      },
      ...(currentBiz?.custom_columns || []).map(
        (col): ColumnDef<ProcessedRec> => ({
          key: `custom-${col}`,
          header: col,
          align: 'right',
          defaultHidden: true,
          render: (r) => (
            <span className="tabular-nums">
              {r.custom_data?.[col] !== undefined ? String(r.custom_data[col]) : '—'}
            </span>
          ),
        })
      ),
      {
        key: 'status',
        header: t('colStatus'),
        sortValue: (r) => r.status,
        render: (r) => {
          const verified = r.status === 'ચૂકવેલ';
          return (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Badge tone={verified ? 'income' : 'liability'}>
                {verified ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                {verified ? t('statusPaid') : t('statusPending')}
              </Badge>
              {canManage && (
                <DropdownMenu
                  items={[
                    {
                      label: t('edit'),
                      icon: <Edit3 size={14} />,
                      onClick: () => handleOpenEditRecord(r),
                    },
                    {
                      label: t('delete'),
                      icon: <Trash2 size={14} />,
                      danger: true,
                      onClick: () => setConfirmDeleteRecId(r.id),
                    },
                  ]}
                />
              )}
            </div>
          );
        },
      },
    ];
    return cols;
  }, [t, language, currentBiz?.custom_columns, canManage]);

  const modalRevNum = parseFloat(bizRevenue) || 0;
  const modalCostNum = parseFloat(bizCost) || 0;
  const modalExpNum = parseFloat(bizExpenses) || 0;
  const modalNetProfit = modalRevNum - (modalCostNum + modalExpNum);
  const modalMargin = modalRevNum > 0 ? ((modalNetProfit / modalRevNum) * 100).toFixed(1) : '0.0';

  if (businessesQ.isLoading) {
    return <PageSkeleton cards={3} rows={4} />;
  }

  // ═══════ VIEW 1: BUSINESS PORTAL ═══════
  if (!currentBiz) {
    return (
      <div className="page-stack animate-fade-in">
        <div className="toolbar-row">
          <div>
            <h1 className="type-h1">{t('businessPortalTitle')}</h1>
            <p className="type-caption">{t('businessPortalSubtitle')}</p>
          </div>
          {isAdmin && (
            <Button variant="primary" leftIcon={<Plus size={16} />} onClick={openAddBusinessDrawer}>
              {t('addBusiness')}
            </Button>
          )}
        </div>

        {businesses.length === 0 ? (
          <div className="mh-card">
            <EmptyState
              icon={Briefcase}
              message={t('noResults')}
              actionLabel={isAdmin ? t('addBusiness') : undefined}
              onAction={isAdmin ? openAddBusinessDrawer : undefined}
            />
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 310px), 1fr))',
              gap: 16,
            }}
          >
            {businesses.map((biz) => {
              const manager = allUsers.find((u) => u.id === biz.manager_id);
              const isMgr = biz.manager_id === user?.id;
              return (
                <div
                  key={biz.id}
                  className="mh-card mh-card-interactive"
                  onClick={() => selectBiz(biz)}
                  onMouseEnter={() => prefetchBusinessDetail(biz.id)}
                  onFocus={() => prefetchBusinessDetail(biz.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && selectBiz(biz)}
                  style={{
                    padding: 20,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 16,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 'var(--radius-md)',
                          background: 'var(--asset-tint)',
                          color: 'var(--asset)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Briefcase size={20} strokeWidth={1.75} />
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {isMgr && <Badge tone="gold">{t('operator')}</Badge>}
                        {(isAdmin || isMgr) && (
                          <DropdownMenu
                            items={[
                              {
                                label: t('openLedger'),
                                icon: <ChevronRight size={14} />,
                                onClick: () => selectBiz(biz),
                              },
                              {
                                label: t('delete'),
                                icon: <Trash2 size={14} />,
                                danger: true,
                                onClick: () => setConfirmDeleteBiz(biz),
                              },
                            ]}
                          />
                        )}
                      </div>
                    </div>

                    <h3 className="type-h2" style={{ marginTop: 14 }}>
                      {biz.name}
                    </h3>
                    <p className="type-caption" style={{ marginTop: 4, fontSize: '0.84rem' }}>
                      {biz.description || '—'}
                    </p>
                  </div>

                  <div
                    style={{
                      paddingTop: 12,
                      borderTop: '1px solid var(--border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      <UserCheck size={14} color="var(--text-muted)" />
                      <span>
                        {t('operator')}: <strong>{manager ? manager.username : t('allMembers')}</strong>
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--primary)', fontWeight: 600, fontSize: '0.84rem' }}>
                      <span>{t('openLedger')}</span>
                      <ChevronRight size={16} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Add Business Drawer */}
        <Drawer
          open={showBizDrawer}
          onClose={requestCloseBizDrawer}
          title={t('addBusiness')}
          maxWidth={480}
          footer={
            <>
              <Button variant="secondary" onClick={requestCloseBizDrawer}>
                {t('cancel')}
              </Button>
              <Button
                type="button"
                variant="primary"
                loading={createBizMut.isPending}
                onClick={() => void submitCreateBusiness()}
              >
                {t('save')}
              </Button>
            </>
          }
        >
          <form
            onSubmit={handleCreateBusiness}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void submitCreateBusiness();
              }
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            {bizError && <InlineBanner tone="error" message={bizError} />}
            <div className="form-section-title">{t('basicInfo')}</div>
            <Input
              large
              label={t('navBusiness')}
              value={bizName}
              onChange={(e) => setBizName(e.target.value)}
              placeholder="e.g. Keyur Gems"
              required
            />
            <Input
              large
              label={t('particulars')}
              value={bizDesc}
              onChange={(e) => setBizDesc(e.target.value)}
              placeholder="Business type / description"
            />
            <Select
              large
              label={t('operator')}
              value={bizManagerId}
              onChange={(e) => setBizManagerId(e.target.value)}
            >
              <option value="">{t('allMembers')}</option>
              {allUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.username}
                </option>
              ))}
            </Select>
          </form>
        </Drawer>

        <ConfirmDialog
          open={Boolean(confirmDeleteBiz)}
          onClose={() => setConfirmDeleteBiz(null)}
          onConfirm={handleConfirmDeleteBiz}
          title={`${t('delete')} · ${confirmDeleteBiz?.name || ''}`}
          description={`${t('deleteEntryDescPrefix')} "${confirmDeleteBiz?.name || ''}"? ${t('deleteBusinessConfirm')}`}
          confirmLabel={t('delete')}
          cancelLabel={t('cancel')}
          loading={deleteBizMut.isPending}
        />

        <ConfirmDialog
          open={Boolean(showDiscardConfirm)}
          onClose={() => setShowDiscardConfirm(null)}
          onConfirm={() => {
            showDiscardConfirm?.();
            setShowDiscardConfirm(null);
          }}
          title={t('discardTitle')}
          description={t('discardDesc')}
          confirmLabel={t('discardConfirm')}
          cancelLabel={t('keepEditing')}
        />
      </div>
    );
  }

  // ═══════ VIEW 2: BUSINESS LEDGER WORKBENCH ═══════
  return (
    <div className="page-stack animate-fade-in">
      {/* Print Letterhead */}
      <div className="print-only print-letterhead">
        <div className="print-letterhead-brand">
          <BrandLogo size={36} />
          <div>
            <h1>{currentBiz.name}</h1>
            <p>{currentBiz.description || t('brandFull')}</p>
          </div>
        </div>
        <div style={{ textAlign: 'right', fontSize: '8.5pt', color: '#4B5A63' }}>
          <div>{formatDisplayDate(new Date().toISOString().split('T')[0], language)}</div>
          <div>
            {t('operator')}: {allUsers.find((u) => u.id === currentBiz.manager_id)?.username || t('allMembers')}
          </div>
        </div>
      </div>

      {/* Top Header */}
      <div className="toolbar-row no-print">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <Button variant="secondary" size="sm" leftIcon={<ArrowLeft size={15} />} onClick={clearBiz}>
            {t('back')}
          </Button>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1 className="type-h1">{currentBiz.name}</h1>
              <Badge tone="neutral">
                {t('operator')}: {allUsers.find((u) => u.id === currentBiz.manager_id)?.username || t('allMembers')}
              </Badge>
            </div>
            {currentBiz.description && <p className="type-caption">{currentBiz.description}</p>}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {recordsQ.dataUpdatedAt > 0 && (
            <span className="type-caption hide-on-mobile">
              {formatRelativeTime(recordsQ.dataUpdatedAt, language)}
            </span>
          )}
          <IconButton
            label={t('refresh')}
            onClick={() => {
              void recordsQ.refetch();
              void investmentsQ.refetch();
            }}
          >
            <RefreshCw size={16} className={recordsQ.isFetching ? 'animate-spin' : ''} />
          </IconButton>
          <Button variant="secondary" size="sm" leftIcon={<Printer size={15} />} onClick={() => window.print()}>
            <span className="hide-on-mobile">{t('print')}</span>
          </Button>
          {canManage && (
            <Button variant="primary" size="sm" leftIcon={<Plus size={15} />} onClick={handleOpenAddRecord}>
              {t('voucherEntry')}
            </Button>
          )}
        </div>
      </div>

      {recordsQ.isLoading ? (
        <PageSkeleton cards={5} rows={6} />
      ) : (
        <>
          {/* 5 Equal KPI Tiles */}
          <div className="kpi-grid-5">
            <KpiTile
              label={t('monthlySales')}
              value={totalRev}
              deltaLabel={`${processedRecords.length}`}
              deltaTone="income"
              sparkline={sparklineSales}
              subtext={`${t('avgPerVoucher')}: ${formatINR(avgMonthlyRev)}`}
            />
            <KpiTile
              label={t('purchasesCogs')}
              value={totalPurchases}
              deltaLabel={`${grossMargin.toFixed(1)}%`}
              deltaTone="neutral"
              subtext={`${t('grossProfit')}: ${formatINR(grossProfit)}`}
            />
            <KpiTile
              label={t('operatingExpense')}
              value={totalOperatingExp}
              deltaLabel={`${opexRatio.toFixed(1)}%`}
              deltaTone="expense"
              subtext={`${t('operatingExpense')} ratio`}
            />
            <KpiTile
              label={t('netProfit')}
              value={netProfit}
              showSign
              deltaLabel={`${netMargin.toFixed(1)}%`}
              deltaTone={netProfit >= 0 ? 'income' : 'expense'}
              valueColor={netProfit >= 0 ? 'var(--income)' : 'var(--expense)'}
              sparkline={sparklineProfit}
            />
            <KpiTile
              label={t('workingCapital')}
              value={totalWorkingBalance}
              deltaLabel={t('netCapital')}
              deltaTone="asset"
              subtext={`${formatINR(totalInvested)} · ${formatINR(totalWithdrawn)}`}
            />
          </div>

          {/* Scrollable Segmented Tabs */}
          <div className="toolbar-row no-print">
            <SegmentedTabs
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { value: 'ledger', label: t('tabLedger'), icon: <BookOpen size={15} /> },
                { value: 'pl_statement', label: t('tabPL'), icon: <TrendingUp size={15} /> },
                { value: 'capital', label: t('tabCapital'), icon: <Coins size={15} /> },
                { value: 'ratios', label: t('tabAudit'), icon: <Calculator size={15} /> },
              ]}
            />
          </div>

          {/* TAB 1: GENERAL LEDGER */}
          {activeTab === 'ledger' && (
            <div className="page-stack" style={{ gap: 14 }}>
              <div className="mh-card no-print" style={{ padding: 12, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, flex: 1, minWidth: 220 }}>
                  <div style={{ flex: '1 1 220px', maxWidth: 320 }}>
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t('searchVouchers')}
                      leftIcon={<Search size={15} />}
                    />
                  </div>
                  <div style={{ minWidth: 160 }}>
                    <Select value={periodFilter} onChange={(e) => setPeriodFilter(e.target.value as any)}>
                      <option value="all">{t('periodAll')}</option>
                      <option value="30days">{t('period30d')}</option>
                      <option value="6months">{t('period6m')}</option>
                      <option value="fy_current">{t('periodFyCur')}</option>
                      <option value="fy_prev">{t('periodFyPrev')}</option>
                    </Select>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {isAdmin && (
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Plus size={14} />}
                      onClick={() => setShowAddColumnDrawer(true)}
                    >
                      {t('newColumn')}
                    </Button>
                  )}

                  <SegmentedTabs
                    value={viewMode}
                    onChange={setViewMode}
                    options={[
                      { value: 'table', label: t('viewTable'), icon: <TableIcon size={14} /> },
                      { value: 'cards', label: t('viewCards'), icon: <LayoutGrid size={14} /> },
                    ]}
                  />
                </div>
              </div>

              {viewMode === 'table' ? (
                <DataTable
                  rows={processedRecords}
                  columns={ledgerColumns}
                  getRowKey={(r) => r.id}
                  onRowClick={(r) => setInspectRecord(r)}
                  showToolbar
                  columnsLabel={t('columns')}
                  exportLabel={t('exportCsv')}
                  onExport={() =>
                    exportToCSV(
                      `${currentBiz.name}-ledger.csv`,
                      [t('colDate'), t('colVoucher'), t('colParticulars'), t('colSales'), t('colPurchase'), t('colExpense'), t('colNetProfit'), t('colStatus')],
                      processedRecords.map((r) => [
                        r.date,
                        r.voucher,
                        r.particulars,
                        r.revenue,
                        r.cost,
                        r.expenses,
                        r.profit,
                        r.status,
                      ])
                    )
                  }
                  emptyState={
                    <EmptyState
                      icon={BookOpen}
                      message={t('noResults')}
                      actionLabel={canManage ? t('voucherEntry') : undefined}
                      onAction={canManage ? handleOpenAddRecord : undefined}
                    />
                  }
                />
              ) : (
                <>
                  {processedRecords.length === 0 ? (
                    <div className="mh-card">
                      <EmptyState icon={BookOpen} message={t('noResults')} />
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 310px), 1fr))',
                        gap: 14,
                      }}
                    >
                      {processedRecords.map((r) => (
                        <VoucherCard
                          key={r.id}
                          date={r.date}
                          voucherNo={r.voucher}
                          particulars={r.particulars}
                          sales={r.revenue}
                          purchase={r.cost}
                          expense={r.expenses}
                          netProfit={r.profit}
                          marginPct={r.margin}
                          status={r.status}
                          paymentMode={r.mode}
                          salesLabel={t('colSales')}
                          purchaseLabel={t('colPurchase')}
                          expenseLabel={t('colExpense')}
                          netLabel={t('colNetProfit')}
                          verifiedLabel={t('statusPaid')}
                          pendingLabel={t('statusPending')}
                          canManage={canManage}
                          editLabel={t('edit')}
                          deleteLabel={t('delete')}
                          onClick={() => setInspectRecord(r)}
                          onEdit={() => handleOpenEditRecord(r)}
                          onDelete={() => setConfirmDeleteRecId(r.id)}
                        />
                      ))}
                    </div>
                  )}

                  {/* Clean Aligned Totals Bar for Card View */}
                  {processedRecords.length > 0 && (
                    <div
                      className="mh-card"
                      style={{
                        padding: '14px 18px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 12,
                      }}
                    >
                      <span style={{ fontWeight: 700 }}>{t('totalsRow')} ({processedRecords.length})</span>
                      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }} className="tabular-nums">
                        <span className="text-credit" style={{ fontWeight: 700 }}>{formatINR(totalRev)}</span>
                        <span style={{ fontWeight: 600 }}>{formatINR(totalPurchases)}</span>
                        <span className="text-debit" style={{ fontWeight: 600 }}>{formatINR(totalOperatingExp)}</span>
                        <span style={{ fontWeight: 800, color: netProfit >= 0 ? 'var(--income)' : 'var(--expense)' }}>
                          {formatINR(netProfit, { showSign: true })}
                        </span>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 2: PROFIT & LOSS */}
          {activeTab === 'pl_statement' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 16 }}>
              <div className="mh-card" style={{ padding: 20 }}>
                <h3 className="type-h2" style={{ marginBottom: 12 }}>{t('tabPL')}</h3>
                <BarComparisonChart
                  data={[...processedRecords]
                    .reverse()
                    .slice(-8)
                    .map((r) => ({
                      label: formatDisplayDate(r.date, language).slice(0, 6),
                      income: r.revenue,
                      expense: r.cost + r.expenses,
                    }))}
                />
              </div>

              <div className="mh-card" style={{ padding: 20 }}>
                <h3 className="type-h2" style={{ marginBottom: 14 }}>{t('grossProfit')} & {t('netProfit')}</h3>
                <WaterfallChart
                  steps={[
                    { label: t('monthlySales'), value: totalRev, tone: 'income' },
                    { label: t('purchasesCogs'), value: totalPurchases, tone: 'expense' },
                    { label: t('grossProfit'), value: grossProfit, tone: 'neutral' },
                    { label: t('operatingExpense'), value: totalOperatingExp, tone: 'expense' },
                    { label: t('netProfit'), value: netProfit, tone: 'neutral' },
                  ]}
                />
              </div>
            </div>
          )}

          {/* TAB 3: CAPITAL & INVESTMENT */}
          {activeTab === 'capital' && (
            <div className="page-stack">
              <div className="toolbar-row">
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                  <Badge tone="income">{t('invested')}: {formatINR(totalInvested)}</Badge>
                  <Badge tone="expense">{t('withdrawn')}: {formatINR(totalWithdrawn)}</Badge>
                  <Badge tone="asset">{t('netCapital')}: {formatINR(netCapitalInHand)}</Badge>
                </div>
                {canManage && (
                  <Button variant="primary" size="sm" leftIcon={<Plus size={15} />} onClick={openNewInvDrawer}>
                    {t('addCapitalEntry')}
                  </Button>
                )}
              </div>

              {partnerBreakdown.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                  {partnerBreakdown.map((p) => (
                    <div key={p.name} className="mh-card" style={{ padding: 16 }}>
                      <div style={{ fontWeight: 700, marginBottom: 6 }}>{p.name}</div>
                      <div className="type-caption tabular-nums">
                        {t('invested')}: {formatINR(p.invested)} · {t('withdrawn')}: {formatINR(p.withdrawn)}
                      </div>
                      <div className="tabular-nums" style={{ marginTop: 6, fontWeight: 800, color: p.net >= 0 ? 'var(--income)' : 'var(--expense)' }}>
                        {formatINR(p.net, { showSign: true })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <DataTable
                rows={investments}
                getRowKey={(i) => i.id}
                columns={[
                  {
                    key: 'date',
                    header: t('colDate'),
                    sortValue: (i) => i.date,
                    render: (i) => formatDisplayDate(i.date, language),
                  },
                  {
                    key: 'person',
                    header: t('operator'),
                    sortValue: (i) => i.person_name,
                    render: (i) => <span style={{ fontWeight: 600 }}>{i.person_name}</span>,
                  },
                  {
                    key: 'type',
                    header: t('accountType'),
                    render: (i) => (
                      <Badge tone={i.type === 'INVESTMENT' ? 'income' : 'expense'}>
                        {i.type === 'INVESTMENT' ? t('invested') : t('withdrawn')}
                      </Badge>
                    ),
                  },
                  {
                    key: 'amount',
                    header: t('balance'),
                    align: 'right',
                    sortValue: (i) => i.amount,
                    render: (i) => (
                      <span className={`tabular-nums ${i.type === 'INVESTMENT' ? 'text-credit' : 'text-debit'}`} style={{ fontWeight: 700 }}>
                        {formatINR(i.type === 'INVESTMENT' ? i.amount : -i.amount, { showSign: true })}
                      </span>
                    ),
                  },
                  {
                    key: 'act',
                    header: '',
                    align: 'right',
                    render: (i) =>
                      canManage ? (
                        <DropdownMenu
                          items={[
                            {
                              label: t('delete'),
                              icon: <Trash2 size={14} />,
                              danger: true,
                              onClick: () => setConfirmDeleteInvId(i.id),
                            },
                          ]}
                        />
                      ) : null,
                  },
                ]}
                emptyState={<EmptyState icon={Coins} message={t('noResults')} />}
              />
            </div>
          )}

          {/* TAB 4: AUDIT TRAIL & RATIOS */}
          {activeTab === 'ratios' && (
            <div className="kpi-grid-4">
              <KpiTile label={`${t('netProfit')} ${t('margin')}`} value={netMargin} isCurrency={false} subtext={`${netMargin.toFixed(2)}%`} />
              <KpiTile label={`${t('grossProfit')} ${t('margin')}`} value={grossMargin} isCurrency={false} subtext={`${grossMargin.toFixed(2)}%`} />
              <KpiTile label={t('avgPerVoucher')} value={avgMonthlyRev} subtext={`${processedRecords.length} ${t('entries')}`} />
              <KpiTile
                label={t('monthlySales')}
                value={maxMonthRevRecord?.revenue || 0}
                subtext={maxMonthRevRecord ? formatDisplayDate(maxMonthRevRecord.date, language) : '—'}
              />
            </div>
          )}
        </>
      )}

      {/* Inspect Voucher Drawer */}
      <Drawer
        open={Boolean(inspectRecord)}
        onClose={() => setInspectRecord(null)}
        title={inspectRecord ? `${inspectRecord.voucher} · ${currentBiz.name}` : ''}
        subtitle={inspectRecord ? formatDisplayDate(inspectRecord.date, language) : ''}
        footer={
          canManage && inspectRecord ? (
            <>
              <Button variant="danger" size="sm" leftIcon={<Trash2 size={14} />} onClick={() => setConfirmDeleteRecId(inspectRecord.id)}>
                {t('delete')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Edit3 size={14} />}
                onClick={() => {
                  const rec = inspectRecord;
                  setInspectRecord(null);
                  handleOpenEditRecord(rec);
                }}
              >
                {t('edit')}
              </Button>
            </>
          ) : undefined
        }
      >
        {inspectRecord && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="mh-card" style={{ padding: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <div className="type-caption">{t('colSales')}</div>
                <div className="tabular-nums text-credit" style={{ fontWeight: 700, fontSize: '1.1rem' }}>
                  {formatINR(inspectRecord.revenue)}
                </div>
              </div>
              <div>
                <div className="type-caption">{t('colPurchase')}</div>
                <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '1.1rem' }}>
                  {formatINR(inspectRecord.cost)}
                </div>
              </div>
              <div>
                <div className="type-caption">{t('colExpense')}</div>
                <div className="tabular-nums text-debit" style={{ fontWeight: 700, fontSize: '1.1rem' }}>
                  {formatINR(inspectRecord.expenses)}
                </div>
              </div>
              <div>
                <div className="type-caption">{t('colNetProfit')}</div>
                <div className="tabular-nums" style={{ fontWeight: 800, fontSize: '1.1rem', color: inspectRecord.profit >= 0 ? 'var(--income)' : 'var(--expense)' }}>
                  {formatINR(inspectRecord.profit, { showSign: true })} ({inspectRecord.margin.toFixed(1)}%)
                </div>
              </div>
            </div>

            <div className="mh-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="type-caption">{t('colMode')}</span>
                <span style={{ fontWeight: 600 }}>{inspectRecord.mode}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="type-caption">{t('colStatus')}</span>
                <Badge tone={inspectRecord.status === 'ચૂકવેલ' ? 'income' : 'liability'}>
                  {inspectRecord.status === 'ચૂકવેલ' ? t('statusPaid') : t('statusPending')}
                </Badge>
              </div>
              <div>
                <div className="type-caption">{t('colParticulars')}</div>
                <div style={{ marginTop: 4 }}>{inspectRecord.particulars || '—'}</div>
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Add / Edit Voucher Drawer */}
      <Drawer
        open={showRecordDrawer}
        onClose={() => {
          if (isVoucherDirty && !saveRecordMut.isPending) {
            setShowDiscardConfirm(() => () => {
              setInitialRecordSnap(null);
              setShowRecordDrawer(false);
            });
          } else {
            setInitialRecordSnap(null);
            setShowRecordDrawer(false);
          }
        }}
        title={editingRecordId ? `${t('edit')} · ${bizVoucherNo}` : `${t('voucherEntry')} · ${currentBiz.name}`}
        maxWidth={640}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                if (isVoucherDirty && !saveRecordMut.isPending) {
                  setShowDiscardConfirm(() => () => {
                    setInitialRecordSnap(null);
                    setShowRecordDrawer(false);
                  });
                } else {
                  setInitialRecordSnap(null);
                  setShowRecordDrawer(false);
                }
              }}
            >
              {t('cancel')}
            </Button>
            <Button
              type="submit"
              form="biz-voucher-form"
              variant="primary"
              loading={saveRecordMut.isPending}
            >
              {t('save')}
            </Button>
          </>
        }
      >
        <form
          id="biz-voucher-form"
          onSubmit={handleSaveRecord}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              void handleSaveRecord();
            }
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
        >
          {recordError && <InlineBanner tone="error" message={recordError} />}

          {/* Section 1: Date & Voucher */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="type-overline">1 · {t('colDate')} & {t('colVoucher')}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              <DatePickerWithPresets
                label={t('colDate')}
                value={bizDate}
                onChange={(v) => setBizDate(v)}
                todayLabel={t('today')}
                yesterdayLabel={t('yesterday')}
                required
              />
              <Input
                large
                label={t('colVoucher')}
                value={bizVoucherNo}
                readOnly
                style={{ opacity: 0.78, cursor: 'default' }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label className="mh-label">{t('colStatus')}</label>
              <SegmentedTabs
                value={bizStatus}
                onChange={(v) => setBizStatus(v)}
                options={[
                  { value: 'ચૂકવેલ', label: t('statusPaid') },
                  { value: 'બાકી', label: t('statusPending') },
                ]}
              />
            </div>
          </div>

          {/* Section 2: Amounts */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <div className="type-overline">2 · {t('balance')}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
              <AmountInput
                label={t('colSales')}
                value={bizRevenue}
                onChangeValue={(v) => setBizRevenue(v)}
              />
              <AmountInput
                label={t('colPurchase')}
                value={bizCost}
                onChangeValue={(v) => setBizCost(v)}
              />
              <AmountInput
                label={t('colExpense')}
                value={bizExpenses}
                onChangeValue={(v) => setBizExpenses(v)}
              />
            </div>
          </div>

          {/* Section 3: Payment Mode & Particulars */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <div className="type-overline">3 · {t('colMode')} & {t('colParticulars')}</div>
            <ChipSelector
              label={t('colMode')}
              value={bizPaymentMode}
              onChange={(v) => setBizPaymentMode(v)}
              options={[
                { value: 'રોકડ (Cash)', label: 'Cash' },
                { value: 'બેંક ટ્રાન્સફર (NEFT/RTGS)', label: 'Bank' },
                { value: 'UPI / QR કોડ', label: 'UPI' },
                { value: 'ચેક (Cheque)', label: 'Cheque' },
                { value: 'ક્રેડિટ / ઉધાર', label: 'Credit' },
              ]}
            />
            <Input
              large
              label={t('colParticulars')}
              value={bizParticulars}
              onChange={(e) => setBizParticulars(e.target.value)}
              placeholder="..."
            />
          </div>

          {currentBiz.custom_columns && currentBiz.custom_columns.length > 0 && (
            <div className="mh-card" style={{ padding: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
              {currentBiz.custom_columns.map((col) => (
                <Input
                  key={col}
                  large
                  label={col}
                  type="number"
                  step="0.01"
                  value={globalCustomValues[col] || ''}
                  onChange={(e) => setGlobalCustomValues({ ...globalCustomValues, [col]: e.target.value })}
                />
              ))}
            </div>
          )}

          {/* Extra fields */}
          <div className="mh-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {customFields.map((f, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
                <span><strong>{f.key}:</strong> {f.value}</span>
                <IconButton variant="ghost" label={t('delete')} onClick={() => setCustomFields((p) => p.filter((_, i) => i !== idx))}>
                  <Trash2 size={14} />
                </IconButton>
              </div>
            ))}
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="mh-input" placeholder="Field" value={newFieldName} onChange={(e) => setNewFieldName(e.target.value)} />
              <input className="mh-input" placeholder="Value" value={newFieldValue} onChange={(e) => setNewFieldValue(e.target.value)} />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (!newFieldName.trim() || !newFieldValue.trim()) return;
                  setCustomFields((p) => [...p, { key: newFieldName.trim(), value: newFieldValue.trim() }]);
                  setNewFieldName('');
                  setNewFieldValue('');
                }}
              >
                <Plus size={14} />
              </Button>
            </div>
          </div>

          {/* Live Preview Strip */}
          <div
            className="mh-card"
            style={{
              padding: '12px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: modalNetProfit >= 0 ? 'var(--income-tint)' : 'var(--expense-tint)',
            }}
          >
            <span style={{ fontWeight: 600 }}>{t('colNetProfit')}</span>
            <span className="amt-cell" style={{ fontWeight: 800, color: modalNetProfit >= 0 ? 'var(--income)' : 'var(--expense)' }}>
              {formatPaiseINR(toPaise(modalNetProfit), { showSign: true })} · {t('margin')} {modalMargin}%
            </span>
          </div>
        </form>
      </Drawer>

      {/* Capital Entry Drawer */}
      <Drawer
        open={showInvDrawer}
        onClose={requestCloseInvDrawer}
        title={t('addCapitalEntry')}
        maxWidth={460}
        footer={
          <>
            <Button variant="secondary" onClick={requestCloseInvDrawer}>{t('cancel')}</Button>
            <Button type="submit" form="biz-cap-form" variant="primary" loading={saveInvMut.isPending}>{t('save')}</Button>
          </>
        }
      >
        <form
          id="biz-cap-form"
          onSubmit={handleSaveInvestment}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              void handleSaveInvestment();
            }
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
        >
          {invError && <InlineBanner tone="error" message={invError} />}
          <SearchableCombobox
            label={t('operator')}
            value={invPersonName}
            onChange={setInvPersonName}
            options={Array.from(new Set(investments.map((i) => i.person_name).filter(Boolean)))}
            required
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label className="mh-label">{t('accountType')}</label>
            <SegmentedTabs
              value={invType}
              onChange={setInvType}
              options={[
                { value: 'INVESTMENT', label: t('invested') },
                { value: 'WITHDRAWAL', label: t('withdrawn') },
              ]}
            />
          </div>
          <DatePickerWithPresets
            label={t('colDate')}
            value={invDate}
            onChange={setInvDate}
            todayLabel={t('today')}
            yesterdayLabel={t('yesterday')}
            required
          />
          <AmountInput label={t('balance')} value={invAmount} onChangeValue={setInvAmount} required />

          <div className="mh-card" style={{ padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-subtle)' }}>
            <span className="type-caption">{t('netCapital')}</span>
            <span className="amt-cell" style={{ fontWeight: 700 }}>
              {formatPaiseINR(
                toPaise(netCapitalInHand) +
                  (invType === 'INVESTMENT' ? toPaise(invAmount || '0') : -toPaise(invAmount || '0')),
                { showSign: true }
              )}
            </span>
          </div>
        </form>
      </Drawer>

      {/* Add Column Drawer */}
      <Drawer open={showAddColumnDrawer} onClose={() => setShowAddColumnDrawer(false)} title={t('newColumn')} maxWidth={420}>
        <form onSubmit={handleAddGlobalColumn} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Input large label={t('newColumn')} value={newGlobalColumnName} onChange={(e) => setNewGlobalColumnName(e.target.value)} required />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button variant="secondary" onClick={() => setShowAddColumnDrawer(false)}>{t('cancel')}</Button>
            <Button type="submit" variant="primary" loading={colSaving}>{t('save')}</Button>
          </div>
        </form>
      </Drawer>

      <ConfirmDialog
        open={confirmDeleteRecId !== null}
        onClose={() => setConfirmDeleteRecId(null)}
        onConfirm={handleConfirmDeleteRecord}
        title={t('deleteEntryTitle')}
        description={(() => {
          const rec = processedRecords.find((r) => r.id === confirmDeleteRecId);
          return rec
            ? `${t('deleteEntryDescPrefix')} "${rec.voucher}" (${formatPaiseINR(toPaise(rec.revenue || rec.cost || rec.expenses))}, ${formatDisplayDate(rec.date, language)})? ${t('deleteIrreversibleNote')}`
            : t('deleteIrreversibleNote');
        })()}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        loading={deleteRecordMut.isPending}
      />

      <ConfirmDialog
        open={confirmDeleteInvId !== null}
        onClose={() => setConfirmDeleteInvId(null)}
        onConfirm={handleConfirmDeleteInv}
        title={t('deleteEntryTitle')}
        description={(() => {
          const inv = investments.find((i) => i.id === confirmDeleteInvId);
          return inv
            ? `${t('deleteEntryDescPrefix')} "${inv.person_name}" (${formatPaiseINR(toPaise(inv.amount))}, ${formatDisplayDate(inv.date, language)})? ${t('deleteIrreversibleNote')}`
            : t('deleteIrreversibleNote');
        })()}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        loading={deleteInvMut.isPending}
      />

      <ConfirmDialog
        open={Boolean(showDiscardConfirm)}
        onClose={() => setShowDiscardConfirm(null)}
        onConfirm={() => {
          showDiscardConfirm?.();
          setShowDiscardConfirm(null);
        }}
        title={t('discardTitle')}
        description={t('discardDesc')}
        confirmLabel={t('discardConfirm')}
        cancelLabel={t('keepEditing')}
      />
    </div>
  );
}

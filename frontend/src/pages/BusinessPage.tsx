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
  LayoutGrid,
  Table as TableIcon,
  UserCheck,
  TrendingUp,
  Edit3,
  BookOpen,
  Coins,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { useIsMobile } from '../hooks/useMediaQuery';
import { formatApiError, type Business, type BusinessRecord } from '../api';
import {
  useBusinessesQuery,
  useUsersQuery,
  useBusinessRecordsQuery,
  useBusinessInvestmentsQuery,
  useSaveBusinessRecordMutation,
  useDeleteBusinessRecordMutation,
  useSaveInvestmentMutation,
  useDeleteInvestmentMutation,
  prefetchBusinessDetail,
  useFinancialYearsQuery,
} from '../hooks/useLedgerQueries';
import { getDefaultCurrentFinancialYear, isDateWithinBounds, type PeriodSelection } from '../lib/dateFilters';
import { PeriodFilterControl, usePeriodFilterState } from '../components/ui/PeriodFilterControl';
import {
  normalizeCustomColumns,
  evaluateCustomColumn,
  evaluateCustomColumnFooter,
  formatCustomColumnValue,
  RESERVED_COLUMN_KEYS,
} from '../lib/customColumns';
import { ManageColumnsDrawer } from '../components/business/ManageColumnsDrawer';
import {
  exportToCSV,
  formatDisplayDate,
  formatFyLabel,
  formatINR,
  formatMonthHeader,
  formatRelativeTime,
} from '../lib/format';
import { formatPaiseINR, toPaise } from '../lib/money';
import { isSnapshotDirty } from '../lib/dirtyState';
import { getIstTodayIso } from '../lib/dateInput';
import { useNowTick } from '../hooks/useNowTick';
import { Button, IconButton } from '../components/ui/Button';
import {
  AmountInput,
  DatePickerWithPresets,
  DateRange,
  Input,
  SearchableCombobox,
} from '../components/ui/FormControls';
import {
  FilterSheet,
  KpiStrip,
  MobileFab,
  MobileFilterChipRow,
  MobileMonthHeader,
  MobileSearchFilterRow,
  VoucherRow,
  useMobileHeader,
} from '../components/mobile';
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

type AccountantTab = 'ledger' | 'pl_statement' | 'capital';

const qtyFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

export default function BusinessPage() {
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
  const [draftView, setDraftView] = useState<'cards' | 'table'>('cards');
  const [mobileActionRecId, setMobileActionRecId] = useState<number | null>(null);

  const bizIdParam = searchParams.get('biz');
  const addParam = searchParams.get('add');
  const selectedBizId = bizIdParam ? parseInt(bizIdParam, 10) : null;

  const businessesQ = useBusinessesQuery();
  const usersQ = useUsersQuery();
  const recordsQ = useBusinessRecordsQuery(selectedBizId);
  const investmentsQ = useBusinessInvestmentsQuery(selectedBizId);
  const fyQ = useFinancialYearsQuery();

  const businesses = businessesQ.data || [];
  const allUsers = usersQ.data || [];
  const currentBiz = selectedBizId
    ? businesses.find((b) => b.id === selectedBizId) || null
    : null;
  const records = recordsQ.data || [];
  const investments = investmentsQ.data || [];

  // Mutations
  const saveRecordMut = useSaveBusinessRecordMutation(selectedBizId || 0);
  const deleteRecordMut = useDeleteBusinessRecordMutation(selectedBizId || 0);
  const saveInvMut = useSaveInvestmentMutation(selectedBizId || 0);
  const deleteInvMut = useDeleteInvestmentMutation(selectedBizId || 0);

  // Controls
  const [activeTab, setActiveTab] = useState<AccountantTab>('ledger');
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
  const [viewMode, setViewMode] = useState<'cards' | 'table'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'table'
  );

  useEffect(() => {
    setViewMode(isMobile ? 'cards' : 'table');
  }, [isMobile]);

  // Drawers & Dialogs
  const [showRecordDrawer, setShowRecordDrawer] = useState(false);
  const [inspectRecord, setInspectRecord] = useState<
    | (BusinessRecord & {
      profit: number;
      margin: number;
      production: number;
      profitPerProduction: number | null;
      extraEntries: { key: string; value: string }[];
    })
    | null
  >(null);
  const [showInvDrawer, setShowInvDrawer] = useState(false);
  const [showAddColumnDrawer, setShowAddColumnDrawer] = useState(false);
  const [confirmDeleteRecId, setConfirmDeleteRecId] = useState<number | null>(null);
  const [confirmDeleteInvId, setConfirmDeleteInvId] = useState<number | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState<(() => void) | null>(null);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [invError, setInvError] = useState<string | null>(null);

  // Entry form state
  const [editingRecordId, setEditingRecordId] = useState<number | null>(null);
  const [bizDate, setBizDate] = useState(() => getIstTodayIso());
  const [bizRevenue, setBizRevenue] = useState('');
  const [bizCost, setBizCost] = useState('');
  const [bizExpenses, setBizExpenses] = useState('');
  const [bizProduction, setBizProduction] = useState('');
  const [customFields, setCustomFields] = useState<{ key: string; value: string }[]>([]);
  const [globalCustomValues, setGlobalCustomValues] = useState<Record<string, string>>({});
  const [initialRecordSnap, setInitialRecordSnap] = useState<Record<string, unknown> | null>(null);
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldValue, setNewFieldValue] = useState('');

  // Investment form state
  const [invPersonName, setInvPersonName] = useState('');
  const [invDate, setInvDate] = useState(() => getIstTodayIso());
  const [invAmount, setInvAmount] = useState('');
  const [invType, setInvType] = useState<'INVESTMENT' | 'WITHDRAWAL'>('INVESTMENT');
  const [initialInvSnap, setInitialInvSnap] = useState<Record<string, unknown> | null>(null);

  const isVoucherDirty = useMemo(
    () =>
      isSnapshotDirty(
        initialRecordSnap,
        {
          date: bizDate,
          revenue: bizRevenue,
          cost: bizCost,
          expenses: bizExpenses,
          production: bizProduction,
          customFields,
          globalCustomValues,
          newFieldName,
          newFieldValue,
        },
        { numericKeys: ['revenue', 'cost', 'expenses', 'production'] }
      ),
    [
      initialRecordSnap,
      bizDate,
      bizRevenue,
      bizCost,
      bizExpenses,
      bizProduction,
      customFields,
      globalCustomValues,
      newFieldName,
      newFieldValue,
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

  // Global business columns (Input + Calculated Formula configs)
  const normalizedCustomCols = useMemo(
    () => normalizeCustomColumns(currentBiz?.custom_columns),
    [currentBiz?.custom_columns]
  );
  const inputCustomCols = useMemo(
    () => normalizedCustomCols.filter((c) => c.fieldType === 'input'),
    [normalizedCustomCols]
  );
  const calculatedCustomCols = useMemo(
    () => normalizedCustomCols.filter((c) => c.fieldType === 'calculated'),
    [normalizedCustomCols]
  );

  // Processed records
  const processedRecords = useMemo(() => {
    const knownKeys = new Set<string>(Array.from(RESERVED_COLUMN_KEYS));
    normalizedCustomCols.forEach((c) => {
      knownKeys.add(c.dataKey);
      knownKeys.add(c.name);
    });

    let result = records.map((rec) => {
      const profit = rec.revenue - (rec.cost + rec.expenses);
      const margin = rec.revenue > 0 ? (profit / rec.revenue) * 100 : 0;
      const cData = rec.custom_data || {};
      const rawProd = cData.production ?? cData.Production;
      const parsedProd =
        typeof rawProd === 'number' ? rawProd : parseFloat(String(rawProd ?? '0'));
      const production = Number.isFinite(parsedProd) && parsedProd > 0 ? parsedProd : 0;
      const profitPerProduction = production > 0 ? profit / production : null;

      const evalCtx = {
        revenue: rec.revenue,
        cost: rec.cost,
        expenses: rec.expenses,
        production,
        custom_data: cData,
      };

      // Extra details added via "3 · Extra Fields" (shown together in one column)
      const adHocEntries: { key: string; value: string }[] = [];
      // Combined list (configured custom columns + extra fields) for card chips & inspect drawer
      const extraEntries: { key: string; value: string }[] = [];

      normalizedCustomCols.forEach((col) => {
        const val = evaluateCustomColumn(col, evalCtx, normalizedCustomCols);
        const formatted = formatCustomColumnValue(val, col);
        if (val !== null && formatted !== '–') {
          extraEntries.push({ key: col.name, value: formatted });
        }
      });

      Object.keys(cData).forEach((k) => {
        if (
          !knownKeys.has(k) &&
          cData[k] !== undefined &&
          cData[k] !== null &&
          String(cData[k]).trim() !== ''
        ) {
          const pair = { key: k, value: String(cData[k]) };
          adHocEntries.push(pair);
          extraEntries.push(pair);
        }
      });

      return {
        ...rec,
        profit,
        margin,
        production,
        profitPerProduction,
        adHocEntries,
        extraEntries,
      };
    });

    if (activeBounds) {
      result = result.filter((r) => isDateWithinBounds(r.date, activeBounds));
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (r) =>
          r.date.includes(q) ||
          r.revenue.toString().includes(q) ||
          r.cost.toString().includes(q) ||
          r.expenses.toString().includes(q) ||
          r.production.toString().includes(q) ||
          r.extraEntries.some(
            (ex) => ex.key.toLowerCase().includes(q) || ex.value.toLowerCase().includes(q)
          )
      );
    }

    return result;
  }, [records, normalizedCustomCols, activeBounds, searchQuery]);

  const hasAnyExtraDetails = useMemo(
    () => processedRecords.some((r) => r.adHocEntries.length > 0),
    [processedRecords]
  );

  // Aggregate metrics (exact integer-paise math matching table & footer)
  const totalRevPaise = processedRecords.reduce((s, r) => s + toPaise(r.revenue), 0);
  const totalPurchasesPaise = processedRecords.reduce((s, r) => s + toPaise(r.cost), 0);
  const totalOperatingExpPaise = processedRecords.reduce((s, r) => s + toPaise(r.expenses), 0);
  const totalPadtarPaise = totalPurchasesPaise + totalOperatingExpPaise;
  const netProfitPaise = totalRevPaise - totalPadtarPaise;

  const totalRev = totalRevPaise / 100;
  const totalPurchases = totalPurchasesPaise / 100;
  const totalOperatingExp = totalOperatingExpPaise / 100;
  const totalPadtar = totalPadtarPaise / 100;
  const totalProduction = processedRecords.reduce((s, r) => s + r.production, 0);
  const grossProfit = (totalRevPaise - totalPurchasesPaise) / 100;
  const padtarRatio = totalRevPaise > 0 ? (totalPadtarPaise / totalRevPaise) * 100 : 0;
  const netProfit = netProfitPaise / 100;
  const overallProfitPerProduction =
    totalProduction > 0 ? Math.round(netProfitPaise / totalProduction) / 100 : null;
  const netMargin = totalRevPaise > 0 ? (netProfitPaise / totalRevPaise) * 100 : 0;
  const avgMonthlyRev = processedRecords.length > 0 ? totalRev / processedRecords.length : 0;

  const totalInvested = investments
    .filter((i) => i.type === 'INVESTMENT')
    .reduce((s, i) => s + i.amount, 0);
  const totalWithdrawn = investments
    .filter((i) => i.type === 'WITHDRAWAL')
    .reduce((s, i) => s + i.amount, 0);
  const netCapitalInHand = totalInvested - totalWithdrawn;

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

  const groupedMobileVouchers = useMemo(() => {
    const map = new Map<string, typeof processedRecords>();
    processedRecords.forEach((r) => {
      const ym = (r.date || '').slice(0, 7) || 'unknown';
      const arr = map.get(ym);
      if (arr) arr.push(r);
      else map.set(ym, [r]);
    });
    return Array.from(map.entries()).map(([ym, rows]) => ({
      ym,
      label: formatMonthHeader(ym, language),
      rows,
      profit: rows.reduce((s, r) => s + r.profit, 0),
    }));
  }, [processedRecords, language]);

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

  const openMobileFilters = () => {
    setDraftPeriod(periodFilter);
    setDraftStart(filterStartDate);
    setDraftEnd(filterEndDate);
    setDraftView(viewMode);
    setMobileFilterOpen(true);
  };

  useEffect(() => {
    if (isMobile && currentBiz) {
      const opName =
        allUsers.find((u) => u.id === currentBiz.manager_id)?.username || t('allMembers');
      const actions = [
        {
          label: t('refresh'),
          icon: <RefreshCw size={17} />,
          onClick: () => {
            void recordsQ.refetch();
            void investmentsQ.refetch();
          },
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
              `${currentBiz.name}-ledger.csv`,
              [t('colDate'), t('colSales'), t('colPurchase'), t('colExpense'), t('colNetProfit')],
              processedRecords.map((r) => [r.date, r.revenue, r.cost, r.expenses, r.profit])
            ),
        },
      ];
      if (isAdmin) {
        actions.push({
          label: t('newColumn'),
          icon: <Plus size={17} />,
          onClick: () => setShowAddColumnDrawer(true),
        });
      }
      setSubHeader({
        title: currentBiz.name,
        subtitle: `${t('operator')}: ${opName}`,
        onBack: clearBiz,
        overflowActions: actions,
      });
      return () => setSubHeader(null);
    }
    setSubHeader(null);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile, currentBiz?.id, currentBiz?.name, currentBiz?.manager_id, allUsers.length, isAdmin, language]);

  // Handlers
  const handleOpenAddRecord = () => {
    const today = getIstTodayIso();
    setEditingRecordId(null);
    setBizDate(today);
    setBizRevenue('');
    setBizCost('');
    setBizExpenses('');
    setBizProduction('');
    setCustomFields([]);
    setGlobalCustomValues({});
    setNewFieldName('');
    setNewFieldValue('');
    setInitialRecordSnap({
      date: today,
      revenue: '',
      cost: '',
      expenses: '',
      production: '',
      customFields: [],
      globalCustomValues: {},
      newFieldName: '',
      newFieldValue: '',
    });
    setRecordError(null);
    setShowRecordDrawer(true);
  };

  // Auto-open Add Voucher drawer if navigated with ?biz=...&add=1
  useEffect(() => {
    if (addParam === '1' && currentBiz && canManage) {
      handleOpenAddRecord();
      setSearchParams({ biz: currentBiz.id.toString() }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addParam, currentBiz?.id, canManage]);

  const handleOpenEditRecord = (rec: BusinessRecord) => {
    const cData = rec.custom_data || {};
    const revStr = rec.revenue ? rec.revenue.toString() : '';
    const costStr = rec.cost ? rec.cost.toString() : '';
    const expStr = rec.expenses ? rec.expenses.toString() : '';
    const rawProd = cData.production ?? cData.Production;
    const prodStr = rawProd !== undefined && rawProd !== null && Number(rawProd) > 0 ? String(rawProd) : '';

    const globals: Record<string, string> = {};
    const reserved = new Set<string>(Array.from(RESERVED_COLUMN_KEYS));
    normalizedCustomCols.forEach((col) => {
      reserved.add(col.dataKey);
      reserved.add(col.name);
      if (col.fieldType === 'input') {
        const rawVal = cData[col.dataKey] ?? cData[col.name];
        if (rawVal !== undefined && rawVal !== null) {
          globals[col.dataKey] = String(rawVal);
        }
      }
    });

    const extras: { key: string; value: string }[] = [];
    Object.keys(cData).forEach((k) => {
      if (!reserved.has(k) && cData[k] !== undefined && cData[k] !== null && String(cData[k]).trim() !== '') {
        extras.push({ key: k, value: String(cData[k]) });
      }
    });

    setEditingRecordId(rec.id);
    setBizDate(rec.date);
    setBizRevenue(revStr);
    setBizCost(costStr);
    setBizExpenses(expStr);
    setBizProduction(prodStr);
    setGlobalCustomValues(globals);
    setCustomFields(extras);
    setNewFieldName('');
    setNewFieldValue('');
    setInitialRecordSnap({
      date: rec.date,
      revenue: revStr,
      cost: costStr,
      expenses: expStr,
      production: prodStr,
      customFields: extras,
      globalCustomValues: globals,
      newFieldName: '',
      newFieldValue: '',
    });
    setRecordError(null);
    setShowRecordDrawer(true);
  };

  // Auto-open Add Voucher drawer if navigated with ?biz=...&add=1
  useEffect(() => {
    if (addParam === '1' && currentBiz && canManage) {
      handleOpenAddRecord();
      setSearchParams({ biz: currentBiz.id.toString() }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addParam, currentBiz?.id, canManage]);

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
    const prodNum = parseFloat(bizProduction.replace(/,/g, '').trim() || '0');
    const validProd = Number.isFinite(prodNum) && prodNum > 0 ? prodNum : 0;

    if (revPaise === 0 && costPaise === 0 && expPaise === 0 && validProd <= 0) {
      setRecordError(t('amountInvalid'));
      return;
    }

    // Validate Required Custom Input Columns
    for (const col of inputCustomCols) {
      const val = (globalCustomValues[col.dataKey] || '').trim();
      if (col.required && !val) {
        setRecordError(`${t('requiredFieldErrorPrefix')} ${col.name}`);
        return;
      }
    }
    setRecordError(null);

    const customDataObj: Record<string, any> = {};
    if (validProd > 0) {
      customDataObj.production = validProd;
    }

    inputCustomCols.forEach((col) => {
      const val = (globalCustomValues[col.dataKey] || '').trim();
      if (val) {
        if (col.inputKind === 'text') {
          customDataObj[col.dataKey] = val;
        } else {
          const num = parseFloat(val.replace(/,/g, ''));
          customDataObj[col.dataKey] = Number.isFinite(num) ? num : val;
        }
      }
    });

    const combinedFields = [...customFields];
    if (newFieldName.trim() && newFieldValue.trim()) {
      combinedFields.push({ key: newFieldName.trim(), value: newFieldValue.trim() });
    }
    combinedFields.forEach((f) => {
      const k = f.key.trim();
      const rawVal = f.value.trim();
      if (k && rawVal) {
        const num = parseFloat(rawVal);
        customDataObj[k] = !Number.isNaN(num) && String(num) === rawVal ? num : rawVal;
      }
    });

    try {
      const netProfitPaise = revPaise - (costPaise + expPaise);
      await saveRecordMut.mutateAsync({
        recordId: editingRecordId,
        business_id: currentBiz.id,
        date: bizDate,
        cost: costPaise / 100,
        revenue: revPaise / 100,
        expenses: expPaise / 100,
        custom_data: customDataObj,
      });
      setInitialRecordSnap(null);
      setNewFieldName('');
      setNewFieldValue('');
      setShowRecordDrawer(false);
      showToast(`${formatDisplayDate(bizDate, language)} ${t('savedLabel')} · ${formatPaiseINR(netProfitPaise, { showSign: true })}`);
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
        `${deletedProc ? formatDisplayDate(deletedProc.date, language) : t('colDate')} (${formatPaiseINR(toPaise(deletedProc?.revenue || deletedProc?.cost || deletedProc?.expenses || 0))}) — ${t('delete')}`,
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

  // Ledger table columns (Date, Financials, Production, Profit Per Production, Net Profit, Custom Columns & Extra Fields)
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
        key: 'production',
        header: t('colProduction'),
        align: 'right',
        sortValue: (r) => r.production,
        render: (r) => (
          <span className="amt-cell" style={{ fontWeight: 600 }}>
            {r.production > 0 ? qtyFormatter.format(r.production) : '–'}
          </span>
        ),
        footerRender: (rows) => {
          const sumProd = rows.reduce((s, r) => s + r.production, 0);
          return <span className="amt-cell">{sumProd > 0 ? qtyFormatter.format(sumProd) : '–'}</span>;
        },
      },
      {
        key: 'profitPerProduction',
        header: t('colProfitPerProduction'),
        align: 'right',
        sortValue: (r) => r.profitPerProduction ?? -Infinity,
        render: (r) => {
          if (r.profitPerProduction === null) return <span className="type-caption">–</span>;
          const pPaise = Math.round(r.profitPerProduction * 100);
          return (
            <span
              className="amt-cell"
              style={{
                fontWeight: 700,
                color: pPaise >= 0 ? 'var(--income)' : 'var(--expense)',
              }}
            >
              {formatPaiseINR(pPaise, { showSign: true })}
            </span>
          );
        },
        footerRender: (rows) => {
          const sumProd = rows.reduce((s, r) => s + r.production, 0);
          if (sumProd <= 0) return <span className="type-caption">–</span>;
          const sumProfitPaise = rows.reduce((s, r) => s + toPaise(r.profit), 0);
          const avgPerProdPaise = Math.round(sumProfitPaise / sumProd);
          return (
            <span
              className="amt-cell"
              style={{ color: avgPerProdPaise >= 0 ? 'var(--income)' : 'var(--expense)' }}
            >
              {formatPaiseINR(avgPerProdPaise, { showSign: true })}
            </span>
          );
        },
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
      ...normalizedCustomCols.map(
        (col): ColumnDef<ProcessedRec> => ({
          key: `custom-${col.id}`,
          header: col.name,
          align: col.fieldType === 'input' && col.inputKind === 'text' ? 'left' : 'right',
          sortValue: (r) => {
            const val = evaluateCustomColumn(col, r, normalizedCustomCols);
            if (val === null) return -Infinity;
            return val;
          },
          render: (r) => {
            const val = evaluateCustomColumn(col, r, normalizedCustomCols);
            const formatted = formatCustomColumnValue(val, col);
            if (formatted === '–') return <span className="type-caption">–</span>;
            const isCalc = col.fieldType === 'calculated';
            const numVal = typeof val === 'number' ? val : 0;
            return (
              <span
                className={col.inputKind === 'text' ? '' : 'amt-cell'}
                style={{
                  fontWeight: isCalc ? 700 : 500,
                  color:
                    isCalc && col.resultFormat !== 'number'
                      ? numVal >= 0
                        ? 'var(--income)'
                        : 'var(--expense)'
                      : 'var(--text-primary)',
                }}
              >
                {formatted}
              </span>
            );
          },
          footerRender: (rows) => {
            const total = evaluateCustomColumnFooter(col, rows, normalizedCustomCols);
            if (total === null) return null;
            return (
              <span
                className="amt-cell"
                style={{
                  color:
                    col.fieldType === 'calculated' && col.resultFormat !== 'number'
                      ? total >= 0
                        ? 'var(--income)'
                        : 'var(--expense)'
                      : 'var(--text-primary)',
                }}
              >
                {formatCustomColumnValue(total, col)}
              </span>
            );
          },
        })
      ),
      ...(hasAnyExtraDetails
        ? [
          {
            key: 'extraDetails',
            header: t('extraFieldsTitle'),
            sortValue: (r: ProcessedRec) =>
              r.adHocEntries.map((ex) => `${ex.key}: ${ex.value}`).join(', '),
            render: (r: ProcessedRec) =>
              r.adHocEntries.length === 0 ? (
                <span className="type-caption">–</span>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxWidth: 320 }}>
                  {r.adHocEntries.map((ex, i) => (
                    <Badge key={`${ex.key}-${i}`} tone="neutral">
                      <span style={{ opacity: 0.72 }}>{ex.key}:</span>&nbsp;
                      <strong>{ex.value}</strong>
                    </Badge>
                  ))}
                </div>
              ),
          } satisfies ColumnDef<ProcessedRec>,
        ]
        : []),
      {
        key: 'actions',
        header: '',
        align: 'right',
        width: 56,
        render: (r) =>
          canManage ? (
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
          ) : null,
      },
    ];
    return cols;
  }, [t, language, normalizedCustomCols, hasAnyExtraDetails, canManage]);

  const modalRevNum = parseFloat(bizRevenue) || 0;
  const modalCostNum = parseFloat(bizCost) || 0;
  const modalExpNum = parseFloat(bizExpenses) || 0;
  const modalProdNum = parseFloat(bizProduction.replace(/,/g, '').trim()) || 0;
  const modalNetProfit = modalRevNum - (modalCostNum + modalExpNum);
  const modalMargin = modalRevNum > 0 ? ((modalNetProfit / modalRevNum) * 100).toFixed(1) : '0.0';
  const modalProfitPerProd = modalProdNum > 0 ? modalNetProfit / modalProdNum : null;

  const modalEvalCtx = useMemo(() => {
    const customObj: Record<string, unknown> = {};
    inputCustomCols.forEach((col) => {
      const raw = (globalCustomValues[col.dataKey] || '').trim();
      if (raw) {
        if (col.inputKind === 'text') customObj[col.dataKey] = raw;
        else {
          const n = parseFloat(raw.replace(/,/g, ''));
          customObj[col.dataKey] = Number.isFinite(n) ? n : raw;
        }
      }
    });
    return {
      revenue: modalRevNum,
      cost: modalCostNum,
      expenses: modalExpNum,
      production: modalProdNum,
      custom_data: customObj,
    };
  }, [modalRevNum, modalCostNum, modalExpNum, modalProdNum, inputCustomCols, globalCustomValues]);

  if (businessesQ.isLoading) {
    return <PageSkeleton cards={3} rows={4} />;
  }

  // ═══════ VIEW 1: BUSINESS PORTAL ═══════
  if (!currentBiz) {
    if (isMobile) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: 'var(--mobile-font-title)', fontWeight: 700, lineHeight: 1.3 }}>
              {t('businessPortalTitle')}
            </h1>
            <p className="type-caption" style={{ fontSize: '0.8125rem' }}>{t('businessPortalSubtitle')}</p>
          </div>

          {businesses.length === 0 ? (
            <div className="mh-card">
              <EmptyState icon={Briefcase} message={t('noResults')} />
            </div>
          ) : (
            <div className="mobile-list-surface">
              {businesses.map((biz) => {
                const manager = allUsers.find((u) => u.id === biz.manager_id);
                return (
                  <button
                    key={biz.id}
                    type="button"
                    onClick={() => selectBiz(biz)}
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
                      minHeight: 68,
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 'var(--mobile-control-radius)',
                          background: 'var(--asset-tint)',
                          color: 'var(--asset)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Briefcase size={18} strokeWidth={1.8} />
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--text-primary)', lineHeight: 1.35, overflowWrap: 'anywhere' }}>
                          {biz.name}
                        </div>
                        <div className="type-caption" style={{ fontSize: '0.78rem', overflowWrap: 'anywhere' }}>
                          {t('operator')}: {manager ? manager.username : t('allMembers')}
                          {biz.description ? ` · ${biz.description}` : ''}
                        </div>
                      </div>
                    </div>
                    <ChevronRight size={18} color="var(--text-muted)" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="page-stack animate-fade-in">
        <div className="toolbar-row">
          <div>
            <h1 className="type-h1">{t('businessPortalTitle')}</h1>
            <p className="type-caption">{t('businessPortalSubtitle')}</p>
          </div>
        </div>

        {businesses.length === 0 ? (
          <div className="mh-card">
            <EmptyState icon={Briefcase} message={t('noResults')} />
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
          <div>{formatDisplayDate(getIstTodayIso(), language)}</div>
          <div>
            {t('operator')}: {allUsers.find((u) => u.id === currentBiz.manager_id)?.username || t('allMembers')}
          </div>
        </div>
      </div>

      {/* Top Header (Desktop / Tablet only — Mobile uses MobileAppBar sub-header) */}
      {!isMobile && (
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
              {formatRelativeTime(recordsQ.dataUpdatedAt, language, { mode: 'updated', nowMs })}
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
      )}

      {recordsQ.isLoading ? (
        <PageSkeleton cards={isMobile ? 2 : 5} rows={6} />
      ) : isMobile ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Horizontal Snap-Scroll Compact KPI Strip */}
          <KpiStrip
            variant="strip"
            items={[
              {
                id: 'sales',
                label: t('colSalesShort'),
                value: totalRev,
                deltaLabel: `${processedRecords.length}`,
                deltaTone: 'income',
                valueColor: 'var(--income)',
              },
              {
                id: 'padtar',
                label: t('padtarShort'),
                value: totalPadtar,
                deltaLabel: `${padtarRatio.toFixed(0)}%`,
                deltaTone: 'expense',
              },
              {
                id: 'profit',
                label: t('colNetProfitShort'),
                value: netProfit,
                showSign: true,
                deltaLabel: `${netMargin.toFixed(0)}%`,
                deltaTone: netProfit >= 0 ? 'income' : 'expense',
                valueColor: netProfit >= 0 ? 'var(--income)' : 'var(--expense)',
              },
              {
                id: 'prod',
                label: t('colProductionShort'),
                value: totalProduction,
                isCurrency: false,
                displayOverride: totalProduction > 0 ? qtyFormatter.format(totalProduction) : '–',
              },
              {
                id: 'ppu',
                label: t('colProfitPerProdShort'),
                value: overallProfitPerProduction ?? 0,
                showSign: true,
                displayOverride: overallProfitPerProduction === null ? '–' : undefined,
                valueColor:
                  overallProfitPerProduction === null
                    ? undefined
                    : overallProfitPerProduction >= 0
                      ? 'var(--income)'
                      : 'var(--expense)',
              },
            ]}
          />

          {/* Scrollable Edge-Faded Tabs */}
          <div className="mobile-tabs-scroller no-print" role="tablist">
            {(
              [
                { value: 'ledger', label: t('tabLedger') },
                { value: 'pl_statement', label: t('tabPL') },
                { value: 'capital', label: t('tabCapital') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.value}
                className={`mobile-tab-pill ${activeTab === tab.value ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.value)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Mobile Tab 1: Dense Ledger List / Horizontal Table */}
          {activeTab === 'ledger' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <MobileSearchFilterRow
                search={searchQuery}
                onSearchChange={setSearchQuery}
                searchPlaceholder={t('searchVouchers')}
                activeFilterCount={
                  (periodFilter !== 'all' ? 1 : 0) + (viewMode === 'table' ? 1 : 0)
                }
                onOpenFilters={openMobileFilters}
              />

              <MobileFilterChipRow
                chips={[
                  {
                    id: 'period',
                    label: activePeriodChipLabel,
                    active: true,
                    hasDropdown: true,
                    onClick: openMobileFilters,
                  },
                ]}
                rightSlot={
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {recordsQ.dataUpdatedAt > 0 && (
                      <span className="type-caption" style={{ fontSize: '0.72rem', whiteSpace: 'nowrap' }}>
                        {formatRelativeTime(recordsQ.dataUpdatedAt, language, { mode: 'updated', nowMs })}
                      </span>
                    )}
                    <div className="mh-segmented-pill" style={{ padding: 2 }}>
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
                  </div>
                }
              />

              {processedRecords.length === 0 ? (
                <div className="mh-card">
                  <EmptyState
                    icon={BookOpen}
                    message={t('noResults')}
                    actionLabel={canManage ? t('voucherEntry') : undefined}
                    onAction={canManage ? handleOpenAddRecord : undefined}
                  />
                </div>
              ) : viewMode === 'cards' ? (
                <div className="mobile-list-surface">
                  {groupedMobileVouchers.map((grp) => (
                    <div key={grp.ym}>
                      <MobileMonthHeader
                        label={grp.label}
                        count={grp.rows.length}
                        rightText={formatINR(grp.profit, { showSign: true })}
                        rightColor={grp.profit >= 0 ? 'var(--income)' : 'var(--expense)'}
                      />
                      {grp.rows.map((r) => (
                        <VoucherRow
                          key={r.id}
                          row={{
                            id: r.id,
                            date: r.date,
                            revenue: r.revenue,
                            cost: r.cost,
                            expenses: r.expenses,
                            profit: r.profit,
                            margin: r.margin,
                            production: r.production,
                            profitPerProduction: r.profitPerProduction,
                            extraEntries: r.extraEntries,
                            verified: true,
                          }}
                          canManage={canManage}
                          onInspect={() => setInspectRecord(r)}
                          onOpenMenu={() => setMobileActionRecId(r.id)}
                        />
                      ))}
                    </div>
                  ))}

                  {/* Compact Bottom Totals Strip */}
                  <div
                    style={{
                      padding: '10px 12px',
                      background: 'var(--bg-subtle)',
                      borderTop: '1px solid var(--border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                      {t('totalsRow')} ({processedRecords.length})
                    </span>
                    <span
                      className="tabular-nums"
                      style={{
                        fontWeight: 800,
                        fontSize: '0.9rem',
                        color: netProfit >= 0 ? 'var(--income)' : 'var(--expense)',
                      }}
                    >
                      {formatINR(netProfit, { showSign: true })}
                    </span>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span className="type-caption" style={{ fontSize: '0.75rem' }}>
                    {t('swipeTableHint')} →
                  </span>
                  <div className="mobile-h-table-wrap">
                    <table className="mobile-h-table">
                      <thead>
                        <tr>
                          <th>{t('colDate')}</th>
                          <th style={{ textAlign: 'right' }}>{t('colSalesShort')}</th>
                          <th style={{ textAlign: 'right' }}>{t('colPurchaseShort')}</th>
                          <th style={{ textAlign: 'right' }}>{t('colExpenseShort')}</th>
                          {totalProduction > 0 && <th style={{ textAlign: 'right' }}>{t('colProductionShort')}</th>}
                          <th style={{ textAlign: 'right' }}>{t('colNetProfitShort')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {processedRecords.map((r) => (
                          <tr key={r.id} onClick={() => setInspectRecord(r)}>
                            <td style={{ fontWeight: 600 }}>{formatDisplayDate(r.date, language)}</td>
                            <td className="tabular-nums text-credit" style={{ textAlign: 'right' }}>
                              {r.revenue > 0 ? formatINR(r.revenue) : '–'}
                            </td>
                            <td className="tabular-nums" style={{ textAlign: 'right' }}>
                              {r.cost > 0 ? formatINR(r.cost) : '–'}
                            </td>
                            <td className="tabular-nums text-debit" style={{ textAlign: 'right' }}>
                              {r.expenses > 0 ? formatINR(r.expenses) : '–'}
                            </td>
                            {totalProduction > 0 && (
                              <td className="tabular-nums" style={{ textAlign: 'right' }}>
                                {r.production > 0 ? qtyFormatter.format(r.production) : '–'}
                              </td>
                            )}
                            <td
                              className="tabular-nums"
                              style={{
                                textAlign: 'right',
                                fontWeight: 700,
                                color: r.profit >= 0 ? 'var(--income)' : 'var(--expense)',
                              }}
                            >
                              {formatINR(r.profit, { showSign: true })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'pl_statement' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="mh-card" style={{ padding: 14 }}>
                <h3 className="type-h2" style={{ marginBottom: 10 }}>{t('tabPL')}</h3>
                <BarComparisonChart
                  data={[...processedRecords]
                    .reverse()
                    .slice(-6)
                    .map((r) => ({
                      label: formatDisplayDate(r.date, language).slice(0, 6),
                      income: r.revenue,
                      expense: r.cost + r.expenses,
                    }))}
                />
              </div>
              <div className="mh-card" style={{ padding: 14 }}>
                <h3 className="type-h2" style={{ marginBottom: 10 }}>{t('grossProfit')} & {t('netProfit')}</h3>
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

          {activeTab === 'capital' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <Badge tone="income">{t('invested')}: {formatINR(totalInvested)}</Badge>
                  <Badge tone="expense">{t('withdrawn')}: {formatINR(totalWithdrawn)}</Badge>
                </div>
                {canManage && (
                  <Button variant="primary" size="sm" leftIcon={<Plus size={14} />} onClick={openNewInvDrawer}>
                    {t('addCapitalEntry')}
                  </Button>
                )}
              </div>
              {investments.length === 0 ? (
                <div className="mh-card"><EmptyState icon={Coins} message={t('noResults')} /></div>
              ) : (
                <div className="mobile-list-surface">
                  {investments.map((i) => (
                    <div key={i.id} className="mobile-entry-row" style={{ minHeight: 58 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>{i.person_name}</span>
                        <span
                          className={`tabular-nums ${i.type === 'INVESTMENT' ? 'text-credit' : 'text-debit'}`}
                          style={{ fontWeight: 700 }}
                        >
                          {formatINR(i.type === 'INVESTMENT' ? i.amount : -i.amount, { showSign: true })}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="type-caption">{formatDisplayDate(i.date, language)}</span>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteInvId(i.id)}
                            style={{ border: 'none', background: 'transparent', color: 'var(--expense)', fontSize: '0.78rem', fontWeight: 600, padding: 4 }}
                          >
                            {t('delete')}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {canManage && activeTab === 'ledger' && (
            <MobileFab label={t('newEntryShort')} onClick={handleOpenAddRecord} />
          )}

          {/* Mobile Row Action Sheet */}
          <Drawer
            open={Boolean(mobileActionRecId)}
            onClose={() => setMobileActionRecId(null)}
            title={
              mobileActionRecId
                ? formatDisplayDate(
                    processedRecords.find((x) => x.id === mobileActionRecId)?.date,
                    language
                  )
                : ''
            }
          >
            {(() => {
              const targetRec = processedRecords.find((x) => x.id === mobileActionRecId);
              if (!targetRec) return null;
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <button
                    type="button"
                    className="mh-menu-item mh-option-row"
                    style={{ justifyContent: 'flex-start', gap: 12 }}
                    onClick={() => {
                      setMobileActionRecId(null);
                      handleOpenEditRecord(targetRec);
                    }}
                  >
                    <Edit3 size={16} />
                    <span>{t('edit')}</span>
                  </button>
                  <button
                    type="button"
                    className="mh-menu-item mh-option-row mh-menu-item-danger"
                    style={{ justifyContent: 'flex-start', gap: 12 }}
                    onClick={() => {
                      setMobileActionRecId(null);
                      setConfirmDeleteRecId(targetRec.id);
                    }}
                  >
                    <Trash2 size={16} />
                    <span>{t('delete')}</span>
                  </button>
                </div>
              );
            })()}
          </Drawer>

          {/* Mobile Filter Bottom Sheet */}
          <FilterSheet
            open={mobileFilterOpen}
            onClose={() => setMobileFilterOpen(false)}
            onReset={() => {
              const defFy = getDefaultCurrentFinancialYear(latestFourFys) || latestFourFys[0];
              setPeriodFilter(defFy ? (`fy:${defFy.id}` as PeriodSelection) : 'all');
              setFilterStartDate('');
              setFilterEndDate('');
              setViewMode('cards');
              setMobileFilterOpen(false);
            }}
            onApply={() => {
              setPeriodFilter(draftPeriod);
              setFilterStartDate(draftStart);
              setFilterEndDate(draftEnd);
              setViewMode(draftView);
              setMobileFilterOpen(false);
            }}
          >
            <div>
              <div className="mh-label" style={{ marginBottom: 8 }}>{t('periodFilterTitle')}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {latestFourFys.map((fy) => {
                  const key = `fy:${fy.id}` as PeriodSelection;
                  const active = draftPeriod === key;
                  return (
                    <button
                      key={fy.id}
                      type="button"
                      className={`mh-menu-item mh-option-row ${active ? 'active' : ''}`}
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

            <div>
              <div className="mh-label" style={{ marginBottom: 8 }}>{t('viewCards')} / {t('viewTable')}</div>
              <div className="mh-segmented-pill">
                <button
                  type="button"
                  className={`mh-segmented-pill-btn ${draftView === 'cards' ? 'active' : ''}`}
                  onClick={() => setDraftView('cards')}
                >
                  <LayoutGrid size={14} />
                  <span>{t('viewCards')}</span>
                </button>
                <button
                  type="button"
                  className={`mh-segmented-pill-btn ${draftView === 'table' ? 'active' : ''}`}
                  onClick={() => setDraftView('table')}
                >
                  <TableIcon size={14} />
                  <span>{t('viewTable')}</span>
                </button>
              </div>
            </div>
          </FilterSheet>
        </div>
      ) : (
        <>
          {/* 5 Equal KPI Tiles (Ordered by Priority: Sales -> Padtar -> Net Profit -> Production -> Profit/Production) */}
          <div className="kpi-grid-5">
            <KpiTile
              label={t('colSales')}
              value={totalRev}
              deltaLabel={`${processedRecords.length}`}
              deltaTone="income"
              valueColor="var(--income)"
              sparkline={sparklineSales}
              subtext={`${t('avgPerVoucher')}: ${formatINR(avgMonthlyRev)}`}
            />
            <KpiTile
              label={t('padtarLabel')}
              value={totalPadtar}
              deltaLabel={`${padtarRatio.toFixed(1)}%`}
              deltaTone="expense"
              subtext={`${t('colPurchase')}: ${formatINR(totalPurchases)} · ${t('colExpense')}: ${formatINR(totalOperatingExp)}`}
            />
            <KpiTile
              label={t('netProfit')}
              value={netProfit}
              showSign
              deltaLabel={`${netMargin.toFixed(1)}%`}
              deltaTone={netProfit >= 0 ? 'income' : 'expense'}
              valueColor={netProfit >= 0 ? 'var(--income)' : 'var(--expense)'}
              sparkline={sparklineProfit}
              subtext={formatINR(netProfit, { showSign: true })}
            />
            <KpiTile
              label={t('colProduction')}
              value={totalProduction}
              isCurrency={false}
              displayOverride={totalProduction > 0 ? undefined : '–'}
              deltaLabel={
                processedRecords.filter((r) => r.production > 0).length > 0
                  ? `${processedRecords.filter((r) => r.production > 0).length}`
                  : undefined
              }
              deltaTone="asset"
              subtext={
                totalProduction > 0
                  ? `${t('colProduction')}: ${qtyFormatter.format(totalProduction)}`
                  : '—'
              }
            />
            <KpiTile
              label={t('colProfitPerProduction')}
              value={overallProfitPerProduction ?? 0}
              compact={false}
              showSign
              displayOverride={overallProfitPerProduction === null ? '–' : undefined}
              deltaTone={
                overallProfitPerProduction === null
                  ? 'neutral'
                  : overallProfitPerProduction >= 0
                    ? 'income'
                    : 'expense'
              }
              valueColor={
                overallProfitPerProduction === null
                  ? undefined
                  : overallProfitPerProduction >= 0
                    ? 'var(--income)'
                    : 'var(--expense)'
              }
              subtext={`${t('netProfit')} ÷ ${t('colProduction')}`}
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
                      [
                        t('colDate'),
                        t('colSales'),
                        t('colPurchase'),
                        t('colExpense'),
                        t('colProduction'),
                        t('colProfitPerProduction'),
                        t('colNetProfit'),
                        ...normalizedCustomCols.map((c) => c.name),
                        ...(hasAnyExtraDetails ? [t('extraFieldsTitle')] : []),
                      ],
                      processedRecords.map((r) => [
                        r.date,
                        r.revenue,
                        r.cost,
                        r.expenses,
                        r.production || '',
                        r.profitPerProduction !== null ? Number(r.profitPerProduction.toFixed(2)) : '',
                        r.profit,
                        ...normalizedCustomCols.map((col) => {
                          const v = evaluateCustomColumn(col, r, normalizedCustomCols);
                          return v !== null ? v : '';
                        }),
                        ...(hasAnyExtraDetails
                          ? [r.adHocEntries.map((ex) => `${ex.key}: ${ex.value}`).join(' | ')]
                          : []),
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
                          sales={r.revenue}
                          purchase={r.cost}
                          expense={r.expenses}
                          production={r.production}
                          profitPerProduction={r.profitPerProduction}
                          netProfit={r.profit}
                          marginPct={r.margin}
                          extraFields={r.extraEntries}
                          salesLabel={t('colSales')}
                          purchaseLabel={t('colPurchase')}
                          expenseLabel={t('colExpense')}
                          productionLabel={t('colProduction')}
                          profitPerProductionLabel={t('colProfitPerProduction')}
                          netLabel={t('colNetProfit')}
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
                      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center' }} className="tabular-nums">
                        <span className="text-credit" style={{ fontWeight: 700 }}>{formatINR(totalRev)}</span>
                        <span style={{ fontWeight: 600 }}>{formatINR(totalPurchases)}</span>
                        <span className="text-debit" style={{ fontWeight: 600 }}>{formatINR(totalOperatingExp)}</span>
                        {totalProduction > 0 && (
                          <span className="type-caption" style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                            {t('colProduction')}: {qtyFormatter.format(totalProduction)}
                          </span>
                        )}
                        {overallProfitPerProduction !== null && (
                          <span
                            style={{
                              fontWeight: 700,
                              color: overallProfitPerProduction >= 0 ? 'var(--income)' : 'var(--expense)',
                            }}
                          >
                            {t('colProfitPerProduction')}:{' '}
                            {formatPaiseINR(toPaise(overallProfitPerProduction), { showSign: true })}
                          </span>
                        )}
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
        </>
      )}

      {/* Inspect Entry Drawer */}
      <Drawer
        open={Boolean(inspectRecord)}
        onClose={() => setInspectRecord(null)}
        title={inspectRecord ? `${formatDisplayDate(inspectRecord.date, language)} · ${currentBiz.name}` : ''}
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
            <div className="mh-card" style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 }}>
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
              <div>
                <div className="type-caption">{t('colProduction')}</div>
                <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                  {inspectRecord.production > 0 ? qtyFormatter.format(inspectRecord.production) : '–'}
                </div>
              </div>
              <div>
                <div className="type-caption">{t('colProfitPerProduction')}</div>
                <div
                  className="tabular-nums"
                  style={{
                    fontWeight: 700,
                    fontSize: '1.05rem',
                    color:
                      inspectRecord.profitPerProduction === null
                        ? 'var(--text-muted)'
                        : inspectRecord.profitPerProduction >= 0
                          ? 'var(--income)'
                          : 'var(--expense)',
                  }}
                >
                  {inspectRecord.profitPerProduction !== null
                    ? formatPaiseINR(toPaise(inspectRecord.profitPerProduction), { showSign: true })
                    : '–'}
                </div>
              </div>
            </div>

            {inspectRecord.extraEntries.length > 0 && (
              <div className="mh-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="type-overline">{t('extraFieldsTitle')}</div>
                {inspectRecord.extraEntries.map((ex) => (
                  <div key={ex.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <span className="type-caption">{ex.key}</span>
                    <span className="tabular-nums" style={{ fontWeight: 600 }}>{ex.value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Add / Edit Entry Drawer */}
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
        title={
          editingRecordId
            ? `${t('edit')} · ${formatDisplayDate(bizDate, language)}`
            : `${t('voucherEntry')} · ${currentBiz.name}`
        }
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

          {/* Section 1: Date */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="type-overline">1 · {t('colDate')}</div>
            <DatePickerWithPresets
              label={t('colDate')}
              value={bizDate}
              onChange={(v) => setBizDate(v)}
              todayLabel={t('today')}
              yesterdayLabel={t('yesterday')}
              required
            />
          </div>

          {/* Section 2: Balance & Production */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <div className="type-overline">2 · {t('balance')} & {t('colProduction')}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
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
              <Input
                large
                label={t('colProduction')}
                type="number"
                step="any"
                min="0"
                inputMode="decimal"
                placeholder="0"
                value={bizProduction}
                onChange={(e) => setBizProduction(e.target.value)}
              />
            </div>
          </div>

          {inputCustomCols.length > 0 && (
            <div className="mh-card" style={{ padding: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
              {inputCustomCols.map((col) => (
                <Input
                  key={col.id}
                  large
                  label={`${col.name}${col.required ? ' *' : ''}`}
                  type={col.inputKind === 'text' ? 'text' : 'number'}
                  step={col.inputKind === 'text' ? undefined : 'any'}
                  inputMode={col.inputKind === 'text' ? 'text' : 'decimal'}
                  required={col.required}
                  value={globalCustomValues[col.dataKey] || ''}
                  onChange={(e) =>
                    setGlobalCustomValues({ ...globalCustomValues, [col.dataKey]: e.target.value })
                  }
                />
              ))}
            </div>
          )}

          {/* Section 3: Extra fields */}
          <div className="mh-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="type-overline">3 · {t('extraFieldsTitle')}</div>
            {customFields.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {customFields.map((f, idx) => (
                  <div
                    key={`${f.key}-${idx}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-subtle)',
                      fontSize: '0.84rem',
                    }}
                  >
                    <span><strong>{f.key}:</strong> {f.value}</span>
                    <IconButton
                      variant="ghost"
                      label={t('delete')}
                      onClick={() => setCustomFields((p) => p.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="mh-input"
                placeholder={t('fieldPlaceholder')}
                value={newFieldName}
                onChange={(e) => setNewFieldName(e.target.value)}
              />
              <input
                className="mh-input"
                placeholder={t('valuePlaceholder')}
                value={newFieldValue}
                onChange={(e) => setNewFieldValue(e.target.value)}
              />
              <Button
                variant="secondary"
                size="sm"
                aria-label="Add custom field"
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

          {/* Live Calculation Preview Strip (Net Profit + Profit Per Production) */}
          <div
            className="mh-card"
            style={{
              padding: '12px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              background: modalNetProfit >= 0 ? 'var(--income-tint)' : 'var(--expense-tint)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <span style={{ fontWeight: 600 }}>{t('colNetProfit')}</span>
              <span className="amt-cell" style={{ fontWeight: 800, color: modalNetProfit >= 0 ? 'var(--income)' : 'var(--expense)' }}>
                {formatPaiseINR(toPaise(modalNetProfit), { showSign: true })} · {t('margin')} {modalMargin}%
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                paddingTop: 8,
                borderTop: '1px solid var(--border)',
              }}
            >
              <div>
                <span style={{ fontWeight: 600, fontSize: '0.86rem' }}>{t('colProfitPerProduction')}</span>
                <span className="type-caption" style={{ marginLeft: 6, fontSize: '0.72rem' }}>
                  ({t('colNetProfit')} ÷ {t('colProduction')})
                </span>
              </div>
              <span
                className="amt-cell"
                style={{
                  fontWeight: 800,
                  color:
                    modalProfitPerProd === null
                      ? 'var(--text-muted)'
                      : modalProfitPerProd >= 0
                        ? 'var(--income)'
                        : 'var(--expense)',
                }}
              >
                {modalProfitPerProd !== null
                  ? formatPaiseINR(Math.round(modalProfitPerProd * 100), { showSign: true })
                  : '–'}
              </span>
            </div>
            {calculatedCustomCols.map((col) => {
              const val = evaluateCustomColumn(col, modalEvalCtx, normalizedCustomCols);
              const formatted = formatCustomColumnValue(val, col);
              return (
                <div
                  key={col.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    paddingTop: 8,
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: '0.86rem' }}>{col.name}</span>
                  <span
                    className="amt-cell"
                    style={{
                      fontWeight: 800,
                      color:
                        val === null
                          ? 'var(--text-muted)'
                          : typeof val === 'number' && col.resultFormat !== 'number'
                            ? val >= 0
                              ? 'var(--income)'
                              : 'var(--expense)'
                            : 'var(--text-primary)',
                    }}
                  >
                    {formatted}
                  </span>
                </div>
              );
            })}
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

      {/* Dynamic Columns & Formula Manager Drawer */}
      <ManageColumnsDrawer
        open={showAddColumnDrawer}
        onClose={() => setShowAddColumnDrawer(false)}
        business={currentBiz}
        columns={normalizedCustomCols}
        sampleRow={processedRecords[0] || null}
      />

      <ConfirmDialog
        open={confirmDeleteRecId !== null}
        onClose={() => setConfirmDeleteRecId(null)}
        onConfirm={handleConfirmDeleteRecord}
        title={t('deleteEntryTitle')}
        description={(() => {
          const rec = processedRecords.find((r) => r.id === confirmDeleteRecId);
          return rec
            ? `${t('deleteEntryDescPrefix')} "${formatDisplayDate(rec.date, language)}" (${formatPaiseINR(toPaise(rec.revenue || rec.cost || rec.expenses))})? ${t('deleteIrreversibleNote')}`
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

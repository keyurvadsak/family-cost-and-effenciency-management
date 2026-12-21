import { useMemo, useState } from 'react';
import { Calendar, Edit3, Lock, Plus, Star, Trash2, Unlock } from 'lucide-react';
import { financialYearApi, formatApiError, type FinancialYear } from '../../api';
import { useFinancialYearsQuery } from '../../hooks/useLedgerQueries';
import { queryClient, queryKeys } from '../../lib/queryClient';
import { sortFinancialYearsNewestFirst } from '../../lib/dateFilters';
import { getIstTodayIso } from '../../lib/dateInput';
import { formatDisplayDate } from '../../lib/format';
import { isSnapshotDirty } from '../../lib/dirtyState';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useIsMobile } from '../../hooks/useMediaQuery';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Drawer } from '../ui/Drawer';
import { DropdownMenu } from '../ui/DropdownMenu';
import EmptyState from '../ui/EmptyState';
import { InlineBanner } from '../ui/Banner';
import { DatePicker, Input } from '../ui/FormControls';
import { PageSkeleton } from '../ui/Skeleton';

function suggestNextFy(existing: FinancialYear[]): { label: string; start: string; end: string } {
  let nextYear = new Date().getFullYear();
  if (existing.length > 0) {
    const topStart = parseInt(existing[0].start_date.slice(0, 4), 10);
    if (Number.isFinite(topStart)) nextYear = topStart + 1;
  }
  return {
    label: `FY ${nextYear}-${String(nextYear + 1).slice(-2)}`,
    start: `${nextYear}-04-01`,
    end: `${nextYear + 1}-03-31`,
  };
}

export default function AdminFinancialYearsSection() {
  const { t, language } = useLanguage();
  const { showToast } = useToast();
  const isMobile = useIsMobile();

  const fyQ = useFinancialYearsQuery();
  const sortedYears = useMemo(() => sortFinancialYearsNewestFirst(fyQ.data), [fyQ.data]);
  const todayIso = getIstTodayIso();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingFy, setEditingFy] = useState<FinancialYear | null>(null);
  const [label, setLabel] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [initialSnap, setInitialSnap] = useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = useState(false);
  const [showDiscard, setShowDiscard] = useState(false);

  const [confirmDeleteFy, setConfirmDeleteFy] = useState<FinancialYear | null>(null);
  const [deleting, setDeleting] = useState(false);

  const openAddDrawer = () => {
    const sug = suggestNextFy(sortedYears);
    setEditingFy(null);
    setLabel(sug.label);
    setStartDate(sug.start);
    setEndDate(sug.end);
    setFormError(null);
    setInitialSnap({ label: sug.label, startDate: sug.start, endDate: sug.end });
    setDrawerOpen(true);
  };

  const openEditDrawer = (fy: FinancialYear) => {
    setEditingFy(fy);
    setLabel(fy.label);
    setStartDate(fy.start_date);
    setEndDate(fy.end_date);
    setFormError(null);
    setInitialSnap({ label: fy.label, startDate: fy.start_date, endDate: fy.end_date });
    setDrawerOpen(true);
  };

  const isDirty = useMemo(
    () => isSnapshotDirty(initialSnap, { label, startDate, endDate }),
    [initialSnap, label, startDate, endDate]
  );

  const requestClose = () => {
    if (editingFy && isDirty && !saving) {
      setShowDiscard(true);
      return;
    }
    setDrawerOpen(false);
  };

  const handleSave = async () => {
    const clean = label.trim();
    if (!clean || !startDate || !endDate) {
      setFormError(t('requiredField'));
      return;
    }
    if (endDate < startDate) {
      setFormError(t('fyDateError'));
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      const saved = editingFy
        ? await financialYearApi.update(editingFy.id, {
            label: clean,
            start_date: startDate,
            end_date: endDate,
          })
        : await financialYearApi.create({
            label: clean,
            start_date: startDate,
            end_date: endDate,
          });
      queryClient.setQueryData<FinancialYear[]>(queryKeys.financialYears, (old) => {
        const prev = old || [];
        const next = editingFy
          ? prev.map((y) => (y.id === saved.id ? saved : y))
          : [...prev, saved];
        return sortFinancialYearsNewestFirst(next);
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
      setInitialSnap(null);
      setDrawerOpen(false);
      showToast(`${saved.label} — ${t('savedLabel')}`);
    } catch (err: any) {
      setFormError(formatApiError(err, t));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLock = async (fy: FinancialYear) => {
    try {
      const updated = await financialYearApi.lock(fy.id, !fy.is_locked);
      queryClient.setQueryData<FinancialYear[]>(queryKeys.financialYears, (old) =>
        (old || []).map((y) => (y.id === fy.id ? updated : y))
      );
      showToast(`${updated.label} — ${updated.is_locked ? t('adminFyLocked') : t('adminFyUnlock')}`);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const handleSetDefault = async (fy: FinancialYear) => {
    try {
      const updated = await financialYearApi.setDefault(fy.id);
      queryClient.setQueryData<FinancialYear[]>(queryKeys.financialYears, (old) =>
        (old || []).map((y) => ({ ...y, is_default: y.id === updated.id }))
      );
      showToast(`${updated.label} — ${t('adminFySetDefault')}`);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const handleDelete = async () => {
    if (!confirmDeleteFy) return;
    setDeleting(true);
    try {
      await financialYearApi.delete(confirmDeleteFy.id);
      queryClient.setQueryData<FinancialYear[]>(queryKeys.financialYears, (old) =>
        (old || []).filter((y) => y.id !== confirmDeleteFy.id)
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
      showToast(`${confirmDeleteFy.label} — ${t('delete')}`);
      setConfirmDeleteFy(null);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const isCurrentFy = (fy: FinancialYear) =>
    todayIso >= fy.start_date && todayIso <= fy.end_date;

  const columns = useMemo<ColumnDef<FinancialYear>[]>(
    () => [
      {
        key: 'label',
        header: t('financialYearsTitle'),
        render: (fy) => (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 700 }}>{fy.label}</span>
            {isCurrentFy(fy) && <Badge tone="income">{t('adminFyCurrent')}</Badge>}
            {fy.is_locked && (
              <Badge tone="neutral">
                <Lock size={11} /> {t('adminFyLocked')}
              </Badge>
            )}
            {fy.is_default && <Badge tone="gold">{t('adminFySetDefault')}</Badge>}
          </div>
        ),
      },
      {
        key: 'period',
        header: `${t('fyStartLabel')} – ${t('fyEndLabel')}`,
        render: (fy) => (
          <span>
            {formatDisplayDate(fy.start_date, language)} – {formatDisplayDate(fy.end_date, language)}
          </span>
        ),
      },
      {
        key: 'entries',
        header: t('adminFyEntriesCount'),
        align: 'right',
        render: (fy) => <span className="tabular-nums">{fy.entries_count ?? 0}</span>,
      },
      {
        key: 'actions',
        header: '',
        align: 'right',
        width: 56,
        render: (fy) => (
          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu
              items={[
                { label: t('edit'), icon: <Edit3 size={14} />, onClick: () => openEditDrawer(fy) },
                { label: t('adminFySetDefault'), icon: <Star size={14} />, onClick: () => void handleSetDefault(fy) },
                {
                  label: fy.is_locked ? t('adminFyUnlock') : t('adminFyLock'),
                  icon: fy.is_locked ? <Unlock size={14} /> : <Lock size={14} />,
                  onClick: () => void handleToggleLock(fy),
                },
                {
                  label: t('delete'),
                  icon: <Trash2 size={14} />,
                  danger: true,
                  onClick: () => setConfirmDeleteFy(fy),
                },
              ]}
            />
          </div>
        ),
      },
    ],
    [t, language, todayIso]
  );

  if (fyQ.isLoading) return <PageSkeleton cards={2} rows={5} />;

  return (
    <div className="page-stack animate-fade-in">
      <div className="admin-header-row">
        <div>
          <h2 className="admin-section-title">{t('adminSectionYears')}</h2>
          <p className="admin-section-desc">{t('adminFyTwelveMonthHint')}</p>
        </div>
        <Button variant="primary" leftIcon={<Plus size={16} />} onClick={openAddDrawer}>
          {t('fyAddBtn')}
        </Button>
      </div>

      {isMobile ? (
        sortedYears.length === 0 ? (
          <div className="admin-card">
            <EmptyState icon={Calendar} message={t('noResults')} actionLabel={t('fyAddBtn')} onAction={openAddDrawer} />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {sortedYears.map((fy) => (
              <div key={fy.id} className="admin-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700 }}>{fy.label}</span>
                    {isCurrentFy(fy) && <Badge tone="income">{t('adminFyCurrent')}</Badge>}
                    {fy.is_locked && <Badge tone="neutral">{t('adminFyLocked')}</Badge>}
                  </div>
                  <DropdownMenu
                    items={[
                      { label: t('edit'), icon: <Edit3 size={14} />, onClick: () => openEditDrawer(fy) },
                      { label: fy.is_locked ? t('adminFyUnlock') : t('adminFyLock'), icon: fy.is_locked ? <Unlock size={14} /> : <Lock size={14} />, onClick: () => void handleToggleLock(fy) },
                      { label: t('delete'), icon: <Trash2 size={14} />, danger: true, onClick: () => setConfirmDeleteFy(fy) },
                    ]}
                  />
                </div>
                <span className="type-caption">
                  {formatDisplayDate(fy.start_date, language)} – {formatDisplayDate(fy.end_date, language)}
                </span>
              </div>
            ))}
          </div>
        )
      ) : (
        <DataTable
          rows={sortedYears}
          columns={columns}
          getRowKey={(fy) => fy.id}
          onRowClick={openEditDrawer}
          emptyState={<EmptyState icon={Calendar} message={t('noResults')} actionLabel={t('fyAddBtn')} onAction={openAddDrawer} />}
        />
      )}

      {/* Add / Edit Financial Year Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={requestClose}
        title={editingFy ? `${t('edit')} · ${editingFy.label}` : t('fyAddBtn')}
        maxWidth={480}
        footer={
          <>
            <Button variant="secondary" onClick={requestClose}>{t('cancel')}</Button>
            <Button variant="primary" loading={saving} onClick={() => void handleSave()}>
              {editingFy ? t('fyUpdateBtn') : t('fyAddBtn')}
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {formError && <InlineBanner tone="error" message={formError} />}
          <Input large label={t('fyNameLabel')} value={label} onChange={(e) => setLabel(e.target.value)} required />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
            <DatePicker label={t('fyStartLabel')} value={startDate} onChange={setStartDate} required />
            <DatePicker label={t('fyEndLabel')} value={endDate} minDate={startDate || undefined} onChange={setEndDate} required />
          </div>
          <span className="type-caption">{t('adminFyTwelveMonthHint')}</span>
        </div>
      </Drawer>

      {/* Delete Guard (Blocks deletion when entries_count > 0, offers Lock instead) */}
      <ConfirmDialog
        open={Boolean(confirmDeleteFy)}
        onClose={() => setConfirmDeleteFy(null)}
        onConfirm={() => {
          if (confirmDeleteFy && (confirmDeleteFy.entries_count || 0) > 0) {
            const fy = confirmDeleteFy;
            setConfirmDeleteFy(null);
            if (!fy.is_locked) void handleToggleLock(fy);
            return;
          }
          void handleDelete();
        }}
        title={`${t('deleteFyTitle')} ${confirmDeleteFy?.label || ''}`}
        description={
          confirmDeleteFy && (confirmDeleteFy.entries_count || 0) > 0
            ? `${confirmDeleteFy.label}: ${confirmDeleteFy.entries_count} ${t('adminFyEntriesCount')}. ${t('adminFyLock')}?`
            : confirmDeleteFy
            ? `${t('deleteEntryDescPrefix')} "${confirmDeleteFy.label}"? ${t('deleteIrreversibleNote')}`
            : ''
        }
        confirmLabel={
          confirmDeleteFy && (confirmDeleteFy.entries_count || 0) > 0
            ? t('adminFyLock')
            : t('delete')
        }
        cancelLabel={t('cancel')}
        loading={deleting}
      />

      <ConfirmDialog
        open={showDiscard}
        onClose={() => setShowDiscard(false)}
        onConfirm={() => {
          setShowDiscard(false);
          setInitialSnap(null);
          setDrawerOpen(false);
        }}
        title={t('discardTitle')}
        description={t('discardDesc')}
        confirmLabel={t('discardConfirm')}
        cancelLabel={t('keepEditing')}
      />
    </div>
  );
}

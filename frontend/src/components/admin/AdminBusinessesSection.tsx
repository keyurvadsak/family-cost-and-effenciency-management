import { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Briefcase, Check, Edit3, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { businessApi, formatApiError, type Business, type User } from '../../api';
import {
  useBusinessesQuery,
  useCreateBusinessMutation,
  useDeleteBusinessMutation,
  useUsersQuery,
} from '../../hooks/useLedgerQueries';
import { queryClient, queryKeys } from '../../lib/queryClient';
import { isSnapshotDirty } from '../../lib/dirtyState';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useIsMobile } from '../../hooks/useMediaQuery';
import { Avatar } from '../ui/Avatar';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Drawer } from '../ui/Drawer';
import { DropdownMenu } from '../ui/DropdownMenu';
import EmptyState from '../ui/EmptyState';
import { Input, Select } from '../ui/FormControls';
import { Popover } from '../ui/Popover';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { PageSkeleton } from '../ui/Skeleton';

interface AdminBusinessesSectionProps {
  openAddTrigger?: number;
}

function OperatorPickerCell({
  biz,
  users,
  onSelectUser,
  noOpLabel,
  allMembersLabel,
}: {
  biz: Business;
  users: User[];
  onSelectUser: (biz: Business, managerId: number | null) => Promise<void>;
  noOpLabel: string;
  allMembersLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const anchorRef = useRef<HTMLButtonElement>(null);

  const mgr = users.find((u) => u.id === biz.manager_id);
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return users;
    return users.filter(
      (u) =>
        u.username.toLowerCase().includes(term) ||
        (u.display_name || '').toLowerCase().includes(term)
    );
  }, [users, q]);

  const listBody = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 8, minWidth: 240 }}>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="..." leftIcon={<Search size={14} />} />
      <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
        <button
          type="button"
          className={`mh-menu-item ${!biz.manager_id ? 'active' : ''}`}
          onClick={() => {
            setOpen(false);
            void onSelectUser(biz, null);
          }}
        >
          <span>{allMembersLabel}</span>
          {!biz.manager_id && <Check size={14} color="var(--gold)" />}
        </button>
        {filtered.map((u) => {
          const picked = u.id === biz.manager_id;
          return (
            <button
              key={u.id}
              type="button"
              className={`mh-menu-item ${picked ? 'active' : ''}`}
              onClick={() => {
                setOpen(false);
                void onSelectUser(biz, u.id);
              }}
            >
              <Avatar name={u.display_name || u.username} size={22} tone="ink" />
              <span style={{ flex: 1, textAlign: 'left' }}>{u.display_name || u.username}</span>
              {picked && <Check size={14} color="var(--gold)" />}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <button
        ref={anchorRef}
        type="button"
        onClick={() => {
          setQ('');
          setOpen((o) => !o);
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: '4px 10px',
          borderRadius: 'var(--radius-full)',
          border: '1px solid var(--border)',
          background: 'var(--bg-subtle)',
          cursor: 'pointer',
          minHeight: 34,
        }}
      >
        {mgr ? (
          <>
            <Avatar name={mgr.display_name || mgr.username} size={20} tone="ink" />
            <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)' }}>
              {mgr.display_name || mgr.username}
            </span>
          </>
        ) : (
          <span className="type-caption">{noOpLabel}</span>
        )}
      </button>

      <Popover open={open} anchorRef={anchorRef} mobileTitle={biz.name} onClose={() => setOpen(false)}>
        {listBody}
      </Popover>
    </div>
  );
}

export default function AdminBusinessesSection({ openAddTrigger = 0 }: AdminBusinessesSectionProps) {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const isMobile = useIsMobile();

  const businessesQ = useBusinessesQuery();
  const usersQ = useUsersQuery();
  const createBizMut = useCreateBusinessMutation();
  const deleteBizMut = useDeleteBusinessMutation();

  const businesses = businessesQ.data || [];
  const users = usersQ.data || [];

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingBiz, setEditingBiz] = useState<Business | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [managerId, setManagerId] = useState('');
  const [isArchived, setIsArchived] = useState(false);
  const [initialSnap, setInitialSnap] = useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = useState(false);
  const [showDiscard, setShowDiscard] = useState(false);

  const [confirmDeleteBiz, setConfirmDeleteBiz] = useState<Business | null>(null);

  const openAddDrawer = () => {
    setEditingBiz(null);
    setName('');
    setDescription('');
    setManagerId('');
    setIsArchived(false);
    setInitialSnap({ name: '', description: '', managerId: '', isArchived: false });
    setDrawerOpen(true);
  };

  useEffect(() => {
    if (openAddTrigger > 0) openAddDrawer();
  }, [openAddTrigger]);

  const openEditDrawer = (b: Business) => {
    const mgrStr = b.manager_id ? String(b.manager_id) : '';
    const arch = Boolean(b.is_archived);
    setEditingBiz(b);
    setName(b.name);
    setDescription(b.description || '');
    setManagerId(mgrStr);
    setIsArchived(arch);
    setInitialSnap({
      name: b.name,
      description: b.description || '',
      managerId: mgrStr,
      isArchived: arch,
    });
    setDrawerOpen(true);
  };

  const isDirty = useMemo(
    () => isSnapshotDirty(initialSnap, { name, description, managerId, isArchived }),
    [initialSnap, name, description, managerId, isArchived]
  );

  const requestClose = () => {
    if (isDirty && !saving) {
      setShowDiscard(true);
      return;
    }
    setDrawerOpen(false);
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      showToast(t('requiredField'), 'error');
      return;
    }
    setSaving(true);
    try {
      const mgrVal = managerId ? parseInt(managerId, 10) : null;
      if (editingBiz) {
        const updated = await businessApi.update(editingBiz.id, {
          name: cleanName,
          description: description.trim() || null,
          manager_id: mgrVal,
          is_archived: isArchived,
        });
        queryClient.setQueryData<Business[]>(queryKeys.businesses, (old) =>
          (old || []).map((x) => (x.id === updated.id ? updated : x))
        );
        showToast(`${updated.name} — ${t('savedLabel')}`);
      } else {
        const created = await createBizMut.mutateAsync({
          name: cleanName,
          description: description.trim() || undefined,
          manager_id: mgrVal ?? undefined,
        });
        showToast(`${created.name} — ${t('savedLabel')}`);
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
      setInitialSnap(null);
      setDrawerOpen(false);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleInlineOperatorChange = async (biz: Business, nextMgrId: number | null) => {
    try {
      const updated = await businessApi.update(biz.id, { manager_id: nextMgrId });
      queryClient.setQueryData<Business[]>(queryKeys.businesses, (old) =>
        (old || []).map((x) => (x.id === biz.id ? updated : x))
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
      showToast(`${updated.name} — ${t('savedLabel')}`);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const handleToggleArchive = async (biz: Business) => {
    const nextArch = !biz.is_archived;
    try {
      const updated = await businessApi.update(biz.id, { is_archived: nextArch });
      queryClient.setQueryData<Business[]>(queryKeys.businesses, (old) =>
        (old || []).map((x) => (x.id === biz.id ? updated : x))
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
      showToast(
        `${updated.name} — ${nextArch ? t('adminArchivedStatus') : t('adminActiveStatus')}`,
        'success',
        nextArch
          ? {
              actionLabel: t('undo'),
              onAction: () => void handleToggleArchive(updated),
            }
          : undefined
      );
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const handleDelete = async () => {
    if (!confirmDeleteBiz) return;
    try {
      await deleteBizMut.mutateAsync(confirmDeleteBiz.id);
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
      showToast(`${confirmDeleteBiz.name} — ${t('delete')}`);
      setConfirmDeleteBiz(null);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const columns = useMemo<ColumnDef<Business>[]>(
    () => [
      {
        key: 'name',
        header: t('navBusiness'),
        sortValue: (b) => b.name,
        render: (b) => (
          <div>
            <div style={{ fontWeight: 700 }}>{b.name}</div>
            {b.description && (
              <div className="type-caption" style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {b.description}
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'operator',
        header: t('operator'),
        render: (b) => (
          <OperatorPickerCell
            biz={b}
            users={users}
            onSelectUser={handleInlineOperatorChange}
            noOpLabel={t('adminNoOperator')}
            allMembersLabel={t('allMembers')}
          />
        ),
      },
      {
        key: 'records',
        header: t('entries'),
        align: 'right',
        sortValue: (b) => b.records_count || 0,
        render: (b) => <span className="tabular-nums">{b.records_count || 0}</span>,
      },
      {
        key: 'status',
        header: t('colStatus'),
        render: (b) => (
          <Badge tone={b.is_archived ? 'neutral' : 'income'}>
            {b.is_archived ? t('adminArchivedStatus') : t('adminActiveStatus')}
          </Badge>
        ),
      },
      {
        key: 'actions',
        header: '',
        align: 'right',
        width: 56,
        render: (b) => (
          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu
              items={[
                { label: t('edit'), icon: <Edit3 size={14} />, onClick: () => openEditDrawer(b) },
                {
                  label: b.is_archived ? t('adminRestore') : t('adminArchive'),
                  icon: b.is_archived ? <RotateCcw size={14} /> : <Archive size={14} />,
                  onClick: () => void handleToggleArchive(b),
                },
                {
                  label: t('delete'),
                  icon: <Trash2 size={14} />,
                  danger: true,
                  onClick: () => setConfirmDeleteBiz(b),
                },
              ]}
            />
          </div>
        ),
      },
    ],
    [t, users]
  );

  if (businessesQ.isLoading) return <PageSkeleton cards={2} rows={5} />;

  return (
    <div className="page-stack animate-fade-in">
      <div className="admin-header-row">
        <div>
          <h2 className="admin-section-title">{t('adminSectionBusinesses')}</h2>
          <p className="admin-section-desc">{t('businessPortalSubtitle')}</p>
        </div>
        <Button variant="primary" leftIcon={<Plus size={16} />} onClick={openAddDrawer}>
          {t('addBusiness')}
        </Button>
      </div>

      {isMobile ? (
        businesses.length === 0 ? (
          <div className="admin-card">
            <EmptyState icon={Briefcase} message={t('noResults')} actionLabel={t('addBusiness')} onAction={openAddDrawer} />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {businesses.map((b) => (
              <div
                key={b.id}
                className="admin-card admin-card-interactive"
                onClick={() => openEditDrawer(b)}
                style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{b.name}</div>
                    {b.description && <div className="type-caption">{b.description}</div>}
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu
                      items={[
                        { label: t('edit'), icon: <Edit3 size={14} />, onClick: () => openEditDrawer(b) },
                        { label: b.is_archived ? t('adminRestore') : t('adminArchive'), icon: <Archive size={14} />, onClick: () => void handleToggleArchive(b) },
                        { label: t('delete'), icon: <Trash2 size={14} />, danger: true, onClick: () => setConfirmDeleteBiz(b) },
                      ]}
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <OperatorPickerCell
                    biz={b}
                    users={users}
                    onSelectUser={handleInlineOperatorChange}
                    noOpLabel={t('adminNoOperator')}
                    allMembersLabel={t('allMembers')}
                  />
                  <Badge tone={b.is_archived ? 'neutral' : 'income'}>
                    {b.is_archived ? t('adminArchivedStatus') : t('adminActiveStatus')}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <DataTable
          rows={businesses}
          columns={columns}
          getRowKey={(b) => b.id}
          onRowClick={openEditDrawer}
          emptyState={<EmptyState icon={Briefcase} message={t('noResults')} actionLabel={t('addBusiness')} onAction={openAddDrawer} />}
        />
      )}

      {/* Add / Edit Business Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={requestClose}
        title={editingBiz ? `${t('edit')} · ${editingBiz.name}` : t('addBusiness')}
        maxWidth={480}
        footer={
          <>
            <Button variant="secondary" onClick={requestClose}>{t('cancel')}</Button>
            <Button
              variant="primary"
              disabled={editingBiz ? !isDirty : !name.trim()}
              loading={saving}
              onClick={() => void handleSave()}
            >
              {t('adminSaveChanges')}
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Input large label={t('addBusiness')} value={name} onChange={(e) => setName(e.target.value)} placeholder="Keyur Gems" required />
          <Input large label={t('particulars')} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="..." />
          <Select label={t('operator')} value={managerId} onChange={(e) => setManagerId(e.target.value)}>
            <option value="">{t('allMembers')}</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.display_name || u.username}
              </option>
            ))}
          </Select>

          {editingBiz && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label className="mh-label">{t('colStatus')}</label>
              <SegmentedTabs
                value={isArchived ? 'archived' : 'active'}
                onChange={(v) => setIsArchived(v === 'archived')}
                options={[
                  { value: 'active', label: t('adminActiveStatus') },
                  { value: 'archived', label: t('adminArchivedStatus') },
                ]}
              />
            </div>
          )}
        </div>
      </Drawer>

      {/* Delete / Archive Guard ConfirmDialog */}
      <ConfirmDialog
        open={Boolean(confirmDeleteBiz)}
        onClose={() => setConfirmDeleteBiz(null)}
        onConfirm={() => {
          if (confirmDeleteBiz && (confirmDeleteBiz.records_count || 0) > 0 && !confirmDeleteBiz.is_archived) {
            const b = confirmDeleteBiz;
            setConfirmDeleteBiz(null);
            void handleToggleArchive(b);
            return;
          }
          void handleDelete();
        }}
        title={`${t('deleteEntryTitle')} ${confirmDeleteBiz?.name || ''}`}
        description={
          confirmDeleteBiz
            ? (confirmDeleteBiz.records_count || 0) > 0 && !confirmDeleteBiz.is_archived
              ? `"${confirmDeleteBiz.name}" (${confirmDeleteBiz.records_count} ${t('entries')}). ${t('deleteBusinessConfirm')}`
              : `${t('deleteEntryDescPrefix')} "${confirmDeleteBiz.name}" (${confirmDeleteBiz.records_count || 0} ${t('entries')})? ${t('deleteIrreversibleNote')}`
            : t('deleteIrreversibleNote')
        }
        confirmLabel={
          confirmDeleteBiz && (confirmDeleteBiz.records_count || 0) > 0 && !confirmDeleteBiz.is_archived
            ? t('adminArchive')
            : t('delete')
        }
        cancelLabel={t('cancel')}
        loading={deleteBizMut.isPending}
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

import { useEffect, useMemo, useState } from 'react';
import { Bell, Check, Edit3, Plus, Search, Trash2, UserCheck, Users } from 'lucide-react';
import {
  familyApi,
  formatApiError,
  type FamilyMember,
  type User,
} from '../../api';
import {
  useCreateFamilyMemberMutation,
  useDeleteFamilyMemberMutation,
  useFamilyMembersQuery,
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
import { Input } from '../ui/FormControls';
import { PageSkeleton } from '../ui/Skeleton';
import { MentionWordsTokenInput } from './MentionWordsTokenInput';

const AVATAR_TONES = ['ink', 'gold', 'maroon'] as const;

interface AdminMembersSectionProps {
  openAddTrigger?: number;
}

export default function AdminMembersSection({ openAddTrigger = 0 }: AdminMembersSectionProps) {
  const { t, language } = useLanguage();
  const { showToast } = useToast();
  const isMobile = useIsMobile();

  const membersQ = useFamilyMembersQuery();
  const usersQ = useUsersQuery();
  const createMut = useCreateFamilyMemberMutation();
  const deleteMut = useDeleteFamilyMemberMutation();

  const members = membersQ.data || [];
  const users = usersQ.data || [];
  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const [search, setSearch] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<FamilyMember | null>(null);

  // Form fields
  const [name, setName] = useState('');
  const [avatarColor, setAvatarColor] = useState<string>('ink');
  const [isActive, setIsActive] = useState(true);
  const [keywords, setKeywords] = useState<string[]>([]);
  const [recipientIds, setRecipientIds] = useState<number[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [expenseNotifyIds, setExpenseNotifyIds] = useState<number[]>([]);
  const [expenseUserSearch, setExpenseUserSearch] = useState('');
  const [alsoNotify, setAlsoNotify] = useState(false);
  const [initialSnap, setInitialSnap] = useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [showDiscard, setShowDiscard] = useState(false);

  // Separate Send Reminder Dialog
  const [reminderTarget, setReminderTarget] = useState<FamilyMember | null>(null);
  const [reminderNote, setReminderNote] = useState('');
  const [sendingReminder, setSendingReminder] = useState(false);

  // Confirm Delete
  const [confirmDelete, setConfirmDelete] = useState<FamilyMember | null>(null);

  const openAddDrawer = () => {
    setEditingMember(null);
    setName('');
    setAvatarColor('ink');
    setIsActive(true);
    setKeywords([]);
    setRecipientIds([]);
    setUserSearch('');
    setExpenseNotifyIds([]);
    setExpenseUserSearch('');
    setAlsoNotify(false);
    setJustSaved(false);
    setInitialSnap({
      name: '',
      avatarColor: 'ink',
      isActive: true,
      keywords: [],
      recipientIds: [],
      expenseNotifyIds: [],
    });
    setDrawerOpen(true);
  };

  useEffect(() => {
    if (openAddTrigger > 0) {
      openAddDrawer();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openAddTrigger]);

  const openEditDrawer = (m: FamilyMember) => {
    const curKws = [...(m.mention_keywords || [])];
    const curUids = [...(m.allowed_user_ids || [])];
    const curExpUids = [...(m.expense_notify_user_ids || [])];
    const curColor = m.avatar_color || 'ink';
    const curActive = m.is_active !== false;
    setEditingMember(m);
    setName(m.name);
    setAvatarColor(curColor);
    setIsActive(curActive);
    setKeywords(curKws);
    setRecipientIds(curUids);
    setUserSearch('');
    setExpenseNotifyIds(curExpUids);
    setExpenseUserSearch('');
    setAlsoNotify(false);
    setJustSaved(false);
    setInitialSnap({
      name: m.name,
      avatarColor: curColor,
      isActive: curActive,
      keywords: curKws,
      recipientIds: curUids,
      expenseNotifyIds: curExpUids,
    });
    setDrawerOpen(true);
  };

  const isDirty = useMemo(
    () =>
      isSnapshotDirty(initialSnap, {
        name,
        avatarColor,
        isActive,
        keywords,
        recipientIds,
        expenseNotifyIds,
      }),
    [initialSnap, name, avatarColor, isActive, keywords, recipientIds, expenseNotifyIds]
  );

  const requestClose = () => {
    if (isDirty && !saving) {
      setShowDiscard(true);
      return;
    }
    setDrawerOpen(false);
  };

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.mention_keywords || []).some((k) => k.toLowerCase().includes(q))
    );
  }, [members, search]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        (u.display_name || '').toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const nonAdminUsers = useMemo(() => users.filter((u) => u.role !== 'admin'), [users]);

  const filteredExpenseUsers = useMemo(() => {
    const q = expenseUserSearch.trim().toLowerCase();
    if (!q) return nonAdminUsers;
    return nonAdminUsers.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        (u.display_name || '').toLowerCase().includes(q)
    );
  }, [nonAdminUsers, expenseUserSearch]);

  const handleSave = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      showToast(t('requiredField'), 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingMember) {
        const updatedProfile = await familyApi.update(editingMember.id, {
          name: cleanName,
          avatar_color: avatarColor,
          is_active: isActive,
          allowed_user_ids: recipientIds,
          expense_notify_user_ids: expenseNotifyIds,
        });
        const updatedRules = await familyApi.updateRules(editingMember.id, {
          cashbook_accounts: ['ALL_EXPENSES'],
          mention_keywords: keywords,
          notify_members: alsoNotify,
        });
        const merged: FamilyMember = { ...updatedProfile, ...updatedRules };
        queryClient.setQueryData<FamilyMember[]>(queryKeys.familyMembers, (old) =>
          (old || []).map((x) => (x.id === merged.id ? merged : x))
        );
        void queryClient.invalidateQueries({ queryKey: queryKeys.familyExpensesFeed(merged.id) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.bhegaExpensesFeed });
        void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
        setInitialSnap({
          name: merged.name,
          avatarColor: merged.avatar_color || 'ink',
          isActive: merged.is_active !== false,
          keywords: [...(merged.mention_keywords || [])],
          recipientIds: [...(merged.allowed_user_ids || [])],
          expenseNotifyIds: [...(merged.expense_notify_user_ids || [])],
        });
        setJustSaved(true);
        showToast(`${merged.name} — ${t('savedLabel')}`);
      } else {
        const created = await createMut.mutateAsync({
          name: cleanName,
          allowed_user_ids: recipientIds,
          cashbook_accounts: ['ALL_EXPENSES'],
          mention_keywords: keywords,
          opts: {
            avatar_color: avatarColor,
            is_active: isActive,
            expense_notify_user_ids: expenseNotifyIds,
          },
        });
        void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
        setInitialSnap(null);
        setDrawerOpen(false);
        showToast(`${created.name} — ${t('savedLabel')}`);
      }
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (m: FamilyMember) => {
    try {
      const updated = await familyApi.update(m.id, { is_active: !(m.is_active !== false) });
      queryClient.setQueryData<FamilyMember[]>(queryKeys.familyMembers, (old) =>
        (old || []).map((x) => (x.id === m.id ? updated : x))
      );
      showToast(`${m.name} — ${t('savedLabel')}`);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteMut.mutateAsync(confirmDelete.id);
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
      showToast(`${confirmDelete.name} — ${t('delete')}`);
      setConfirmDelete(null);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const openReminderDialog = (m: FamilyMember) => {
    const kwList = (m.mention_keywords || []).join(', ');
    const defaultMsg =
      language === 'gu'
        ? `કૃપા કરીને ${m.name}${kwList ? ` (${kwList})` : ''} ના ખાતામાં નવો ખર્ચ ઉમેરો.`
        : `Please add your latest expenses for ${m.name}${kwList ? ` (${kwList})` : ''}.`;
    setReminderNote(defaultMsg);
    setReminderTarget(m);
  };

  const handleSendReminder = async () => {
    if (!reminderTarget) return;
    setSendingReminder(true);
    try {
      await familyApi.notifyMembers(reminderTarget.id, {
        user_ids: reminderTarget.allowed_user_ids,
        message: reminderNote.trim() || undefined,
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
      showToast(`${reminderTarget.name} — ${t('reminderSentToast')}`);
      setReminderTarget(null);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setSendingReminder(false);
    }
  };

  const columns = useMemo<ColumnDef<FamilyMember>[]>(
    () => [
      {
        key: 'name',
        header: t('registeredMembers'),
        sortValue: (m) => m.name,
        render: (m) => (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Avatar
              name={m.name}
              size={34}
              tone={(m.avatar_color as any) || 'ink'}
            />
            <span style={{ fontWeight: 700 }}>{m.name}</span>
          </div>
        ),
      },
      {
        key: 'keywords',
        header: t('mentionKeywordsLabel'),
        render: (m) => {
          const kws = m.mention_keywords || [];
          if (kws.length === 0) return <span className="type-caption">—</span>;
          const visible = kws.slice(0, 3);
          const extra = kws.length - 3;
          return (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              {visible.map((kw) => (
                <Badge key={kw} tone="gold">
                  {kw}
                </Badge>
              ))}
              {extra > 0 && <Badge tone="neutral">+{extra}</Badge>}
            </div>
          );
        },
      },
      {
        key: 'recipients',
        header: t('notifyAddExpense'),
        render: (m) => {
          const recUsers = (m.allowed_user_ids || [])
            .map((uid) => userMap.get(uid))
            .filter(Boolean) as User[];
          if (recUsers.length === 0) {
            return <Badge tone="liability">{t('adminNoLoginLinked')}</Badge>;
          }
          const shown = recUsers.slice(0, 3);
          const more = recUsers.length - 3;
          return (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div className="admin-avatar-stack">
                {shown.map((u) => (
                  <Avatar key={u.id} name={u.display_name || u.username} size={26} tone="ink" />
                ))}
              </div>
              <span className="type-caption">
                {shown.map((u) => u.username).join(', ')}
                {more > 0 ? ` +${more}` : ''}
              </span>
            </div>
          );
        },
      },
      {
        key: 'status',
        header: t('colStatus'),
        render: (m) => {
          const active = m.is_active !== false;
          return (
            <Badge tone={active ? 'income' : 'neutral'}>
              {active ? t('adminActiveStatus') : t('adminInactiveStatus')}
            </Badge>
          );
        },
      },
      {
        key: 'actions',
        header: '',
        align: 'right',
        width: 56,
        render: (m) => (
          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu
              items={[
                { label: t('edit'), icon: <Edit3 size={14} />, onClick: () => openEditDrawer(m) },
                {
                  label: t('adminSendReminderBtn'),
                  icon: <Bell size={14} />,
                  onClick: () => openReminderDialog(m),
                },
                {
                  label: m.is_active !== false ? t('adminDeactivate') : t('adminActivate'),
                  icon: <UserCheck size={14} />,
                  onClick: () => void handleToggleActive(m),
                },
                {
                  label: t('delete'),
                  icon: <Trash2 size={14} />,
                  danger: true,
                  onClick: () => setConfirmDelete(m),
                },
              ]}
            />
          </div>
        ),
      },
    ],
    [t, userMap]
  );

  if (membersQ.isLoading) return <PageSkeleton cards={2} rows={5} />;

  return (
    <div className="page-stack animate-fade-in">
      <div className="admin-header-row">
        <div>
          <h2 className="admin-section-title">{t('adminSectionMembers')}</h2>
          <p className="admin-section-desc">{t('syncedAndManualSubtitle')}</p>
        </div>
        <Button variant="primary" leftIcon={<Plus size={16} />} onClick={openAddDrawer}>
          {t('adminAddMemberBtn')}
        </Button>
      </div>

      <div style={{ maxWidth: 320 }}>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('searchShortcut')}
          leftIcon={<Search size={16} />}
        />
      </div>

      {isMobile ? (
        filteredMembers.length === 0 ? (
          <div className="admin-card">
            <EmptyState
              icon={Users}
              message={t('noResults')}
              actionLabel={t('adminAddMemberBtn')}
              onAction={openAddDrawer}
            />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {filteredMembers.map((m) => {
              const kws = m.mention_keywords || [];
              const recUsers = (m.allowed_user_ids || [])
                .map((uid) => userMap.get(uid))
                .filter(Boolean) as User[];
              return (
                <div
                  key={m.id}
                  className="admin-card admin-card-interactive"
                  onClick={() => openEditDrawer(m)}
                  style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Avatar name={m.name} size={36} tone={(m.avatar_color as any) || 'ink'} />
                      <div>
                        <div style={{ fontWeight: 700 }}>{m.name}</div>
                        <Badge tone={m.is_active !== false ? 'income' : 'neutral'}>
                          {m.is_active !== false ? t('adminActiveStatus') : t('adminInactiveStatus')}
                        </Badge>
                      </div>
                    </div>
                    <div onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu
                        items={[
                          { label: t('edit'), icon: <Edit3 size={14} />, onClick: () => openEditDrawer(m) },
                          { label: t('adminSendReminderBtn'), icon: <Bell size={14} />, onClick: () => openReminderDialog(m) },
                          { label: t('delete'), icon: <Trash2 size={14} />, danger: true, onClick: () => setConfirmDelete(m) },
                        ]}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {kws.slice(0, 3).map((kw) => (
                      <Badge key={kw} tone="gold">{kw}</Badge>
                    ))}
                    {kws.length > 3 && <Badge tone="neutral">+{kws.length - 3}</Badge>}
                    {recUsers.length === 0 && <Badge tone="liability">{t('adminNoLoginLinked')}</Badge>}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <DataTable
          rows={filteredMembers}
          columns={columns}
          getRowKey={(m) => m.id}
          onRowClick={openEditDrawer}
          emptyState={
            <EmptyState
              icon={Users}
              message={t('noResults')}
              actionLabel={t('adminAddMemberBtn')}
              onAction={openAddDrawer}
            />
          }
        />
      )}

      {/* Right Edit/Add Member Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={requestClose}
        title={editingMember ? `${t('edit')} · ${editingMember.name}` : t('adminAddMemberBtn')}
        maxWidth={560}
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 10, flexWrap: 'wrap' }}>
            <div>
              {editingMember && (editingMember.allowed_user_ids || []).length > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Bell size={15} />}
                  onClick={() => openReminderDialog(editingMember)}
                >
                  {t('adminSendReminderBtn')}
                </Button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button variant="secondary" onClick={requestClose}>
                {t('cancel')}
              </Button>
              <Button
                variant="primary"
                disabled={editingMember ? !isDirty : !name.trim()}
                loading={saving}
                leftIcon={justSaved && !isDirty ? <Check size={15} /> : undefined}
                onClick={() => void handleSave()}
              >
                {justSaved && !isDirty ? t('adminSavedState') : t('adminSaveChanges')}
              </Button>
            </div>
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Section A: Profile */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="type-overline">1 · {t('registeredMembers')}</div>
            <Input
              large
              label={t('registeredMembers')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Hareshbhai"
              required
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {AVATAR_TONES.map((tone) => (
                <button
                  key={tone}
                  type="button"
                  onClick={() => setAvatarColor(tone)}
                  aria-label={`Avatar color ${tone}`}
                  style={{
                    padding: 3,
                    borderRadius: 'var(--radius-full)',
                    border: `2px solid ${avatarColor === tone ? 'var(--gold)' : 'transparent'}`,
                    background: 'transparent',
                    cursor: 'pointer',
                  }}
                >
                  <Avatar name={name || 'M'} size={32} tone={tone} />
                </button>
              ))}
            </div>
          </div>

          {/* Section B: Mention Words Token Input + Live Preview */}
          <div style={{ paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <MentionWordsTokenInput
              label={t('mentionKeywordsLabel')}
              keywords={keywords}
              onChange={setKeywords}
              memberId={editingMember?.id}
            />
          </div>

          {/* Section C: Notification Recipients Searchable Multi-Select */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <label className="mh-label" style={{ margin: 0 }}>{t('notifyAddExpense')}</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <Button size="sm" variant="ghost" onClick={() => setRecipientIds(users.map((u) => u.id))}>
                  {t('adminSelectAll')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setRecipientIds([])}>
                  {t('adminClearSelection')}
                </Button>
              </div>
            </div>

            {recipientIds.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div className="admin-avatar-stack">
                  {recipientIds.slice(0, 4).map((uid) => {
                    const u = userMap.get(uid);
                    return u ? (
                      <Avatar key={uid} name={u.display_name || u.username} size={26} tone="gold" />
                    ) : null;
                  })}
                </div>
                <span className="type-caption">{recipientIds.length} selected</span>
              </div>
            )}

            <Input
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder={t('searchShortcut')}
              leftIcon={<Search size={15} />}
            />

            <div className="admin-card" style={{ maxHeight: 220, overflowY: 'auto' }}>
              {filteredUsers.map((u) => {
                const picked = recipientIds.includes(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() =>
                      setRecipientIds((prev) =>
                        prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id]
                      )
                    }
                    className="admin-settings-row"
                    style={{
                      width: '100%',
                      background: picked ? 'var(--gold-tint)' : 'transparent',
                      border: 'none',
                      borderBottom: '1px solid var(--border)',
                      cursor: 'pointer',
                      padding: '10px 14px',
                      minHeight: 48,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Avatar name={u.display_name || u.username} size={28} tone="ink" />
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                          {u.display_name || u.username}
                        </div>
                        <div className="type-caption">@{u.username}</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Badge tone={u.role === 'admin' ? 'gold' : 'neutral'}>
                        {u.role === 'admin' ? t('roleAdmin') : t('roleMember')}
                      </Badge>
                      {picked && <Check size={16} color="var(--gold)" />}
                    </div>
                  </button>
                );
              })}
            </div>

            {editingMember && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.86rem', cursor: 'pointer', paddingTop: 4 }}>
                <input
                  type="checkbox"
                  checked={alsoNotify}
                  onChange={(e) => setAlsoNotify(e.target.checked)}
                />
                <span>{t('adminNotifyOnSaveLabel')}</span>
              </label>
            )}
          </div>

          {/* Section D: Notify Admin & Selected Users When Expense Added */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div>
                <div className="type-overline">4 · {t('expenseAddedAlertLabel')}</div>
                <div className="type-caption" style={{ marginTop: 2 }}>{t('expenseAddedAlertHint')}</div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <Button size="sm" variant="ghost" onClick={() => setExpenseNotifyIds(nonAdminUsers.map((u) => u.id))}>
                  {t('adminSelectAll')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setExpenseNotifyIds([])}>
                  {t('adminClearSelection')}
                </Button>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Badge tone="gold">{t('adminsAlwaysBadge')}</Badge>
              {expenseNotifyIds.length > 0 && (
                <>
                  <div className="admin-avatar-stack">
                    {expenseNotifyIds.slice(0, 4).map((uid) => {
                      const u = userMap.get(uid);
                      return u ? (
                        <Avatar key={uid} name={u.display_name || u.username} size={24} tone="ink" />
                      ) : null;
                    })}
                  </div>
                  <span className="type-caption">+{expenseNotifyIds.length}</span>
                </>
              )}
            </div>

            {nonAdminUsers.length > 0 && (
              <>
                <Input
                  value={expenseUserSearch}
                  onChange={(e) => setExpenseUserSearch(e.target.value)}
                  placeholder={t('searchShortcut')}
                  leftIcon={<Search size={15} />}
                />
                <div className="admin-card" style={{ maxHeight: 190, overflowY: 'auto' }}>
                  {filteredExpenseUsers.map((u) => {
                    const picked = expenseNotifyIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() =>
                          setExpenseNotifyIds((prev) =>
                            prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id]
                          )
                        }
                        className="admin-settings-row"
                        style={{
                          width: '100%',
                          background: picked ? 'var(--gold-tint)' : 'transparent',
                          border: 'none',
                          borderBottom: '1px solid var(--border)',
                          cursor: 'pointer',
                          padding: '10px 14px',
                          minHeight: 48,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <Avatar name={u.display_name || u.username} size={28} tone="ink" />
                          <div style={{ textAlign: 'left' }}>
                            <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                              {u.display_name || u.username}
                            </div>
                            <div className="type-caption">@{u.username}</div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Badge tone="neutral">{t('roleMember')}</Badge>
                          {picked && <Check size={16} color="var(--gold)" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </Drawer>

      {/* Send Reminder Drawer */}
      <Drawer
        open={Boolean(reminderTarget)}
        onClose={() => setReminderTarget(null)}
        title={t('notifyAddExpense')}
        subtitle={reminderTarget?.name}
        maxWidth={460}
        footer={
          <>
            <Button variant="secondary" onClick={() => setReminderTarget(null)}>{t('cancel')}</Button>
            <Button variant="primary" loading={sendingReminder} leftIcon={<Bell size={15} />} onClick={() => void handleSendReminder()}>
              {t('adminSendReminderBtn')}
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {(reminderTarget?.allowed_user_ids || []).map((uid) => {
              const u = userMap.get(uid);
              return u ? <Badge key={uid} tone="gold">{u.username}</Badge> : null;
            })}
          </div>
          <Input
            large
            label={t('particulars')}
            value={reminderNote}
            onChange={(e) => setReminderNote(e.target.value)}
          />
        </div>
      </Drawer>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
        title={`${t('deleteEntryTitle')} ${confirmDelete?.name || ''}`}
        description={
          confirmDelete
            ? `${t('deleteMemberDescPrefix')} "${confirmDelete.name}"? ${t('deleteIrreversibleNote')}`
            : t('deleteIrreversibleNote')
        }
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        loading={deleteMut.isPending}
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

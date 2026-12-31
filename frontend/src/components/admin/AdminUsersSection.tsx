import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Edit3,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { adminApi, formatApiError, type User } from '../../api';
import { useFamilyMembersQuery, useUsersQuery } from '../../hooks/useLedgerQueries';
import { queryClient, queryKeys } from '../../lib/queryClient';
import { formatIstDateTime, formatRelativeTime } from '../../lib/format';
import { useNowTick } from '../../hooks/useNowTick';
import { useAuth } from '../../context/AuthContext';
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
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { PageSkeleton } from '../ui/Skeleton';

interface AdminUsersSectionProps {
  openAddTrigger?: number;
}

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#';
  let out = '';
  for (let i = 0; i < 12; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function getPasswordStrength(pwd: string): { score: number; label: string; color: string } {
  if (!pwd) return { score: 0, label: '—', color: 'var(--border)' };
  let score = 1;
  if (pwd.length >= 8) score++;
  if (/[A-Z]/.test(pwd) && /[0-9]/.test(pwd)) score++;
  if (/[^A-Za-z0-9]/.test(pwd) && pwd.length >= 10) score++;
  const colors = ['var(--border)', 'var(--expense)', 'var(--warning)', 'var(--asset)', 'var(--income)'];
  const labels = ['', 'Weak', 'Fair', 'Good', 'Strong'];
  return { score, label: labels[score], color: colors[score] };
}

export default function AdminUsersSection({ openAddTrigger = 0 }: AdminUsersSectionProps) {
  const { user: currentUser } = useAuth();
  const { t, language } = useLanguage();
  const nowMs = useNowTick();
  const { showToast } = useToast();
  const isMobile = useIsMobile();

  const usersQ = useUsersQuery();
  const membersQ = useFamilyMembersQuery();
  const users = usersQ.data || [];
  const members = membersQ.data || [];

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'member'>('all');
  const [matrixOpen, setMatrixOpen] = useState(false);

  // Add / Edit User Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [linkedMemberId, setLinkedMemberId] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);

  // Reset Password Drawer
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [newPwd, setNewPwd] = useState('');
  const [resetting, setResetting] = useState(false);

  // Role / Status / Delete Confirm Dialogs
  const [roleConfirmTarget, setRoleConfirmTarget] = useState<User | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [mutating, setMutating] = useState(false);

  const memberForUser = (uid: number) =>
    members.find((m) => (m.allowed_user_ids || []).includes(uid)) || null;

  const openAddDrawer = () => {
    setEditingUser(null);
    setUsername('');
    setDisplayName('');
    setRole('member');
    setLinkedMemberId('');
    setPassword('');
    setDrawerOpen(true);
  };

  useEffect(() => {
    if (openAddTrigger > 0) openAddDrawer();
  }, [openAddTrigger]);

  const openEditDrawer = (u: User) => {
    const mem = memberForUser(u.id);
    setEditingUser(u);
    setUsername(u.username);
    setDisplayName(u.display_name || '');
    setRole(u.role);
    setLinkedMemberId(mem ? String(mem.id) : '');
    setPassword('');
    setDrawerOpen(true);
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        (u.display_name || '').toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter]);

  const handleSaveUser = async () => {
    if (!editingUser && (!username.trim() || !password.trim())) {
      showToast(t('requiredField'), 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingUser) {
        const updated = await adminApi.updateUser(editingUser.id, {
          display_name: displayName.trim() || '',
          role,
          linked_member_id: linkedMemberId ? parseInt(linkedMemberId, 10) : null,
        });
        queryClient.setQueryData<User[]>(queryKeys.users, (old) =>
          (old || []).map((x) => (x.id === updated.id ? updated : x))
        );
        void queryClient.invalidateQueries({ queryKey: queryKeys.familyMembers });
        showToast(`${updated.username} — ${t('savedLabel')}`);
      } else {
        const created = await adminApi.createUser({
          username: username.trim(),
          display_name: displayName.trim() || undefined,
          role,
          password,
          linked_member_id: linkedMemberId ? parseInt(linkedMemberId, 10) : undefined,
        });
        queryClient.setQueryData<User[]>(queryKeys.users, (old) => [...(old || []), created]);
        void queryClient.invalidateQueries({ queryKey: queryKeys.familyMembers });
        showToast(`${created.username} — ${t('savedLabel')}`);
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
      setDrawerOpen(false);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!resetTarget || !newPwd.trim()) return;
    setResetting(true);
    try {
      await adminApi.updateUser(resetTarget.id, { password: newPwd.trim() });
      showToast(`${resetTarget.username} — ${t('savedLabel')}`);
      setResetTarget(null);
      setNewPwd('');
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setResetting(false);
    }
  };

  const handleToggleActive = async (u: User) => {
    try {
      const updated = await adminApi.updateUser(u.id, { is_active: !(u.is_active !== false) });
      queryClient.setQueryData<User[]>(queryKeys.users, (old) =>
        (old || []).map((x) => (x.id === u.id ? updated : x))
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
      showToast(`${updated.username} — ${t('savedLabel')}`);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const handleConfirmRoleChange = async () => {
    if (!roleConfirmTarget) return;
    const nextRole = roleConfirmTarget.role === 'admin' ? 'member' : 'admin';
    setMutating(true);
    try {
      const updated = await adminApi.updateUser(roleConfirmTarget.id, { role: nextRole });
      queryClient.setQueryData<User[]>(queryKeys.users, (old) =>
        (old || []).map((x) => (x.id === updated.id ? updated : x))
      );
      showToast(`${updated.username} — ${nextRole === 'admin' ? t('roleAdmin') : t('roleMember')}`);
      setRoleConfirmTarget(null);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setMutating(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    setMutating(true);
    try {
      await adminApi.deleteUser(deleteTarget.id);
      queryClient.setQueryData<User[]>(queryKeys.users, (old) =>
        (old || []).filter((x) => x.id !== deleteTarget.id)
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
      showToast(`${deleteTarget.username} — ${t('delete')}`);
      setDeleteTarget(null);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setMutating(false);
    }
  };

  const columns = useMemo<ColumnDef<User>[]>(
    () => [
      {
        key: 'user',
        header: t('username'),
        sortValue: (u) => u.display_name || u.username,
        render: (u) => (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Avatar name={u.display_name || u.username} size={32} tone={u.role === 'admin' ? 'gold' : 'ink'} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {u.display_name || u.username}
              </div>
              <div className="type-caption">@{u.username}</div>
            </div>
          </div>
        ),
      },
      {
        key: 'role',
        header: t('accountType'),
        render: (u) => (
          <Badge tone={u.role === 'admin' ? 'gold' : 'neutral'}>
            {u.role === 'admin' ? t('roleAdmin') : t('roleMember')}
          </Badge>
        ),
      },
      {
        key: 'linked',
        header: t('adminLinkedMember'),
        render: (u) => {
          const m = memberForUser(u.id);
          return m ? <Badge tone="asset">{m.name}</Badge> : <span className="type-caption">—</span>;
        },
      },
      {
        key: 'status',
        header: t('colStatus'),
        render: (u) => {
          const active = u.is_active !== false;
          return (
            <Badge tone={active ? 'income' : 'expense'}>
              {active ? t('adminActiveStatus') : t('adminDisabledStatus')}
            </Badge>
          );
        },
      },
      {
        key: 'lastActive',
        header: t('adminLastActive'),
        render: (u) => (
          <span
            className="type-caption"
            title={u.last_active_at ? formatIstDateTime(u.last_active_at, language) : undefined}
          >
            {u.last_active_at
              ? formatRelativeTime(u.last_active_at, language, { nowMs })
              : '—'}
          </span>
        ),
      },
      {
        key: 'actions',
        header: '',
        align: 'right',
        width: 56,
        render: (u) => (
          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu
              items={[
                { label: t('edit'), icon: <Edit3 size={14} />, onClick: () => openEditDrawer(u) },
                {
                  label: t('adminResetPassword'),
                  icon: <KeyRound size={14} />,
                  onClick: () => {
                    setResetTarget(u);
                    setNewPwd('');
                  },
                },
                {
                  label: t('adminChangeRole'),
                  icon: <Shield size={14} />,
                  onClick: () => setRoleConfirmTarget(u),
                },
                {
                  label: u.is_active !== false ? t('adminDisabledStatus') : t('adminActivate'),
                  icon: u.is_active !== false ? <UserX size={14} /> : <UserCheck size={14} />,
                  onClick: () => void handleToggleActive(u),
                },
                ...(u.id !== currentUser?.id
                  ? [
                      {
                        label: t('delete'),
                        icon: <Trash2 size={14} />,
                        danger: true,
                        onClick: () => setDeleteTarget(u),
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        ),
      },
    ],
    [t, members, language, currentUser?.id, nowMs]
  );

  if (usersQ.isLoading) return <PageSkeleton cards={2} rows={5} />;

  const pwdStrength = getPasswordStrength(editingUser ? newPwd : password);

  return (
    <div className="page-stack animate-fade-in">
      <div className="admin-header-row">
        <div>
          <h2 className="admin-section-title">{t('adminSectionUsers')}</h2>
          <p className="admin-section-desc">{t('adminModuleDesc')}</p>
        </div>
        <Button variant="primary" leftIcon={<Plus size={16} />} onClick={openAddDrawer}>
          {t('adminAddUserBtn')}
        </Button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ flex: '1 1 220px', maxWidth: 320 }}>
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('searchShortcut')} leftIcon={<Search size={15} />} />
        </div>
        <SegmentedTabs
          value={roleFilter}
          onChange={setRoleFilter}
          options={[
            { value: 'all', label: t('allMembers') },
            { value: 'admin', label: t('roleAdmin') },
            { value: 'member', label: t('roleMember') },
          ]}
        />
      </div>

      {isMobile ? (
        filteredUsers.length === 0 ? (
          <div className="admin-card">
            <EmptyState icon={Users} message={t('noResults')} actionLabel={t('adminAddUserBtn')} onAction={openAddDrawer} />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filteredUsers.map((u) => {
              const m = memberForUser(u.id);
              return (
                <div key={u.id} className="admin-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Avatar name={u.display_name || u.username} size={34} tone={u.role === 'admin' ? 'gold' : 'ink'} />
                      <div>
                        <div style={{ fontWeight: 700 }}>{u.display_name || u.username}</div>
                        <div className="type-caption">@{u.username}</div>
                      </div>
                    </div>
                    <DropdownMenu
                      items={[
                        { label: t('edit'), icon: <Edit3 size={14} />, onClick: () => openEditDrawer(u) },
                        { label: t('adminResetPassword'), icon: <KeyRound size={14} />, onClick: () => setResetTarget(u) },
                        { label: t('adminChangeRole'), icon: <Shield size={14} />, onClick: () => setRoleConfirmTarget(u) },
                      ]}
                    />
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <Badge tone={u.role === 'admin' ? 'gold' : 'neutral'}>{u.role === 'admin' ? t('roleAdmin') : t('roleMember')}</Badge>
                    <Badge tone={u.is_active !== false ? 'income' : 'expense'}>{u.is_active !== false ? t('adminActiveStatus') : t('adminDisabledStatus')}</Badge>
                    {m && <Badge tone="asset">{m.name}</Badge>}
                    {u.last_active_at && (
                      <span className="type-caption" style={{ fontSize: '0.72rem' }}>
                        {formatRelativeTime(u.last_active_at, language, { nowMs })}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <DataTable
          rows={filteredUsers}
          columns={columns}
          getRowKey={(u) => u.id}
          emptyState={<EmptyState icon={Users} message={t('noResults')} actionLabel={t('adminAddUserBtn')} onAction={openAddDrawer} />}
        />
      )}

      {/* Collapsible Permissions Matrix Card */}
      <section className="admin-card" style={{ overflow: 'hidden' }}>
        <button
          type="button"
          onClick={() => setMatrixOpen((o) => !o)}
          className="admin-settings-row"
          style={{ width: '100%', background: 'transparent', border: 'none', cursor: 'pointer' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Shield size={18} color="var(--gold)" />
            <span style={{ fontWeight: 700, fontSize: '0.92rem' }}>{t('adminPermissionsTitle')}</span>
          </div>
          {matrixOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
        </button>
        {matrixOpen && (
          <div style={{ overflowX: 'auto', borderTop: '1px solid var(--border)' }}>
            <table className="mh-table">
              <thead>
                <tr>
                  <th>{t('accountType')}</th>
                  <th>{t('navBusiness')}</th>
                  <th>{t('navFamily')}</th>
                  <th>{t('navCashbook')}</th>
                  <th>{t('navAdmin')}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><Badge tone="gold">{t('roleAdmin')}</Badge></td>
                  <td><Check size={16} color="var(--income)" /></td>
                  <td><Check size={16} color="var(--income)" /></td>
                  <td><Check size={16} color="var(--income)" /></td>
                  <td><Check size={16} color="var(--income)" /></td>
                </tr>
                <tr>
                  <td><Badge tone="neutral">{t('roleMember')}</Badge></td>
                  <td>Operator only</td>
                  <td>Assigned only</td>
                  <td>Read only</td>
                  <td>—</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add / Edit User Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editingUser ? `${t('edit')} · ${editingUser.username}` : t('adminAddUserBtn')}
        maxWidth={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>{t('cancel')}</Button>
            <Button variant="primary" loading={saving} onClick={() => void handleSaveUser()}>
              {t('adminSaveChanges')}
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!editingUser && (
            <Input large label={t('username')} value={username} onChange={(e) => setUsername(e.target.value)} required />
          )}
          <Input large label={t('adminDisplayName')} value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Hardik Vadsak" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label className="mh-label">{t('accountType')}</label>
            <SegmentedTabs
              value={role}
              onChange={(v) => setRole(v)}
              options={[
                { value: 'member', label: t('roleMember') },
                { value: 'admin', label: t('roleAdmin') },
              ]}
            />
          </div>
          <Select label={t('adminLinkedMember')} value={linkedMemberId} onChange={(e) => setLinkedMemberId(e.target.value)}>
            <option value="">—</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </Select>
          {!editingUser && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <div style={{ flex: 1 }}>
                  <Input
                    large
                    label={t('password')}
                    type="text"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
                <Button
                  variant="secondary"
                  leftIcon={<RefreshCw size={14} />}
                  onClick={() => setPassword(generateTempPassword())}
                >
                  {t('adminGeneratePassword')}
                </Button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1, height: 6, borderRadius: 4, background: 'var(--bg-subtle)', overflow: 'hidden' }}>
                  <div style={{ width: `${(pwdStrength.score / 4) * 100}%`, height: '100%', background: pwdStrength.color, transition: 'width 180ms ease' }} />
                </div>
                <span className="type-caption" style={{ color: pwdStrength.color, fontWeight: 600 }}>{pwdStrength.label}</span>
              </div>
            </div>
          )}
        </div>
      </Drawer>

      {/* Reset Password Drawer */}
      <Drawer
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`${t('adminResetPassword')} · ${resetTarget?.username || ''}`}
        maxWidth={440}
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetTarget(null)}>{t('cancel')}</Button>
            <Button variant="primary" loading={resetting} disabled={!newPwd.trim()} onClick={() => void handleResetPassword()}>
              {t('save')}
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <div style={{ flex: 1 }}>
            <Input large label={t('password')} type="text" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} required />
          </div>
          <Button variant="secondary" leftIcon={<RefreshCw size={14} />} onClick={() => setNewPwd(generateTempPassword())}>
            {t('adminGeneratePassword')}
          </Button>
        </div>
      </Drawer>

      <ConfirmDialog
        open={Boolean(roleConfirmTarget)}
        onClose={() => setRoleConfirmTarget(null)}
        onConfirm={handleConfirmRoleChange}
        title={`${t('adminChangeRole')} · ${roleConfirmTarget?.username || ''}`}
        description={
          roleConfirmTarget
            ? `${roleConfirmTarget.username}: ${roleConfirmTarget.role} → ${roleConfirmTarget.role === 'admin' ? 'member' : 'admin'}`
            : ''
        }
        confirmLabel={t('adminChangeRole')}
        cancelLabel={t('cancel')}
        loading={mutating}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteUser}
        title={`${t('deleteEntryTitle')} ${deleteTarget?.username || ''}`}
        description={
          deleteTarget
            ? `${t('deleteEntryDescPrefix')} "${deleteTarget.username}"? ${t('deleteIrreversibleNote')}`
            : t('deleteIrreversibleNote')
        }
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        loading={mutating}
      />
    </div>
  );
}

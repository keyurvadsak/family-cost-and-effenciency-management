import React, { useState } from 'react';
import { Plus, Trash2, UserPlus, Users, Shield, Briefcase, Check } from 'lucide-react';
import { authApi, businessApi, familyApi, formatApiError, type FamilyMember } from '../api';
import {
  useFamilyMembersQuery,
  useBusinessesQuery,
  useUsersQuery,
  useCreateFamilyMemberMutation,
  useDeleteFamilyMemberMutation,
} from '../hooks/useLedgerQueries';
import { queryClient, queryKeys } from '../lib/queryClient';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/FormControls';
import { Avatar } from '../components/ui/Avatar';
import { Badge } from '../components/ui/Badge';
import { DropdownMenu } from '../components/ui/DropdownMenu';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { PageSkeleton } from '../components/ui/Skeleton';

export default function AdminPage() {
  const { showToast } = useToast();
  const { t } = useLanguage();

  const membersQ = useFamilyMembersQuery();
  const businessesQ = useBusinessesQuery();
  const usersQ = useUsersQuery();

  const members = membersQ.data || [];
  const businesses = businessesQ.data || [];
  const users = usersQ.data || [];

  const createMemberMut = useCreateFamilyMemberMutation();
  const deleteMemberMut = useDeleteFamilyMemberMutation();

  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberManagerIds, setNewMemberManagerIds] = useState<number[]>([]);
  const [confirmDeleteMember, setConfirmDeleteMember] = useState<FamilyMember | null>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [regLoading, setRegLoading] = useState(false);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim()) return;
    try {
      const created = await createMemberMut.mutateAsync({
        name: newMemberName.trim(),
        allowed_user_ids: newMemberManagerIds,
      });
      setNewMemberName('');
      setNewMemberManagerIds([]);
      showToast(`${created.name} ${t('savedLabel')}`);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const handleConfirmDeleteMember = async () => {
    if (!confirmDeleteMember) return;
    const targetName = confirmDeleteMember.name;
    try {
      await deleteMemberMut.mutateAsync(confirmDeleteMember.id);
      setConfirmDeleteMember(null);
      showToast(`${targetName} — ${t('delete')}`);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const handleRegisterUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) return;
    setRegLoading(true);
    try {
      const created = await authApi.register(username.trim(), password.trim(), role);
      queryClient.setQueryData(queryKeys.users, (old: any) => [...(old || []), created]);
      setUsername('');
      setPassword('');
      setRole('member');
      showToast(`${created.username} ${t('savedLabel')}`);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setRegLoading(false);
    }
  };

  const toggleFamilyAccess = async (member: FamilyMember, userId: number) => {
    const current = member.allowed_user_ids || [];
    const nextIds = current.includes(userId)
      ? current.filter((id) => id !== userId)
      : [...current, userId];
    try {
      await familyApi.updateAccess(member.id, nextIds);
      queryClient.setQueryData<FamilyMember[]>(queryKeys.familyMembers, (old) =>
        (old || []).map((m) => (m.id === member.id ? { ...m, allowed_user_ids: nextIds } : m))
      );
      showToast(`${member.name} — ${t('savedLabel')}`);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  const handleManagerChange = async (bizId: number, val: string) => {
    const managerId = val ? parseInt(val, 10) : null;
    try {
      const updated = await businessApi.updateManager(bizId, managerId);
      queryClient.setQueryData(queryKeys.businesses, (old: any) =>
        (old || []).map((b: any) => (b.id === bizId ? updated : b))
      );
      showToast(`${updated.name} — ${t('savedLabel')}`);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    }
  };

  if (membersQ.isLoading && businessesQ.isLoading) {
    return <PageSkeleton cards={3} rows={6} />;
  }

  return (
    <div className="page-stack animate-fade-in">
      <div>
        <h1 className="type-h1" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Shield size={22} color="var(--gold)" />
          <span>{t('navAdmin')}</span>
        </h1>
        <p className="type-caption">{t('adminModuleDesc')}</p>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
          gap: 18,
          alignItems: 'start',
        }}
      >
        {/* Panel 1: Family Members & Permissions */}
        <section className="mh-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Users size={18} color="var(--gold)" />
            <h2 className="type-h2">{t('navFamily')} ({members.length})</h2>
          </div>

          <form onSubmit={handleAddMember} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Input
              label={t('registeredMembers')}
              value={newMemberName}
              onChange={(e) => setNewMemberName(e.target.value)}
              placeholder="e.g. Jayeshbhai"
              required
            />

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {users.map((u) => {
                const active = newMemberManagerIds.includes(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() =>
                      setNewMemberManagerIds((prev) =>
                        prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                      )
                    }
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '5px 10px',
                      borderRadius: 'var(--radius-full)',
                      border: `1px solid ${active ? 'var(--gold-border)' : 'var(--border)'}`,
                      background: active ? 'var(--gold-tint)' : 'var(--bg-subtle)',
                      color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {active && <Check size={12} />}
                    <span>{u.username}</span>
                  </button>
                );
              })}
            </div>

            <Button type="submit" variant="primary" leftIcon={<Plus size={15} />} loading={createMemberMut.isPending}>
              {t('save')}
            </Button>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {members.map((m) => (
              <div key={m.id} className="mh-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Avatar name={m.name} size={30} tone="ink" />
                    <span style={{ fontWeight: 700 }}>{m.name}</span>
                  </div>
                  <DropdownMenu
                    items={[
                      {
                        label: t('delete'),
                        icon: <Trash2 size={14} />,
                        danger: true,
                        onClick: () => setConfirmDeleteMember(m),
                      },
                    ]}
                  />
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {users.map((u) => {
                    const allowed = (m.allowed_user_ids || []).includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleFamilyAccess(m, u.id)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '3px 9px',
                          borderRadius: 'var(--radius-full)',
                          border: `1px solid ${allowed ? 'var(--gold-border)' : 'var(--border)'}`,
                          background: allowed ? 'var(--gold-tint)' : 'transparent',
                          color: allowed ? 'var(--text-primary)' : 'var(--text-muted)',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {allowed && <Check size={11} />}
                        <span>{u.username}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Panel 2: Register User Account */}
        <section className="mh-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <UserPlus size={18} color="var(--asset)" />
            <h2 className="type-h2">{t('username')} · {users.length}</h2>
          </div>

          <form onSubmit={handleRegisterUser} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Input label={t('username')} value={username} onChange={(e) => setUsername(e.target.value)} required />
            <Input label={t('password')} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <Select label={t('accountType')} value={role} onChange={(e) => setRole(e.target.value as any)}>
              <option value="member">{t('roleMember')}</option>
              <option value="admin">{t('roleAdmin')}</option>
            </Select>
            <Button type="submit" variant="primary" leftIcon={<Shield size={15} />} loading={regLoading}>
              {t('save')}
            </Button>
          </form>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            {users.map((u) => (
              <Badge key={u.id} tone={u.role === 'admin' ? 'gold' : 'neutral'}>
                {u.username} · {u.role === 'admin' ? t('roleAdmin') : t('roleMember')}
              </Badge>
            ))}
          </div>
        </section>

        {/* Panel 3: Business Operators */}
        <section className="mh-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Briefcase size={18} color="var(--income)" />
            <h2 className="type-h2">{t('operator')} ({businesses.length})</h2>
          </div>

          {businesses.map((biz) => (
            <div key={biz.id} className="mh-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontWeight: 700 }}>{biz.name}</div>
              <Select value={biz.manager_id || ''} onChange={(e) => handleManagerChange(biz.id, e.target.value)}>
                <option value="">{t('allMembers')}</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.username}
                  </option>
                ))}
              </Select>
            </div>
          ))}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDeleteMember)}
        onClose={() => setConfirmDeleteMember(null)}
        onConfirm={handleConfirmDeleteMember}
        title={`${t('deleteEntryTitle')} ${confirmDeleteMember?.name || ''}`}
        description={
          confirmDeleteMember
            ? `${t('deleteMemberDescPrefix')} "${confirmDeleteMember.name}"? ${t('deleteIrreversibleNote')}`
            : t('deleteIrreversibleNote')
        }
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        loading={deleteMemberMut.isPending}
      />
    </div>
  );
}

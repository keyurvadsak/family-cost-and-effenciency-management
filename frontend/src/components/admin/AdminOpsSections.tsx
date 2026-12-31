import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Settings,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { adminApi, consolidatedApi, familyApi, formatApiError, type FamilyMember, type User } from '../../api';
import {
  useAdminNotificationsQuery,
  useBhegaExpenseFeedQuery,
  useConsolidatedAccountsListQuery,
  useConsolidatedBatchesQuery,
  useFamilyMembersQuery,
  useInvalidateConsolidated,
  useUsersQuery,
} from '../../hooks/useLedgerQueries';
import { queryClient, queryKeys } from '../../lib/queryClient';
import { formatDisplayDate, formatIstDateTime, formatRelativeTime } from '../../lib/format';
import { useNowTick } from '../../hooks/useNowTick';
import { formatPaiseINR, toPaise } from '../../lib/money';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { Avatar } from '../ui/Avatar';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { DataTable } from '../ui/DataTable';
import { Drawer } from '../ui/Drawer';
import EmptyState from '../ui/EmptyState';
import { Input, Select } from '../ui/FormControls';
import { PageSkeleton } from '../ui/Skeleton';
import { CashbookManageAccountsDrawer } from './CashbookCsvDrawers';

export function AdminAutoRulesSection({ onOpenMembers }: { onOpenMembers: () => void }) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const membersQ = useFamilyMembersQuery();
  const bhegaQ = useBhegaExpenseFeedQuery(true);

  const members = membersQ.data || [];
  const unmatched = bhegaQ.data?.cashbook_expenses || [];

  if (membersQ.isLoading || bhegaQ.isLoading) return <PageSkeleton cards={2} rows={5} />;

  return (
    <div className="admin-content-narrow page-stack animate-fade-in">
      <div className="admin-header-row">
        <div>
          <h2 className="admin-section-title">{t('adminSectionRules')}</h2>
          <p className="admin-section-desc">{t('bhegaKharchSubtitle')}</p>
        </div>
        <Button variant="primary" leftIcon={<Wand2 size={16} />} onClick={onOpenMembers}>
          {t('adminSectionMembers')}
        </Button>
      </div>

      <div className="admin-card" style={{ overflow: 'hidden' }}>
        {members.map((m) => {
          const kws = m.mention_keywords || [];
          return (
            <div key={m.id} className="admin-settings-row">
              <div>
                <div style={{ fontWeight: 700 }}>{m.name}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
                  {kws.length === 0 ? (
                    <span className="type-caption">—</span>
                  ) : (
                    kws.map((k) => <Badge key={k} tone="gold">{k}</Badge>)
                  )}
                </div>
              </div>
              <Button size="sm" variant="secondary" onClick={onOpenMembers}>
                {t('edit')}
              </Button>
            </div>
          );
        })}
      </div>

      <div className="admin-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h3 className="type-h2">{t('bhegaKharchName')} · {unmatched.length}</h3>
            <p className="type-caption">{t('bhegaKharchSubtitle')}</p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => navigate('/dashboard/expenses?member=bhega')}>
            {t('open')}
          </Button>
        </div>

        {unmatched.slice(0, 8).map((u) => (
          <div key={u.tx_id} className="admin-settings-row" style={{ padding: '10px 0' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{u.description}</div>
              <div className="type-caption">{formatDisplayDate(u.date, language)} · {u.account_gujarati_name}</div>
            </div>
            <span className="amt-cell text-debit" style={{ fontWeight: 700 }}>
              {formatPaiseINR(toPaise(u.amount))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminNotificationsSection() {
  const { t, language } = useLanguage();
  const { showToast } = useToast();
  const nowMs = useNowTick();

  const membersQ = useFamilyMembersQuery();
  const usersQ = useUsersQuery();
  const notifsQ = useAdminNotificationsQuery();
  const members = membersQ.data || [];
  const users = usersQ.data || [];
  const notifs = notifsQ.data || [];
  const userMap = useMemo(() => new Map<number, User>(users.map((u) => [u.id, u])), [users]);
  const selectableUsers = useMemo(() => users.filter((u) => u.role !== 'admin'), [users]);

  const [sendOpen, setSendOpen] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const [alertTarget, setAlertTarget] = useState<FamilyMember | null>(null);
  const [alertUserIds, setAlertUserIds] = useState<number[]>([]);
  const [savingAlert, setSavingAlert] = useState(false);

  const handleSend = async () => {
    const idNum = parseInt(memberId || String(members[0]?.id || ''), 10);
    if (!idNum) return;
    setSending(true);
    try {
      await familyApi.notifyMembers(idNum, { message: message.trim() || undefined });
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminNotifications });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
      showToast(t('reminderSentToast'));
      setSendOpen(false);
      setMessage('');
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setSending(false);
    }
  };

  const openExpenseAlertDrawer = (m: FamilyMember) => {
    setAlertTarget(m);
    setAlertUserIds([...(m.expense_notify_user_ids || [])]);
  };

  const handleSaveExpenseAlerts = async () => {
    if (!alertTarget) return;
    setSavingAlert(true);
    try {
      const updated = await familyApi.update(alertTarget.id, {
        expense_notify_user_ids: alertUserIds,
      });
      queryClient.setQueryData<FamilyMember[]>(queryKeys.familyMembers, (old) =>
        (old || []).map((x) => (x.id === updated.id ? { ...x, ...updated } : x))
      );
      void queryClient.invalidateQueries({ queryKey: ['admin', 'auditLogs'] });
      showToast(`${updated.name} — ${t('savedLabel')}`);
      setAlertTarget(null);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setSavingAlert(false);
    }
  };

  if (notifsQ.isLoading) return <PageSkeleton cards={1} rows={5} />;

  return (
    <div className="admin-content-narrow page-stack animate-fade-in">
      <div className="admin-header-row">
        <div>
          <h2 className="admin-section-title">{t('adminSectionNotifications')}</h2>
          <p className="admin-section-desc">{t('notificationsTitle')}</p>
        </div>
        <Button
          variant="primary"
          leftIcon={<Bell size={16} />}
          disabled={members.length === 0}
          onClick={() => {
            if (!memberId && members[0]) setMemberId(String(members[0].id));
            setSendOpen(true);
          }}
        >
          {t('adminSendReminderBtn')}
        </Button>
      </div>

      {/* Expense-Added Alert Rules per Family Member */}
      <div className="admin-card" style={{ overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>{t('expenseAddedAlertLabel')}</div>
          <div className="type-caption" style={{ marginTop: 2 }}>{t('expenseAddedAlertHint')}</div>
        </div>
        {members.length === 0 ? (
          <EmptyState icon={Bell} message={t('noResults')} />
        ) : (
          members.map((m) => {
            const extraUsers = (m.expense_notify_user_ids || [])
              .map((uid) => userMap.get(uid))
              .filter(Boolean) as User[];
            return (
              <div key={m.id} className="admin-settings-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{m.name}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    <Badge tone="gold">{t('adminsAlwaysBadge')}</Badge>
                    {extraUsers.map((u) => (
                      <Badge key={u.id} tone="neutral">
                        {u.display_name || u.username}
                      </Badge>
                    ))}
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => openExpenseAlertDrawer(m)}>
                  {t('edit')}
                </Button>
              </div>
            );
          })
        )}
      </div>

      {notifs.length === 0 ? (
        <div className="admin-card">
          <EmptyState icon={Bell} message={t('noNotifications')} />
        </div>
      ) : (
        <div className="admin-card" style={{ overflow: 'hidden' }}>
          {notifs.map((n) => (
            <div key={n.id} className="admin-settings-row">
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>{n.title}</span>
                  <Badge tone={n.is_read ? 'neutral' : 'gold'}>
                    {n.is_read ? t('statusPaid') : 'Unread'}
                  </Badge>
                </div>
                <div className="type-caption" style={{ marginTop: 3 }}>{n.message}</div>
              </div>
              <span
                className="type-caption"
                title={formatIstDateTime(n.created_at, language)}
                style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
              >
                {formatIstDateTime(n.created_at, language)} ·{' '}
                {formatRelativeTime(n.created_at, language, { nowMs })}
              </span>
            </div>
          ))}
        </div>
      )}

      <Drawer
        open={sendOpen}
        onClose={() => setSendOpen(false)}
        title={t('notifyAddExpense')}
        maxWidth={460}
        footer={
          <>
            <Button variant="secondary" onClick={() => setSendOpen(false)}>{t('cancel')}</Button>
            <Button variant="primary" loading={sending} onClick={() => void handleSend()}>
              {t('adminSendReminderBtn')}
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Select label={t('registeredMembers')} value={memberId} onChange={(e) => setMemberId(e.target.value)}>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </Select>
          <Input large label={t('particulars')} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="..." />
        </div>
      </Drawer>

      <Drawer
        open={Boolean(alertTarget)}
        onClose={() => setAlertTarget(null)}
        title={t('expenseAddedAlertLabel')}
        subtitle={alertTarget?.name}
        maxWidth={480}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAlertTarget(null)}>{t('cancel')}</Button>
            <Button variant="primary" loading={savingAlert} onClick={() => void handleSaveExpenseAlerts()}>
              {t('adminSaveChanges')}
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p className="type-caption">{t('expenseAddedAlertHint')}</p>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <Badge tone="gold">{t('adminsAlwaysBadge')}</Badge>
            <div style={{ display: 'flex', gap: 6 }}>
              <Button size="sm" variant="ghost" onClick={() => setAlertUserIds(selectableUsers.map((u) => u.id))}>
                {t('adminSelectAll')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setAlertUserIds([])}>
                {t('adminClearSelection')}
              </Button>
            </div>
          </div>

          <div className="admin-card" style={{ maxHeight: 280, overflowY: 'auto' }}>
            {selectableUsers.length === 0 ? (
              <div style={{ padding: 14 }} className="type-caption">{t('noResults')}</div>
            ) : (
              selectableUsers.map((u) => {
                const picked = alertUserIds.includes(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() =>
                      setAlertUserIds((prev) =>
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
              })
            )}
          </div>
        </div>
      </Drawer>
    </div>
  );
}

export function AdminCashbookToolsSection() {
  const { t, language } = useLanguage();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const invalidateConsolidated = useInvalidateConsolidated();

  const batchesQ = useConsolidatedBatchesQuery();
  const accountsQ = useConsolidatedAccountsListQuery(true);
  const usersQ = useUsersQuery();
  const batches = batchesQ.data || [];
  const accounts = accountsQ.data || [];
  const users = usersQ.data || [];
  const nonAdminUsers = useMemo(() => users.filter((u) => u.role !== 'admin'), [users]);

  const [selectedUploadUserIds, setSelectedUploadUserIds] = useState<number[]>([]);
  const [savingUploadPerms, setSavingUploadPerms] = useState(false);

  useEffect(() => {
    setSelectedUploadUserIds(users.filter((u) => u.can_upload_csv).map((u) => u.id));
  }, [users]);

  const [accountsOpen, setAccountsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [confirmWord, setConfirmWord] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const handleSaveUploadPermissions = async () => {
    setSavingUploadPerms(true);
    try {
      const updated = await adminApi.updateCashbookUploadPermissions(selectedUploadUserIds);
      queryClient.setQueryData<User[]>(queryKeys.users, updated);
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'auditLogs'] });
      showToast(t('savedLabel'));
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setSavingUploadPerms(false);
    }
  };

  const handleSecureReset = async () => {
    setResetting(true);
    try {
      const res = await consolidatedApi.resetAllSecure(confirmWord, adminPassword);
      invalidateConsolidated();
      void queryClient.invalidateQueries({ queryKey: queryKeys.consolidatedBatches });
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOverview });
      setResetOpen(false);
      setConfirmWord('');
      setAdminPassword('');
      showToast(res.message);
    } catch (err: any) {
      showToast(formatApiError(err, t), 'error');
    } finally {
      setResetting(false);
    }
  };

  if (batchesQ.isLoading) return <PageSkeleton cards={2} rows={5} />;

  return (
    <div className="admin-content-narrow page-stack animate-fade-in">
      <div className="admin-header-row">
        <div>
          <h2 className="admin-section-title">{t('adminSectionCashbook')}</h2>
          <p className="admin-section-desc">{accounts.length} {t('manageAccounts')}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Button variant="secondary" leftIcon={<Settings size={15} />} onClick={() => setAccountsOpen(true)}>
            {t('manageAccounts')}
          </Button>
          <Button variant="primary" leftIcon={<BookOpen size={16} />} onClick={() => navigate('/dashboard/consolidated')}>
            {t('navCashbook')}
          </Button>
        </div>
      </div>

      {/* Who can see & use Upload CSV on Master Cashbook */}
      <div className="admin-card" style={{ overflow: 'hidden' }}>
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 260px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 700, fontSize: '0.96rem' }}>{t('csvUploadAccessTitle')}</span>
              <Badge tone="gold">{t('adminsAlwaysBadge')}</Badge>
            </div>
            <div className="type-caption" style={{ marginTop: 2 }}>{t('csvUploadAccessHint')}</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelectedUploadUserIds(nonAdminUsers.map((u) => u.id))}
            >
              {t('adminSelectAll')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelectedUploadUserIds([])}>
              {t('adminClearSelection')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={savingUploadPerms}
              onClick={() => void handleSaveUploadPermissions()}
            >
              {t('adminSaveChanges')}
            </Button>
          </div>
        </div>

        {nonAdminUsers.length === 0 ? (
          <div style={{ padding: 16 }} className="type-caption">{t('noResults')}</div>
        ) : (
          nonAdminUsers.map((u) => {
            const allowed = selectedUploadUserIds.includes(u.id);
            return (
              <button
                key={u.id}
                type="button"
                onClick={() =>
                  setSelectedUploadUserIds((prev) =>
                    prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id]
                  )
                }
                className="admin-settings-row"
                style={{
                  width: '100%',
                  background: allowed ? 'var(--gold-tint)' : 'transparent',
                  border: 'none',
                  borderBottom: '1px solid var(--border)',
                  cursor: 'pointer',
                  padding: '10px 18px',
                  minHeight: 50,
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
                  <Badge tone={allowed ? 'gold' : 'neutral'}>{t('roleMember')}</Badge>
                  {allowed && <Check size={16} color="var(--gold)" />}
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Upload History */}
      <DataTable
        rows={batches}
        getRowKey={(b) => `${b.source_batch}-${b.uploaded_at || ''}`}
        columns={[
          {
            key: 'batch',
            header: t('uploadCsv'),
            render: (b) => (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileSpreadsheet size={16} color="var(--gold)" />
                <span style={{ fontWeight: 600 }}>{b.source_batch}</span>
              </div>
            ),
          },
          {
            key: 'count',
            header: t('entries'),
            align: 'right',
            render: (b) => <span className="tabular-nums">{b.tx_count}</span>,
          },
          {
            key: 'span',
            header: t('colDate'),
            render: (b) => <span className="type-caption">{b.date_min || '—'} → {b.date_max || '—'}</span>,
          },
          {
            key: 'uploadedAt',
            header: t('adminAuditWhen'),
            render: (b) => (
              <span className="type-caption" style={{ whiteSpace: 'nowrap' }}>
                {b.uploaded_at ? formatIstDateTime(b.uploaded_at, language) : '—'}
              </span>
            ),
          },
        ]}
        emptyState={<EmptyState icon={FileSpreadsheet} message={t('noResults')} />}
      />

      {/* Danger Zone */}
      <section className="admin-danger-zone">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertTriangle size={18} color="var(--expense)" />
          <h3 style={{ fontWeight: 700, color: 'var(--expense)', fontSize: '1rem' }}>{t('adminDangerZone')}</h3>
        </div>
        <div className="admin-settings-row" style={{ padding: 0, borderBottom: 'none' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{t('adminClearCashbookTitle')}</div>
            <div className="type-caption">{t('adminClearCashbookDesc')}</div>
          </div>
          <Button
            variant="danger"
            leftIcon={<Trash2 size={15} />}
            onClick={() => {
              setConfirmWord('');
              setAdminPassword('');
              setResetOpen(true);
            }}
          >
            {t('clearAllData')}
          </Button>
        </div>
      </section>

      <Drawer
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title={t('adminClearCashbookTitle')}
        maxWidth={460}
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetOpen(false)}>{t('cancel')}</Button>
            <Button
              variant="danger"
              loading={resetting}
              disabled={confirmWord.trim().toUpperCase() !== 'CLEAR' || !adminPassword.trim()}
              onClick={() => void handleSecureReset()}
            >
              {t('clearAllData')}
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', color: 'var(--expense)', fontSize: '0.86rem' }}>
            <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{t('adminClearCashbookDesc')}</span>
          </div>
          <Input
            large
            label="Type CLEAR"
            value={confirmWord}
            onChange={(e) => setConfirmWord(e.target.value)}
            placeholder="CLEAR"
            required
          />
          <Input
            large
            label={t('password')}
            type="password"
            value={adminPassword}
            onChange={(e) => setAdminPassword(e.target.value)}
            required
          />
        </div>
      </Drawer>

      <CashbookManageAccountsDrawer open={accountsOpen} onClose={() => setAccountsOpen(false)} />
    </div>
  );
}

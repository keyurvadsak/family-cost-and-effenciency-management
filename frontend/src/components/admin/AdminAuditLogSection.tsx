import { useMemo, useState } from 'react';
import { History } from 'lucide-react';
import type { AuditLogEntry } from '../../api';
import {
  useAdminAuditLogsQuery,
  useFinancialYearsQuery,
  useUsersQuery,
} from '../../hooks/useLedgerQueries';
import {
  getLatestFourFinancialYears,
  resolvePeriodDateBounds,
  type PeriodSelection,
} from '../../lib/dateFilters';
import { exportToCSV, formatIstDateTime, formatRelativeTime } from '../../lib/format';
import { useNowTick } from '../../hooks/useNowTick';
import { useLanguage } from '../../context/LanguageContext';
import { useIsMobile } from '../../hooks/useMediaQuery';
import { Badge } from '../ui/Badge';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Drawer } from '../ui/Drawer';
import EmptyState from '../ui/EmptyState';
import { Select } from '../ui/FormControls';
import { PeriodFilterControl } from '../ui/PeriodFilterControl';
import { PageSkeleton } from '../ui/Skeleton';

export default function AdminAuditLogSection() {
  const { t, language } = useLanguage();
  const isMobile = useIsMobile();
  const nowMs = useNowTick();

  const usersQ = useUsersQuery();
  const fyQ = useFinancialYearsQuery();
  const users = usersQ.data || [];
  const latestFourFys = useMemo(() => getLatestFourFinancialYears(fyQ.data), [fyQ.data]);

  const [periodSel, setPeriodSel] = useState<PeriodSelection>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [actorId, setActorId] = useState('');
  const [inspectLog, setInspectLog] = useState<AuditLogEntry | null>(null);

  const bounds = useMemo(
    () => resolvePeriodDateBounds(periodSel, startDate, endDate, latestFourFys),
    [periodSel, startDate, endDate, latestFourFys]
  );

  const logsQ = useAdminAuditLogsQuery({
    start_date: bounds?.startDate || undefined,
    end_date: bounds?.endDate || undefined,
    actor_user_id: actorId ? parseInt(actorId, 10) : undefined,
  });
  const logs = logsQ.data || [];

  const columns = useMemo<ColumnDef<AuditLogEntry>[]>(
    () => [
      {
        key: 'actor',
        header: t('adminAuditActor'),
        sortValue: (l) => l.actor_username,
        render: (l) => <span style={{ fontWeight: 700 }}>{l.actor_username}</span>,
      },
      {
        key: 'action',
        header: t('adminAuditAction'),
        sortValue: (l) => l.action,
        render: (l) => <Badge tone="neutral">{l.action}</Badge>,
      },
      {
        key: 'target',
        header: t('adminAuditTarget'),
        render: (l) => <span>{l.entity_label || l.entity_type}</span>,
      },
      {
        key: 'when',
        header: t('adminAuditWhen'),
        sortValue: (l) => l.created_at,
        render: (l) => (
          <span className="type-caption" style={{ whiteSpace: 'nowrap' }}>
            {formatIstDateTime(l.created_at, language)} ·{' '}
            {formatRelativeTime(l.created_at, language, { nowMs })}
          </span>
        ),
      },
    ],
    [t, language, nowMs]
  );

  if (logsQ.isLoading) return <PageSkeleton cards={1} rows={6} />;

  return (
    <div className="page-stack animate-fade-in">
      <div className="admin-header-row">
        <div>
          <h2 className="admin-section-title">{t('adminSectionAudit')}</h2>
          <p className="admin-section-desc">{t('adminRecentActivity')}</p>
        </div>
      </div>

      <div className="admin-card" style={{ padding: 12, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <PeriodFilterControl
          selection={periodSel}
          customStart={startDate}
          customEnd={endDate}
          onSelectionChange={setPeriodSel}
          onCustomStartChange={setStartDate}
          onCustomEndChange={setEndDate}
          financialYears={latestFourFys}
          allLabel={t('periodAll')}
          byDateLabel={t('periodByDate')}
          fromLabel={t('fyStartLabel')}
          toLabel={t('fyEndLabel')}
        />
        <div style={{ minWidth: 165 }}>
          <Select value={actorId} onChange={(e) => setActorId(e.target.value)}>
            <option value="">{t('allMembers')}</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.username}</option>
            ))}
          </Select>
        </div>
      </div>

      {isMobile ? (
        logs.length === 0 ? (
          <div className="admin-card">
            <EmptyState icon={History} message={t('noResults')} />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {logs.map((l) => (
              <div
                key={l.id}
                className="admin-card admin-card-interactive"
                onClick={() => setInspectLog(l)}
                style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 700 }}>{l.actor_username}</span>
                  <Badge tone="neutral">{l.action}</Badge>
                </div>
                <div style={{ fontSize: '0.86rem' }}>{l.entity_label || l.entity_type}</div>
                <span className="type-caption">
                  {formatIstDateTime(l.created_at, language)} ·{' '}
                  {formatRelativeTime(l.created_at, language, { nowMs })}
                </span>
              </div>
            ))}
          </div>
        )
      ) : (
        <DataTable
          rows={logs}
          columns={columns}
          getRowKey={(l) => l.id}
          onRowClick={setInspectLog}
          showToolbar
          exportLabel={t('exportCsv')}
          onExport={() =>
            exportToCSV(
              'admin-audit-log.csv',
              [t('adminAuditActor'), t('adminAuditAction'), t('adminAuditTarget'), t('adminAuditWhen')],
              logs.map((l) => [
                l.actor_username,
                l.action,
                l.entity_label || l.entity_type,
                formatIstDateTime(l.created_at, language),
              ])
            )
          }
          emptyState={<EmptyState icon={History} message={t('noResults')} />}
        />
      )}

      <Drawer
        open={Boolean(inspectLog)}
        onClose={() => setInspectLog(null)}
        title={inspectLog ? `${inspectLog.action} · ${inspectLog.entity_label || inspectLog.entity_type}` : ''}
        subtitle={inspectLog ? `${inspectLog.actor_username} · ${formatIstDateTime(inspectLog.created_at, language)}` : ''}
        maxWidth={540}
      >
        {inspectLog && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {inspectLog.before_data && (
              <div className="admin-card" style={{ padding: 14 }}>
                <div className="type-overline" style={{ marginBottom: 6 }}>Before</div>
                <pre style={{ margin: 0, fontSize: '0.78rem', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                  {JSON.stringify(inspectLog.before_data, null, 2)}
                </pre>
              </div>
            )}
            {inspectLog.after_data && (
              <div className="admin-card" style={{ padding: 14 }}>
                <div className="type-overline" style={{ marginBottom: 6 }}>After</div>
                <pre style={{ margin: 0, fontSize: '0.78rem', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                  {JSON.stringify(inspectLog.after_data, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}

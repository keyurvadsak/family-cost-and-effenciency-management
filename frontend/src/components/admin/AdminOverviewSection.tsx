import { AlertTriangle, Briefcase, Calendar, Clock, Plus, Shield, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useAdminOverviewQuery } from '../../hooks/useLedgerQueries';
import { formatIstDateTime, formatIstTime, formatRelativeTime } from '../../lib/format';
import { useNowTick } from '../../hooks/useNowTick';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { KpiTile } from '../ui/KpiTile';
import { PageSkeleton } from '../ui/Skeleton';

interface AdminOverviewSectionProps {
  onNavigateSection: (section: string) => void;
  onQuickAdd: (target: 'members' | 'businesses' | 'users') => void;
}

export default function AdminOverviewSection({
  onNavigateSection,
  onQuickAdd,
}: AdminOverviewSectionProps) {
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const nowMs = useNowTick();
  const overviewQ = useAdminOverviewQuery();
  const data = overviewQ.data;

  if (overviewQ.isLoading || !data) {
    return <PageSkeleton cards={4} rows={4} />;
  }

  const { counts, needs_attention: attention, recent_activity: activity } = data;
  const attentionTotal =
    attention.members_without_login.length +
    attention.businesses_without_operator.length +
    (attention.unmatched_cashbook_count > 0 ? 1 : 0);

  return (
    <div className="admin-content-narrow page-stack animate-fade-in">
      <div className="admin-card" style={{ padding: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
        <div>
          <h2 className="type-h2">
            {user?.display_name || user?.username} · {t('navAdmin')}
          </h2>
          <p className="admin-section-desc">{t('adminModuleDesc')}</p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Button size="sm" variant="secondary" leftIcon={<Plus size={16} />} onClick={() => onQuickAdd('members')}>
            {t('adminAddMemberBtn')}
          </Button>
          <Button size="sm" variant="secondary" leftIcon={<Briefcase size={16} />} onClick={() => onQuickAdd('businesses')}>
            {t('addBusiness')}
          </Button>
          <Button size="sm" variant="secondary" leftIcon={<UserPlus size={16} />} onClick={() => onQuickAdd('users')}>
            {t('adminAddUserBtn')}
          </Button>
        </div>
      </div>

      {/* 4 Equal KPI Tiles */}
      <div className="kpi-grid-4">
        <KpiTile label={t('adminSectionMembers')} value={counts.family_members} isCurrency={false} />
        <KpiTile label={t('adminSectionBusinesses')} value={counts.businesses} isCurrency={false} />
        <KpiTile
          label={t('adminActiveUsers')}
          value={counts.active_users}
          isCurrency={false}
          subtext={`${counts.total_users}`}
        />
        <div className="kpi-tile">
          <div className="kpi-tile-head">
            <span className="kpi-tile-label" title={t('adminCurrentFy')}>
              {t('adminCurrentFy')}
            </span>
          </div>
          <div className="kpi-tile-value tabular-nums" style={{ fontSize: '1.35rem', color: 'var(--primary)' }}>
            {counts.current_fy}
          </div>
          <span className="kpi-tile-sub">{t('adminFyCurrent')}</span>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 24 }}>
        {/* Needs Attention */}
        <section className="admin-card" style={{ overflow: 'hidden' }}>
          <div className="admin-settings-row" style={{ background: 'var(--bg-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={18} color="var(--warning)" />
              <h3 style={{ fontWeight: 700, fontSize: '0.95rem' }}>{t('adminNeedsAttention')}</h3>
            </div>
            <Badge tone={attentionTotal > 0 ? 'liability' : 'income'}>{attentionTotal}</Badge>
          </div>

          {attentionTotal === 0 ? (
            <div style={{ padding: 20 }} className="type-caption">
              {t('statusPaid')} ✓
            </div>
          ) : (
            <div>
              {attention.members_without_login.map((m) => (
                <div key={`m-${m.id}`} className="admin-settings-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{m.name}</div>
                    <div className="type-caption">{t('adminNoLoginLinked')}</div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => onNavigateSection('members')}>
                    {t('edit')}
                  </Button>
                </div>
              ))}
              {attention.businesses_without_operator.map((b) => (
                <div key={`b-${b.id}`} className="admin-settings-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{b.name}</div>
                    <div className="type-caption">{t('adminNoOperator')}</div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => onNavigateSection('businesses')}>
                    {t('edit')}
                  </Button>
                </div>
              ))}
              {attention.unmatched_cashbook_count > 0 && (
                <div className="admin-settings-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{t('bhegaKharchName')}</div>
                    <div className="type-caption">
                      {attention.unmatched_cashbook_count} {t('entries')}
                    </div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => onNavigateSection('rules')}>
                    {t('open')}
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Recent Admin Activity */}
        <section className="admin-card" style={{ overflow: 'hidden' }}>
          <div className="admin-settings-row" style={{ background: 'var(--bg-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Clock size={18} color="var(--text-secondary)" />
              <h3 style={{ fontWeight: 700, fontSize: '0.95rem' }}>{t('adminRecentActivity')}</h3>
            </div>
            <Button size="sm" variant="ghost" onClick={() => onNavigateSection('audit')}>
              {t('viewAll')}
            </Button>
          </div>

          {activity.length === 0 ? (
            <div style={{ padding: 20 }} className="type-caption">
              {t('noResults')}
            </div>
          ) : (
            <div>
              {activity.map((item) => (
                <div key={item.id} className="admin-settings-row" style={{ padding: '12px 18px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <Shield size={16} color="var(--gold)" style={{ flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.86rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.actor_username} · {item.action}
                      </div>
                      <div className="type-caption" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.entity_label || item.entity_type}
                      </div>
                    </div>
                  </div>
                  <span
                    className="type-caption"
                    title={formatIstDateTime(item.created_at, language)}
                    style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                  >
                    {formatIstTime(item.created_at)} ·{' '}
                    {formatRelativeTime(item.created_at, language, { nowMs })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Shortcuts to Calendar / Users / Members */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
        <button type="button" className="admin-mobile-row" onClick={() => onNavigateSection('members')}>
          <Users size={20} color="var(--gold)" />
          <div>
            <div style={{ fontWeight: 600 }}>{t('adminSectionMembers')}</div>
            <div className="type-caption">{counts.family_members}</div>
          </div>
        </button>
        <button type="button" className="admin-mobile-row" onClick={() => onNavigateSection('years')}>
          <Calendar size={20} color="var(--asset)" />
          <div>
            <div style={{ fontWeight: 600 }}>{t('adminSectionYears')}</div>
            <div className="type-caption">{counts.current_fy}</div>
          </div>
        </button>
      </div>
    </div>
  );
}

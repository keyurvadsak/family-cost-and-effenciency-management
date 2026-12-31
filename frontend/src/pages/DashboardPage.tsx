import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Briefcase,
  Users,
  BookOpen,
  Shield,
  ChevronRight,
  Plus,
  Upload,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { consolidatedApi } from '../api';
import {
  useFamilyMembersQuery,
  useBusinessesQuery,
  useConsolidatedSummaryQuery,
  prefetchMemberExpenses,
  prefetchBusinessDetail,
  prefetchConsolidatedPortal,
} from '../hooks/useLedgerQueries';
import { formatCompactINR, formatDisplayDate, formatINR, formatRelativeTime } from '../lib/format';
import { getIstHour } from '../lib/dateInput';
import { useNowTick } from '../hooks/useNowTick';
import { Button, IconButton } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Skeleton } from '../components/ui/Skeleton';
import { Sparkline } from '../components/ui/Charts';
import { Avatar } from '../components/ui/Avatar';
import { useIsMobile } from '../hooks/useMediaQuery';

export default function DashboardPage() {
  const { user, isAdmin } = useAuth();
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const nowMs = useNowTick();

  const membersQ = useFamilyMembersQuery();
  const businessesQ = useBusinessesQuery();
  const summaryQ = useConsolidatedSummaryQuery();
  const recentTxQ = useQuery({
    queryKey: ['consolidated', 'recent', 5],
    queryFn: () => consolidatedApi.getTransactions({ limit: 5 }),
  });

  const members = membersQ.data || [];
  const businesses = businessesQ.data || [];
  const summary = summaryQ.data;
  const recentTx = recentTxQ.data || [];

  const firstAccessibleBusiness =
    businesses.find((b) => !b.is_archived && (isAdmin || b.manager_id === user?.id)) || null;
  const firstAccessibleMember =
    members.find(
      (m) => m.is_active !== false && (isAdmin || (m.allowed_user_ids || []).includes(user?.id as number))
    ) || null;
  const canUploadCsv = isAdmin || Boolean(user?.can_upload_csv);
  const hasQuickActions = Boolean(firstAccessibleBusiness || firstAccessibleMember || canUploadCsv);

  const hour = getIstHour();
  const greeting =
    hour < 12 ? t('goodMorning') : hour < 17 ? t('goodAfternoon') : t('goodEvening');

  const isRefreshing =
    membersQ.isFetching || businessesQ.isFetching || summaryQ.isFetching;
  const lastUpdatedAt = Math.max(
    summaryQ.dataUpdatedAt || 0,
    businessesQ.dataUpdatedAt || 0,
    membersQ.dataUpdatedAt || 0
  );

  const handleManualRefresh = () => {
    void membersQ.refetch();
    void businessesQ.refetch();
    void summaryQ.refetch();
    void recentTxQ.refetch();
  };

  const netPos = summary?.asset_liability_diff ?? 0;
  const netCompact = formatCompactINR(netPos, { showSign: true });
  const cashCompact = formatCompactINR(summary?.net_cash_balance ?? 0);
  const assetCompact = formatCompactINR(summary?.total_asset ?? 0);
  const liabCompact = formatCompactINR(summary?.total_liability ?? 0);

  if (isMobile) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Compact 1-line Mobile Greeting + Inline Updated Caption */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
            <h1
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'var(--mobile-font-title)',
                fontWeight: 700,
                lineHeight: 1.3,
                color: 'var(--text-primary)',
                minWidth: 0,
                overflowWrap: 'anywhere',
              }}
            >
              {greeting}, {user?.username}
            </h1>
            {lastUpdatedAt > 0 && (
              <button
                type="button"
                onClick={handleManualRefresh}
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  fontSize: '0.75rem',
                  color: 'var(--text-muted)',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  cursor: 'pointer',
                }}
              >
                {formatRelativeTime(lastUpdatedAt, language, { mode: 'updated', nowMs })}
              </button>
            )}
          </div>
          <p
            style={{
              fontSize: '0.8125rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.4,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {t('brandTagline')}
          </p>
        </div>

        {/* Compact Mobile Hero Card (~188px height, NO duplicate full number) */}
        <section
          className="mh-hero-surface"
          style={{ padding: '14px 16px', borderRadius: 'var(--mobile-card-radius)' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  color: 'rgba(255,255,255,0.74)',
                  lineHeight: 1.3,
                }}
              >
                {t('familyNetPosition')}
              </div>
              {summaryQ.isLoading ? (
                <Skeleton width={150} height={32} />
              ) : (
                <div
                  className="tabular-nums"
                  title={netCompact.full}
                  style={{
                    fontSize: 'var(--mobile-font-hero)',
                    fontWeight: 700,
                    lineHeight: 1.2,
                    marginTop: 2,
                  }}
                >
                  {netCompact.compact}
                </div>
              )}
            </div>
            <Sparkline data={[28, 31, 33, 36, 40, 44.6]} color="#D4A853" width={82} height={34} />
          </div>

          {/* 3-Column Mini Stats Row inside Hero */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 8,
              marginTop: 12,
              paddingTop: 10,
              borderTop: '1px solid rgba(255,255,255,0.14)',
            }}
          >
            <div title={cashCompact.full} style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.7)', lineHeight: 1.3 }}>
                {t('cashOnHand')}
              </div>
              <div className="tabular-nums" style={{ fontSize: '0.95rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                {summaryQ.isLoading ? '—' : cashCompact.compact}
              </div>
            </div>

            <div title={assetCompact.full} style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.7)', lineHeight: 1.3 }}>
                {t('totalAssets')}
              </div>
              <div className="tabular-nums" style={{ fontSize: '0.95rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                {summaryQ.isLoading ? '—' : assetCompact.compact}
              </div>
            </div>

            <div title={liabCompact.full} style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.7)', lineHeight: 1.3 }}>
                {t('totalLiabilities')}
              </div>
              <div className="tabular-nums" style={{ fontSize: '0.95rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                {summaryQ.isLoading ? '—' : liabCompact.compact}
              </div>
            </div>
          </div>
        </section>

        {/* Quick Actions Horizontal Chips (Only if user has permission) */}
        {hasQuickActions && (
          <div className="mobile-chip-row">
            {firstAccessibleBusiness && (
              <button
                type="button"
                className="mobile-filter-chip active"
                onClick={() => navigate(`/dashboard/business?biz=${firstAccessibleBusiness.id}&add=1`)}
              >
                <Plus size={14} />
                <span>{t('addVoucher')}</span>
              </button>
            )}
            {firstAccessibleMember && (
              <button
                type="button"
                className="mobile-filter-chip"
                onClick={() => navigate(`/dashboard/expenses?member=${firstAccessibleMember.id}&add=1`)}
              >
                <Plus size={14} />
                <span>{t('addExpense')}</span>
              </button>
            )}
            {canUploadCsv && (
              <button
                type="button"
                className="mobile-filter-chip"
                onClick={() => navigate('/dashboard/consolidated?upload=1')}
              >
                <Upload size={14} />
                <span>{t('uploadCsv')}</span>
              </button>
            )}
          </div>
        )}

        {/* Compact Module Rows (64-72px each so first row is visible above the fold) */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            {t('modulesHeading')}
          </h2>

          <div className="mobile-list-surface">
            <button
              type="button"
              onClick={() => navigate('/dashboard/business')}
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
                gap: 12,
                minHeight: 66,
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
                  <Briefcase size={18} strokeWidth={1.85} />
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)', lineHeight: 1.35 }}>
                    {t('navBusiness')}
                  </div>
                  <div className="type-caption" style={{ fontSize: '0.78rem' }}>
                    {businesses.length} {t('activeUnits')}
                  </div>
                </div>
              </div>
              <ChevronRight size={18} color="var(--text-muted)" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/dashboard/expenses')}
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
                gap: 12,
                minHeight: 66,
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 'var(--mobile-control-radius)',
                    background: 'var(--gold-tint)',
                    color: 'var(--gold)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Users size={18} strokeWidth={1.85} />
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)', lineHeight: 1.35 }}>
                    {t('navFamily')}
                  </div>
                  <div className="type-caption" style={{ fontSize: '0.78rem' }}>
                    {members.length} {t('registeredMembers')}
                  </div>
                </div>
              </div>
              <ChevronRight size={18} color="var(--text-muted)" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/dashboard/consolidated')}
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
                gap: 12,
                minHeight: 66,
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 'var(--mobile-control-radius)',
                    background: 'var(--income-tint)',
                    color: 'var(--income)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <BookOpen size={18} strokeWidth={1.85} />
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)', lineHeight: 1.35 }}>
                    {t('navCashbook')}
                  </div>
                  <div className="type-caption tabular-nums" style={{ fontSize: '0.78rem' }}>
                    {t('cashOnHand')}: {cashCompact.compact}
                  </div>
                </div>
              </div>
              <ChevronRight size={18} color="var(--text-muted)" />
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('/dashboard/admin')}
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
                  gap: 12,
                  minHeight: 66,
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 'var(--mobile-control-radius)',
                      background: 'var(--equity-tint)',
                      color: 'var(--equity)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Shield size={18} strokeWidth={1.85} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)', lineHeight: 1.35 }}>
                      {t('navAdmin')}
                    </div>
                    <div className="type-caption" style={{ fontSize: '0.78rem' }}>
                      {t('roleAdmin')}
                    </div>
                  </div>
                </div>
                <ChevronRight size={18} color="var(--text-muted)" />
              </button>
            )}
          </div>
        </section>

        {/* Dense Recent Cashbook Activity (3 items + See all) */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              {t('recentActivity')}
            </h2>
            <button
              type="button"
              onClick={() => navigate('/dashboard/consolidated')}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--primary)',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                padding: '6px 4px',
              }}
            >
              {t('viewAll')}
            </button>
          </div>

          <div className="mobile-list-surface">
            {recentTxQ.isLoading ? (
              <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Skeleton height={44} />
                <Skeleton height={44} />
                <Skeleton height={44} />
              </div>
            ) : recentTx.length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                {t('noResults')}
              </div>
            ) : (
              recentTx.slice(0, 3).map((tx) => {
                const isInflow = tx.inflow > 0;
                const amt = isInflow ? tx.inflow : tx.outflow;
                return (
                  <div
                    key={tx.id}
                    onClick={() => navigate('/dashboard/consolidated')}
                    className="mobile-entry-row"
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      minHeight: 58,
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: '0.875rem',
                          color: 'var(--text-primary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {tx.description || tx.primary_account}
                      </div>
                      <div className="type-caption" style={{ fontSize: '0.75rem' }}>
                        {formatDisplayDate(tx.date, language)} · {tx.business_stream}
                      </div>
                    </div>
                    <div
                      className="tabular-nums"
                      style={{
                        fontWeight: 700,
                        fontSize: '0.88rem',
                        color: isInflow ? 'var(--income)' : 'var(--expense)',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      {formatINR(isInflow ? amt : -amt, { showSign: true })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page-stack animate-fade-in">
      {/* Greeting & Freshness Row */}
      <div className="toolbar-row">
        <div>
          <h1 className="type-h1">
            {greeting}, {user?.username}
          </h1>
          <p className="type-caption">{t('brandTagline')}</p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {lastUpdatedAt > 0 && (
            <span className="type-caption" style={{ fontSize: '0.78rem' }}>
              {formatRelativeTime(lastUpdatedAt, language, { mode: 'updated', nowMs })}
            </span>
          )}
          <IconButton
            label={t('refresh')}
            onClick={handleManualRefresh}
            disabled={isRefreshing}
          >
            <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} />
          </IconButton>
        </div>
      </div>

      {/* Hero: Family Net Position */}
      <section className="mh-hero-surface" style={{ padding: '22px 24px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 18,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span
              style={{
                fontSize: '0.78rem',
                fontWeight: 600,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: 'rgba(255,255,255,0.72)',
              }}
            >
              {t('familyNetPosition')}
            </span>

            {summaryQ.isLoading ? (
              <Skeleton width={200} height={38} />
            ) : (
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                <span
                  className="tabular-nums"
                  title={netCompact.full}
                  style={{ fontSize: '2.1rem', fontWeight: 700, lineHeight: 1.15 }}
                >
                  {netCompact.compact}
                </span>
                <span style={{ fontSize: '0.84rem', color: '#E6C98C', fontWeight: 600 }}>
                  {netCompact.full}
                </span>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <Sparkline
              data={[28, 31, 33, 36, 40, 44.6]}
              color="#D4A853"
              width={110}
              height={36}
            />
          </div>
        </div>

        {/* 3 Sub-Metrics inside Hero */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 14,
            marginTop: 20,
            paddingTop: 16,
            borderTop: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          <div title={cashCompact.full}>
            <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.68)' }}>{t('cashOnHand')}</div>
            <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 700 }}>
              {summaryQ.isLoading ? '—' : cashCompact.compact}
            </div>
          </div>

          <div title={assetCompact.full}>
            <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.68)' }}>{t('totalAssets')}</div>
            <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 700 }}>
              {summaryQ.isLoading ? '—' : assetCompact.compact}
            </div>
          </div>

          <div title={liabCompact.full}>
            <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.68)' }}>{t('totalLiabilities')}</div>
            <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 700 }}>
              {summaryQ.isLoading ? '—' : liabCompact.compact}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.68)' }}>{t('transactionsRecorded')}</div>
            <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 700 }}>
              {summaryQ.isLoading ? '—' : (summary?.total_count ?? 0).toLocaleString('en-IN')}
            </div>
          </div>
        </div>
      </section>

      {/* Quick Actions (only rendered for actions the user has access to) */}
      {hasQuickActions && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="type-overline" style={{ marginRight: 4 }}>
            {t('quickActions')}:
          </span>
          {firstAccessibleBusiness && (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus size={15} />}
              onMouseEnter={() => prefetchBusinessDetail(firstAccessibleBusiness.id)}
              onClick={() => navigate(`/dashboard/business?biz=${firstAccessibleBusiness.id}&add=1`)}
            >
              {t('addVoucher')}
            </Button>
          )}
          {firstAccessibleMember && (
            <Button
              variant={firstAccessibleBusiness ? 'secondary' : 'primary'}
              size="sm"
              leftIcon={<Plus size={15} />}
              onMouseEnter={() => prefetchMemberExpenses(firstAccessibleMember.id)}
              onClick={() => navigate(`/dashboard/expenses?member=${firstAccessibleMember.id}&add=1`)}
            >
              {t('addExpense')}
            </Button>
          )}
          {canUploadCsv && (
            <Button
              variant={firstAccessibleBusiness || firstAccessibleMember ? 'secondary' : 'primary'}
              size="sm"
              leftIcon={<Upload size={15} />}
              onClick={() => navigate('/dashboard/consolidated?upload=1')}
            >
              {t('uploadCsv')}
            </Button>
          )}
        </div>
      )}

      {/* Balanced Module Cards Grid */}
      <section>
        <h2 className="type-h2" style={{ marginBottom: 12 }}>
          {t('modulesHeading')}
        </h2>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 310px), 1fr))',
            gap: 16,
          }}
        >
          {/* Business Accounting */}
          <div
            className="mh-card mh-card-interactive"
            onClick={() => navigate('/dashboard/business')}
            onMouseEnter={() => {
              if (businesses[0]) prefetchBusinessDetail(businesses[0].id);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && navigate('/dashboard/business')}
            style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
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
                <Badge tone="asset" >
                  {businesses.length} {t('activeUnits')}
                </Badge>
              </div>

              <div>
                <h3 className="type-h2">{t('navBusiness')}</h3>
                <p className="type-caption" style={{ marginTop: 4, fontSize: '0.84rem' }}>
                  {t('businessModuleDesc')}
                </p>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {businesses.slice(0, 3).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/dashboard/business?biz=${b.id}`);
                    }}
                    onMouseEnter={() => prefetchBusinessDetail(b.id)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 'var(--radius-full)',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-secondary)',
                      fontSize: '0.78rem',
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    {b.name}
                  </button>
                ))}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingTop: 12,
                borderTop: '1px solid var(--border)',
                color: 'var(--primary)',
                fontWeight: 600,
                fontSize: '0.875rem',
              }}
            >
              <span>{t('openLedger')}</span>
              <ChevronRight size={16} />
            </div>
          </div>

          {/* Family Expense Ledger */}
          <div
            className="mh-card mh-card-interactive"
            onClick={() => navigate('/dashboard/expenses')}
            onMouseEnter={() => {
              if (members[0]) prefetchMemberExpenses(members[0].id);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && navigate('/dashboard/expenses')}
            style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--gold-tint)',
                    color: 'var(--gold)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Users size={20} strokeWidth={1.75} />
                </div>
                <Badge tone="gold">
                  {members.length} {t('registeredMembers')}
                </Badge>
              </div>

              <div>
                <h3 className="type-h2">{t('navFamily')}</h3>
                <p className="type-caption" style={{ marginTop: 4, fontSize: '0.84rem' }}>
                  {t('familyModuleDesc')}
                </p>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {members.slice(0, 4).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/dashboard/expenses?member=${m.id}`);
                    }}
                    onMouseEnter={() => prefetchMemberExpenses(m.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 10px 4px 5px',
                      borderRadius: 'var(--radius-full)',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-secondary)',
                      fontSize: '0.78rem',
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    <Avatar name={m.name} size={18} tone="gold" />
                    <span>{m.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingTop: 12,
                borderTop: '1px solid var(--border)',
                color: 'var(--primary)',
                fontWeight: 600,
                fontSize: '0.875rem',
              }}
            >
              <span>{t('openLedger')}</span>
              <ChevronRight size={16} />
            </div>
          </div>

          {/* Master Cashbook */}
          <div
            className="mh-card mh-card-interactive"
            onClick={() => navigate('/dashboard/consolidated')}
            onMouseEnter={prefetchConsolidatedPortal}
            onFocus={prefetchConsolidatedPortal}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && navigate('/dashboard/consolidated')}
            style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--income-tint)',
                    color: 'var(--income)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <BookOpen size={20} strokeWidth={1.75} />
                </div>
                <Badge tone="income">
                  {summary?.total_count ?? 0} {t('entries')}
                </Badge>
              </div>

              <div>
                <h3 className="type-h2">{t('navCashbook')}</h3>
                <p className="type-caption" style={{ marginTop: 4, fontSize: '0.84rem' }}>
                  {t('cashbookModuleDesc')}
                </p>
              </div>

              <div className="tabular-nums" style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                {t('cashOnHand')}: {formatINR(summary?.net_cash_balance ?? 0)}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingTop: 12,
                borderTop: '1px solid var(--border)',
                color: 'var(--primary)',
                fontWeight: 600,
                fontSize: '0.875rem',
              }}
            >
              <span>{t('openLedger')}</span>
              <ChevronRight size={16} />
            </div>
          </div>

          {/* Admin Panel Card (Admin Only) */}
          {isAdmin && (
            <div
              className="mh-card mh-card-interactive"
              onClick={() => navigate('/dashboard/admin')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && navigate('/dashboard/admin')}
              style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--equity-tint)',
                      color: 'var(--equity)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Shield size={20} strokeWidth={1.75} />
                  </div>
                  <Badge tone="gold">{t('roleAdmin')}</Badge>
                </div>
                <div>
                  <h3 className="type-h2">{t('navAdmin')}</h3>
                  <p className="type-caption" style={{ marginTop: 4, fontSize: '0.84rem' }}>
                    {t('adminModuleDesc')}
                  </p>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingTop: 12,
                  borderTop: '1px solid var(--border)',
                  color: 'var(--primary)',
                  fontWeight: 600,
                  fontSize: '0.875rem',
                }}
              >
                <span>{t('open')}</span>
                <ChevronRight size={16} />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Recent Cashbook Activity */}
      <section className="mh-card" style={{ overflow: 'hidden' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '14px 18px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <h2 className="type-h2">{t('recentActivity')}</h2>
          <Button variant="ghost" size="sm" onClick={() => navigate('/dashboard/consolidated')}>
            {t('viewAll')}
          </Button>
        </div>

        {recentTxQ.isLoading ? (
          <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Skeleton height={36} />
            <Skeleton height={36} />
            <Skeleton height={36} />
          </div>
        ) : recentTx.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {t('noResults')}
          </div>
        ) : (
          <div>
            {recentTx.map((tx) => {
              const isInflow = tx.inflow > 0;
              const amt = isInflow ? tx.inflow : tx.outflow;
              return (
                <div
                  key={tx.id}
                  onClick={() => navigate('/dashboard/consolidated')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '12px 18px',
                    borderBottom: '1px solid var(--border)',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 'var(--radius-full)',
                        background: isInflow ? 'var(--income-tint)' : 'var(--expense-tint)',
                        color: isInflow ? 'var(--income)' : 'var(--expense)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {isInflow ? <ArrowDownRight size={16} /> : <ArrowUpRight size={16} />}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: '0.9rem',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {tx.description || tx.primary_account}
                      </div>
                      <div className="type-caption">
                        {formatDisplayDate(tx.date, language)} · {tx.business_stream}
                      </div>
                    </div>
                  </div>
                  <div
                    className="tabular-nums"
                    style={{
                      fontWeight: 700,
                      fontSize: '0.92rem',
                      color: isInflow ? 'var(--income)' : 'var(--expense)',
                      flexShrink: 0,
                    }}
                  >
                    {formatINR(isInflow ? amt : -amt, { showSign: true })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  Briefcase,
  Calendar,
  ChevronRight,
  History,
  LayoutDashboard,
  ShieldAlert,
  Users,
  UserCog,
  Wand2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useMobileHeader } from '../components/mobile';
import {
  useBusinessesQuery,
  useFamilyMembersQuery,
  useFinancialYearsQuery,
  useUsersQuery,
} from '../hooks/useLedgerQueries';
import EmptyState from '../components/ui/EmptyState';
import { PageSkeleton } from '../components/ui/Skeleton';

const AdminOverviewSection = lazy(() => import('../components/admin/AdminOverviewSection'));
const AdminMembersSection = lazy(() => import('../components/admin/AdminMembersSection'));
const AdminBusinessesSection = lazy(() => import('../components/admin/AdminBusinessesSection'));
const AdminUsersSection = lazy(() => import('../components/admin/AdminUsersSection'));
const AdminFinancialYearsSection = lazy(() => import('../components/admin/AdminFinancialYearsSection'));
const AdminAuditLogSection = lazy(() => import('../components/admin/AdminAuditLogSection'));
const AdminAutoRulesSection = lazy(() =>
  import('../components/admin/AdminOpsSections').then((m) => ({ default: m.AdminAutoRulesSection }))
);
const AdminNotificationsSection = lazy(() =>
  import('../components/admin/AdminOpsSections').then((m) => ({ default: m.AdminNotificationsSection }))
);
const AdminCashbookToolsSection = lazy(() =>
  import('../components/admin/AdminOpsSections').then((m) => ({ default: m.AdminCashbookToolsSection }))
);

type AdminSectionKey =
  | 'overview'
  | 'members'
  | 'businesses'
  | 'users'
  | 'years'
  | 'rules'
  | 'notifications'
  | 'cashbook'
  | 'audit';

const VALID_SECTIONS = new Set<AdminSectionKey>([
  'overview',
  'members',
  'businesses',
  'users',
  'years',
  'rules',
  'notifications',
  'cashbook',
  'audit',
]);

export default function AdminPage() {
  const { isAdmin } = useAuth();
  const { t } = useLanguage();
  const isMobile = useMediaQuery('(max-width: 767px)');
  const { setSubHeader } = useMobileHeader();
  const navigate = useNavigate();
  const location = useLocation();
  const { section: routeSection } = useParams<{ section?: string }>();

  const baseAdminPath = location.pathname.startsWith('/admin') ? '/admin' : '/dashboard/admin';
  const hasExplicitSection = Boolean(routeSection && VALID_SECTIONS.has(routeSection as AdminSectionKey));
  const activeSection: AdminSectionKey = hasExplicitSection
    ? (routeSection as AdminSectionKey)
    : 'overview';

  // Quick-add triggers forwarded from Overview quick buttons
  const [quickAddTarget, setQuickAddTarget] = useState<'members' | 'businesses' | 'users' | null>(null);
  const [triggerNonce, setTriggerNonce] = useState(0);

  // Lightweight cached counts for sub-nav badges (only queried for admins)
  const membersQ = useFamilyMembersQuery();
  const businessesQ = useBusinessesQuery();
  const usersQ = useUsersQuery(isAdmin);
  const yearsQ = useFinancialYearsQuery();

  const navItems = useMemo(
    () => [
      {
        key: 'overview' as AdminSectionKey,
        label: t('adminSectionOverview'),
        desc: t('adminModuleDesc'),
        icon: LayoutDashboard,
      },
      {
        key: 'members' as AdminSectionKey,
        label: t('adminSectionMembers'),
        desc: t('syncedAndManualSubtitle'),
        icon: Users,
        count: membersQ.data?.length,
      },
      {
        key: 'businesses' as AdminSectionKey,
        label: t('adminSectionBusinesses'),
        desc: t('businessPortalSubtitle'),
        icon: Briefcase,
        count: businessesQ.data?.filter((b) => !b.is_archived).length,
      },
      {
        key: 'users' as AdminSectionKey,
        label: t('adminSectionUsers'),
        desc: t('adminPermissionsTitle'),
        icon: UserCog,
        count: usersQ.data?.length,
      },
      {
        key: 'years' as AdminSectionKey,
        label: t('adminSectionYears'),
        desc: t('adminFyTwelveMonthHint'),
        icon: Calendar,
        count: yearsQ.data?.length,
      },
      {
        key: 'rules' as AdminSectionKey,
        label: t('adminSectionRules'),
        desc: t('bhegaKharchSubtitle'),
        icon: Wand2,
      },
      {
        key: 'notifications' as AdminSectionKey,
        label: t('adminSectionNotifications'),
        desc: t('notificationsTitle'),
        icon: Bell,
      },
      {
        key: 'cashbook' as AdminSectionKey,
        label: t('adminSectionCashbook'),
        desc: t('uploadCsv'),
        icon: BookOpen,
      },
      {
        key: 'audit' as AdminSectionKey,
        label: t('adminSectionAudit'),
        desc: t('adminRecentActivity'),
        icon: History,
      },
    ],
    [t, membersQ.data?.length, businessesQ.data, usersQ.data?.length, yearsQ.data?.length]
  );

  useEffect(() => {
    if (isAdmin && routeSection && !VALID_SECTIONS.has(routeSection as AdminSectionKey)) {
      navigate(baseAdminPath, { replace: true });
    }
  }, [isAdmin, routeSection, baseAdminPath, navigate]);

  const activeNavItem = navItems.find((item) => item.key === activeSection);
  useEffect(() => {
    if (isMobile && isAdmin && hasExplicitSection) {
      setSubHeader({
        title: activeNavItem?.label || t('navAdmin'),
        subtitle: t('navAdmin'),
        onBack: () => navigate(baseAdminPath),
      });
      return () => setSubHeader(null);
    }
    setSubHeader(null);
    return undefined;
  }, [isMobile, isAdmin, hasExplicitSection, activeNavItem?.label, t, navigate, baseAdminPath, setSubHeader]);

  // Enforce Admin Access UI guard cleanly
  if (!isAdmin) {
    return (
      <div className="admin-console-wrap animate-fade-in">
        <div className="admin-card" style={{ padding: 32 }}>
          <EmptyState
            icon={ShieldAlert}
            message={`${t('adminNoAccessTitle')} — ${t('adminNoAccessDesc')}`}
            actionLabel={t('navHome')}
            onAction={() => navigate('/dashboard')}
          />
        </div>
      </div>
    );
  }

  const goToSection = (sec: string) => {
    navigate(sec === 'overview' ? baseAdminPath : `${baseAdminPath}/${sec}`);
  };

  const handleQuickAdd = (target: 'members' | 'businesses' | 'users') => {
    setQuickAddTarget(target);
    setTriggerNonce((n) => n + 1);
    navigate(`${baseAdminPath}/${target}`);
  };

  const renderSection = () => {
    switch (activeSection) {
      case 'overview':
        return <AdminOverviewSection onNavigateSection={goToSection} onQuickAdd={handleQuickAdd} />;
      case 'members':
        return <AdminMembersSection openAddTrigger={quickAddTarget === 'members' ? triggerNonce : 0} />;
      case 'businesses':
        return <AdminBusinessesSection openAddTrigger={quickAddTarget === 'businesses' ? triggerNonce : 0} />;
      case 'users':
        return <AdminUsersSection openAddTrigger={quickAddTarget === 'users' ? triggerNonce : 0} />;
      case 'years':
        return <AdminFinancialYearsSection />;
      case 'rules':
        return <AdminAutoRulesSection onOpenMembers={() => goToSection('members')} />;
      case 'notifications':
        return <AdminNotificationsSection />;
      case 'cashbook':
        return <AdminCashbookToolsSection />;
      case 'audit':
        return <AdminAuditLogSection />;
      default:
        return null;
    }
  };

  // Mobile (< 768px): clean index page at /admin, full-page with Back button inside a section
  if (isMobile) {
    if (!hasExplicitSection) {
      return (
        <div className="admin-console-wrap animate-fade-in">
          <div>
            <h1 className="type-h1">{t('navAdmin')}</h1>
            <p className="admin-section-desc">{t('adminModuleDesc')}</p>
          </div>
          <div className="admin-mobile-list">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  className="admin-mobile-row"
                  onClick={() => navigate(`${baseAdminPath}/${item.key}`)}
                >
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-subtle)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Icon size={20} strokeWidth={1.75} color="var(--gold)" />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--text-primary)' }}>
                      {item.label}
                    </div>
                    <div className="type-caption" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.desc}
                    </div>
                  </div>
                  {item.count !== undefined && (
                    <span className="admin-subnav-count">{item.count}</span>
                  )}
                  <ChevronRight size={18} color="var(--text-muted)" />
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div className="admin-console-wrap animate-fade-in">
        <Suspense fallback={<PageSkeleton cards={2} rows={5} />}>
          {renderSection()}
        </Suspense>
      </div>
    );
  }

  return (
    <div className="admin-console-wrap animate-fade-in">
      <div>
        <h1 className="type-h1">{t('navAdmin')}</h1>
        <p className="admin-section-desc">{t('adminModuleDesc')}</p>
      </div>

      {/* Tablet (768-1023px): Horizontal Scrollable Sub-Nav */}
      <div className="admin-tablet-tabs" role="tablist" aria-label={t('navAdmin')}>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              className={`admin-subnav-item ${active ? 'active' : ''}`}
              style={{ flexShrink: 0 }}
              onClick={() => goToSection(item.key)}
            >
              <span className="admin-subnav-label">
                <Icon size={18} strokeWidth={1.75} />
                <span>{item.label}</span>
              </span>
              {item.count !== undefined && (
                <span className="admin-subnav-count">{item.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Desktop (>= 1024px): Sticky Left Sub-Nav (240px) + Content Pane */}
      <div className="admin-pane-grid">
        <aside className="admin-subnav" aria-label={t('navAdmin')}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-current={active ? 'page' : undefined}
                className={`admin-subnav-item ${active ? 'active' : ''}`}
                onClick={() => goToSection(item.key)}
              >
                <span className="admin-subnav-label">
                  <Icon size={20} strokeWidth={1.75} />
                  <span>{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className="admin-subnav-count">{item.count}</span>
                )}
              </button>
            );
          })}
        </aside>

        <main className="admin-content-pane">
          <Suspense fallback={<PageSkeleton cards={3} rows={6} />}>
            {renderSection()}
          </Suspense>
        </main>
      </div>
    </div>
  );
}

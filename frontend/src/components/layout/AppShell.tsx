import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  Briefcase,
  Users,
  BookOpen,
  Shield,
  Settings,
  LogOut,
  Search,
  ChevronRight,
  MoreHorizontal,
  Bell,
  Check,
  CheckCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { notificationApi } from '../../api';
import { queryClient, queryKeys } from '../../lib/queryClient';
import {
  prefetchConsolidatedPortal,
  prefetchAfterLogin,
  useNotificationsQuery,
} from '../../hooks/useLedgerQueries';
import { formatRelativeTime } from '../../lib/format';
import { BrandLogo } from '../ui/BrandLogo';
import { Avatar } from '../ui/Avatar';
import { Badge } from '../ui/Badge';
import { DropdownMenu } from '../ui/DropdownMenu';
import { Popover } from '../ui/Popover';
import { Drawer } from '../ui/Drawer';
import { Button, IconButton } from '../ui/Button';
import { InlineBanner } from '../ui/Banner';
import ThemeToggle from '../ThemeToggle';
import LanguageToggle from '../LanguageToggle';
import { CommandPalette } from './CommandPalette';

interface AppShellProps {
  children: React.ReactNode;
}

export default function AppShell({ children }: AppShellProps) {
  const { user, isAdmin, logout } = useAuth();
  const { t, language, setLanguage } = useLanguage();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [cmdOpen, setCmdOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifAnchorRef = useRef<HTMLDivElement>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  const notificationsQ = useNotificationsQuery(Boolean(user));
  const notifications = notificationsQ.data || [];
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleOpenNotification = async (n: (typeof notifications)[number]) => {
    setNotifOpen(false);
    if (!n.is_read) {
      queryClient.setQueryData(queryKeys.notifications, (old: typeof notifications | undefined) =>
        (old || []).map((x) => (x.id === n.id ? { ...x, is_read: true } : x))
      );
      void notificationApi.markRead(n.id).catch(() => {});
    }
    if (n.action_url) {
      navigate(n.action_url);
    }
  };

  const handleMarkAllRead = async () => {
    queryClient.setQueryData(queryKeys.notifications, (old: typeof notifications | undefined) =>
      (old || []).map((x) => ({ ...x, is_read: true }))
    );
    await notificationApi.markAllRead().catch(() => {});
  };
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onSessionExpired = () => setSessionExpired(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('vadsak:session-expired', onSessionExpired);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('vadsak:session-expired', onSessionExpired);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const navItems = [
    { key: 'home', label: t('navHome'), to: '/dashboard', icon: Home, onPrefetch: prefetchAfterLogin },
    { key: 'business', label: t('navBusiness'), to: '/dashboard/business', icon: Briefcase, onPrefetch: prefetchAfterLogin },
    { key: 'family', label: t('navFamily'), to: '/dashboard/expenses', icon: Users, onPrefetch: prefetchAfterLogin },
    { key: 'cashbook', label: t('navCashbook'), to: '/dashboard/consolidated', icon: BookOpen, onPrefetch: prefetchConsolidatedPortal },
  ];

  const isRouteActive = (to: string) => {
    if (to === '/dashboard') return location.pathname === '/dashboard';
    if (to === '/dashboard/admin') {
      return location.pathname.startsWith('/dashboard/admin') || location.pathname.startsWith('/admin');
    }
    return location.pathname.startsWith(to);
  };

  const currentBreadcrumb = (() => {
    if (location.pathname.startsWith('/dashboard/business')) return t('navBusiness');
    if (location.pathname.startsWith('/dashboard/expenses')) return t('navFamily');
    if (location.pathname.startsWith('/dashboard/consolidated')) return t('navCashbook');
    if (location.pathname.startsWith('/dashboard/admin') || location.pathname.startsWith('/admin')) return t('navAdmin');
    return t('navHome');
  })();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      {/* ─── DESKTOP / TABLET SIDEBAR ─────────────────────────────────── */}
      <aside className="app-sidebar no-print" aria-label="Primary Navigation">
        <div
          className="sidebar-brand-row"
          onClick={() => navigate('/dashboard')}
          style={{ cursor: 'pointer' }}
        >
          <BrandLogo size={34} onDark withWordmark />
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(item.to);
            return (
              <button
                key={item.key}
                type="button"
                className={`sidebar-link ${active ? 'active' : ''}`}
                onClick={() => navigate(item.to)}
                onMouseEnter={item.onPrefetch}
                onFocus={item.onPrefetch}
                title={item.label}
              >
                <Icon size={19} strokeWidth={1.75} style={{ flexShrink: 0 }} />
                <span className="sidebar-label">{item.label}</span>
              </button>
            );
          })}

          {isAdmin && (
            <button
              type="button"
              className={`sidebar-link ${isRouteActive('/dashboard/admin') ? 'active' : ''}`}
              onClick={() => navigate('/dashboard/admin')}
              title={t('navAdmin')}
            >
              <Shield size={19} strokeWidth={1.75} style={{ flexShrink: 0 }} />
              <span className="sidebar-label">{t('navAdmin')}</span>
            </button>
          )}

          <button
            type="button"
            className="sidebar-link"
            onClick={() => setSettingsOpen(true)}
            title={t('navSettings')}
          >
            <Settings size={19} strokeWidth={1.75} style={{ flexShrink: 0 }} />
            <span className="sidebar-label">{t('navSettings')}</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-card">
            <Avatar name={user?.username || 'U'} size={34} tone="gold" />
            <div className="sidebar-user-meta" style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: '0.85rem', color: '#FFFFFF', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user?.username}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--gold)' }}>
                {isAdmin ? t('roleAdmin') : t('roleMember')}
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* ─── MAIN WORKSPACE ───────────────────────────────────────────── */}
      <div className="app-main-wrap">
        <header className="app-topbar no-print">
          <div className="topbar-left">
            <nav className="breadcrumbs" aria-label="Breadcrumb">
              <span
                style={{ cursor: 'pointer', fontWeight: 500 }}
                onClick={() => navigate('/dashboard')}
              >
                {t('brandName')}
              </span>
              <ChevronRight size={14} strokeWidth={1.75} />
              <span className="breadcrumb-current">{currentBreadcrumb}</span>
            </nav>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label={t('searchShortcut')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '0 12px',
                height: 38,
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                background: 'var(--bg-subtle)',
                color: 'var(--text-muted)',
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              <Search size={15} strokeWidth={1.75} />
              <span className="hide-on-mobile">{t('searchShortcut')}</span>
              <kbd
                className="hide-on-mobile"
                style={{
                  fontSize: '0.68rem',
                  padding: '2px 5px',
                  borderRadius: 4,
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                }}
              >
                ⌘K
              </kbd>
            </button>

            <div ref={notifAnchorRef} style={{ position: 'relative', display: 'inline-flex' }}>
              <IconButton
                label={t('notificationsTitle')}
                onClick={() => setNotifOpen((o) => !o)}
                aria-expanded={notifOpen}
              >
                <Bell size={17} strokeWidth={1.75} />
              </IconButton>
              {unreadCount > 0 && (
                <span
                  aria-label={`${unreadCount} unread`}
                  className="tabular-nums"
                  style={{
                    position: 'absolute',
                    top: 2,
                    right: 2,
                    minWidth: 18,
                    height: 18,
                    padding: '0 4px',
                    borderRadius: 'var(--radius-full)',
                    background: 'var(--expense)',
                    color: '#FFFFFF',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    pointerEvents: 'none',
                    border: '2px solid var(--bg-surface)',
                  }}
                >
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}

              <Popover
                open={notifOpen}
                onClose={() => setNotifOpen(false)}
                anchorRef={notifAnchorRef}
                mobileTitle={t('notificationsTitle')}
                align="right"
                minWidth={310}
                maxWidth={360}
                maxHeight={420}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 6, borderBottom: '1px solid var(--border)' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                      {t('notificationsTitle')} {unreadCount > 0 ? `(${unreadCount})` : ''}
                    </span>
                    {unreadCount > 0 && (
                      <Button size="sm" variant="ghost" leftIcon={<CheckCheck size={14} />} onClick={() => void handleMarkAllRead()}>
                        {t('markAllRead')}
                      </Button>
                    )}
                  </div>

                  {notifications.length === 0 ? (
                    <div style={{ padding: '20px 10px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                      {t('noNotifications')}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => void handleOpenNotification(n)}
                          style={{
                            textAlign: 'left',
                            padding: '10px 12px',
                            borderRadius: 'var(--radius-md)',
                            border: `1px solid ${n.is_read ? 'transparent' : 'var(--gold-border)'}`,
                            background: n.is_read ? 'transparent' : 'var(--gold-tint)',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4,
                            width: '100%',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                            <span style={{ fontWeight: 700, fontSize: '0.82rem', color: 'var(--text-primary)' }}>
                              {n.title}
                            </span>
                            {!n.is_read && (
                              <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--expense)', flexShrink: 0 }} />
                            )}
                          </div>
                          <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                            {n.message}
                          </span>
                          <span className="type-caption" style={{ fontSize: '0.7rem' }}>
                            {formatRelativeTime(new Date(n.created_at).getTime(), language)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </Popover>
            </div>

            <LanguageToggle />
            <ThemeToggle />

            <DropdownMenu
              label="Account menu"
              trigger={
                <button
                  type="button"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '4px 8px 4px 4px',
                    borderRadius: 'var(--radius-full)',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    cursor: 'pointer',
                    minHeight: 38,
                  }}
                >
                  <Avatar name={user?.username || 'U'} size={28} tone="ink" />
                  <span className="hide-on-mobile" style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {user?.username}
                  </span>
                  <span className="hide-on-mobile">
                    <Badge tone={isAdmin ? 'gold' : 'neutral'}>
                      {isAdmin ? t('roleAdmin') : t('roleMember')}
                    </Badge>
                  </span>
                </button>
              }
              items={[
                {
                  label: t('navSettings'),
                  icon: <Settings size={15} strokeWidth={1.75} />,
                  onClick: () => setSettingsOpen(true),
                },
                ...(isAdmin
                  ? [
                      {
                        label: t('navAdmin'),
                        icon: <Shield size={15} strokeWidth={1.75} />,
                        onClick: () => navigate('/dashboard/admin'),
                      },
                    ]
                  : []),
                {
                  label: t('logout'),
                  icon: <LogOut size={15} strokeWidth={1.75} />,
                  onClick: handleLogout,
                },
              ]}
            />
          </div>
        </header>

        {sessionExpired && (
          <div className="no-print" style={{ padding: '10px 20px 0' }}>
            <InlineBanner
              tone="session"
              message={t('sessionExpiredNotice')}
              actionLabel={t('signInAgain')}
              onAction={() => {
                setSessionExpired(false);
                handleLogout();
              }}
            />
          </div>
        )}

        {isOffline && (
          <div className="no-print" style={{ padding: '10px 20px 0' }}>
            <InlineBanner tone="offline" message={t('offlineNotice')} />
          </div>
        )}

        <main id="main-content" className="app-shell-main">
          {children}
        </main>
      </div>

      {/* ─── MOBILE BOTTOM NAVIGATION (< 768px) ───────────────────────── */}
      <nav className="app-bottom-nav no-print" aria-label="Mobile Navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(item.to);
          return (
            <button
              key={item.key}
              type="button"
              className={`bottom-nav-item ${active ? 'active' : ''}`}
              onClick={() => navigate(item.to)}
            >
              <Icon size={20} strokeWidth={active ? 2.1 : 1.75} />
              <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {item.label}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          className={`bottom-nav-item ${moreOpen ? 'active' : ''}`}
          onClick={() => setMoreOpen(true)}
        >
          <MoreHorizontal size={20} strokeWidth={1.75} />
          <span>{t('navMore')}</span>
        </button>
      </nav>

      {/* Mobile More Bottom Sheet */}
      <Drawer
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title={t('navMore')}
        subtitle={`${user?.username} · ${isAdmin ? t('roleAdmin') : t('roleMember')}`}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {isAdmin && (
            <Button
              variant="secondary"
              size="lg"
              leftIcon={<Shield size={18} />}
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                setMoreOpen(false);
                navigate('/dashboard/admin');
              }}
            >
              {t('navAdmin')}
            </Button>
          )}
          <Button
            variant="secondary"
            size="lg"
            leftIcon={<Settings size={18} />}
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              setMoreOpen(false);
              setSettingsOpen(true);
            }}
          >
            {t('navSettings')}
          </Button>
          <Button
            variant="ghost"
            size="lg"
            leftIcon={<LogOut size={18} />}
            style={{ justifyContent: 'flex-start', color: 'var(--text-secondary)' }}
            onClick={() => {
              setMoreOpen(false);
              handleLogout();
            }}
          >
            {t('logout')}
          </Button>
        </div>
      </Drawer>

      {/* Settings & Profile Drawer */}
      <Drawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title={t('navSettings')}
        subtitle={t('brandFull')}
        maxWidth={460}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="mh-card" style={{ padding: 16, display: 'flex', alignItems: 'center', gap: 14 }}>
            <Avatar name={user?.username || 'U'} size={44} tone="ink" />
            <div>
              <div style={{ fontWeight: 700, fontSize: '1rem' }}>{user?.username}</div>
              <Badge tone={isAdmin ? 'gold' : 'neutral'}>
                {isAdmin ? t('roleAdmin') : t('roleMember')}
              </Badge>
            </div>
          </div>

          <div className="mh-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 600 }}>{t('languageLabel')}</div>
                <div className="type-caption">ગુજરાતી / English</div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <Button
                  size="sm"
                  variant={language === 'gu' ? 'primary' : 'secondary'}
                  leftIcon={language === 'gu' ? <Check size={14} /> : undefined}
                  onClick={() => setLanguage('gu')}
                >
                  ગુજરાતી
                </Button>
                <Button
                  size="sm"
                  variant={language === 'en' ? 'primary' : 'secondary'}
                  leftIcon={language === 'en' ? <Check size={14} /> : undefined}
                  onClick={() => setLanguage('en')}
                >
                  English
                </Button>
              </div>
            </div>

            <div style={{ height: 1, background: 'var(--border)' }} />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 600 }}>{theme === 'dark' ? t('darkMode') : t('lightMode')}</div>
                <div className="type-caption">Modern Heritage Finance</div>
              </div>
              <ThemeToggle />
            </div>
          </div>

          <Button
            variant="secondary"
            size="lg"
            leftIcon={<LogOut size={16} />}
            onClick={() => {
              setSettingsOpen(false);
              handleLogout();
            }}
          >
            {t('logout')}
          </Button>
        </div>
      </Drawer>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}

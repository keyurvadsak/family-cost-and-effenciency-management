import { useEffect, useState } from 'react';
import { ArrowLeft, Bell, CheckCheck, MoreHorizontal, Search } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { formatIstDateTime, formatRelativeTime } from '../../lib/format';
import { useNowTick } from '../../hooks/useNowTick';
import { BrandLogo } from '../ui/BrandLogo';
import { Avatar } from '../ui/Avatar';
import { Drawer } from '../ui/Drawer';
import { Button } from '../ui/Button';
import { useMobileHeader } from './MobileHeaderContext';

export interface MobileNotificationItem {
  id: number;
  title: string;
  message: string;
  is_read: boolean;
  action_url?: string | null;
  created_at: string;
}

interface MobileAppBarProps {
  username: string;
  unreadCount: number;
  notifications: MobileNotificationItem[];
  onOpenNotification: (n: MobileNotificationItem) => void;
  onMarkAllRead: () => void;
  onOpenSearch: () => void;
  onOpenAccountSheet: () => void;
}

export function MobileAppBar({
  username,
  unreadCount,
  notifications,
  onOpenNotification,
  onMarkAllRead,
  onOpenSearch,
  onOpenAccountSheet,
}: MobileAppBarProps) {
  const { t, language } = useLanguage();
  const { subHeader } = useMobileHeader();
  const nowMs = useNowTick();
  const [scrolled, setScrolled] = useState(false);
  const [notifSheetOpen, setNotifSheetOpen] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <header className={`mobile-appbar no-print ${scrolled ? 'scrolled' : ''}`}>
        {subHeader ? (
          <>
            <div className="mobile-appbar-left">
              <button
                type="button"
                className="mobile-ghost-icon-btn"
                aria-label={t('back')}
                onClick={subHeader.onBack}
                style={{ marginLeft: -8 }}
              >
                <ArrowLeft size={21} strokeWidth={1.9} />
              </button>
              <div className="mobile-appbar-titles">
                <div className="mobile-appbar-title">{subHeader.title}</div>
                {subHeader.subtitle && (
                  <div className="mobile-appbar-subtitle">{subHeader.subtitle}</div>
                )}
              </div>
            </div>

            <div className="mobile-appbar-actions">
              {subHeader.overflowActions && subHeader.overflowActions.length > 0 ? (
                <button
                  type="button"
                  className="mobile-ghost-icon-btn"
                  aria-label={t('actions')}
                  onClick={() => setOverflowOpen(true)}
                >
                  <MoreHorizontal size={20} strokeWidth={1.9} />
                </button>
              ) : (
                <button
                  type="button"
                  className="mobile-ghost-icon-btn"
                  aria-label={t('searchShortcut')}
                  onClick={onOpenSearch}
                >
                  <Search size={19} strokeWidth={1.8} />
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="mobile-appbar-left">
              <BrandLogo size={28} />
              <span className="mobile-appbar-brand">{t('brandName')}</span>
            </div>

            <div className="mobile-appbar-actions">
              <button
                type="button"
                className="mobile-ghost-icon-btn"
                aria-label={t('searchShortcut')}
                onClick={onOpenSearch}
              >
                <Search size={20} strokeWidth={1.8} />
              </button>

              <button
                type="button"
                className="mobile-ghost-icon-btn"
                aria-label={t('notificationsTitle')}
                onClick={() => setNotifSheetOpen(true)}
              >
                <Bell size={20} strokeWidth={1.8} />
                {unreadCount > 0 && (
                  <span
                    aria-label={`${unreadCount} unread`}
                    style={{
                      position: 'absolute',
                      top: 9,
                      right: 9,
                      width: 8,
                      height: 8,
                      borderRadius: 'var(--radius-full)',
                      background: 'var(--expense)',
                      border: '1.5px solid var(--bg-surface)',
                    }}
                  />
                )}
              </button>

              <button
                type="button"
                className="mobile-ghost-icon-btn"
                aria-label={t('navSettings')}
                onClick={onOpenAccountSheet}
              >
                <Avatar name={username || 'U'} size={32} tone="ink" />
              </button>
            </div>
          </>
        )}
      </header>

      {/* Overflow Actions Bottom Sheet for Sub-screens */}
      {subHeader && (
        <Drawer
          open={overflowOpen}
          onClose={() => setOverflowOpen(false)}
          title={subHeader.title}
          subtitle={subHeader.subtitle}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {(subHeader.overflowActions || []).map((act) => (
              <button
                key={act.label}
                type="button"
                className={`mh-menu-item mh-option-row ${act.danger ? 'mh-menu-item-danger' : ''}`}
                style={{ justifyContent: 'flex-start', gap: 12 }}
                onClick={() => {
                  setOverflowOpen(false);
                  act.onClick();
                }}
              >
                {act.icon}
                <span>{act.label}</span>
              </button>
            ))}
          </div>
        </Drawer>
      )}

      {/* Notifications Bottom Sheet */}
      <Drawer
        open={notifSheetOpen}
        onClose={() => setNotifSheetOpen(false)}
        title={t('notificationsTitle')}
        headerActions={
          unreadCount > 0 ? (
            <Button size="sm" variant="ghost" leftIcon={<CheckCheck size={14} />} onClick={onMarkAllRead}>
              {t('markAllRead')}
            </Button>
          ) : undefined
        }
      >
        {notifications.length === 0 ? (
          <div style={{ padding: '28px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
            {t('noNotifications')}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  setNotifSheetOpen(false);
                  onOpenNotification(n);
                }}
                style={{
                  textAlign: 'left',
                  padding: '12px',
                  borderRadius: 'var(--mobile-card-radius)',
                  border: `1px solid ${n.is_read ? 'var(--border)' : 'var(--gold-border)'}`,
                  background: n.is_read ? 'var(--bg-surface)' : 'var(--gold-tint)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  width: '100%',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                    {n.title}
                  </span>
                  {!n.is_read && (
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--expense)', flexShrink: 0 }} />
                  )}
                </div>
                <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  {n.message}
                </span>
                <span className="type-caption">
                  {formatIstDateTime(n.created_at, language)} ·{' '}
                  {formatRelativeTime(n.created_at, language, { nowMs })}
                </span>
              </button>
            ))}
          </div>
        )}
      </Drawer>
    </>
  );
}

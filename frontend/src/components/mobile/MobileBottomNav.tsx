import { useEffect, useState } from 'react';
import { BookOpen, Briefcase, Home, MoreHorizontal, Users } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import { useOverlayStack } from '../../context/OverlayStackContext';
import { prefetchAfterLogin, prefetchConsolidatedPortal } from '../../hooks/useLedgerQueries';

interface MobileBottomNavProps {
  moreOpen: boolean;
  onOpenMore: () => void;
}

export function MobileBottomNav({ moreOpen, onOpenMore }: MobileBottomNavProps) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const { hasModalOpen } = useOverlayStack();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const checkKb = () => {
      const diff = window.innerHeight - vv.height;
      setKeyboardOpen(diff > 150);
    };
    checkKb();
    vv.addEventListener('resize', checkKb);
    return () => vv.removeEventListener('resize', checkKb);
  }, []);

  const items = [
    { key: 'home', label: t('navHomeShort'), to: '/dashboard', icon: Home, onPrefetch: prefetchAfterLogin },
    { key: 'business', label: t('navBusinessShort'), to: '/dashboard/business', icon: Briefcase, onPrefetch: prefetchAfterLogin },
    { key: 'family', label: t('navFamilyShort'), to: '/dashboard/expenses', icon: Users, onPrefetch: prefetchAfterLogin },
    { key: 'cashbook', label: t('navCashbookShort'), to: '/dashboard/consolidated', icon: BookOpen, onPrefetch: prefetchConsolidatedPortal },
  ];

  const isRouteActive = (to: string) => {
    if (to === '/dashboard') return location.pathname === '/dashboard';
    return location.pathname.startsWith(to);
  };

  const hidden = hasModalOpen || keyboardOpen;

  return (
    <nav
      className={`mobile-bottom-nav no-print ${hidden ? 'hidden' : ''}`}
      aria-label="Mobile Navigation"
      aria-hidden={hidden || undefined}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = !moreOpen && isRouteActive(item.to);
        return (
          <button
            key={item.key}
            type="button"
            className={`mobile-bottom-nav-item ${active ? 'active' : ''}`}
            onClick={() => navigate(item.to)}
            onTouchStart={item.onPrefetch}
            aria-current={active ? 'page' : undefined}
          >
            <Icon size={22} strokeWidth={active ? 2.15 : 1.75} />
            <span className="mobile-bottom-nav-label">{item.label}</span>
          </button>
        );
      })}
      <button
        type="button"
        className={`mobile-bottom-nav-item ${moreOpen ? 'active' : ''}`}
        onClick={onOpenMore}
      >
        <MoreHorizontal size={22} strokeWidth={moreOpen ? 2.15 : 1.75} />
        <span className="mobile-bottom-nav-label">{t('navMoreShort')}</span>
      </button>
    </nav>
  );
}

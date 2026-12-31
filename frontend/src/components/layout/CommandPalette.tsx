import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Home,
  Briefcase,
  Users,
  BookOpen,
  Shield,
  CornerDownLeft,
  X,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useOverlayRegistration } from '../../context/OverlayStackContext';
import { useBusinessesQuery, useFamilyMembersQuery } from '../../hooks/useLedgerQueries';
import { IconButton } from '../ui/Button';

interface CommandItem {
  id: string;
  label: string;
  sublabel?: string;
  icon: React.ReactNode;
  to: string;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { isAdmin } = useAuth();
  const { data: businesses = [] } = useBusinessesQuery(open);
  const { data: members = [] } = useFamilyMembersQuery(open);
  const { isTop, overlayRoot } = useOverlayRegistration(open, 'palette', onClose, {
    closeOnEsc: true,
    closeOnBack: true,
  });

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      { id: 'home', label: t('navHome'), sublabel: '/dashboard', icon: <Home size={16} />, to: '/dashboard' },
      { id: 'biz', label: t('navBusiness'), sublabel: '/dashboard/business', icon: <Briefcase size={16} />, to: '/dashboard/business' },
      { id: 'fam', label: t('navFamily'), sublabel: '/dashboard/expenses', icon: <Users size={16} />, to: '/dashboard/expenses' },
      { id: 'cash', label: t('navCashbook'), sublabel: '/dashboard/consolidated', icon: <BookOpen size={16} />, to: '/dashboard/consolidated' },
    ];
    if (isAdmin) {
      base.push({ id: 'admin', label: t('navAdmin'), sublabel: '/dashboard/admin', icon: <Shield size={16} />, to: '/dashboard/admin' });
    }
    businesses.forEach((b) => {
      base.push({
        id: `b-${b.id}`,
        label: b.name,
        sublabel: b.description || t('navBusiness'),
        icon: <Briefcase size={16} />,
        to: `/dashboard/business?biz=${b.id}`,
      });
    });
    members.forEach((m) => {
      base.push({
        id: `m-${m.id}`,
        label: m.name,
        sublabel: t('navFamily'),
        icon: <Users size={16} />,
        to: `/dashboard/expenses?member=${m.id}`,
      });
    });

    if (!query.trim()) return base;
    const q = query.trim().toLowerCase();
    return base.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.sublabel || '').toLowerCase().includes(q)
    );
  }, [businesses, members, isAdmin, query, t]);

  useEffect(() => {
    if (!open || !isTop) return;
    window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => Math.min(items.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        navigate(items[activeIndex].to);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isTop, items, activeIndex, navigate, onClose]);

  if (!open || !overlayRoot) return null;

  return createPortal(
    <div
      className="mh-dialog-backdrop command-palette-root"
      style={{ zIndex: 'var(--z-dialog-scrim)' as any }}
      onClick={() => isTop && onClose()}
      role="dialog"
      aria-modal={isTop}
      aria-label={t('commandPlaceholder')}
    >
      <div
        className="mh-dialog mh-command-dialog"
        style={{ maxWidth: 540, padding: 0, overflow: 'hidden', zIndex: 'var(--z-dialog)' as any }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 16px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <Search size={18} color="var(--text-muted)" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder={t('commandPlaceholder')}
            style={{
              flex: 1,
              border: 'none',
              background: 'transparent',
              color: 'var(--text-primary)',
              fontSize: '0.95rem',
              outline: 'none',
            }}
          />
          <IconButton variant="ghost" label={t('close')} onClick={onClose}>
            <X size={16} />
          </IconButton>
        </div>

        <div style={{ maxHeight: 360, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {items.length === 0 ? (
            <div style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              {t('noResults')}
            </div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  navigate(item.to);
                  onClose();
                }}
                onMouseEnter={() => setActiveIndex(idx)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  border: 'none',
                  background: idx === activeIndex ? 'var(--bg-subtle)' : 'transparent',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  width: '100%',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span style={{ color: idx === activeIndex ? 'var(--primary)' : 'var(--text-muted)', display: 'flex' }}>
                    {item.icon}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{item.label}</div>
                    {item.sublabel && (
                      <div className="type-caption" style={{ fontSize: '0.74rem' }}>
                        {item.sublabel}
                      </div>
                    )}
                  </div>
                </div>
                {idx === activeIndex && <CornerDownLeft size={14} color="var(--text-muted)" />}
              </button>
            ))
          )}
        </div>
      </div>
    </div>,
    overlayRoot
  );
}

import React, { useMemo, useState } from 'react';
import { BookOpen, Briefcase, Clock, Home, Search, Shield, Users, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useBusinessesQuery, useFamilyMembersQuery } from '../../hooks/useLedgerQueries';
import { Drawer } from '../ui/Drawer';

const RECENT_KEY = 'vadsak_recent_searches';

function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string) {
  const clean = term.trim();
  if (!clean) return;
  try {
    const next = [clean, ...readRecentSearches().filter((x) => x !== clean)].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

interface SearchItem {
  id: string;
  label: string;
  sublabel?: string;
  to: string;
  icon: React.ReactNode;
}

export function MobileSearchSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [recents, setRecents] = useState<string[]>(() => readRecentSearches());

  const bizQuery = useBusinessesQuery();
  const expQuery = useFamilyMembersQuery();

  const items = useMemo(() => {
    const all: SearchItem[] = [
      { id: 'home', label: t('navHome'), to: '/dashboard', icon: <Home size={17} /> },
      { id: 'biz', label: t('navBusiness'), to: '/dashboard/business', icon: <Briefcase size={17} /> },
      { id: 'exp', label: t('navFamily'), to: '/dashboard/expenses', icon: <Users size={17} /> },
      { id: 'cb', label: t('navCashbook'), to: '/dashboard/consolidated', icon: <BookOpen size={17} /> },
      ...(isAdmin ? [{ id: 'admin', label: t('navAdmin'), to: '/dashboard/admin', icon: <Shield size={17} /> }] : []),
    ];

    (bizQuery.data || []).forEach((b) => {
      all.push({
        id: `b-${b.id}`,
        label: b.name,
        sublabel: b.description || t('navBusinessShort'),
        to: `/dashboard/business?biz=${b.id}`,
        icon: <Briefcase size={17} />,
      });
    });

    (expQuery.data || []).forEach((m) => {
      all.push({
        id: `m-${m.id}`,
        label: m.name,
        sublabel: t('navFamilyShort'),
        to: `/dashboard/expenses?member=${m.id}`,
        icon: <Users size={17} />,
      });
    });

    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (i) => i.label.toLowerCase().includes(q) || (i.sublabel && i.sublabel.toLowerCase().includes(q))
    );
  }, [query, bizQuery.data, expQuery.data, isAdmin, t]);

  const handleSelect = (item: SearchItem) => {
    if (query.trim()) {
      saveRecentSearch(query.trim());
      setRecents(readRecentSearches());
    }
    onClose();
    navigate(item.to);
  };

  return (
    <Drawer open={open} onClose={onClose} title={t('searchShortcut')}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="mh-input-wrap">
          <span className="mh-input-icon">
            <Search size={17} />
          </span>
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('typeToSearch')}
            className="mh-input mh-input-with-icon"
            style={{ paddingRight: query ? 40 : 12 }}
          />
          {query && (
            <button
              type="button"
              aria-label={t('close')}
              onClick={() => setQuery('')}
              style={{
                position: 'absolute',
                right: 4,
                width: 36,
                height: 36,
                border: 'none',
                background: 'transparent',
                color: 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        {!query.trim() && recents.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="type-caption" style={{ fontWeight: 700 }}>
                {t('recentSearches')}
              </span>
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem(RECENT_KEY);
                  setRecents([]);
                }}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--primary)',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: '4px 6px',
                }}
              >
                {t('clearRecentSearches')}
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {recents.map((term) => (
                <button
                  key={term}
                  type="button"
                  className="mobile-filter-chip"
                  onClick={() => setQuery(term)}
                >
                  <Clock size={12} color="var(--text-muted)" />
                  <span>{term}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mobile-list-surface">
          {items.length === 0 ? (
            <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
              {t('noResults')}
            </div>
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item)}
                className="mobile-entry-row"
                style={{
                  width: '100%',
                  textAlign: 'left',
                  borderLeft: 'none',
                  borderRight: 'none',
                  borderTop: 'none',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 52,
                  cursor: 'pointer',
                }}
              >
                <span style={{ color: 'var(--primary)', flexShrink: 0 }}>{item.icon}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{item.label}</div>
                  {item.sublabel && (
                    <div className="type-caption" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {item.sublabel}
                    </div>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </Drawer>
  );
}

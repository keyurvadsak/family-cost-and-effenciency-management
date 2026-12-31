import { Globe, LogOut, Monitor, Moon, Shield, Sun } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { Avatar } from '../ui/Avatar';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Drawer';

interface MobileAccountSheetProps {
  open: boolean;
  onClose: () => void;
  username: string;
  isAdmin: boolean;
  onOpenAdmin: () => void;
  onLogout: () => void;
}

export function MobileAccountSheet({
  open,
  onClose,
  username,
  isAdmin,
  onOpenAdmin,
  onLogout,
}: MobileAccountSheetProps) {
  const { t, language, setLanguage } = useLanguage();
  const { themePreference, setThemePreference } = useTheme();

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={t('navSettings')}
      subtitle={t('brandFull')}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* User Profile Summary */}
        <div
          className="mh-card"
          style={{
            padding: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <Avatar name={username || 'U'} size={42} tone="ink" />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: '1rem', overflowWrap: 'anywhere' }}>{username}</div>
            <Badge tone={isAdmin ? 'gold' : 'neutral'}>
              {isAdmin ? t('roleAdmin') : t('roleMember')}
            </Badge>
          </div>
        </div>

        {/* Language Segmented Control */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
            <Globe size={15} />
            <span>{t('languageLabel')}</span>
          </div>
          <div className="mh-segmented-pill" role="group" aria-label={t('languageLabel')}>
            <button
              type="button"
              className={`mh-segmented-pill-btn ${language === 'gu' ? 'active' : ''}`}
              onClick={() => setLanguage('gu')}
            >
              ગુજરાતી
            </button>
            <button
              type="button"
              className={`mh-segmented-pill-btn ${language === 'en' ? 'active' : ''}`}
              onClick={() => setLanguage('en')}
            >
              English
            </button>
          </div>
        </div>

        {/* Theme Segmented Control: Light / Dark / System */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
            <Sun size={15} />
            <span>{themePreference === 'dark' ? t('darkMode') : t('lightMode')}</span>
          </div>
          <div className="mh-segmented-pill" role="group" aria-label={t('lightMode')}>
            <button
              type="button"
              className={`mh-segmented-pill-btn ${themePreference === 'light' ? 'active' : ''}`}
              onClick={() => setThemePreference('light')}
            >
              <Sun size={14} />
              <span>{t('themeLightShort')}</span>
            </button>
            <button
              type="button"
              className={`mh-segmented-pill-btn ${themePreference === 'dark' ? 'active' : ''}`}
              onClick={() => setThemePreference('dark')}
            >
              <Moon size={14} />
              <span>{t('themeDarkShort')}</span>
            </button>
            <button
              type="button"
              className={`mh-segmented-pill-btn ${themePreference === 'system' ? 'active' : ''}`}
              onClick={() => setThemePreference('system')}
            >
              <Monitor size={14} />
              <span>{t('themeSystem')}</span>
            </button>
          </div>
        </div>

        {isAdmin && (
          <Button
            variant="secondary"
            size="lg"
            leftIcon={<Shield size={17} />}
            style={{ justifyContent: 'flex-start', minHeight: 46 }}
            onClick={() => {
              onClose();
              onOpenAdmin();
            }}
          >
            {t('navAdmin')}
          </Button>
        )}

        <Button
          variant="ghost"
          size="lg"
          leftIcon={<LogOut size={17} />}
          style={{ justifyContent: 'flex-start', minHeight: 46, color: 'var(--text-secondary)' }}
          onClick={() => {
            onClose();
            onLogout();
          }}
        >
          {t('logout')}
        </Button>
      </div>
    </Drawer>
  );
}

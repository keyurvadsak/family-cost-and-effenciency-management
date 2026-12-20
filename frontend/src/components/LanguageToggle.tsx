import { useLanguage } from '../context/LanguageContext';

export default function LanguageToggle() {
  const { language, toggleLanguage } = useLanguage();

  return (
    <button
      type="button"
      onClick={toggleLanguage}
      aria-label="Switch language"
      title={language === 'gu' ? 'Switch to English' : 'ગુજરાતીમાં જુઓ'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 2,
        padding: 3,
        borderRadius: 'var(--radius-md)',
        border: '1px solid var(--border)',
        background: 'var(--bg-subtle)',
        cursor: 'pointer',
        minHeight: 38,
      }}
    >
      <span
        style={{
          padding: '4px 8px',
          borderRadius: 'var(--radius-sm)',
          fontSize: '0.75rem',
          fontWeight: 700,
          background: language === 'gu' ? 'var(--bg-surface)' : 'transparent',
          color: language === 'gu' ? 'var(--text-primary)' : 'var(--text-muted)',
          boxShadow: language === 'gu' ? 'var(--shadow-xs)' : 'none',
        }}
      >
        GU
      </span>
      <span
        style={{
          padding: '4px 8px',
          borderRadius: 'var(--radius-sm)',
          fontSize: '0.75rem',
          fontWeight: 700,
          background: language === 'en' ? 'var(--bg-surface)' : 'transparent',
          color: language === 'en' ? 'var(--text-primary)' : 'var(--text-muted)',
          boxShadow: language === 'en' ? 'var(--shadow-xs)' : 'none',
        }}
      >
        EN
      </span>
    </button>
  );
}

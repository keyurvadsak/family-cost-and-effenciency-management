import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, Lock, AlertCircle, ArrowRight, Eye, EyeOff, ShieldCheck, BookOpen } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Button, IconButton } from '../components/ui/Button';
import { Input } from '../components/ui/FormControls';
import ThemeToggle from '../components/ThemeToggle';
import LanguageToggle from '../components/LanguageToggle';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await login(username.trim(), password);
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.response?.data?.detail || t('loginErrorFallback'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 440px), 1fr))',
        background: 'var(--bg-app)',
      }}
    >
      {/* Top Right Controls */}
      <div
        style={{
          position: 'fixed',
          top: 'max(12px, env(safe-area-inset-top, 12px))',
          right: 12,
          zIndex: 30,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <LanguageToggle />
        <ThemeToggle />
      </div>

      {/* Left Brand Panel (Desktop & Tablet wide) */}
      <section
        className="hide-on-mobile"
        style={{
          background: 'linear-gradient(155deg, #0F2A33 0%, #143743 72%, #3D3522 140%)',
          color: '#FFFFFF',
          padding: '48px 52px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Subtle Heritage Architectural Grid */}
        <svg
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            opacity: 0.08,
            pointerEvents: 'none',
          }}
        >
          <defs>
            <pattern id="heritage-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#B8893A" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#heritage-grid)" />
        </svg>

        <div style={{ position: 'relative', zIndex: 1 }}>
          <BrandLogo size={46} onDark withWordmark />
        </div>

        <div style={{ position: 'relative', zIndex: 1, maxWidth: 420 }}>
          <span
            style={{
              display: 'inline-block',
              fontSize: '0.75rem',
              fontWeight: 700,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: '#D4A853',
              marginBottom: 12,
            }}
          >
            {t('brandMotto')}
          </span>
          <h1
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '2.1rem',
              lineHeight: 1.25,
              color: '#FFFFFF',
              marginBottom: 14,
            }}
          >
            {t('brandFull')}
          </h1>
          <p style={{ color: 'rgba(255,255,255,0.78)', fontSize: '0.98rem', lineHeight: 1.65 }}>
            {t('brandTagline')}
          </p>

          <div style={{ marginTop: 32, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, color: 'rgba(255,255,255,0.88)', fontSize: '0.9rem' }}>
              <ShieldCheck size={18} color="#D4A853" />
              <span>Double-entry audited family & business ledgers</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, color: 'rgba(255,255,255,0.88)', fontSize: '0.9rem' }}>
              <BookOpen size={18} color="#D4A853" />
              <span>Real-time Balance Sheet, P&L & Cashbook</span>
            </div>
          </div>
        </div>

        <div style={{ position: 'relative', zIndex: 1, fontSize: '0.78rem', color: 'rgba(255,255,255,0.5)' }}>
          © {new Date().getFullYear()} {t('brandName')}
        </div>
      </section>

      {/* Right Sign-in Form */}
      <main
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '64px 16px 24px',
        }}
      >
        <div
          className="mh-card animate-fade-in"
          style={{
            width: '100%',
            maxWidth: 410,
            padding: '24px 20px',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <div style={{ marginBottom: 24, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="show-on-mobile" style={{ marginBottom: 4 }}>
              <BrandLogo size={38} withWordmark />
            </div>
            <h2 className="type-h1">{t('loginTitle')}</h2>
            <p className="type-caption" style={{ fontSize: '0.88rem' }}>
              {t('loginSubtitle')}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--expense-tint)',
                color: 'var(--expense)',
                fontSize: '0.85rem',
                fontWeight: 500,
                marginBottom: 18,
              }}
            >
              <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Input
              id="login-username"
              label={t('username')}
              type="text"
              placeholder={t('usernamePlaceholder')}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              leftIcon={<User size={16} strokeWidth={1.75} />}
              autoComplete="username"
              required
            />

            <Input
              id="login-password"
              label={t('password')}
              type={showPassword ? 'text' : 'password'}
              placeholder={t('passwordPlaceholder')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              leftIcon={<Lock size={16} strokeWidth={1.75} />}
              rightSlot={
                <IconButton
                  variant="ghost"
                  label={showPassword ? t('hidePassword') : t('showPassword')}
                  onClick={() => setShowPassword((s) => !s)}
                  style={{ width: 32, height: 32 }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </IconButton>
              }
              autoComplete="current-password"
              required
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={loading}
              rightIcon={<ArrowRight size={17} />}
              style={{ width: '100%', marginTop: 4 }}
            >
              {loading ? t('signingIn') : t('signIn')}
            </Button>
          </form>
        </div>
      </main>
    </div>
  );
}

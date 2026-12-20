import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  WifiOff,
  Lock,
} from 'lucide-react';
import { Button } from './Button';

export type BannerTone = 'info' | 'warning' | 'error' | 'success' | 'offline' | 'session';

interface BannerProps {
  tone?: BannerTone;
  title?: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

const TONE_MAP: Record<
  BannerTone,
  {
    bg: string;
    color: string;
    border: string;
    Icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
  }
> = {
  info: {
    bg: 'var(--asset-tint)',
    color: 'var(--asset)',
    border: 'rgba(37, 99, 235, 0.25)',
    Icon: Info,
  },
  success: {
    bg: 'var(--income-tint)',
    color: 'var(--income)',
    border: 'rgba(15, 138, 95, 0.28)',
    Icon: CheckCircle2,
  },
  warning: {
    bg: 'var(--warning-tint)',
    color: 'var(--warning)',
    border: 'rgba(180, 83, 9, 0.28)',
    Icon: AlertTriangle,
  },
  error: {
    bg: 'var(--expense-tint)',
    color: 'var(--expense)',
    border: 'rgba(209, 67, 63, 0.32)',
    Icon: AlertCircle,
  },
  offline: {
    bg: 'var(--warning-tint)',
    color: 'var(--warning)',
    border: 'rgba(180, 83, 9, 0.32)',
    Icon: WifiOff,
  },
  session: {
    bg: 'var(--maroon-tint)',
    color: 'var(--maroon)',
    border: 'rgba(122, 36, 51, 0.28)',
    Icon: Lock,
  },
};

export function InlineBanner({
  tone = 'info',
  title,
  message,
  actionLabel,
  onAction,
  onDismiss,
  className = '',
  style,
}: BannerProps) {
  const { bg, color, border, Icon } = TONE_MAP[tone];
  const isUrgent = tone === 'error' || tone === 'session';

  return (
    <div
      role={isUrgent ? 'alert' : 'status'}
      aria-live={isUrgent ? 'assertive' : 'polite'}
      className={`mh-inline-banner ${className}`}
      style={{
        background: bg,
        color,
        borderColor: border,
        ...style,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0, flex: 1 }}>
        <span style={{ flexShrink: 0, marginTop: 2, display: 'flex' }}>
          <Icon size={17} strokeWidth={1.8} />
        </span>
        <div style={{ minWidth: 0 }}>
          {title && (
            <div style={{ fontWeight: 700, fontSize: '0.88rem', lineHeight: 1.35, marginBottom: 2 }}>
              {title}
            </div>
          )}
          <div style={{ fontSize: '0.84rem', fontWeight: 500, lineHeight: 1.45, color: 'var(--text-primary)' }}>
            {message}
          </div>
        </div>
      </div>

      {(actionLabel || onDismiss) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {actionLabel && onAction && (
            <Button size="sm" variant={isUrgent ? 'primary' : 'secondary'} onClick={onAction}>
              {actionLabel}
            </Button>
          )}
          {onDismiss && (
            <Button size="sm" variant="ghost" onClick={onDismiss}>
              ✕
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, AlertCircle, Info, X, RefreshCw } from 'lucide-react';
import { useOverlayStack } from '../context/OverlayStackContext';

type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastOptions {
  actionLabel?: string;
  onAction?: () => void;
  retryLabel?: string;
  onRetry?: () => void;
  durationMs?: number;
}

interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
  actionLabel?: string;
  onAction?: () => void;
  retryLabel?: string;
  onRetry?: () => void;
  durationMs: number;
}

interface ToastContextType {
  showToast: (message: string, type?: ToastType, options?: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: number) => void;
}) {
  const [paused, setPaused] = useState(false);
  const [swipeX, setSwipeX] = useState(0);
  const startXRef = useRef<number | null>(null);

  useEffect(() => {
    if (toast.durationMs === Infinity || paused) return;
    const timer = window.setTimeout(() => {
      onDismiss(toast.id);
    }, toast.durationMs);
    return () => window.clearTimeout(timer);
  }, [toast.id, toast.durationMs, paused, onDismiss]);

  const iconColor =
    toast.type === 'error'
      ? '#F87171'
      : toast.type === 'warning'
      ? '#FBBF24'
      : toast.type === 'info'
      ? '#60A5FA'
      : '#34D399';

  const isError = toast.type === 'error';

  return (
    <div
      className={`mh-toast ${isError ? 'mh-toast-error' : ''}`}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      tabIndex={0}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(e) => {
        setPaused(true);
        startXRef.current = e.touches[0].clientX;
      }}
      onTouchMove={(e) => {
        if (startXRef.current === null) return;
        setSwipeX(e.touches[0].clientX - startXRef.current);
      }}
      onTouchEnd={() => {
        if (Math.abs(swipeX) > 65) {
          onDismiss(toast.id);
        } else {
          setSwipeX(0);
          setPaused(false);
        }
        startXRef.current = null;
      }}
      style={{
        transform: swipeX !== 0 ? `translateX(${swipeX}px)` : undefined,
        opacity: Math.abs(swipeX) > 10 ? Math.max(0.35, 1 - Math.abs(swipeX) / 160) : 1,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}>
        {toast.type === 'error' || toast.type === 'warning' ? (
          <AlertCircle size={17} color={iconColor} style={{ flexShrink: 0 }} />
        ) : toast.type === 'info' ? (
          <Info size={17} color={iconColor} style={{ flexShrink: 0 }} />
        ) : (
          <CheckCircle2 size={17} color={iconColor} style={{ flexShrink: 0 }} />
        )}
        <span style={{ lineHeight: 1.4, wordBreak: 'break-word' }}>{toast.message}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        {toast.onRetry && (
          <button
            type="button"
            onClick={() => {
              toast.onRetry?.();
              onDismiss(toast.id);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              border: '1px solid rgba(248, 113, 113, 0.5)',
              background: 'rgba(248, 113, 113, 0.16)',
              color: '#FEE2E2',
              padding: '5px 10px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
              minHeight: 32,
            }}
          >
            <RefreshCw size={12} />
            <span>{toast.retryLabel || 'Retry'}</span>
          </button>
        )}
        {toast.actionLabel && toast.onAction && (
          <button
            type="button"
            onClick={() => {
              toast.onAction?.();
              onDismiss(toast.id);
            }}
            style={{
              border: '1px solid rgba(212, 168, 83, 0.5)',
              background: 'rgba(212, 168, 83, 0.16)',
              color: '#F6EEDC',
              padding: '5px 10px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
              minHeight: 32,
            }}
          >
            {toast.actionLabel}
          </button>
        )}
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => onDismiss(toast.id)}
          style={{
            border: 'none',
            background: 'transparent',
            color: 'rgba(255,255,255,0.72)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: 32,
            minHeight: 32,
            padding: 4,
          }}
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const { overlayRoot } = useOverlayStack();

  const removeToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType = 'success', options?: ToastOptions) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      const durationMs =
        options?.durationMs ??
        (type === 'error' ? Infinity : options?.onAction ? 6000 : 4000);

      setToasts((prev) => [
        ...prev.slice(-2), // Max 3 stacked
        {
          id,
          message,
          type,
          actionLabel: options?.actionLabel,
          onAction: options?.onAction,
          retryLabel: options?.retryLabel,
          onRetry: options?.onRetry,
          durationMs,
        },
      ]);
    },
    []
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {overlayRoot &&
        createPortal(
          <div className="toast-region" aria-label="Notifications">
            {toasts.map((t) => (
              <ToastCard key={t.id} toast={t} onDismiss={removeToast} />
            ))}
          </div>,
          overlayRoot
        )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

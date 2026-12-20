import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';
import { Button } from './Button';
import { Input } from './FormControls';
import { useOverlayRegistration } from '../../context/OverlayStackContext';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  confirmWord?: string;
  loading?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  confirmWord,
  loading = false,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  const { isTop, depth, overlayRoot } = useOverlayRegistration(open, 'dialog', onClose, {
    closeOnEsc: !loading,
    closeOnBack: !loading,
  });

  useEffect(() => {
    if (!open) setTyped('');
  }, [open]);

  // Focus trap inside ConfirmDialog when active
  useEffect(() => {
    if (!open || !isTop) return;

    const timer = window.setTimeout(() => {
      const el = dialogRef.current;
      if (!el) return;
      const focusables = el.querySelectorAll<HTMLElement>(
        'input:not([disabled]), button:not([disabled])'
      );
      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true });
      }
    }, 20);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])')
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, isTop]);

  if (!open || !overlayRoot) return null;

  const canSubmit = !confirmWord || typed.trim().toUpperCase() === confirmWord.toUpperCase();
  const zOffset = Math.max(0, depth) * 15;

  return createPortal(
    <div
      className="mh-dialog-backdrop"
      style={{ zIndex: `calc(var(--z-dialog-scrim) + ${zOffset})` as any }}
      onClick={() => {
        if (isTop && !loading) onClose();
      }}
      role="alertdialog"
      aria-modal={isTop}
      aria-labelledby={titleId}
      aria-describedby={descId}
    >
      <div
        ref={dialogRef}
        className="mh-dialog mh-dialog-confirm"
        style={{ zIndex: `calc(var(--z-dialog) + ${zOffset})` as any }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 'var(--radius-md)',
            background: tone === 'danger' ? 'var(--expense-tint)' : 'var(--gold-tint)',
            color: tone === 'danger' ? 'var(--expense)' : 'var(--gold)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 12,
          }}
        >
          <AlertTriangle size={20} strokeWidth={1.75} />
        </div>

        <h3 id={titleId} className="type-h2 mh-dialog-title">
          {title}
        </h3>

        <p id={descId} className="mh-dialog-desc">
          {description}
        </p>

        {confirmWord && (
          <div style={{ marginTop: 14 }}>
            <Input
              large
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={confirmWord}
            />
          </div>
        )}

        <div className="mh-dialog-actions">
          <Button variant="secondary" disabled={loading} onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            disabled={!canSubmit}
            loading={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    overlayRoot
  );
}

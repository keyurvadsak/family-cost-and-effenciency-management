import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { useOverlayStack } from '../../context/OverlayStackContext';

/**
 * Full-viewport blocking overlay used ONLY for critical save/upload/reset operations.
 */
export function LoadingOverlay({
  open,
  label,
}: {
  open: boolean;
  label: string;
}) {
  const { overlayRoot } = useOverlayStack();
  if (!open || !overlayRoot) return null;

  return createPortal(
    <div
      className="mh-loading-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-busy="true"
      aria-label={label}
    >
      <div className="mh-loading-card">
        <Loader2 size={24} className="animate-spin" color="var(--gold)" />
        <span style={{ fontWeight: 600, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
          {label}
        </span>
      </div>
    </div>,
    overlayRoot
  );
}

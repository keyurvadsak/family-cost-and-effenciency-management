import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useOverlayStack } from '../../context/OverlayStackContext';
import { useIsMobile } from '../../hooks/useMediaQuery';

/**
 * Desktop hover/focus tooltip (portaled cleanly to avoid clipping).
 * On touch/mobile viewports, falls back to clean tap-to-reveal inline text below or popover chip.
 */
export function Tooltip({
  content,
  children,
}: {
  content?: string;
  children: React.ReactElement;
}) {
  const isMobile = useIsMobile();
  const { overlayRoot } = useOverlayStack();
  const wrapRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });

  useLayoutEffect(() => {
    if (!open || isMobile || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const tipW = tipRef.current?.offsetWidth || 180;
    const tipH = tipRef.current?.offsetHeight || 32;
    const vw = window.innerWidth;
    const top = rect.top > tipH + 12 ? rect.top - tipH - 8 : rect.bottom + 8;
    const left = Math.max(10, Math.min(vw - tipW - 10, rect.left + rect.width / 2 - tipW / 2));
    setCoords({ top, left });
  }, [open, isMobile]);

  if (!content) return children;

  return (
    <>
      <span
        ref={wrapRef}
        style={{ display: 'inline-flex', alignItems: 'center', maxWidth: '100%' }}
        onMouseEnter={() => !isMobile && setOpen(true)}
        onMouseLeave={() => !isMobile && setOpen(false)}
        onFocus={() => !isMobile && setOpen(true)}
        onBlur={() => !isMobile && setOpen(false)}
        onClick={() => isMobile && setOpen((o) => !o)}
      >
        {children}
      </span>

      {isMobile && open && (
        <span
          role="note"
          onClick={() => setOpen(false)}
          style={{
            display: 'block',
            marginTop: 4,
            fontSize: '0.75rem',
            color: 'var(--text-secondary)',
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-sm)',
            padding: '4px 8px',
          }}
        >
          {content}
        </span>
      )}

      {!isMobile &&
        open &&
        overlayRoot &&
        createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            className="mh-tooltip"
            style={{ top: coords.top, left: coords.left }}
          >
            {content}
          </div>,
          overlayRoot
        )}
    </>
  );
}

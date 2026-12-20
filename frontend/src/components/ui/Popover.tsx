import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useOverlayRegistration } from '../../context/OverlayStackContext';
import { useIsMobile } from '../../hooks/useMediaQuery';
import { Drawer } from './Drawer';

interface PopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  /** Title shown in the mobile BottomSheet header */
  mobileTitle: string;
  /** Desktop alignment preference */
  align?: 'left' | 'right';
  minWidth?: number;
  maxWidth?: number;
  maxHeight?: number;
  /** Close on click outside (desktop) */
  closeOnOutside?: boolean;
  children: React.ReactNode;
}

/**
 * Collision-aware desktop Popover + automatic mobile BottomSheet (< 768px).
 * Always rendered inside the unified #overlay-portal-root.
 */
export function Popover({
  open,
  onClose,
  anchorRef,
  mobileTitle,
  align = 'left',
  minWidth = 220,
  maxWidth = 380,
  maxHeight = 340,
  closeOnOutside = true,
  children,
}: PopoverProps) {
  const isMobile = useIsMobile();
  const desktopSheet = isMobile;
  const { isTop, overlayRoot } = useOverlayRegistration(
    open && !desktopSheet,
    'popover',
    onClose,
    { closeOnEsc: true, closeOnBack: false }
  );

  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; flipped: boolean }>({
    top: 0,
    left: 0,
    width: minWidth,
    flipped: false,
  });

  useLayoutEffect(() => {
    if (!open || desktopSheet || !anchorRef.current) return;

    const computePosition = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const popRect = popRef.current?.getBoundingClientRect();
      const popW = Math.min(maxWidth, Math.max(minWidth, rect.width, popRect?.width || minWidth));
      const popH = Math.min(maxHeight, popRect?.height || 260);
      const pad = 12;
      const vw = window.innerWidth;
      const vh = window.visualViewport?.height || window.innerHeight;

      const spaceBelow = vh - rect.bottom - pad;
      const spaceAbove = rect.top - pad;
      const flipped = spaceBelow < popH && spaceAbove > spaceBelow;

      let top = flipped ? Math.max(pad, rect.top - popH - 6) : Math.min(vh - popH - pad, rect.bottom + 6);
      if (top < pad) top = pad;

      let left = align === 'right' ? rect.right - popW : rect.left;
      if (left + popW > vw - pad) left = vw - popW - pad;
      if (left < pad) left = pad;

      setPos({ top, left, width: popW, flipped });
    };

    computePosition();
    const raf = window.requestAnimationFrame(computePosition);
    window.addEventListener('scroll', computePosition, true);
    window.addEventListener('resize', computePosition);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', computePosition, true);
      window.removeEventListener('resize', computePosition);
    };
  }, [open, desktopSheet, anchorRef, align, minWidth, maxWidth, maxHeight]);

  useEffect(() => {
    if (!open || desktopSheet || !closeOnOutside) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (popRef.current?.contains(target) || anchorRef.current?.contains(target)) {
        return;
      }
      if (isTop) {
        onClose();
      }
    };
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('touchstart', onPointerDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('touchstart', onPointerDown, true);
    };
  }, [open, desktopSheet, closeOnOutside, anchorRef, isTop, onClose]);

  if (!open) return null;

  if (desktopSheet) {
    return (
      <Drawer open={open} onClose={onClose} title={mobileTitle} maxWidth={480}>
        {children}
      </Drawer>
    );
  }

  if (!overlayRoot) return null;

  return createPortal(
    <div
      ref={popRef}
      className="mh-popover"
      style={{
        top: pos.top,
        left: pos.left,
        minWidth: pos.width,
        maxWidth,
        maxHeight,
      }}
      data-placement={pos.flipped ? 'top' : 'bottom'}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    overlayRoot
  );
}

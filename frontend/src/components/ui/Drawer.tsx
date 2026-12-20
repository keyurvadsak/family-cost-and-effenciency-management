import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { IconButton } from './Button';
import { useOverlayRegistration } from '../../context/OverlayStackContext';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerBadge?: React.ReactNode;
  headerActions?: React.ReactNode;
  stickyTop?: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: number;
  bodyRef?: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  headerBadge,
  headerActions,
  stickyTop,
  footer,
  maxWidth = 640,
  bodyRef,
  children,
}: DrawerProps) {
  const drawerRef = useRef<HTMLDivElement>(null);
  const dragStartYRef = useRef<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const { isTop, depth, overlayRoot } = useOverlayRegistration(open, 'drawer', onClose, {
    closeOnEsc: true,
    closeOnBack: true,
  });

  useEffect(() => {
    if (!open) {
      setDragOffsetY(0);
    }
  }, [open]);

  // Focus first interactive element on initial open + focus trap when topmost overlay
  useEffect(() => {
    if (!open || !isTop) return;

    const timer = window.setTimeout(() => {
      const el = drawerRef.current;
      if (!el) return;
      if (el.contains(document.activeElement)) return;
      const focusables = el.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true });
      }
    }, 25);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab' && drawerRef.current) {
        const focusables = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((node) => node.offsetParent !== null);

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

  const handleTouchStart = (e: React.TouchEvent) => {
    dragStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (dragStartYRef.current === null) return;
    const delta = e.touches[0].clientY - dragStartYRef.current;
    if (delta > 0) {
      setDragOffsetY(delta);
    }
  };

  const handleTouchEnd = () => {
    if (dragOffsetY > 90) {
      setDragOffsetY(0);
      dragStartYRef.current = null;
      onClose();
      return;
    }
    setDragOffsetY(0);
    dragStartYRef.current = null;
  };

  const zOffset = Math.max(0, depth) * 20;

  return createPortal(
    <div
      className="mh-backdrop"
      style={{ zIndex: `calc(var(--z-drawer-scrim) + ${zOffset})` as any }}
      onClick={() => {
        if (isTop) onClose();
      }}
      role="dialog"
      aria-modal={isTop}
      aria-hidden={!isTop}
      aria-label={title}
    >
      <div
        ref={drawerRef}
        className={`mh-drawer ${!isTop ? 'mh-overlay-underneath' : ''}`}
        style={{
          maxWidth,
          zIndex: `calc(var(--z-drawer) + ${zOffset})` as any,
          transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
          transition: dragOffsetY > 0 ? 'none' : undefined,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Swipe-Down Drag Handle */}
        <div
          className="mh-sheet-handle-bar"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <span className="mh-sheet-handle-pill" />
        </div>

        {/* Sticky Header */}
        <div className="mh-drawer-header">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 className="type-h2" style={{ wordBreak: 'break-word', lineHeight: 1.3 }}>
                {title}
              </h2>
              {headerBadge}
            </div>
            {subtitle && (
              <p
                className="type-caption"
                style={{
                  marginTop: 2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={subtitle}
              >
                {subtitle}
              </p>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {headerActions}
            <IconButton
              label="Close"
              onClick={onClose}
              style={{ minWidth: 44, minHeight: 44, width: 44, height: 44, flexShrink: 0 }}
            >
              <X size={18} strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>

        {/* Optional Sticky Summary / Filter Header */}
        {stickyTop && <div className="mh-drawer-sticky">{stickyTop}</div>}

        {/* Single Scroll Area */}
        <div ref={bodyRef} className="mh-drawer-body">
          {children}
        </div>

        {/* Sticky Footer */}
        {footer && <div className="mh-drawer-footer">{footer}</div>}
      </div>
    </div>,
    overlayRoot
  );
}

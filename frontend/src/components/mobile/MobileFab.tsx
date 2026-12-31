import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';
import { useOverlayStack } from '../../context/OverlayStackContext';

interface MobileFabProps {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
}

export function MobileFab({ label, onClick, icon }: MobileFabProps) {
  const { hasModalOpen, overlayRoot } = useOverlayStack();
  const [compact, setCompact] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const lastYRef = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      if (y > 80 && y - lastYRef.current > 10) {
        setCompact(true);
      } else if (lastYRef.current - y > 10 || y <= 40) {
        setCompact(false);
      }
      lastYRef.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const checkKb = () => setKeyboardOpen(window.innerHeight - vv.height > 150);
    vv.addEventListener('resize', checkKb);
    return () => vv.removeEventListener('resize', checkKb);
  }, []);

  const hidden = hasModalOpen || keyboardOpen;

  const fabNode = (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`mobile-fab no-print ${compact ? 'compact' : ''} ${hidden ? 'hidden' : ''}`}
    >
      {icon || <Plus size={20} strokeWidth={2.3} style={{ flexShrink: 0 }} />}
      <span className="mobile-fab-label">{label}</span>
    </button>
  );

  return overlayRoot ? createPortal(fabNode, overlayRoot) : fabNode;
}

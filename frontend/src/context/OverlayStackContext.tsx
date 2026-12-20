import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import React, { createContext, useContext } from 'react';

export type OverlayKind = 'drawer' | 'dialog' | 'popover' | 'palette';

interface RegisteredOverlay {
  id: string;
  kind: OverlayKind;
  onClose: () => void;
  closeOnEsc: boolean;
  closeOnBack: boolean;
  triggerEl: HTMLElement | null;
}

interface OverlayStackContextValue {
  stackIds: string[];
  hasModalOpen: boolean;
  registerOverlay: (entry: Omit<RegisteredOverlay, 'triggerEl'>) => void;
  unregisterOverlay: (id: string) => void;
  isTopOverlay: (id: string) => boolean;
  getOverlayDepth: (id: string) => number;
  overlayRoot: HTMLElement | null;
}

const OverlayStackContext = createContext<OverlayStackContextValue | null>(null);

function ensurePortalRoot(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let el = document.getElementById('overlay-portal-root');
  if (!el) {
    el = document.createElement('div');
    el.id = 'overlay-portal-root';
    document.body.appendChild(el);
  }
  return el;
}

export function OverlayStackProvider({ children }: { children: React.ReactNode }) {
  const [stack, setStack] = useState<RegisteredOverlay[]>([]);
  const stackRef = useRef<RegisteredOverlay[]>([]);
  stackRef.current = stack;

  const savedScrollYRef = useRef<number>(0);
  const lockActiveRef = useRef<boolean>(false);
  const triggerMapRef = useRef<Map<string, HTMLElement | null>>(new Map());
  const portalRoot = useMemo(() => ensurePortalRoot(), []);

  // Keep --vvh and --vv-offset-top synced with window.visualViewport for soft-keyboard safety
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncViewport = () => {
      const vv = window.visualViewport;
      const h = vv ? vv.height : window.innerHeight;
      const top = vv ? vv.offsetTop : 0;
      const kbInset = vv ? Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)) : 0;
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--vvh', `${Math.round(h)}px`);
      rootStyle.setProperty('--vv-offset-top', `${Math.round(top)}px`);
      rootStyle.setProperty('--vv-keyboard-inset', `${Math.round(kbInset)}px`);
    };

    syncViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewport);
    vv?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    return () => {
      vv?.removeEventListener('resize', syncViewport);
      vv?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
    };
  }, []);

  const hasModalOpen = stack.some((s) => s.kind !== 'popover');

  // Lock body scroll & set background #root inert synchronously before paint without layout jump or scroll loss
  useLayoutEffect(() => {
    const appRoot = document.getElementById('root') as (HTMLElement & { inert?: boolean }) | null;
    if (hasModalOpen && !lockActiveRef.current) {
      lockActiveRef.current = true;
      // Only snapshot scrollY if body isn't already locked by a prior effect
      if (document.body.style.position !== 'fixed') {
        savedScrollYRef.current = window.scrollY || window.pageYOffset || 0;
      }
      const scrollbarW = window.innerWidth - document.documentElement.clientWidth;

      document.body.style.position = 'fixed';
      document.body.style.top = `-${savedScrollYRef.current}px`;
      document.body.style.left = '0';
      document.body.style.right = '0';
      document.body.style.width = '100%';
      document.body.style.overscrollBehavior = 'none';
      if (scrollbarW > 0) {
        document.body.style.paddingRight = `${scrollbarW}px`;
      }
      if (appRoot) {
        appRoot.inert = true;
        appRoot.setAttribute('aria-hidden', 'true');
      }
    } else if (!hasModalOpen && lockActiveRef.current) {
      lockActiveRef.current = false;
      const restoreY = savedScrollYRef.current;

      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.left = '';
      document.body.style.right = '';
      document.body.style.width = '';
      document.body.style.overscrollBehavior = '';
      document.body.style.paddingRight = '';

      if (appRoot) {
        appRoot.inert = false;
        appRoot.removeAttribute('aria-hidden');
      }

      window.scrollTo({ top: restoreY, left: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [hasModalOpen]);

  // Single global Escape handler: closes ONLY the topmost overlay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const current = stackRef.current;
      if (current.length === 0) return;
      const top = current[current.length - 1];
      if (!top.closeOnEsc) return;
      e.preventDefault();
      e.stopPropagation();
      top.onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  // Browser Back (popstate) closes ONLY the topmost closeOnBack overlay
  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const current = stackRef.current;
      if (current.length === 0) return;
      const top = current[current.length - 1];
      if (!top.closeOnBack) return;
      const stateOverlayId = e.state?.__vadsakOverlayId;
      if (stateOverlayId !== top.id) {
        top.onClose();
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const registerOverlay = useCallback((entry: Omit<RegisteredOverlay, 'triggerEl'>) => {
    const activeTrigger =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    if (!triggerMapRef.current.has(entry.id)) {
      triggerMapRef.current.set(entry.id, activeTrigger);
    }

    if (entry.kind !== 'popover' && document.body.style.position !== 'fixed') {
      savedScrollYRef.current = window.scrollY || window.pageYOffset || 0;
    }

    if (
      entry.closeOnBack &&
      typeof window !== 'undefined' &&
      window.history.state?.__vadsakOverlayId !== entry.id
    ) {
      try {
        if ('scrollRestoration' in window.history) {
          window.history.scrollRestoration = 'manual';
        }
        const curState = window.history.state && typeof window.history.state === 'object' ? window.history.state : {};
        window.history.pushState({ ...curState, __vadsakOverlayId: entry.id }, '');
      } catch {
        // Ignore sandboxed history errors
      }
    }

    setStack((prev) => {
      const existing = prev.find((x) => x.id === entry.id);
      if (existing) {
        return prev.map((x) =>
          x.id === entry.id
            ? { ...x, onClose: entry.onClose, closeOnEsc: entry.closeOnEsc, closeOnBack: entry.closeOnBack }
            : x
        );
      }
      return [...prev, { ...entry, triggerEl: triggerMapRef.current.get(entry.id) ?? null }];
    });
  }, []);

  const unregisterOverlay = useCallback((id: string) => {
    const triggerEl = triggerMapRef.current.get(id) ?? null;
    triggerMapRef.current.delete(id);

    setStack((prev) => {
      if (!prev.some((x) => x.id === id)) return prev;
      return prev.filter((x) => x.id !== id);
    });

    if (typeof window !== 'undefined' && window.history.state?.__vadsakOverlayId === id) {
      try {
        const curState = { ...(window.history.state || {}) };
        delete curState.__vadsakOverlayId;
        window.history.replaceState(curState, '');
      } catch {
        // Ignore
      }
    }

    if (triggerEl && typeof triggerEl.focus === 'function') {
      window.setTimeout(() => {
        if (document.contains(triggerEl)) {
          triggerEl.focus({ preventScroll: true });
        }
      }, 20);
    }
  }, []);

  const isTopOverlay = useCallback(
    (id: string) => {
      if (stack.length === 0) return false;
      return stack[stack.length - 1].id === id;
    },
    [stack]
  );

  const getOverlayDepth = useCallback(
    (id: string) => stack.findIndex((x) => x.id === id),
    [stack]
  );

  const stackIds = useMemo(() => stack.map((x) => x.id), [stack]);

  return (
    <OverlayStackContext.Provider
      value={{
        stackIds,
        hasModalOpen,
        registerOverlay,
        unregisterOverlay,
        isTopOverlay,
        getOverlayDepth,
        overlayRoot: portalRoot,
      }}
    >
      {children}
    </OverlayStackContext.Provider>
  );
}

export function useOverlayStack() {
  const ctx = useContext(OverlayStackContext);
  if (!ctx) {
    return {
      stackIds: [],
      hasModalOpen: false,
      registerOverlay: () => {},
      unregisterOverlay: () => {},
      isTopOverlay: () => true,
      getOverlayDepth: () => 0,
      overlayRoot: ensurePortalRoot(),
    };
  }
  return ctx;
}

export function useOverlayRegistration(
  open: boolean,
  kind: OverlayKind,
  onClose: () => void,
  opts?: { closeOnEsc?: boolean; closeOnBack?: boolean }
) {
  const id = useId();
  const { registerOverlay, unregisterOverlay, isTopOverlay, getOverlayDepth, overlayRoot } =
    useOverlayStack();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const closeOnEsc = opts?.closeOnEsc ?? true;
  const closeOnBack = opts?.closeOnBack ?? true;

  useLayoutEffect(() => {
    if (!open) return;
    registerOverlay({
      id,
      kind,
      closeOnEsc,
      closeOnBack,
      onClose: () => onCloseRef.current(),
    });
    return () => unregisterOverlay(id);
  }, [open, id, kind, closeOnEsc, closeOnBack, registerOverlay, unregisterOverlay]);

  return {
    overlayId: id,
    isTop: isTopOverlay(id),
    depth: getOverlayDepth(id),
    overlayRoot,
  };
}

import { useLivePreviewAdapter } from "@/lib/livePreview";
import { getScrollableParent } from "@/utils/dom/scrollableParent";
import React from "react";

// One response's Live Preview choice reaches every surface of that response.
// https://github.com/Hu-LiHua/obsidian-copilot/issues/4
export interface LivePreviewScope {
  livePreview: boolean;
  supported: boolean;
  toggle: (event?: React.MouseEvent) => void;
  reportError: (error: unknown) => void;
}

// The clicked point is where the user is reading, and swapping Reading View and Live Preview
// changes height both synchronously and asynchronously (CodeMirror measure, async Markdown render),
// so the scroller stays anchored until layout settles or the user scrolls.
// https://github.com/Hu-LiHua/obsidian-copilot/issues/13
const SETTLE_IDLE_MS = 100;
const SETTLE_MAX_MS = 500;
const USER_SCROLL_EVENTS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

interface HeldSlot {
  el: HTMLElement;
  prevMinHeight: string;
}

interface ScrollAnchor {
  scroller: HTMLElement;
  point: Element;
  top: number;
  eventKey: object | null;
  heldSlots: HeldSlot[];
  fallbackTimer: number | null;
}

interface AnchorSession {
  eventKey: object | null;
  heldSlots: HeldSlot[];
  reconcile: () => void;
  observeSlots: (slots: readonly HeldSlot[]) => void;
  finish: (reconcileAfterRelease: boolean) => void;
}

const activeSessions = new WeakMap<HTMLElement, AnchorSession>();

function releaseHeldSlots(slots: HeldSlot[]): void {
  for (const { el, prevMinHeight } of slots) {
    if (el.isConnected) el.style.minHeight = prevMinHeight;
  }
  slots.length = 0;
}

function captureHeldSlots(slots: ReadonlySet<HTMLElement>): HeldSlot[] {
  const held: HeldSlot[] = [];
  for (const el of slots) {
    if (!el.isConnected) continue;
    const height = el.getBoundingClientRect().height;
    if (height <= 0) continue;
    held.push({ el, prevMinHeight: el.style.minHeight });
    el.style.minHeight = `${height}px`;
  }
  return held;
}

function captureScrollAnchor(
  point: Element | null | undefined,
  eventKey: object | null,
  swapSlots: ReadonlySet<HTMLElement>
): ScrollAnchor | null {
  if (!point) return null;
  const scroller = getScrollableParent(point);
  if (!scroller) return null;
  const heldSlots = captureHeldSlots(swapSlots);
  const anchor: ScrollAnchor = {
    scroller,
    point,
    top: point.getBoundingClientRect().top,
    eventKey,
    heldSlots,
    fallbackTimer: null,
  };
  if (heldSlots.length > 0) {
    const win = scroller.ownerDocument.defaultView ?? window;
    anchor.fallbackTimer = win.setTimeout(() => {
      anchor.fallbackTimer = null;
      releaseHeldSlots(anchor.heldSlots);
    }, SETTLE_MAX_MS);
  }
  return anchor;
}

function startScrollAnchorSession(anchor: ScrollAnchor): (() => void) | undefined {
  if (anchor.fallbackTimer !== null) {
    const win = anchor.scroller.ownerDocument.defaultView ?? window;
    win.clearTimeout(anchor.fallbackTimer);
    anchor.fallbackTimer = null;
  }
  const existing = activeSessions.get(anchor.scroller);
  if (existing && anchor.eventKey !== null && existing.eventKey === anchor.eventKey) {
    if (anchor.heldSlots.length > 0) {
      existing.heldSlots.push(...anchor.heldSlots);
      existing.observeSlots(anchor.heldSlots);
      anchor.heldSlots = [];
      existing.reconcile();
    }
    return undefined;
  }
  if (existing) existing.finish(false);

  const win = anchor.scroller.ownerDocument.defaultView ?? window;
  const Observer =
    win.ResizeObserver ?? (typeof ResizeObserver !== "undefined" ? ResizeObserver : undefined);
  let finished = false;
  let reconciling = false;
  let expectedScrollTop = anchor.scroller.scrollTop;
  let idleTimer: number | null = null;
  let maxTimer: number | null = null;
  let observer: ResizeObserver | null = null;

  const reconcile = (): void => {
    if (finished || reconciling) return;
    if (!anchor.point.isConnected || !anchor.scroller.isConnected) {
      finish(false);
      return;
    }
    reconciling = true;
    try {
      const delta = anchor.point.getBoundingClientRect().top - anchor.top;
      if (delta !== 0) anchor.scroller.scrollTop += delta;
      expectedScrollTop = anchor.scroller.scrollTop;
    } finally {
      reconciling = false;
    }
  };

  const observeSlots = (slots: readonly HeldSlot[]): void => {
    if (!observer) return;
    for (const { el } of slots) {
      observer.observe(el);
      for (const child of Array.from(el.children)) observer.observe(child);
    }
  };

  const resetIdle = (): void => {
    if (finished || !Observer) return;
    if (idleTimer !== null) win.clearTimeout(idleTimer);
    idleTimer = win.setTimeout(() => finish(true), SETTLE_IDLE_MS);
  };

  const onScroll = (): void => {
    if (finished || reconciling) return;
    if (anchor.scroller.scrollTop !== expectedScrollTop) reconcile();
  };

  const onUserInput = (): void => {
    finish(false);
  };

  const finish = (reconcileAfterRelease: boolean): void => {
    if (finished) return;
    finished = true;
    if (idleTimer !== null) win.clearTimeout(idleTimer);
    if (maxTimer !== null) win.clearTimeout(maxTimer);
    observer?.disconnect();
    anchor.scroller.removeEventListener("scroll", onScroll);
    for (const type of USER_SCROLL_EVENTS) {
      anchor.scroller.removeEventListener(type, onUserInput, true);
    }
    if (activeSessions.get(anchor.scroller) === session) {
      activeSessions.delete(anchor.scroller);
    }
    const hadHeld = anchor.heldSlots.length > 0;
    releaseHeldSlots(anchor.heldSlots);
    if (
      reconcileAfterRelease &&
      hadHeld &&
      anchor.point.isConnected &&
      anchor.scroller.isConnected
    ) {
      const delta = anchor.point.getBoundingClientRect().top - anchor.top;
      if (delta !== 0) anchor.scroller.scrollTop += delta;
    }
  };

  const session: AnchorSession = {
    eventKey: anchor.eventKey,
    heldSlots: anchor.heldSlots,
    reconcile,
    observeSlots,
    finish,
  };

  reconcile();
  if (!Observer) {
    if (anchor.heldSlots.length > 0) {
      releaseHeldSlots(anchor.heldSlots);
      reconcile();
    }
    return undefined;
  }

  activeSessions.set(anchor.scroller, session);
  observer = new Observer(() => {
    reconcile();
    resetIdle();
  });
  observer.observe(anchor.scroller);
  for (const child of Array.from(anchor.scroller.children)) observer.observe(child);
  observeSlots(anchor.heldSlots);
  anchor.scroller.addEventListener("scroll", onScroll, { passive: true });
  for (const type of USER_SCROLL_EVENTS) {
    anchor.scroller.addEventListener(type, onUserInput, { passive: true, capture: true });
  }
  resetIdle();
  maxTimer = win.setTimeout(() => finish(true), SETTLE_MAX_MS);
  return () => finish(false);
}

const LivePreviewScopeContext = React.createContext<LivePreviewScope | null>(null);
const SwapSlotsContext = React.createContext<React.MutableRefObject<Set<HTMLElement>> | null>(null);

export function useLivePreviewScope(): LivePreviewScope | null {
  return React.useContext(LivePreviewScopeContext);
}

export function useLivePreviewSwapSlot(): React.RefCallback<HTMLElement> {
  const slotsRef = React.useContext(SwapSlotsContext);
  const currentRef = React.useRef<HTMLElement | null>(null);
  return React.useCallback(
    (el: HTMLElement | null) => {
      const prev = currentRef.current;
      if (prev && prev !== el) slotsRef?.current.delete(prev);
      currentRef.current = el;
      if (el) slotsRef?.current.add(el);
    },
    [slotsRef]
  );
}

interface LivePreviewScopeProviderProps {
  livePreview?: boolean;
  onToggle?: (event?: React.MouseEvent) => void;
  onError?: (error: unknown) => void;
  children: React.ReactNode;
}

// Every surface of one response reads the same flag, so a toggle on the response carries to the subagent prompt and result inside it.
// https://github.com/Hu-LiHua/obsidian-copilot/issues/5
export function LivePreviewScopeProvider({
  livePreview: livePreviewProp,
  onToggle: onToggleProp,
  onError,
  children,
}: LivePreviewScopeProviderProps): React.ReactElement {
  const [ownLivePreview, setOwnLivePreview] = React.useState(false);
  const adapter = useLivePreviewAdapter();
  const supported = adapter !== null;
  const livePreview = livePreviewProp ?? ownLivePreview;
  const onToggleRef = React.useRef(onToggleProp);
  const onErrorRef = React.useRef(onError);
  const scrollAnchorRef = React.useRef<ScrollAnchor | null>(null);
  const swapSlotsRef = React.useRef<Set<HTMLElement>>(new Set());
  React.useEffect(() => {
    onToggleRef.current = onToggleProp;
    onErrorRef.current = onError;
  }, [onToggleProp, onError]);
  React.useEffect(() => {
    return () => {
      const pending = scrollAnchorRef.current;
      scrollAnchorRef.current = null;
      if (!pending) return;
      if (pending.fallbackTimer !== null) {
        const win = pending.scroller.ownerDocument.defaultView ?? window;
        win.clearTimeout(pending.fallbackTimer);
      }
      releaseHeldSlots(pending.heldSlots);
    };
  }, []);
  // The owner's callbacks change identity on every render, so the scope keeps the last ones and hands out the same functions, which keeps a mounted preview from being torn down and mounted again on every update.
  // https://github.com/Hu-LiHua/obsidian-copilot/issues/6
  const toggle = React.useCallback(
    (event?: React.MouseEvent) => {
      if (supported) {
        scrollAnchorRef.current = captureScrollAnchor(
          event?.currentTarget,
          event?.nativeEvent ?? null,
          swapSlotsRef.current
        );
      }
      const owner = onToggleRef.current;
      if (owner) {
        owner(event);
        return;
      }
      setOwnLivePreview((value) => !value);
    },
    [supported]
  );
  // The preview mounts in the layout effects below this one, so the correction runs here, after
  // those, and stays anchored until asynchronous editor measurement or Markdown rendering settles.
  // https://github.com/Hu-LiHua/obsidian-copilot/issues/13
  React.useLayoutEffect(() => {
    const anchor = scrollAnchorRef.current;
    scrollAnchorRef.current = null;
    if (!anchor) return;
    return startScrollAnchorSession(anchor);
  }, [livePreview]);
  const reportError = React.useCallback((error: unknown) => {
    const owner = onErrorRef.current;
    if (owner) {
      owner(error);
      return;
    }
    setOwnLivePreview(false);
  }, []);
  const scope = React.useMemo<LivePreviewScope>(
    () => ({
      livePreview: livePreview && supported,
      supported,
      toggle,
      reportError,
    }),
    [livePreview, supported, toggle, reportError]
  );
  return (
    <SwapSlotsContext.Provider value={swapSlotsRef}>
      <LivePreviewScopeContext.Provider value={scope}>{children}</LivePreviewScopeContext.Provider>
    </SwapSlotsContext.Provider>
  );
}

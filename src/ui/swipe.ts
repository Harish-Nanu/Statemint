import { useEffect, useRef } from 'preact/hooks';

/** How far (screen px) a sideways swipe must go, and how much more sideways than up/down. */
const MIN_DISTANCE = 60;
const SIDEWAYS_RATIO = 1.8;
const MAX_MS = 700;

/** Touches that start on these never count as a swipe: typing, sheets, drag handles. */
const NOT_A_SWIPE = 'input, textarea, select, .sheet-backdrop, .drag-handle, .wheel';

/** Whether something under the touch scrolls sideways itself (a wide table, chips). */
function scrollsSideways(target: Element, root: Element): boolean {
  for (let el: Element | null = target; el && el !== root; el = el.parentElement) {
    const overflow = getComputedStyle(el).overflowX;
    if ((overflow === 'auto' || overflow === 'scroll') && el.scrollWidth > el.clientWidth) {
      return true;
    }
  }
  return false;
}

export interface SwipeHandlers {
  /** The finger moved right to left: go forward (next tab, next month). */
  onForward: () => void;
  /** The finger moved left to right: go back. */
  onBack: () => void;
  /** Touches starting inside elements matching this are left to another swipe area. */
  skip?: string;
  enabled?: boolean;
}

/** Calls onForward / onBack for a quick sideways swipe on the element (touch only). */
export function useSwipe(ref: { current: HTMLElement | null }, handlers: SwipeHandlers) {
  const latest = useRef(handlers);
  latest.current = handlers;
  const enabled = handlers.enabled ?? true;
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let start: { x: number; y: number; t: number } | null = null;
    const onStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      const target = e.target as Element | null;
      start = null;
      if (!touch || e.touches.length > 1 || !target) return;
      const { skip } = latest.current;
      if (target.closest(NOT_A_SWIPE) || (skip && target.closest(skip))) return;
      if (scrollsSideways(target, el)) return;
      start = { x: touch.clientX, y: touch.clientY, t: e.timeStamp };
    };
    const onEnd = (e: TouchEvent) => {
      const touch = e.changedTouches[0];
      const s = start;
      start = null;
      if (!s || !touch || e.timeStamp - s.t > MAX_MS) return;
      const dx = touch.clientX - s.x;
      const dy = touch.clientY - s.y;
      if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * SIDEWAYS_RATIO) return;
      if (dx < 0) latest.current.onForward();
      else latest.current.onBack();
    };
    const onCancel = () => {
      start = null;
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onCancel);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onCancel);
    };
  }, [ref, enabled]);
}

/** A short slide-in for content that just changed; `from` is the side it comes from. */
export function slideIn(
  target: Element | readonly Element[] | null | undefined,
  from: 'left' | 'right',
): Animation[] {
  if (!target || matchMedia('(prefers-reduced-motion: reduce)').matches) return [];
  const x = from === 'right' ? 28 : -28;
  const els = Array.isArray(target) ? target : [target as Element];
  return els.flatMap(slidingParts).map((part) =>
    part.animate(
      [
        { transform: `translateX(${x}px)`, opacity: 0.4 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    ),
  );
}

/** The month header and everything after it on its page: what changes with the month. */
export function fromHereDown(el: Element | null | undefined): Element[] {
  const parts: Element[] = [];
  for (let at = el ?? null; at; at = at.nextElementSibling) parts.push(at);
  return parts;
}

/** Elements fixed to the screen: the Add button and open sheets. */
const FLOATING = '.fab, .sheet-backdrop';

/**
 * What to move when sliding `el`: `el` itself, unless it holds something fixed to
 * the screen. A transform on an ancestor would pin that to the moving element
 * instead, so the Add button would jump during the slide. Then its children are
 * moved one by one, leaving the fixed ones (and anything between) in place.
 */
function slidingParts(el: Element): Element[] {
  if (el.matches(FLOATING)) return [];
  if (!el.querySelector(FLOATING)) return [el];
  return [...el.children].flatMap(slidingParts);
}

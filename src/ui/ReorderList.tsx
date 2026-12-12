import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { moveItem } from '../domain/order';
import { Icon } from './Icon';

interface ReorderListProps<T extends { id: string }> {
  items: readonly T[];
  label: (item: T) => string;
  render: (item: T) => ComponentChildren;
  onChange: (items: T[]) => void;
}

interface Drag {
  id: string;
  /** The latest pointer position, in screen (client) px. */
  clientY: number;
  /** Where on the row it was picked up, in the list's own px. */
  grab: number;
}

/** How close (client px) to the top or bottom edge a held row starts scrolling, and how fast. */
const EDGE = 64;
const MAX_STEP = 16;

/** The element that scrolls the list: a pane in the side-by-side layouts, else the page. */
function scrollerOf(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const overflow = getComputedStyle(p).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement as HTMLElement;
}

/** The part of the screen (client px) where the list shows: not under the bottom tab bar. */
function visibleBand(scroller: HTMLElement): { top: number; bottom: number } {
  const page = scroller === document.scrollingElement;
  const box = page ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect();
  const bar = document.querySelector('.tabbar')?.getBoundingClientRect();
  const bottom = bar && bar.height > 0 ? Math.min(box.bottom, bar.top) : box.bottom;
  return { top: box.top, bottom };
}

/**
 * A list whose rows are dragged by their handle (mouse, touch or pen). The row
 * lifts and follows the pointer while the others slide out of its way; holding
 * it near the top or bottom edge scrolls. Elsewhere the list scrolls and taps
 * normally. The handles also respond to the arrow keys.
 */
export function ReorderList<T extends { id: string }>({
  items,
  label,
  render,
  onChange,
}: ReorderListProps<T>) {
  const list = useRef<HTMLDivElement>(null);
  const rows = useRef(new Map<string, HTMLDivElement>());
  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);
  /** Where each row was before the last move, to slide it from there (FLIP). */
  const before = useRef(new Map<string, number>());
  const [dragging, setDragging] = useState<string | null>(null);
  const [settling, setSettling] = useState<string | null>(null);
  // The latest props for the scroll loop, which outlives a render.
  const latest = useRef({ items, onChange });
  latest.current = { items, onChange };

  /** A client y as a position inside the list, in its own px (page zoom included). */
  const local = (clientY: number): number => {
    const el = list.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const scale = rect.height > 0 ? el.offsetHeight / rect.height : 1;
    return (clientY - rect.top) * scale;
  };

  const snapshot = () => {
    before.current = new Map([...rows.current].map(([id, el]) => [id, el.offsetTop]));
  };

  /** Puts the dragged row under the pointer, from its current place in the list. */
  const follow = () => {
    const d = drag.current;
    const el = d && rows.current.get(d.id);
    if (!d || !el) return;
    el.style.transform = `translateY(${local(d.clientY) - d.grab - el.offsetTop}px)`;
  };

  /** Moves the dragged row to the place it has been carried to, or just follows the pointer. */
  const update = () => {
    const d = drag.current;
    const el = d && rows.current.get(d.id);
    if (!d || !el) return;
    const { items: current, onChange: change } = latest.current;
    const middle = local(d.clientY) - d.grab + el.offsetHeight / 2;
    let to = 0;
    for (const item of current) {
      if (item.id === d.id) continue;
      const other = rows.current.get(item.id);
      if (other && middle > other.offsetTop + other.offsetHeight / 2) to++;
    }
    const from = current.findIndex((i) => i.id === d.id);
    if (from !== -1 && to !== from) {
      snapshot();
      change(moveItem(current, from, to));
    } else {
      follow();
    }
  };

  /** While a row is held near an edge, scrolls a little every frame. */
  const autoScroll = () => {
    const d = drag.current;
    const el = d && rows.current.get(d.id);
    if (!d || !el) return;
    const scroller = scrollerOf(el);
    const band = visibleBand(scroller);
    const below = d.clientY - (band.bottom - EDGE);
    const above = band.top + EDGE - d.clientY;
    const step =
      below > 0
        ? Math.min(MAX_STEP, (below / EDGE) * MAX_STEP)
        : above > 0
          ? -Math.min(MAX_STEP, (above / EDGE) * MAX_STEP)
          : 0;
    if (step !== 0) {
      const was = scroller.scrollTop;
      scroller.scrollTop = was + step;
      if (scroller.scrollTop !== was) update();
    }
    frame.current = requestAnimationFrame(autoScroll);
  };

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  useLayoutEffect(() => {
    // Rows that moved slide from their old place to the new one.
    for (const [id, el] of rows.current) {
      const old = before.current.get(id);
      if (old === undefined || id === drag.current?.id) continue;
      const shift = old - el.offsetTop;
      if (shift === 0) continue;
      el.style.transition = 'none';
      el.style.transform = `translateY(${shift}px)`;
      void el.offsetHeight; // apply the start position before animating
      el.style.transition = '';
      el.style.transform = '';
    }
    before.current.clear();
    follow();
  }, [items]);

  const onPointerDown = (e: PointerEvent, id: string) => {
    const el = rows.current.get(id);
    if (!el) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id, clientY: e.clientY, grab: local(e.clientY) - el.offsetTop };
    setDragging(id);
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(autoScroll);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current) return;
    drag.current.clientY = e.clientY;
    update();
  };
  const onPointerUp = () => {
    cancelAnimationFrame(frame.current);
    const d = drag.current;
    drag.current = null;
    setDragging(null);
    if (!d) return;
    const el = rows.current.get(d.id);
    if (el) el.style.transform = ''; // glides into its place (CSS transition)
    setSettling(d.id);
    setTimeout(() => setSettling((s) => (s === d.id ? null : s)), 200);
  };
  const onKeyDown = (e: KeyboardEvent, index: number) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const to = e.key === 'ArrowUp' ? index - 1 : index + 1;
    if (to >= 0 && to < items.length) {
      snapshot();
      onChange(moveItem(items, index, to));
    }
  };

  return (
    <div class="reorder-list" ref={list}>
      {items.map((item, index) => (
        <div
          key={item.id}
          ref={(el) => {
            if (el) rows.current.set(item.id, el);
            else rows.current.delete(item.id);
          }}
          class={`row row--reorder${dragging === item.id ? ' row--dragging' : ''}${
            settling === item.id ? ' row--settling' : ''
          }`}
        >
          {render(item)}
          <button
            type="button"
            class="drag-handle"
            aria-label={`Move ${label(item)} (arrow keys)`}
            onPointerDown={(e) => onPointerDown(e, item.id)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            <Icon name="grip" size={22} strokeWidth={3} />
          </button>
        </div>
      ))}
    </div>
  );
}

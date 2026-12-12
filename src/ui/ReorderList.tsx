import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { moveItem } from '../domain/order';
import { Icon } from './Icon';

interface ReorderListProps<T extends { id: string }> {
  items: readonly T[];
  label: (item: T) => string;
  render: (item: T) => ComponentChildren;
  onChange: (items: T[]) => void;
}

/** The page zoom set by state/fit.ts: pointer moves are in screen px, transforms in CSS px. */
function pageZoom(): number {
  return Number(document.documentElement.style.zoom) || 1;
}

interface Drag {
  id: string;
  /** Pointer y (CSS px) when the row was picked up, and the row's place then. */
  startY: number;
  startTop: number;
  /** The latest pointer y (CSS px). */
  y: number;
}

/**
 * A list whose rows are dragged by their handle (mouse, touch or pen). The row
 * lifts and follows the pointer while the others slide out of its way. The
 * handles also respond to the arrow keys, so it works without a pointer.
 */
export function ReorderList<T extends { id: string }>({
  items,
  label,
  render,
  onChange,
}: ReorderListProps<T>) {
  const rows = useRef(new Map<string, HTMLDivElement>());
  const drag = useRef<Drag | null>(null);
  /** Where each row was before the last move, to slide it from there (FLIP). */
  const before = useRef(new Map<string, number>());
  const [dragging, setDragging] = useState<string | null>(null);
  const [settling, setSettling] = useState<string | null>(null);

  const snapshot = () => {
    before.current = new Map([...rows.current].map(([id, el]) => [id, el.offsetTop]));
  };

  /** Moves the dragged row under the pointer, from its current place in the list. */
  const follow = () => {
    const d = drag.current;
    const el = d && rows.current.get(d.id);
    if (!d || !el) return;
    el.style.transform = `translateY(${d.startTop + (d.y - d.startY) - el.offsetTop}px)`;
  };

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

  /** The index the dragged row belongs at: past every other row whose middle it has crossed. */
  const targetIndex = (d: Drag, el: HTMLDivElement): number => {
    const middle = d.startTop + (d.y - d.startY) + el.offsetHeight / 2;
    let index = 0;
    for (const item of items) {
      if (item.id === d.id) continue;
      const other = rows.current.get(item.id);
      if (other && middle > other.offsetTop + other.offsetHeight / 2) index++;
    }
    return index;
  };

  const onPointerDown = (e: PointerEvent, id: string) => {
    const el = rows.current.get(id);
    if (!el) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const y = e.clientY / pageZoom();
    drag.current = { id, startY: y, startTop: el.offsetTop, y };
    setDragging(id);
  };
  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    const el = d && rows.current.get(d.id);
    if (!d || !el) return;
    d.y = e.clientY / pageZoom();
    const from = items.findIndex((i) => i.id === d.id);
    const to = targetIndex(d, el);
    if (from !== -1 && to !== from) {
      snapshot();
      onChange(moveItem(items, from, to));
    } else {
      follow();
    }
  };
  const onPointerUp = () => {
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
    <div class="reorder-list">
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

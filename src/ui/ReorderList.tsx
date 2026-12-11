import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { moveItem } from '../domain/order';
import { Icon } from './Icon';

interface ReorderListProps<T extends { id: string }> {
  items: readonly T[];
  label: (item: T) => string;
  render: (item: T) => ComponentChildren;
  onChange: (items: T[]) => void;
}

/**
 * A list whose rows are dragged by their handle (mouse, touch or pen).
 * The handles also respond to the arrow keys, so it works without a pointer.
 */
export function ReorderList<T extends { id: string }>({
  items,
  label,
  render,
  onChange,
}: ReorderListProps<T>) {
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const [dragging, setDragging] = useState<string | null>(null);

  const indexAt = (clientY: number): number => {
    let index = 0;
    rows.current.forEach((row, i) => {
      if (!row) return;
      const rect = row.getBoundingClientRect();
      if (clientY > rect.top + rect.height / 2) index = i;
    });
    return index;
  };

  const onPointerDown = (e: PointerEvent, id: string) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging(id);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return;
    const from = items.findIndex((i) => i.id === dragging);
    const to = indexAt(e.clientY);
    if (from !== -1 && to !== from) onChange(moveItem(items, from, to));
  };
  const onKeyDown = (e: KeyboardEvent, index: number) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const to = e.key === 'ArrowUp' ? index - 1 : index + 1;
    if (to >= 0 && to < items.length) onChange(moveItem(items, index, to));
  };

  return (
    <div>
      {items.map((item, index) => (
        <div
          key={item.id}
          ref={(el) => {
            rows.current[index] = el;
          }}
          class={`row row--reorder${dragging === item.id ? ' row--dragging' : ''}`}
        >
          {render(item)}
          <button
            type="button"
            class="drag-handle"
            aria-label={`Move ${label(item)} (arrow keys)`}
            onPointerDown={(e) => onPointerDown(e, item.id)}
            onPointerMove={onPointerMove}
            onPointerUp={() => setDragging(null)}
            onPointerCancel={() => setDragging(null)}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            <Icon name="grip" size={22} strokeWidth={3} />
          </button>
        </div>
      ))}
    </div>
  );
}

import { useRef } from 'preact/hooks';
import { shortDate } from '../domain/time';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

const LONG_PRESS_MS = 550;

/** Long-press (touch) or right-click / context-menu key (Windows) on a day (plan M3-13, M3-20). */
export function useLongPress(onLongPress: () => void) {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancel = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return; // mouse uses right-click
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      cancel();
      timer.current = window.setTimeout(() => {
        fired.current = true;
        onLongPress();
      }, LONG_PRESS_MS);
    },
    onPointerMove: (e: PointerEvent) => {
      const s = start.current;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu: (e: Event) => {
      e.preventDefault();
      cancel();
      if (!fired.current) onLongPress();
      fired.current = true;
    },
    onClickCapture: (e: Event) => {
      // The tap that ends a long-press must not also open a record.
      if (fired.current) {
        e.preventDefault();
        e.stopPropagation();
        fired.current = false;
      }
    },
  };
}

/** What a long-press or right-click on a day offers: a new record on that day. */
export function DaySheet({
  day,
  onAdd,
  onClose,
}: {
  day: string;
  onAdd: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={shortDate(day)} onClose={onClose}>
      <div class="sheet__actions">
        <button type="button" class="btn btn--primary" onClick={onAdd}>
          <Icon name="plus" size={18} strokeWidth={2.2} />
          Add record on this date
        </button>
        <p class="caption caption--center">
          The time is set to now; you can change it in the form.
        </p>
        <button type="button" class="btn btn--outline" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Sheet>
  );
}

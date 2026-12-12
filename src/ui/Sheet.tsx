import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { useBackHandler } from '../state/back';

interface SheetProps {
  title: string;
  onClose: () => void;
  children: ComponentChildren;
}

/** How far (px) or how fast (px/ms) a swipe down must go to close the sheet. */
const CLOSE_DISTANCE = 96;
const CLOSE_SPEED = 0.5;

/** Whether a touch starts in a scrolling part of the sheet, such as the month wheels. */
function insideScroller(target: EventTarget | null, sheet: HTMLElement): boolean {
  for (let el = target as HTMLElement | null; el && el !== sheet; el = el.parentElement) {
    const overflow = getComputedStyle(el).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && el.scrollHeight > el.clientHeight) {
      return true;
    }
  }
  return false;
}

/**
 * Swipe down to close a bottom sheet: from anywhere on it while its list is
 * scrolled to the top, so scrolling a long list up still works.
 */
function useSwipeToClose(ref: { current: HTMLDivElement | null }, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const sheet = ref.current;
    if (!sheet || sheet.closest('.shell--wide')) return; // a centered dialog there
    let startY = 0;
    let startTime = 0;
    let dy = 0;
    let tracking = false;
    let dragging = false;

    const onStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch || e.touches.length > 1 || insideScroller(e.target, sheet)) return;
      tracking = true;
      dragging = false;
      startY = touch.clientY;
      startTime = e.timeStamp;
      dy = 0;
    };
    const onMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!tracking || !touch) return;
      dy = touch.clientY - startY;
      if (!dragging) {
        if (dy < 8) {
          if (dy < -8) tracking = false; // scrolling the list down
          return;
        }
        if (sheet.scrollTop > 0) {
          tracking = false;
          return;
        }
        dragging = true;
        startY = touch.clientY;
        startTime = e.timeStamp;
        dy = 0;
        sheet.classList.add('sheet--dragging');
      }
      e.preventDefault();
      // Touches are in screen px; the transform is in the page's zoomed CSS px.
      const zoom = Number(document.documentElement.style.zoom) || 1;
      sheet.style.transform = `translateY(${Math.max(0, dy) / zoom}px)`;
    };
    const onEnd = (e: TouchEvent) => {
      if (!dragging) {
        tracking = false;
        return;
      }
      tracking = dragging = false;
      sheet.classList.remove('sheet--dragging');
      const speed = dy / Math.max(1, e.timeStamp - startTime);
      if (dy > CLOSE_DISTANCE || (dy > 24 && speed > CLOSE_SPEED)) {
        sheet.style.transform = 'translateY(100%)';
        sheet.parentElement?.classList.add('sheet-backdrop--closing');
        setTimeout(() => close.current(), 180);
      } else {
        sheet.style.transform = '';
      }
    };

    sheet.addEventListener('touchstart', onStart, { passive: true });
    sheet.addEventListener('touchmove', onMove, { passive: false });
    sheet.addEventListener('touchend', onEnd);
    sheet.addEventListener('touchcancel', onEnd);
    return () => {
      sheet.removeEventListener('touchstart', onStart);
      sheet.removeEventListener('touchmove', onMove);
      sheet.removeEventListener('touchend', onEnd);
      sheet.removeEventListener('touchcancel', onEnd);
    };
  }, [ref]);
}

/**
 * Bottom sheet on phones, centered dialog on wide screens. Escape, a tap outside
 * or a swipe down closes it.
 */
export function Sheet({ title, onClose, children }: SheetProps) {
  const ref = useRef<HTMLDivElement>(null);
  useBackHandler(onClose);
  useSwipeToClose(ref, onClose);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div class="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        class="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        tabIndex={-1}
        ref={ref}
      >
        <div class="sheet__handle" aria-hidden="true" />
        <h2 id="sheet-title" class="sheet__title">
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}

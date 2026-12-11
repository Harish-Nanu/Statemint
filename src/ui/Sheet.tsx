import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { useBackHandler } from '../state/back';

interface SheetProps {
  title: string;
  onClose: () => void;
  children: ComponentChildren;
}

/** Bottom sheet on phones, centered dialog on wide screens. Escape or a tap outside closes it. */
export function Sheet({ title, onClose, children }: SheetProps) {
  const ref = useRef<HTMLDivElement>(null);
  useBackHandler(onClose);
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

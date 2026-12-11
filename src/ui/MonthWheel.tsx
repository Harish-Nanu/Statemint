import { useEffect, useRef, useState } from 'preact/hooks';
import { monthKeyOf } from '../domain/time';
import type { MonthKey } from '../domain/types';
import { Sheet } from './Sheet';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** One scroll wheel: slides up and down, the item in the middle band is the chosen one. */
function Wheel({
  label,
  items,
  index,
  onIndex,
}: {
  label: string;
  items: readonly string[];
  index: number;
  onIndex: (index: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const itemAt = (i: number) => ref.current?.querySelectorAll<HTMLElement>('.wheel__item')[i];
  const scrollTo = (i: number, smooth: boolean) => {
    const el = ref.current;
    const item = itemAt(i);
    if (!el || !item) return;
    // offsetTop and scrollTop share the wheel's own coordinates, whatever the page zoom.
    const top = item.offsetTop - (el.clientHeight - item.offsetHeight) / 2;
    el.scrollTo({ top, behavior: smooth ? 'smooth' : 'instant' });
  };

  // Start on the chosen item.
  useEffect(() => scrollTo(index, false), []);

  const onScroll = () => {
    clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const el = ref.current;
      const first = itemAt(0);
      if (!el || !first) return;
      const at = Math.round(el.scrollTop / first.offsetHeight);
      const next = Math.min(items.length - 1, Math.max(0, at));
      if (next !== index) onIndex(next);
    }, 90);
  };

  const step = (by: number) => {
    const next = Math.min(items.length - 1, Math.max(0, index + by));
    onIndex(next);
    scrollTo(next, true);
  };

  return (
    <div class="wheel">
      <div class="wheel__band" aria-hidden="true" />
      <div
        ref={ref}
        class="wheel__scroll"
        role="listbox"
        aria-label={label}
        aria-activedescendant={`wheel-${label}-${index}`}
        tabIndex={0}
        onScroll={onScroll}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') step(-1);
          else if (e.key === 'ArrowDown') step(1);
          else return;
          e.preventDefault();
        }}
      >
        {items.map((item, i) => (
          <div
            key={item}
            id={`wheel-${label}-${i}`}
            role="option"
            aria-selected={i === index}
            class={`wheel__item${i === index ? ' wheel__item--on' : ''}`}
            onClick={() => {
              onIndex(i);
              scrollTo(i, true);
            }}
          >
            {item}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * "Choose month": a month wheel and a year wheel (Home, tap the month name).
 * `firstYear` is the earliest year with records, so the wheel reaches back to it.
 */
export function MonthWheelSheet({
  value,
  firstYear,
  onPick,
  onClose,
}: {
  value: MonthKey;
  firstYear?: number | undefined;
  onPick: (month: MonthKey) => void;
  onClose: () => void;
}) {
  const now = new Date();
  const thisYear = now.getFullYear();
  const [y, m] = value.split('-').map(Number) as [number, number];
  const from = Math.min(thisYear - 10, y, firstYear ?? thisYear);
  const to = Math.max(thisYear + 5, y);
  const years = Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

  const [month, setMonth] = useState(m - 1);
  const [year, setYear] = useState(y - from);

  return (
    <Sheet title="Choose month" onClose={onClose}>
      <div class="wheels">
        <Wheel label="Month" items={MONTHS} index={month} onIndex={setMonth} />
        <Wheel label="Year" items={years} index={year} onIndex={setYear} />
      </div>
      <div class="wheels__actions">
        <button type="button" class="btn btn--outline" onClick={() => onPick(monthKeyOf(now))}>
          This month
        </button>
        <button
          type="button"
          class="btn btn--primary"
          onClick={() => onPick(`${from + year}-${String(month + 1).padStart(2, '0')}`)}
        >
          Done
        </button>
      </div>
    </Sheet>
  );
}

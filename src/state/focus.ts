import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { monthKeyOfUtc } from '../domain/time';
import type { MonthKey, UtcIso } from '../domain/types';
import { budgetsMonth } from './budgets';
import { homeMonth } from './home';
import { routeParts } from './router';

/** Month shown on an account's page; kept while a record of it is open in the form. */
export const accountMonth = signal<{ id: string; month: MonthKey } | null>(null);

/** A record just saved: its screen scrolls to it once its month is on screen. */
export const focusRecord = signal<string | null>(null);

/**
 * After Save, the screen the form returns to shows the saved record: its month
 * (even if the edit moved it to another month), scrolled to the record.
 */
export function showAfterSave(backTo: string, recordId: string, dateTime: UtcIso) {
  const month = monthKeyOfUtc(dateTime);
  const [first, second] = routeParts(backTo);
  if (first === 'home') homeMonth.value = month;
  else if (first === 'accounts' && second) accountMonth.value = { id: second, month };
  else if (first === 'budgets' && second === 'c') budgetsMonth.value = month;
  focusRecord.value = recordId;
}

/**
 * Scrolls to the record just saved and flashes it, once `ready` (the screen's data
 * for the month in view has loaded). Lines carry the record id in data-record.
 */
export function useFocusRecord(ready: boolean) {
  const id = focusRecord.value;
  useEffect(() => {
    if (!id || !ready) return;
    focusRecord.value = null;
    // A list that stayed on screen (wide windows) may redraw with the new record a
    // frame or two later, so look again for a moment before giving up.
    // (No cleanup: clearing focusRecord re-renders this screen, which must not stop
    // the search; it ends by itself within 15 frames.)
    let tries = 0;
    const find = () => {
      const line = document.querySelector(`[data-record="${CSS.escape(id)}"]`);
      if (!line) {
        if (++tries < 15) requestAnimationFrame(find);
        return;
      }
      line.scrollIntoView({ block: 'center' });
      line.classList.add('record-flash');
      line.addEventListener('animationend', () => line.classList.remove('record-flash'), {
        once: true,
      });
    };
    find();
  }, [id, ready]);
}

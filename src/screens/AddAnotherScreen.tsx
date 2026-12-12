import { db } from '../db/database';
import { DEFAULT_SETTINGS, getSettings, setSetting } from '../db/settings';
import { KEEPABLE_FIELDS, type KeepableField } from '../domain/types';
import { useLiveQuery } from '../state/live';
import { Icon } from '../ui/Icon';

const OPTIONS: Record<KeepableField, { label: string; hint: string }> = {
  date: { label: 'Date', hint: 'e.g. Fri, 11 Dec 2026' },
  time: { label: 'Time', hint: 'e.g. 18:20' },
  type: { label: 'Type', hint: 'Expense, income or transfer' },
  category: { label: 'Category', hint: 'Expense and income only' },
  amount: { label: 'Amount', hint: 'e.g. ₹450.00' },
};

/** Settings › Save and add another: what the next record starts with (plan M3-21). */
export function AddAnotherScreen() {
  const settings = useLiveQuery(() => getSettings(db), []);
  if (!settings) return <div class="page" />;
  const keep = settings.addAnotherKeeps;
  const toggle = (field: KeepableField) =>
    setSetting(
      db,
      'addAnotherKeeps',
      keep.includes(field) ? keep.filter((f) => f !== field) : [...keep, field],
    );
  const isDefault = keep.join() === DEFAULT_SETTINGS.addAnotherKeeps.join();

  return (
    <div class="page">
      <a href="#/settings" class="back-link">
        <Icon name="chevronLeft" size={20} />
        Settings
      </a>
      <h1 class="page-title page-title--medium">Save and add another</h1>
      <p class="lead">
        After you tap Save and add another, the next record starts with these from the one you just
        saved:
      </p>
      <fieldset class="checks">
        <legend class="visually-hidden">Keep from the previous record</legend>
        {KEEPABLE_FIELDS.map((field) => (
          <label key={field} class="check-row">
            <input
              type="checkbox"
              checked={keep.includes(field)}
              onChange={() => void toggle(field)}
            />
            <span class="check-row__box" aria-hidden="true">
              <Icon name="check" size={14} color="var(--on-ink)" strokeWidth={3.2} />
            </span>
            <span class="check-row__text">
              <span>{OPTIONS[field].label}</span>
              <span class="caption">{OPTIONS[field].hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p class="caption">
        The account is always the last one you used. The note always starts empty.
      </p>
      {!isDefault && (
        <button
          type="button"
          class="btn btn--outline btn--small add-inline"
          onClick={() =>
            void setSetting(db, 'addAnotherKeeps', [...DEFAULT_SETTINGS.addAnotherKeeps])
          }
        >
          Reset to date and time only
        </button>
      )}
    </div>
  );
}

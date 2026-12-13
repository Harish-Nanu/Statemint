import { useState } from 'preact/hooks';
import { db } from '../db/database';
import { eraseAllData } from '../db/erase';
import { getSettings, setSetting } from '../db/settings';
import type { ThemeChoice } from '../domain/types';
import { navigate } from '../state/router';
import { Sheet } from '../ui/Sheet';
import { useLiveQuery } from '../state/live';
import { Icon } from '../ui/Icon';
import { TitleRow } from './common';
import { SyncSection } from './SyncScreens';
import { syncAvailable } from '../sync/service';

const THEMES: { value: ThemeChoice; label: string; caption: string }[] = [
  { value: 'system', label: 'System', caption: 'Follows your phone or Windows setting' },
  { value: 'light', label: 'Light', caption: 'Paper and ink' },
  { value: 'dark', label: 'Dark', caption: 'Dark paper, light ink; same colors for money' },
];

/** Theme picker (plan M6-6): applied at once, the sheet stays open until Done. */
function ThemeSheet({ value, onClose }: { value: ThemeChoice; onClose: () => void }) {
  return (
    <Sheet title="Theme" onClose={onClose}>
      <div class="sheet__list">
        {THEMES.map((t) => {
          const on = t.value === value;
          return (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={on}
              class="row row--button theme-opt"
              onClick={() => void setSetting(db, 'theme', t.value)}
            >
              <span class={`theme-swatch theme-swatch--${t.value}`} aria-hidden="true" />
              <span class="row__text">
                <span class="row__name">{t.label}</span>
                <span class="caption">{t.caption}</span>
              </span>
              <span class={`radio${on ? ' radio--on' : ''}`} aria-hidden="true" />
            </button>
          );
        })}
      </div>
      <div class="sheet__actions">
        <button type="button" class="btn btn--primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Sheet>
  );
}

/** Erase all data (plan M6-9): typing ERASE unlocks the button. */
function EraseSheet({ onClose }: { onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = typed.trim().toUpperCase() === 'ERASE';
  const erase = async () => {
    setBusy(true);
    await eraseAllData(db);
    navigate('/welcome');
  };
  return (
    <Sheet title="Erase all data?" onClose={onClose}>
      <p class="sheet__text">
        Every account, record, budget and category on this device is deleted, and the app starts
        again at the welcome with the default categories. This can't be undone; export a CSV first
        if you want a copy.
      </p>
      <div class="field">
        <label class="field__label" for="erase-confirm">
          Type ERASE to confirm
        </label>
        <input
          id="erase-confirm"
          class="input-line"
          autoComplete="off"
          autoCapitalize="characters"
          value={typed}
          onInput={(e) => setTyped(e.currentTarget.value)}
        />
      </div>
      <div class="sheet__actions">
        <button
          type="button"
          class="btn btn--danger-solid"
          disabled={!ready || busy}
          onClick={() => void erase()}
        >
          Erase all data
        </button>
        <button type="button" class="btn btn--outline" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Sheet>
  );
}

function Row({
  icon,
  label,
  caption,
  value,
  href,
  onClick,
  soon,
  locked,
  danger,
}: {
  icon: string;
  label: string;
  caption?: string;
  value?: string;
  href?: string;
  onClick?: () => void;
  soon?: boolean;
  danger?: boolean;
  locked?: boolean;
}) {
  const inner = (
    <>
      <Icon name={icon} />
      {caption ? (
        <span class="row__text">
          <span class="row__name">{label}</span>
          <span class="caption">{caption}</span>
        </span>
      ) : (
        <span class="row__name">{label}</span>
      )}
      {value && <span class="caption">{value}</span>}
      {soon && <span class="caption">Coming soon</span>}
      {locked && <Icon name="lock" size={16} color="var(--faint)" />}
      {(href || onClick) && <Icon name="chevronRight" size={16} color="var(--faint)" />}
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        class={`row row--button${danger ? ' row--danger' : ''}`}
        onClick={onClick}
      >
        {inner}
      </button>
    );
  }
  return href ? (
    <a class="row" href={href}>
      {inner}
    </a>
  ) : (
    <div class={`row${soon ? ' row--disabled' : ''}`} aria-disabled={soon ? 'true' : undefined}>
      {inner}
    </div>
  );
}

export function SettingsScreen() {
  const counts = useLiveQuery(async () => {
    const all = await db.categories.toArray();
    const active = all.filter((c) => !c.archived);
    return {
      expense: active.filter((c) => c.kind === 'expense').length,
      income: active.filter((c) => c.kind === 'income').length,
      settings: await getSettings(db),
    };
  }, []);
  const keeps = counts?.settings.addAnotherKeeps ?? [];
  const rollover = counts?.settings.budgetRollover ?? false;
  const theme = counts?.settings.theme ?? 'system';
  const [sheet, setSheet] = useState<'theme' | 'erase' | null>(null);
  return (
    <div class="page">
      <TitleRow title="Settings" />
      {syncAvailable && (
        <>
          <h2 class="section-head eyebrow">Sync</h2>
          <SyncSection />
        </>
      )}
      <h2 class="section-head eyebrow">Records</h2>
      <Row
        icon="tag"
        label="Categories"
        value={counts ? `${counts.expense} expense · ${counts.income} income` : ''}
        href="#/settings/categories"
      />
      <Row
        icon="plus"
        label="Save and add another"
        value={counts ? (keeps.length ? `Keeps ${keeps.join(', ')}` : 'Keeps nothing') : ''}
        href="#/settings/add-another"
      />
      <Row icon="upload" label="Import records (CSV)" href="#/settings/import" />
      <Row icon="download" label="Export records (CSV)" href="#/settings/export" />
      <h2 class="section-head eyebrow">Budgets</h2>
      <div class="row row--tall">
        <Icon name="target" />
        <label class="row__text" for="budget-rollover">
          <span class="row__name">Budget roll over</span>
          <span class="caption">
            What is left of a budget, or overspent, moves into the next month
          </span>
        </label>
        <button
          id="budget-rollover"
          type="button"
          role="switch"
          class="switch"
          aria-checked={rollover}
          disabled={!counts}
          onClick={() => void setSetting(db, 'budgetRollover', !rollover)}
        >
          <span class="switch__knob" />
        </button>
      </div>
      <h2 class="section-head eyebrow">Preferences</h2>
      <Row
        icon="moon"
        label="Theme"
        value={THEMES.find((t) => t.value === theme)?.label ?? ''}
        onClick={() => setSheet('theme')}
      />
      <Row icon="rupee" label="Currency" value="₹ INR" locked />
      <h2 class="section-head eyebrow">Help</h2>
      <Row
        icon="guide"
        label="How to use Statemint"
        caption="Accounts, records, budgets, backups"
        href="#/settings/help"
      />
      <Row
        icon="help"
        label="Questions and answers"
        caption="11 common questions"
        href="#/settings/help/questions"
      />
      <Row
        icon="star"
        label="Show the tips card again"
        value="Home"
        onClick={() => void setSetting(db, 'tipsSeen', false).then(() => navigate('/home'))}
      />
      <h2 class="section-head eyebrow">Data</h2>
      <Row icon="trash" label="Erase all data" danger onClick={() => setSheet('erase')} />
      <h2 class="section-head eyebrow">About</h2>
      <Row icon="info" label="Version" value={__APP_VERSION__} />
      {sheet === 'theme' && <ThemeSheet value={theme} onClose={() => setSheet(null)} />}
      {sheet === 'erase' && <EraseSheet onClose={() => setSheet(null)} />}
    </div>
  );
}

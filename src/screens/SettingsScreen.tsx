import { db } from '../db/database';
import { getSettings, setSetting } from '../db/settings';
import { useLiveQuery } from '../state/live';
import { Icon } from '../ui/Icon';
import { TitleRow } from './common';

function Row({
  icon,
  label,
  value,
  href,
  soon,
  locked,
}: {
  icon: string;
  label: string;
  value?: string;
  href?: string;
  soon?: boolean;
  locked?: boolean;
}) {
  const inner = (
    <>
      <Icon name={icon} />
      <span class="row__name">{label}</span>
      {value && <span class="caption">{value}</span>}
      {soon && <span class="caption">Coming soon</span>}
      {locked && <Icon name="lock" size={16} color="#A1A1AA" />}
      {href && <Icon name="chevronRight" size={16} color="#A1A1AA" />}
    </>
  );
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
  return (
    <div class="page">
      <TitleRow title="Settings" />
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
      <Row icon="moon" label="Theme" soon />
      <Row icon="rupee" label="Currency" value="₹ INR" locked />
      <h2 class="section-head eyebrow">About</h2>
      <Row icon="info" label="Version" value={__APP_VERSION__} />
      <p class="note-italic about-note">
        Your data stays on this device. Google Drive sync arrives in v1.1.0.
      </p>
    </div>
  );
}

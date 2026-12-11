import {
  KEEPABLE_FIELDS,
  type KeepableField,
  type SettingKey,
  type SettingRow,
  type SettingsValues,
} from '../domain/types';
import { nowUtc } from '../domain/time';
import type { StatemintDB } from './database';
import { invalid } from './errors';

/** Values used until the user changes a setting (plan M3-21, M3-12, M4-13). */
export const DEFAULT_SETTINGS: Readonly<SettingsValues> = {
  addAnotherKeeps: ['date', 'time'],
  lastAccountId: null,
  budgetRollover: false,
};

function isKeepList(value: unknown): value is KeepableField[] {
  return (
    Array.isArray(value) && value.every((v) => (KEEPABLE_FIELDS as readonly unknown[]).includes(v))
  );
}

/** Every setting, with defaults for the ones never saved (or saved in a shape we no longer read). */
export async function getSettings(db: StatemintDB): Promise<SettingsValues> {
  const rows = await db.settings.toArray();
  const settings: SettingsValues = {
    ...DEFAULT_SETTINGS,
    addAnotherKeeps: [...DEFAULT_SETTINGS.addAnotherKeeps],
  };
  for (const row of rows) {
    if (row.key === 'addAnotherKeeps' && isKeepList(row.value)) {
      // Keep the canonical order whatever order they were ticked in.
      settings.addAnotherKeeps = KEEPABLE_FIELDS.filter((f) => (row.value as string[]).includes(f));
    } else if (
      row.key === 'lastAccountId' &&
      (typeof row.value === 'string' || row.value === null)
    ) {
      settings.lastAccountId = row.value;
    } else if (row.key === 'budgetRollover' && typeof row.value === 'boolean') {
      settings.budgetRollover = row.value;
    }
  }
  return settings;
}

export async function setSetting<K extends SettingKey>(
  db: StatemintDB,
  key: K,
  value: SettingsValues[K],
): Promise<void> {
  if (key === 'addAnotherKeeps' && !isKeepList(value)) {
    throw invalid('Unknown field to keep');
  }
  const row: SettingRow<K> = { key, value, updatedAt: nowUtc() };
  await db.settings.put(row as SettingRow);
}

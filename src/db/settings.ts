import {
  KEEPABLE_FIELDS,
  THEME_CHOICES,
  type KeepableField,
  type SettingKey,
  type SettingRow,
  type SettingsValues,
} from '../domain/types';
import { nowUtc } from '../domain/time';
import type { StatemintDB } from './database';
import { invalid } from './errors';

/** Values used until the user changes a setting (plan M3-21, M3-12, M4-13, M5-17, M6-11). */
export const DEFAULT_SETTINGS: Readonly<SettingsValues> = {
  addAnotherKeeps: ['date', 'time'],
  lastAccountId: null,
  budgetRollover: false,
  importMemory: { accounts: {}, categories: {} },
  theme: 'system',
  welcomeDone: false,
  tipsSeen: false,
};

function isTheme(value: unknown): value is SettingsValues['theme'] {
  return (THEME_CHOICES as readonly unknown[]).includes(value);
}

function isIdMap(value: unknown): value is Record<string, string> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((v) => typeof v === 'string')
  );
}

function isImportMemory(value: unknown): value is SettingsValues['importMemory'] {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return isIdMap(v.accounts) && isIdMap(v.categories);
}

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
    importMemory: { accounts: {}, categories: {} },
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
    } else if (row.key === 'theme' && isTheme(row.value)) {
      settings.theme = row.value;
    } else if (
      (row.key === 'welcomeDone' || row.key === 'tipsSeen') &&
      typeof row.value === 'boolean'
    ) {
      settings[row.key] = row.value;
    } else if (row.key === 'importMemory' && isImportMemory(row.value)) {
      settings.importMemory = {
        accounts: { ...row.value.accounts },
        categories: { ...row.value.categories },
      };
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
  if (key === 'importMemory' && !isImportMemory(value)) throw invalid('Not an import memory');
  if (key === 'theme' && !isTheme(value)) throw invalid('Unknown theme');
  const row: SettingRow<K> = { key, value, updatedAt: nowUtc() };
  await db.settings.put(row as SettingRow);
}

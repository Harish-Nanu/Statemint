/** Money in whole paise (1 rupee = 100 paise). Never a float. */
export type Paise = number;

/** A UTC instant as an ISO-8601 string, e.g. "2026-12-11T09:30:00.000Z". */
export type UtcIso = string;

/** A calendar month in local time, "YYYY-MM". */
export type MonthKey = string;

export type CurrencyCode = 'INR';

export const ACCOUNT_TYPES = [
  'cash',
  'bank',
  'savings',
  'investment',
  'credit_card',
  'wallet',
  'other',
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  /** Always 'INR' in v1.0.0. Per-account currency arrives in v1.1.0. */
  currency: CurrencyCode;
  /** May be negative, e.g. a credit card that starts with a debt. */
  openingBalance: Paise;
  /** Stored balance, kept up to date on every record change. May be negative. */
  balance: Paise;
  icon: string;
  color: string;
  order: number;
  archived: boolean;
  updatedAt: UtcIso;
}

export type CategoryKind = 'income' | 'expense';

export interface Category {
  id: string;
  kind: CategoryKind;
  name: string;
  icon: string;
  color: string;
  order: number;
  archived: boolean;
  /** Shown in the record form's grid (true) or under More (false). Plan M3-23. */
  inGrid: boolean;
  updatedAt: UtcIso;
}

export type RecordType = 'expense' | 'income' | 'transfer';

interface RecordBase {
  id: string;
  /** Always positive. The record type decides the direction. */
  amount: Paise;
  accountId: string;
  dateTime: UtcIso;
  note: string;
  updatedAt: UtcIso;
}

export interface CategorizedRecord extends RecordBase {
  type: 'expense' | 'income';
  categoryId: string;
}

export interface TransferRecord extends RecordBase {
  type: 'transfer';
  /** The account that receives the money. `accountId` is the one it leaves. */
  toAccountId: string;
}

/** An expense, income or transfer entry. */
export type MoneyRecord = CategorizedRecord | TransferRecord;

/**
 * A budget repeats until changed (plan M4-1, M4-21): `month` is the first month
 * this limit applies to; each month uses the latest row at or before it.
 */
export interface Budget {
  id: string;
  month: MonthKey;
  /** Always an expense category. */
  categoryId: string;
  /** Limit from this month on; 0 = no budget from this month on. */
  limit: Paise;
  updatedAt: UtcIso;
}

/** The tables sync copies between devices (plan N1-4). */
export const SYNCED_TABLES = ['accounts', 'categories', 'records', 'budgets'] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];

/**
 * A note that something was deleted, so other devices delete it too when they
 * sync (plan N1-17). Dropped after 90 days or once every device has seen it.
 */
export interface Deletion {
  id: string;
  table: SyncedTable;
  deletedAt: UtcIso;
  /** A deleted record's updatedAt: a later edit elsewhere wasn't seen here (plan N1-20). */
  version?: UtcIso;
}

/** What "Save and add another" can carry over to the next record (plan M3-21). */
export const KEEPABLE_FIELDS = ['date', 'time', 'type', 'category', 'amount'] as const;
export type KeepableField = (typeof KEEPABLE_FIELDS)[number];

/**
 * Choices kept from past imports (plan M5-17): a name in a file, as importMatch keys
 * it, -> the id of the account or category it was matched to.
 */
export interface ImportMemory {
  accounts: Record<string, string>;
  categories: Record<string, string>;
}

/** App settings, stored one row per key in the `settings` table (plan M3-26). */
export interface SettingsValues {
  addAnotherKeeps: KeepableField[];
  /** Account picked for the last record saved; the next new record starts with it. */
  lastAccountId: string | null;
  /** Budget roll over on or off (plan M4-2, M4-13). */
  budgetRollover: boolean;
  importMemory: ImportMemory;
  /** Light or dark colors; system follows the phone or Windows (plan M6-6). */
  theme: ThemeChoice;
  /** The first-run welcome was finished (plan M6-1). */
  welcomeDone: boolean;
  /** The tips card on Home was dismissed (plan M6-5). */
  tipsSeen: boolean;
}

export const THEME_CHOICES = ['system', 'light', 'dark'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

export type SettingKey = keyof SettingsValues;

export interface SettingRow<K extends SettingKey = SettingKey> {
  key: K;
  value: SettingsValues[K];
  updatedAt: UtcIso;
}

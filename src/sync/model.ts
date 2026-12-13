import type {
  Account,
  Budget,
  Category,
  Deletion,
  MoneyRecord,
  SettingKey,
  SettingRow,
  SyncedTable,
  UtcIso,
} from '../domain/types';

/** Version of the files sync writes to Drive. */
export const SYNC_FORMAT = 1;
/** Two edits of one item closer than this are shown side by side (plan N1-5). */
export const SAME_TIME_MS = 60_000;
/** Delete notes, and devices that stopped syncing, are forgotten after this (plan N1-19). */
export const FORGET_AFTER_MS = 90 * 24 * 60 * 60 * 1000;
/** Settings that sync; the rest stay on each device (plan N1-4). */
export const SYNCED_SETTINGS: readonly SettingKey[] = ['budgetRollover', 'importMemory'];

/** Everything sync copies between devices. */
export interface DataSet {
  accounts: Account[];
  categories: Category[];
  records: MoneyRecord[];
  budgets: Budget[];
  settings: SettingRow[];
}

export type SyncedItem = Account | Category | MoneyRecord | Budget;

/** devices/<deviceId>.json: one device's data, written only by that device. */
export interface DeviceFile {
  format: number;
  deviceId: string;
  syncedAt: UtcIso;
  data: DataSet;
  deletions: Deletion[];
}

/**
 * base.json: written when one device's data replaces everyone's (first sync
 * "keep this device's data", or Restore a day). Every device starts again from
 * it; changes and deletes from before `baseAt` no longer count.
 */
export interface BaseFile {
  format: number;
  baseAt: UtcIso;
  data: DataSet;
}

/** The same item changed on two devices at the same time (plan N1-5). */
export interface Conflict {
  table: SyncedTable;
  local: SyncedItem;
  remote: SyncedItem;
}

export function emptyData(): DataSet {
  return { accounts: [], categories: [], records: [], budgets: [], settings: [] };
}

/** Has accounts or records: "has data" for the first-sync question (plan N1-3). */
export function hasData(data: DataSet): boolean {
  return data.accounts.length > 0 || data.records.length > 0;
}

import Dexie, { type EntityTable } from 'dexie';
import type { Account, Budget, Category, Deletion, MoneyRecord, SettingRow } from '../domain/types';
import { overflowIds } from '../domain/grid';
import { defaultCategories } from './seed';

/** One value of sync's state on this device, e.g. the device id or the signed-in account. */
export interface SyncStateRow {
  key: string;
  value: unknown;
}

/**
 * Local database (IndexedDB). Each change to the schema adds a new
 * `this.version(n)` block below; existing ones are never edited, so data on
 * installed devices upgrades instead of being lost.
 */
export class StatemintDB extends Dexie {
  accounts!: EntityTable<Account, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  records!: EntityTable<MoneyRecord, 'id'>;
  budgets!: EntityTable<Budget, 'id'>;
  settings!: EntityTable<SettingRow, 'key'>;
  deletions!: EntityTable<Deletion, 'id'>;
  /** Sync's own state on this device, never synced (plan N1). */
  syncState!: EntityTable<SyncStateRow, 'key'>;

  constructor(name = 'statemint') {
    super(name);
    this.version(1).stores({
      accounts: 'id',
      categories: 'id, kind',
      records: 'id, dateTime, accountId, toAccountId, categoryId',
      budgets: 'id, month, categoryId, &[month+categoryId]',
    });
    // M3: categories gain `inGrid`; app settings get their own table (plan M3-28).
    this.version(2)
      .stores({ settings: 'key' })
      .upgrade((tx) =>
        tx
          .table<Category, string>('categories')
          .toCollection()
          .modify((category) => {
            category.inGrid = true;
          }),
      );
    // "In grid" now means shown in the grid: clear it on categories the full grid
    // could not show, so moving one To More frees a place (plan M3-27).
    this.version(3).upgrade(async (tx) => {
      const table = tx.table<Category, string>('categories');
      const all = await table.toArray();
      for (const kind of ['expense', 'income'] as const) {
        const active = all
          .filter((c) => c.kind === kind && !c.archived)
          .sort((a, b) => a.order - b.order);
        for (const id of overflowIds(active)) await table.update(id, { inGrid: false });
      }
    });
    // v1.1 sync: a note of each delete for other devices, and sync's own state (plan N1-17).
    this.version(4).stores({ deletions: 'id, deletedAt', syncState: 'key' });
    // Runs once, when the database is first created on a device.
    this.on('populate', (tx) => {
      void tx.table<Category, string>('categories').bulkAdd(defaultCategories());
    });
  }
}

/** The app's database. Tests create their own StatemintDB instead. */
export const db = new StatemintDB();

import Dexie, { type EntityTable } from 'dexie';
import type { Account, Budget, Category, Deletion, MoneyRecord, SettingRow } from '../domain/types';
import { overflowIds } from '../domain/grid';
import { defaultCategories } from './seed';

/** Writes to these tables are what sync sends to other devices. */
const WATCHED = new Set(['accounts', 'categories', 'records', 'budgets', 'settings', 'deletions']);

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

  private changeListeners = new Set<() => void>();

  /** Calls `listener` after every write to data that syncs; returns a function to stop. */
  onDataChange(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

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
    // Tells listeners when synced data changes, so sync can follow (plan N1-1).
    this.use({
      stack: 'dbcore',
      name: 'dataChanged',
      create: (down) => ({
        ...down,
        table: (tableName) => {
          const table = down.table(tableName);
          if (!WATCHED.has(tableName)) return table;
          return {
            ...table,
            mutate: async (request) => {
              const result = await table.mutate(request);
              for (const listener of this.changeListeners) listener();
              return result;
            },
          };
        },
      }),
    });
    // Runs once, when the database is first created on a device.
    this.on('populate', (tx) => {
      void tx.table<Category, string>('categories').bulkAdd(defaultCategories());
    });
  }
}

/** Development only: ?device=b opens a second database, to try sync between two tabs. */
function databaseName(): string {
  if (!import.meta.env.DEV || typeof location === 'undefined') return 'statemint';
  const device = new URLSearchParams(location.search).get('device');
  return device ? `statemint-${device}` : 'statemint';
}

/** The app's database. Tests create their own StatemintDB instead. */
export const db = new StatemintDB(databaseName());

import Dexie, { type EntityTable } from 'dexie';
import type { Account, Budget, Category, MoneyRecord } from '../domain/types';
import { defaultCategories } from './seed';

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

  constructor(name = 'statemint') {
    super(name);
    this.version(1).stores({
      accounts: 'id',
      categories: 'id, kind',
      records: 'id, dateTime, accountId, toAccountId, categoryId',
      budgets: 'id, month, categoryId, &[month+categoryId]',
    });
    // Runs once, when the database is first created on a device.
    this.on('populate', (tx) => {
      void tx.table<Category, string>('categories').bulkAdd(defaultCategories());
    });
  }
}

/** The app's database. Tests create their own StatemintDB instead. */
export const db = new StatemintDB();

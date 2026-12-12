import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { testDb } from '../test/db';
import { createAccount } from './accounts';
import { createCategory, listCategories } from './categories';
import type { StatemintDB } from './database';
import { eraseAllData } from './erase';
import { addRecord } from './records';
import { getSettings, setSetting } from './settings';

let db: StatemintDB;
beforeEach(() => {
  db = testDb();
});
afterEach(async () => {
  await db.delete();
});

describe('eraseAllData (plan M6-9)', () => {
  it('empties everything and puts back the default categories', async () => {
    const before = (await listCategories(db)).length;
    const bank = await createAccount(db, {
      name: 'SBI',
      type: 'bank',
      openingBalance: 100,
      icon: 'bank',
      color: '#0F766E',
    });
    const pets = await createCategory(db, {
      kind: 'expense',
      name: 'Pets',
      icon: 'paw',
      color: '#C2410C',
    });
    await addRecord(db, {
      type: 'expense',
      amount: 50,
      accountId: bank.id,
      categoryId: pets.id,
      dateTime: '2026-12-12T00:00:00.000Z',
    });
    await setSetting(db, 'welcomeDone', true);
    await setSetting(db, 'theme', 'dark');

    await eraseAllData(db);
    expect(await db.accounts.count()).toBe(0);
    expect(await db.records.count()).toBe(0);
    expect(await db.budgets.count()).toBe(0);
    const categories = await listCategories(db);
    expect(categories).toHaveLength(before);
    expect(categories.some((c) => c.name === 'Pets')).toBe(false);
    const settings = await getSettings(db);
    expect([settings.welcomeDone, settings.theme]).toEqual([false, 'system']);
  });
});

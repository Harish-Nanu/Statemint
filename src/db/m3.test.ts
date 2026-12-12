import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StatemintDB } from './database';
import { createAccount } from './accounts';
import { createCategory, listCategories, setCategoryInGrid } from './categories';
import { addRecord, listAccountRecordsFrom } from './records';
import { DEFAULT_SETTINGS, getSettings, setSetting } from './settings';
import { newId } from './ids';
import { testDb } from '../test/db';

let db: StatemintDB;
beforeEach(() => {
  db = testDb();
});
afterEach(async () => {
  await db.delete();
});

const style = { icon: 'bank', color: '#0F766E' };

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Missing test data');
  return value;
}

describe('schema version 2 (plan M3-28)', () => {
  it('puts every existing category in the grid when upgrading from version 1', async () => {
    const name = `upgrade-${newId()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({
      accounts: 'id',
      categories: 'id, kind',
      records: 'id, dateTime, accountId, toAccountId, categoryId',
      budgets: 'id, month, categoryId, &[month+categoryId]',
    });
    await v1.table('categories').add({
      id: 'old',
      kind: 'expense',
      name: 'Old',
      icon: 'dots',
      color: '#475569',
      order: 0,
      archived: false,
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    v1.close();

    const upgraded = new StatemintDB(name);
    const all = await upgraded.categories.toArray();
    expect(all).toHaveLength(1); // no default categories added on upgrade
    expect(all[0]?.inGrid).toBe(true);
    expect(await upgraded.settings.count()).toBe(0);
    await upgraded.delete();
  });

  it('seeds new databases with every category in the grid (plan M3-24)', async () => {
    const all = await db.categories.toArray();
    expect(all).toHaveLength(23);
    expect(all.every((c) => c.inGrid)).toBe(true);
  });
});

describe('schema version 3 (plan M3-27)', () => {
  it('clears "in grid" on categories the full grid could not show', async () => {
    const name = `upgrade3-${newId()}`;
    const v2 = new Dexie(name);
    v2.version(1).stores({
      accounts: 'id',
      categories: 'id, kind',
      records: 'id, dateTime, accountId, toAccountId, categoryId',
      budgets: 'id, month, categoryId, &[month+categoryId]',
    });
    v2.version(2).stores({ settings: 'key' });
    await v2.table('categories').bulkAdd(
      Array.from({ length: 17 }, (_, i) => ({
        id: `c${i}`,
        kind: 'expense',
        name: `Cat ${i}`,
        icon: 'dots',
        color: '#475569',
        order: i,
        archived: false,
        inGrid: true,
        updatedAt: '2026-12-01T00:00:00.000Z',
      })),
    );
    v2.close();

    const upgraded = new StatemintDB(name);
    const all = (await upgraded.categories.toArray()).sort((a, b) => a.order - b.order);
    expect(all.map((c) => c.inGrid)).toEqual([
      ...Array<boolean>(14).fill(true),
      false,
      false,
      false,
    ]);
    await upgraded.delete();
  });
});

describe('categories in the grid', () => {
  const add = (name: string) =>
    createCategory(db, { kind: 'expense', name, icon: 'paw', color: '#C2410C' });
  const flags = async () =>
    (await listCategories(db, { kind: 'expense' })).map((c) => [c.name, c.inGrid] as const);

  it('new categories start in the grid while there is room (plan M3-25)', async () => {
    const other = must((await listCategories(db, { kind: 'income' }))[0]);
    const job = await createCategory(db, { ...other, name: 'Side job', kind: 'income' });
    expect(job.inGrid).toBe(true);
  });

  it('a new category goes under More when the grid is full, and the 15th joins it', async () => {
    const pets = await add('Pets'); // the 15 defaults fill the grid
    expect(pets.inGrid).toBe(false);
    const list = await flags();
    expect(list.filter(([, inGrid]) => inGrid)).toHaveLength(14);
    expect(list.slice(14)).toEqual([
      ['Other', false],
      ['Pets', false],
    ]);
  });

  it('moving one To More frees a place that any category under More can take', async () => {
    await add('Pets');
    await add('Tax');
    const first = must((await listCategories(db, { kind: 'expense' }))[0]);
    const tax = must((await listCategories(db, { kind: 'expense' })).find((c) => c.name === 'Tax'));
    await expect(setCategoryInGrid(db, tax.id, true)).rejects.toThrow('The grid is full');
    await setCategoryInGrid(db, first.id, false);
    // Nothing fills the place by itself.
    expect((await flags()).filter(([, inGrid]) => inGrid)).toHaveLength(13);
    await setCategoryInGrid(db, tax.id, true);
    expect((await db.categories.get(tax.id))?.inGrid).toBe(true);
  });

  it('can be moved under More and back', async () => {
    const first = must((await listCategories(db, { kind: 'expense' }))[0]);
    await setCategoryInGrid(db, first.id, false);
    expect((await db.categories.get(first.id))?.inGrid).toBe(false);
    await setCategoryInGrid(db, first.id, true);
    expect((await db.categories.get(first.id))?.inGrid).toBe(true);
    await expect(setCategoryInGrid(db, 'missing', true)).rejects.toThrow();
  });
});

describe('settings (plan M3-26)', () => {
  it('starts with the defaults', async () => {
    expect(await getSettings(db)).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.addAnotherKeeps).toEqual(['date', 'time']);
    expect(DEFAULT_SETTINGS.budgetRollover).toBe(false);
  });

  it('saves and reads each setting, in a fixed order', async () => {
    await setSetting(db, 'addAnotherKeeps', ['amount', 'date', 'type']);
    await setSetting(db, 'lastAccountId', 'acc-1');
    await setSetting(db, 'budgetRollover', true);
    await setSetting(db, 'theme', 'dark');
    await setSetting(db, 'welcomeDone', true);
    expect(await getSettings(db)).toEqual({
      addAnotherKeeps: ['date', 'type', 'amount'],
      lastAccountId: 'acc-1',
      budgetRollover: true,
      importMemory: { accounts: {}, categories: {} },
      theme: 'dark',
      welcomeDone: true,
      tipsSeen: false,
    });
    const row = await db.settings.get('lastAccountId');
    expect(row?.updatedAt).toMatch(/Z$/);
  });

  it('refuses unknown fields and ignores bad stored values', async () => {
    await expect(setSetting(db, 'addAnotherKeeps', ['note' as never])).rejects.toThrow();
    await expect(setSetting(db, 'theme', 'blue' as never)).rejects.toThrow('Unknown theme');
    await db.settings.put({
      key: 'theme',
      value: 'blue' as never,
      updatedAt: '2026-12-12T00:00:00.000Z',
    });
    expect((await getSettings(db)).theme).toBe('system');
    await db.settings.put({
      key: 'addAnotherKeeps',
      value: 'oops' as never,
      updatedAt: '2026-12-11T00:00:00.000Z',
    });
    expect((await getSettings(db)).addAnotherKeeps).toEqual(['date', 'time']);
  });
});

describe('listAccountRecordsFrom', () => {
  it('returns records out of and into the account from a date on', async () => {
    const card = await createAccount(db, {
      name: 'Card',
      type: 'credit_card',
      openingBalance: 0,
      ...style,
    });
    const sbi = await createAccount(db, { name: 'SBI', type: 'bank', openingBalance: 0, ...style });
    const food = must((await listCategories(db, { kind: 'expense' }))[0]);
    const spend = await addRecord(db, {
      type: 'expense',
      amount: 100,
      accountId: card.id,
      categoryId: food.id,
      dateTime: '2026-12-05T00:00:00.000Z',
    });
    const pay = await addRecord(db, {
      type: 'transfer',
      amount: 50,
      accountId: sbi.id,
      toAccountId: card.id,
      dateTime: '2026-12-08T00:00:00.000Z',
    });
    await addRecord(db, {
      type: 'expense',
      amount: 10,
      accountId: card.id,
      categoryId: food.id,
      dateTime: '2026-11-20T00:00:00.000Z',
    });
    await addRecord(db, {
      type: 'expense',
      amount: 10,
      accountId: sbi.id,
      categoryId: food.id,
      dateTime: '2026-12-09T00:00:00.000Z',
    });
    const ids = (await listAccountRecordsFrom(db, card.id, '2026-11-30T18:30:00.000Z'))
      .map((r) => r.id)
      .sort();
    expect(ids).toEqual([spend.id, pay.id].sort());
  });
});

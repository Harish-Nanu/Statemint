import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StatemintDB } from './database';
import { countAccountRecords, createAccount, listAccounts, reorderAccounts } from './accounts';
import { categoryUsage, listCategories, reorderCategories } from './categories';
import { addRecord } from './records';
import { setBudget } from './budgets';
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from './seed';
import { testDb } from '../test/db';
import { CATEGORY_ICONS } from '../ui/icons';

let db: StatemintDB;
beforeEach(() => {
  db = testDb();
});
afterEach(async () => {
  await db.delete();
});

const style = { icon: 'bank', color: '#0F766E' };
const at = '2026-12-11T09:30:00.000Z';

describe('default categories', () => {
  it('are created once, when the database is first opened', async () => {
    const expense = await listCategories(db, { kind: 'expense' });
    const income = await listCategories(db, { kind: 'income' });
    expect(expense.map((c) => c.name)).toEqual(DEFAULT_EXPENSE_CATEGORIES.map(([name]) => name));
    expect(income.map((c) => c.name)).toEqual(DEFAULT_INCOME_CATEGORIES.map(([name]) => name));
    expect(expense).toHaveLength(15);
    expect(income).toHaveLength(8);
  });

  it('only use icons from the category icon set', () => {
    for (const [, icon] of [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES]) {
      expect(Object.keys(CATEGORY_ICONS)).toContain(icon);
    }
  });

  it('are not added again when the database is reopened', async () => {
    const before = await db.categories.count();
    db.close();
    await db.open();
    expect(await db.categories.count()).toBe(before);
  });
});

describe('reordering', () => {
  it('saves the account order the user chose', async () => {
    const a = await createAccount(db, { name: 'A', type: 'bank', openingBalance: 0, ...style });
    const b = await createAccount(db, { name: 'B', type: 'bank', openingBalance: 0, ...style });
    const c = await createAccount(db, { name: 'C', type: 'cash', openingBalance: 0, ...style });
    await reorderAccounts(db, [c.id, b.id, a.id]);
    expect((await listAccounts(db)).map((x) => x.name)).toEqual(['C', 'B', 'A']);
  });

  it('saves the category order the user chose', async () => {
    const expense = await listCategories(db, { kind: 'expense' });
    const reversed = [...expense].reverse().map((c) => c.id);
    await reorderCategories(db, reversed);
    expect((await listCategories(db, { kind: 'expense' })).map((c) => c.id)).toEqual(reversed);
  });
});

describe('usage counts for the delete rules', () => {
  it('counts records on both sides of a transfer', async () => {
    const bank = await createAccount(db, {
      name: 'Bank',
      type: 'bank',
      openingBalance: 0,
      ...style,
    });
    const cash = await createAccount(db, {
      name: 'Cash',
      type: 'cash',
      openingBalance: 0,
      ...style,
    });
    await addRecord(db, {
      type: 'transfer',
      amount: 100,
      accountId: bank.id,
      toAccountId: cash.id,
      dateTime: at,
    });
    expect(await countAccountRecords(db, bank.id)).toBe(1);
    expect(await countAccountRecords(db, cash.id)).toBe(1);
  });

  it('counts records and budgets of a category', async () => {
    const [food] = await listCategories(db, { kind: 'expense' });
    if (!food) throw new Error('no default categories');
    const bank = await createAccount(db, {
      name: 'Bank',
      type: 'bank',
      openingBalance: 0,
      ...style,
    });
    await addRecord(db, {
      type: 'expense',
      amount: 100,
      accountId: bank.id,
      categoryId: food.id,
      dateTime: at,
    });
    await setBudget(db, { categoryId: food.id, month: '2026-12', limit: 500000, scope: 'later' });
    expect(await categoryUsage(db, food.id)).toEqual({ records: 1, budgets: 1 });
  });
});

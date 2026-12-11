import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StatemintDB } from './database';
import {
  createAccount,
  deleteAccount,
  listAccounts,
  recalculateBalance,
  setAccountArchived,
  updateAccount,
} from './accounts';
import {
  createCategory,
  deleteCategory,
  listCategories,
  setCategoryArchived,
  updateCategory,
} from './categories';
import { addRecord, deleteRecord, listRecordsBetween, updateRecord } from './records';
import {
  expenseSpending,
  getCategoryBudget,
  listBudgetRows,
  removeBudget,
  setBudget,
} from './budgets';
import { setSetting } from './settings';
import { RuleError } from './errors';
import { testDb } from '../test/db';
import { utcRangeOfMonth } from '../domain/time';

let db: StatemintDB;
beforeEach(async () => {
  db = testDb();
  // These tests start from an empty database, without the default categories.
  await db.categories.clear();
});
afterEach(async () => {
  await db.delete();
});

const at = '2026-12-11T09:30:00.000Z';
const style = { icon: 'wallet', color: '#2a9d8f' };

async function balanceOf(id: string) {
  return (await db.accounts.get(id))?.balance;
}

async function setup() {
  const bank = await createAccount(db, {
    name: 'Bank',
    type: 'bank',
    openingBalance: 100000,
    ...style,
  });
  const card = await createAccount(db, {
    name: 'Credit card',
    type: 'credit_card',
    openingBalance: -20000,
    ...style,
  });
  const food = await createCategory(db, { kind: 'expense', name: 'Food', ...style });
  const salary = await createCategory(db, { kind: 'income', name: 'Salary', ...style });
  return { bank, card, food, salary };
}

async function expectRuleError(promise: Promise<unknown>, code: RuleError['code']) {
  await expect(promise).rejects.toBeInstanceOf(RuleError);
  await expect(promise).rejects.toMatchObject({ code });
}

describe('accounts', () => {
  it('starts the stored balance at the opening balance, in INR', async () => {
    const { bank, card } = await setup();
    expect(bank).toMatchObject({ balance: 100000, currency: 'INR', archived: false, order: 0 });
    expect(card).toMatchObject({ balance: -20000, order: 1 });
    expect(bank.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(bank.updatedAt).toMatch(/Z$/);
  });

  it('moves the balance when the opening balance changes', async () => {
    const { bank, food } = await setup();
    await addRecord(db, {
      type: 'expense',
      amount: 5000,
      accountId: bank.id,
      categoryId: food.id,
      dateTime: at,
    });
    await updateAccount(db, bank.id, { openingBalance: 150000 });
    expect(await balanceOf(bank.id)).toBe(145000);
  });

  it('hides archived accounts unless asked', async () => {
    const { bank, card } = await setup();
    await setAccountArchived(db, card.id, true);
    expect((await listAccounts(db)).map((a) => a.id)).toEqual([bank.id]);
    expect(await listAccounts(db, { includeArchived: true })).toHaveLength(2);
  });

  it('deletes an account with no records', async () => {
    const { card } = await setup();
    await deleteAccount(db, card.id);
    expect(await db.accounts.get(card.id)).toBeUndefined();
  });

  it('refuses to delete an account that has records, including incoming transfers', async () => {
    const { bank, card } = await setup();
    await addRecord(db, {
      type: 'transfer',
      amount: 1000,
      accountId: bank.id,
      toAccountId: card.id,
      dateTime: at,
    });
    await expectRuleError(deleteAccount(db, bank.id), 'ACCOUNT_HAS_RECORDS');
    await expectRuleError(deleteAccount(db, card.id), 'ACCOUNT_HAS_RECORDS');
  });

  it('rejects an empty name and fractional paise', async () => {
    await expectRuleError(
      createAccount(db, { name: ' ', type: 'cash', openingBalance: 0, ...style }),
      'INVALID',
    );
    await expectRuleError(
      createAccount(db, { name: 'Cash', type: 'cash', openingBalance: 1.5, ...style }),
      'INVALID',
    );
  });
});

describe('records and stored balances', () => {
  it('updates balances on add, edit and delete', async () => {
    const { bank, card, food, salary } = await setup();

    const lunch = await addRecord(db, {
      type: 'expense',
      amount: 25000,
      accountId: bank.id,
      categoryId: food.id,
      dateTime: at,
    });
    expect(await balanceOf(bank.id)).toBe(75000);

    await addRecord(db, {
      type: 'income',
      amount: 500000,
      accountId: bank.id,
      categoryId: salary.id,
      dateTime: at,
    });
    expect(await balanceOf(bank.id)).toBe(575000);

    // Move the expense to the card and raise it.
    await updateRecord(db, lunch.id, {
      type: 'expense',
      amount: 30000,
      accountId: card.id,
      categoryId: food.id,
      dateTime: at,
    });
    expect(await balanceOf(bank.id)).toBe(600000);
    expect(await balanceOf(card.id)).toBe(-50000);

    await deleteRecord(db, lunch.id);
    expect(await balanceOf(card.id)).toBe(-20000);
    expect(await db.records.get(lunch.id)).toBeUndefined();
  });

  it('moves money between accounts with a transfer', async () => {
    const { bank, card } = await setup();
    await addRecord(db, {
      type: 'transfer',
      amount: 20000,
      accountId: bank.id,
      toAccountId: card.id,
      dateTime: at,
    });
    expect(await balanceOf(bank.id)).toBe(80000);
    expect(await balanceOf(card.id)).toBe(0);
  });

  it('lets a balance go below zero', async () => {
    const { bank, food } = await setup();
    await addRecord(db, {
      type: 'expense',
      amount: 150000,
      accountId: bank.id,
      categoryId: food.id,
      dateTime: at,
    });
    expect(await balanceOf(bank.id)).toBe(-50000);
  });

  it('keeps the stored balance equal to a full recalculation', async () => {
    const { bank, card, food, salary } = await setup();
    const r1 = await addRecord(db, {
      type: 'expense',
      amount: 1234,
      accountId: bank.id,
      categoryId: food.id,
      dateTime: at,
    });
    await addRecord(db, {
      type: 'income',
      amount: 99999,
      accountId: bank.id,
      categoryId: salary.id,
      dateTime: at,
    });
    await addRecord(db, {
      type: 'transfer',
      amount: 5000,
      accountId: card.id,
      toAccountId: bank.id,
      dateTime: at,
    });
    await updateRecord(db, r1.id, {
      type: 'transfer',
      amount: 777,
      accountId: bank.id,
      toAccountId: card.id,
      dateTime: at,
    });
    for (const id of [bank.id, card.id]) {
      const stored = await balanceOf(id);
      expect(await recalculateBalance(db, id)).toBe(stored);
    }
  });

  it('rejects invalid records and leaves balances untouched', async () => {
    const { bank, food, salary } = await setup();
    const base = { accountId: bank.id, dateTime: at };
    await expectRuleError(
      addRecord(db, { ...base, type: 'expense', amount: 0, categoryId: food.id }),
      'INVALID',
    );
    await expectRuleError(
      addRecord(db, { ...base, type: 'expense', amount: -5, categoryId: food.id }),
      'INVALID',
    );
    await expectRuleError(
      addRecord(db, { ...base, type: 'expense', amount: 100, categoryId: salary.id }),
      'INVALID',
    );
    await expectRuleError(
      addRecord(db, { ...base, type: 'transfer', amount: 100, toAccountId: bank.id }),
      'INVALID',
    );
    await expectRuleError(
      addRecord(db, {
        type: 'expense',
        amount: 100,
        accountId: bank.id,
        categoryId: food.id,
        dateTime: '2026-12-11 15:00',
      }),
      'INVALID',
    );
    await expectRuleError(
      addRecord(db, { ...base, type: 'expense', amount: 100, categoryId: 'nope' }),
      'NOT_FOUND',
    );
    expect(await balanceOf(bank.id)).toBe(100000);
    expect(await db.records.count()).toBe(0);
  });

  it('lists a local month newest first', async () => {
    const { bank, food } = await setup();
    const add = (dateTime: string) =>
      addRecord(db, {
        type: 'expense',
        amount: 100,
        accountId: bank.id,
        categoryId: food.id,
        dateTime,
      });
    await add('2026-11-30T18:29:59.999Z'); // 30 Nov, 23:59 in India
    const first = await add('2026-11-30T18:30:00.000Z'); // 1 Dec, 00:00 in India
    const last = await add('2026-12-31T18:29:00.000Z'); // 31 Dec, 23:59 in India
    await add('2026-12-31T18:30:00.000Z'); // 1 Jan
    const { start, end } = utcRangeOfMonth('2026-12');
    expect((await listRecordsBetween(db, start, end)).map((r) => r.id)).toEqual([
      last.id,
      first.id,
    ]);
  });
});

describe('categories', () => {
  it('orders categories within their kind', async () => {
    const { food, salary } = await setup();
    const travel = await createCategory(db, { kind: 'expense', name: 'Travel', ...style });
    expect([food.order, travel.order, salary.order]).toEqual([0, 1, 0]);
    expect((await listCategories(db, { kind: 'expense' })).map((c) => c.name)).toEqual([
      'Food',
      'Travel',
    ]);
  });

  it('refuses to delete a category that has records', async () => {
    const { bank, food } = await setup();
    await addRecord(db, {
      type: 'expense',
      amount: 100,
      accountId: bank.id,
      categoryId: food.id,
      dateTime: at,
    });
    await expectRuleError(deleteCategory(db, food.id), 'CATEGORY_HAS_RECORDS');
    await setCategoryArchived(db, food.id, true);
    expect(await listCategories(db, { kind: 'expense' })).toEqual([]);
  });

  it('deletes an unused category together with its budgets', async () => {
    const { food } = await setup();
    await setBudget(db, { categoryId: food.id, month: '2026-12', limit: 500000, scope: 'later' });
    await deleteCategory(db, food.id);
    expect(await db.budgets.count()).toBe(0);
  });

  it('does not change the kind of a category that is in use', async () => {
    const { food } = await setup();
    await setBudget(db, { categoryId: food.id, month: '2026-12', limit: 500000, scope: 'later' });
    await expectRuleError(updateCategory(db, food.id, { kind: 'income' }), 'CATEGORY_IN_USE');
    await expect(updateCategory(db, food.id, { name: 'Food & drinks' })).resolves.toMatchObject({
      name: 'Food & drinks',
    });
  });
});

describe('budgets', () => {
  const rows = async () =>
    (await listBudgetRows(db))
      .map((b) => [b.month, b.limit])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])));

  it('keeps one row per category per month and replaces later ones with "and later"', async () => {
    const { food } = await setup();
    await setBudget(db, { categoryId: food.id, month: '2026-12', limit: 500000, scope: 'later' });
    await setBudget(db, { categoryId: food.id, month: '2027-02', limit: 1200000, scope: 'month' });
    expect(await rows()).toEqual([
      ['2026-12', 500000],
      ['2027-02', 1200000],
      ['2027-03', 500000],
    ]);
    await setBudget(db, { categoryId: food.id, month: '2026-12', limit: 900000, scope: 'later' });
    expect(await rows()).toEqual([['2026-12', 900000]]);
  });

  it('removes a budget for one month or from a month on, without touching records', async () => {
    const { food, bank } = await setup();
    await addRecord(db, {
      type: 'expense',
      amount: 100,
      accountId: bank.id,
      categoryId: food.id,
      dateTime: '2026-12-05T10:00:00.000Z',
    });
    await setBudget(db, { categoryId: food.id, month: '2026-10', limit: 500000, scope: 'later' });
    await removeBudget(db, { categoryId: food.id, month: '2026-12', scope: 'month' });
    expect(await rows()).toEqual([
      ['2026-10', 500000],
      ['2026-12', 0],
      ['2027-01', 500000],
    ]);
    await removeBudget(db, { categoryId: food.id, month: '2026-10', scope: 'later' });
    expect(await rows()).toEqual([]);
    expect(await db.records.count()).toBe(1);
  });

  it('accepts only expense categories and positive limits', async () => {
    const { food, salary } = await setup();
    const ok = { categoryId: food.id, month: '2026-12', scope: 'later' } as const;
    await expectRuleError(setBudget(db, { ...ok, categoryId: salary.id, limit: 100 }), 'INVALID');
    await expectRuleError(setBudget(db, { ...ok, limit: 0 }), 'INVALID');
    await expectRuleError(setBudget(db, { ...ok, month: '2026-13', limit: 100 }), 'INVALID');
  });

  it('sums expense spending by category and local month, leaving out income and transfers', async () => {
    const { food, salary, bank, card } = await setup();
    const at = (iso: string) => ({ accountId: bank.id, dateTime: iso });
    // 30 Nov 20:00 IST is 14:30 UTC; 1 Dec 00:30 IST is 30 Nov 19:00 UTC.
    await addRecord(db, {
      type: 'expense',
      amount: 100,
      categoryId: food.id,
      ...at('2026-11-30T14:30:00.000Z'),
    });
    await addRecord(db, {
      type: 'expense',
      amount: 250,
      categoryId: food.id,
      ...at('2026-11-30T19:00:00.000Z'),
    });
    await addRecord(db, {
      type: 'income',
      amount: 999,
      categoryId: salary.id,
      ...at('2026-12-02T10:00:00.000Z'),
    });
    await addRecord(db, {
      type: 'transfer',
      amount: 999,
      toAccountId: card.id,
      ...at('2026-12-02T10:00:00.000Z'),
    });
    const spending = await expenseSpending(db, '2026-11', '2026-12');
    expect([...(spending.get(food.id) ?? [])]).toEqual([
      ['2026-11', 100],
      ['2026-12', 250],
    ]);
    expect(spending.has(salary.id)).toBe(false);
  });

  it('works out a category month with roll over from the setting', async () => {
    const { food, bank } = await setup();
    await setBudget(db, { categoryId: food.id, month: '2026-11', limit: 800000, scope: 'later' });
    await addRecord(db, {
      type: 'expense',
      amount: 743000,
      accountId: bank.id,
      categoryId: food.id,
      dateTime: '2026-11-10T10:00:00.000Z',
    });
    await addRecord(db, {
      type: 'expense',
      amount: 214000,
      accountId: bank.id,
      categoryId: food.id,
      dateTime: '2026-12-10T10:00:00.000Z',
    });

    const off = await getCategoryBudget(db, food.id, '2026-12');
    expect(off.budget).toMatchObject({ limit: 800000, spent: 214000, left: 586000 });
    expect(off.previous).toEqual({ limit: 800000, spent: 743000 });
    expect(off.nextLimit).toBe(800000);

    await setSetting(db, 'budgetRollover', true);
    const on = await getCategoryBudget(db, food.id, '2026-12');
    expect(on.budget).toMatchObject({ carried: 57000, limit: 857000, left: 643000 });
    expect(on.carriedIn).toBe(57000);
  });
});

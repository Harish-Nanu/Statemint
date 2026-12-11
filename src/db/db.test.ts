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
import { copyBudgetsFromPreviousMonth, listBudgets, setBudget } from './budgets';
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
    await setBudget(db, '2026-12', food.id, 500000);
    await deleteCategory(db, food.id);
    expect(await db.budgets.count()).toBe(0);
  });

  it('does not change the kind of a category that is in use', async () => {
    const { food } = await setup();
    await setBudget(db, '2026-12', food.id, 500000);
    await expectRuleError(updateCategory(db, food.id, { kind: 'income' }), 'CATEGORY_IN_USE');
    await expect(updateCategory(db, food.id, { name: 'Food & drinks' })).resolves.toMatchObject({
      name: 'Food & drinks',
    });
  });
});

describe('budgets', () => {
  it('keeps one budget per category per month', async () => {
    const { food } = await setup();
    const first = await setBudget(db, '2026-12', food.id, 500000);
    const second = await setBudget(db, '2026-12', food.id, 600000);
    expect(second.id).toBe(first.id);
    expect(await listBudgets(db, '2026-12')).toEqual([second]);
  });

  it('accepts only expense categories and positive limits', async () => {
    const { food, salary } = await setup();
    await expectRuleError(setBudget(db, '2026-12', salary.id, 100), 'INVALID');
    await expectRuleError(setBudget(db, '2026-12', food.id, 0), 'INVALID');
    await expectRuleError(setBudget(db, '2026-13', food.id, 100), 'INVALID');
  });

  it('copies last month without overwriting this month or reviving archived categories', async () => {
    const { food } = await setup();
    const travel = await createCategory(db, { kind: 'expense', name: 'Travel', ...style });
    const old = await createCategory(db, { kind: 'expense', name: 'Old', ...style });
    await setBudget(db, '2026-11', food.id, 500000);
    await setBudget(db, '2026-11', travel.id, 200000);
    await setBudget(db, '2026-11', old.id, 100000);
    await setCategoryArchived(db, old.id, true);
    await setBudget(db, '2026-12', travel.id, 300000);

    const copied = await copyBudgetsFromPreviousMonth(db, '2026-12');
    expect(copied.map((b) => [b.categoryId, b.limit])).toEqual([[food.id, 500000]]);

    const december = await listBudgets(db, '2026-12');
    const limits = Object.fromEntries(december.map((b) => [b.categoryId, b.limit]));
    expect(limits).toEqual({ [food.id]: 500000, [travel.id]: 300000 });
  });

  it('copies across a year boundary', async () => {
    const { food } = await setup();
    await setBudget(db, '2026-12', food.id, 500000);
    expect(await copyBudgetsFromPreviousMonth(db, '2027-01')).toHaveLength(1);
  });
});

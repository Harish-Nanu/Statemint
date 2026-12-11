import { describe, expect, it } from 'vitest';
import { budgetMonth, budgetOverview, changePlan, limitIn, perDay, planOf } from './budgets';
import type { BudgetPlan } from './budgets';
import type { Budget, MonthKey } from './types';

const plan = (entries: [MonthKey, number][]): BudgetPlan => new Map(entries);
const asList = (p: BudgetPlan) => [...p.entries()].sort();

describe('limitIn: a budget repeats until changed', () => {
  const p = plan([
    ['2026-10', 800000],
    ['2027-01', 900000],
    ['2027-03', 0],
  ]);
  it('uses the latest row at or before the month', () => {
    expect(limitIn(p, '2026-09')).toBeNull();
    expect(limitIn(p, '2026-10')).toBe(800000);
    expect(limitIn(p, '2026-12')).toBe(800000);
    expect(limitIn(p, '2027-02')).toBe(900000);
  });
  it('treats a 0 row as stopped', () => {
    expect(limitIn(p, '2027-03')).toBeNull();
    expect(limitIn(p, '2030-01')).toBeNull();
  });
});

describe('changePlan', () => {
  it('"and later" sets the month and drops every later change (latest choice wins)', () => {
    const p = plan([
      ['2026-10', 800000],
      ['2027-02', 1200000],
      ['2027-03', 800000],
    ]);
    expect(asList(changePlan(p, '2026-12', 900000, 'later'))).toEqual([
      ['2026-10', 800000],
      ['2026-12', 900000],
    ]);
  });

  it('"only" puts the old limit back the month after', () => {
    const p = plan([['2026-10', 800000]]);
    expect(asList(changePlan(p, '2026-12', 900000, 'month'))).toEqual([
      ['2026-10', 800000],
      ['2026-12', 900000],
      ['2027-01', 800000],
    ]);
  });

  it('"only" keeps a later change that already exists', () => {
    const p = plan([
      ['2026-10', 800000],
      ['2027-01', 1000000],
    ]);
    expect(asList(changePlan(p, '2026-12', 900000, 'month'))).toEqual([
      ['2026-10', 800000],
      ['2026-12', 900000],
      ['2027-01', 1000000],
    ]);
  });

  it('a first budget for one month only stops the month after', () => {
    expect(asList(changePlan(new Map(), '2026-12', 500000, 'month'))).toEqual([
      ['2026-12', 500000],
      ['2027-01', 0],
    ]);
  });

  it('removing "and later" stops the budget; removing the only month leaves nothing', () => {
    const p = plan([['2026-10', 800000]]);
    expect(asList(changePlan(p, '2026-12', 0, 'later'))).toEqual([
      ['2026-10', 800000],
      ['2026-12', 0],
    ]);
    expect(asList(changePlan(p, '2026-10', 0, 'later'))).toEqual([]);
    expect(asList(changePlan(p, '2026-12', 0, 'month'))).toEqual([
      ['2026-10', 800000],
      ['2026-12', 0],
      ['2027-01', 800000],
    ]);
  });

  it('drops rows that repeat the limit already in effect', () => {
    const p = plan([['2026-10', 800000]]);
    expect(asList(changePlan(p, '2026-12', 800000, 'later'))).toEqual([['2026-10', 800000]]);
  });

  it('works across a year boundary', () => {
    expect(asList(changePlan(plan([['2026-01', 100]]), '2026-12', 200, 'month'))).toEqual([
      ['2026-01', 100],
      ['2026-12', 200],
      ['2027-01', 100],
    ]);
  });
});

describe('budgetMonth and roll over', () => {
  const groceries = plan([['2026-10', 800000]]);
  const spent: Record<string, number> = { '2026-10': 700000, '2026-11': 843000, '2026-12': 214000 };
  const spentIn = (m: MonthKey) => spent[m] ?? 0;

  it('without roll over the limit is the set limit', () => {
    expect(budgetMonth(groceries, '2026-12', spentIn, false)).toEqual({
      base: 800000,
      carried: 0,
      limit: 800000,
      spent: 214000,
      left: 586000,
    });
  });

  it('carries everything left at month end, building up (plan M4-14, board 14 B1)', () => {
    // October leaves 1,000; November has 9,000 and leaves 570; December gets 8,570.
    expect(budgetMonth(groceries, '2026-12', spentIn, true)).toMatchObject({
      carried: 57000,
      limit: 857000,
      left: 643000,
    });
  });

  it('lets overspending take the next month below zero (plan M4-15)', () => {
    const food = plan([['2026-11', 300000]]);
    const s = (m: MonthKey) => (m === '2026-11' ? 650000 : 0);
    expect(budgetMonth(food, '2026-12', s, true)).toMatchObject({ limit: -50000, left: -50000 });
  });

  it('resets after a month with no budget (plan M4-16)', () => {
    const p = plan([
      ['2026-09', 100000],
      ['2026-10', 0],
      ['2026-11', 100000],
    ]);
    const s = () => 0;
    expect(budgetMonth(p, '2026-12', s, true)?.carried).toBe(100000);
  });

  it('is null in a month without a budget', () => {
    expect(budgetMonth(groceries, '2026-09', spentIn, true)).toBeNull();
  });
});

describe('perDay (plan M4-19)', () => {
  const today = new Date(2026, 11, 11, 18, 0);
  it('current month: spent over days so far, left over days left, today in both', () => {
    expect(perDay('2026-12', today, 214000, 643000)).toEqual({
      spent: { perDay: 19455, days: 11, from: 1, to: 11 },
      left: { perDay: 30619, days: 21, from: 11, to: 31 },
    });
  });
  it('past month: spent per day only, over the whole month', () => {
    expect(perDay('2026-11', today, 300000, 1)).toEqual({
      spent: { perDay: 10000, days: 30, from: 1, to: 30 },
      left: null,
    });
  });
  it('future month: left per day only', () => {
    expect(perDay('2027-02', today, 0, 280000)).toEqual({
      spent: null,
      left: { perDay: 10000, days: 28, from: 1, to: 28 },
    });
  });
  it('rounds negative amounts away from zero', () => {
    expect(perDay('2027-02', today, 0, -5)?.left?.perDay).toBe(0);
    expect(perDay('2026-12', today, 0, -63)?.left?.perDay).toBe(-3);
  });
});

describe('budgetOverview', () => {
  const cat = (
    id: string,
    order: number,
    archived = false,
    kind: 'expense' | 'income' = 'expense',
  ) => ({
    id,
    kind,
    archived,
    order,
  });
  const row = (categoryId: string, month: MonthKey, limit: number): Budget => ({
    id: `${categoryId}-${month}`,
    categoryId,
    month,
    limit,
    updatedAt: '2026-12-01T00:00:00.000Z',
  });
  it('splits categories, keeps category order and totals the budgeted ones', () => {
    const categories = [
      cat('rent', 2),
      cat('food', 0),
      cat('health', 1),
      cat('old', 3, true),
      cat('salary', 0, false, 'income'),
    ];
    const spending = new Map([
      ['food', new Map([['2026-12', 335000]])],
      ['health', new Map([['2026-12', 120000]])],
      ['old', new Map([['2026-12', 5000]])],
      ['rent', new Map([['2026-12', 1800000]])],
    ]);
    const o = budgetOverview(
      categories,
      [row('food', '2026-12', 300000), row('rent', '2026-01', 1800000)],
      spending,
      '2026-12',
      false,
    );
    expect(o.budgeted.map((b) => b.category.id)).toEqual(['food', 'rent']);
    expect(o.unbudgeted.map((b) => b.category.id)).toEqual(['health']);
    expect(o.spentWithout.map((b) => [b.category.id, b.spent])).toEqual([
      ['health', 120000],
      ['old', 5000],
    ]);
    expect(o.totals).toEqual({
      limit: 2100000,
      spent: 2135000,
      left: -35000,
      spentWithout: 125000,
    });
  });
});

describe('planOf', () => {
  it('maps rows by month', () => {
    expect(asList(planOf([{ month: '2026-12', limit: 5 }]))).toEqual([['2026-12', 5]]);
  });
});

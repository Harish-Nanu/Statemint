import { addMonths } from './time';
import type { Budget, MonthKey, Paise } from './types';

/**
 * Budgets repeat until changed (plan M4-1, M4-21): a row's `month` is the first
 * month its limit applies to, and a month uses the latest row at or before it.
 * A limit of 0 means "no budget from this month on".
 */

/** "This month only" or "this month and later" (plan M4-1, M4-18). */
export type BudgetScope = 'month' | 'later';

/** A category's rows as month -> limit. */
export type BudgetPlan = Map<MonthKey, Paise>;

export function planOf(rows: readonly Pick<Budget, 'month' | 'limit'>[]): BudgetPlan {
  return new Map(rows.map((r) => [r.month, r.limit]));
}

/** The limit in effect in `month`, or null when the category has no budget then. */
export function limitIn(plan: BudgetPlan, month: MonthKey): Paise | null {
  let best: MonthKey | null = null;
  for (const m of plan.keys()) if (m <= month && (best === null || m > best)) best = m;
  const limit = best === null ? 0 : (plan.get(best) ?? 0);
  return limit > 0 ? limit : null;
}

/** The earliest month any row starts, or null for no rows. */
export function firstMonthOf(plan: BudgetPlan): MonthKey | null {
  let first: MonthKey | null = null;
  for (const m of plan.keys()) if (first === null || m < first) first = m;
  return first;
}

/**
 * Drops rows that change nothing: a row equal to the limit already in effect
 * before it, and "stopped" rows when nothing was running.
 */
function normalize(plan: BudgetPlan): BudgetPlan {
  const out: BudgetPlan = new Map();
  let running = 0;
  for (const m of [...plan.keys()].sort()) {
    const limit = plan.get(m) ?? 0;
    if (limit === running) continue;
    out.set(m, limit);
    running = limit;
  }
  return out;
}

/**
 * The rows after setting `limit` (0 removes the budget) from `month`.
 * "later" replaces every later change, since the latest choice wins (plan M4-17).
 * "month" puts the old limit back in the month after.
 */
export function changePlan(
  plan: BudgetPlan,
  month: MonthKey,
  limit: Paise,
  scope: BudgetScope,
): BudgetPlan {
  const next = new Map(plan);
  if (scope === 'later') {
    for (const m of plan.keys()) if (m > month) next.delete(m);
  } else {
    const following = addMonths(month, 1);
    if (!plan.has(following)) next.set(following, limitIn(plan, following) ?? 0);
  }
  next.set(month, limit);
  return normalize(next);
}

/** One category's budget in one month. */
export interface BudgetMonth {
  /** The limit set for the month. */
  base: Paise;
  /** Left over (or overspent, below zero) from earlier months; 0 when roll over is off. */
  carried: Paise;
  /** base + carried: what the month may spend. Can be below zero (plan M4-15). */
  limit: Paise;
  spent: Paise;
  /** limit - spent; below zero means over budget. */
  left: Paise;
}

/**
 * A category's budget in `month`, or null when it has none.
 * With roll over on, everything left at the end of a month moves into the next
 * (plan M4-14). The chain starts at the first month with a budget and resets
 * after a month without one (plan M4-16).
 */
export function budgetMonth(
  plan: BudgetPlan,
  month: MonthKey,
  spentIn: (month: MonthKey) => Paise,
  rollover: boolean,
): BudgetMonth | null {
  const base = limitIn(plan, month);
  if (base === null) return null;
  let carried = 0;
  const first = firstMonthOf(plan);
  if (rollover && first !== null) {
    let start = month;
    while (start > first && limitIn(plan, addMonths(start, -1)) !== null) {
      start = addMonths(start, -1);
    }
    for (let m = start; m < month; m = addMonths(m, 1)) {
      carried = (limitIn(plan, m) ?? 0) + carried - spentIn(m);
    }
  }
  const spent = spentIn(month);
  const limit = base + carried;
  return { base, carried, limit, spent, left: limit - spent };
}

/** Rounds a / b to the nearest paisa, halves away from zero. */
function divide(a: Paise, b: number): Paise {
  const q = Math.round(Math.abs(a) / b);
  return a < 0 && q > 0 ? -q : q;
}

function daysIn(month: MonthKey): number {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(y, m, 0).getDate();
}

export interface PerDay {
  spent: { perDay: Paise; days: number; from: number; to: number } | null;
  left: { perDay: Paise; days: number; from: number; to: number } | null;
}

/**
 * Spent so far per day and left per day (plan M4-19). Today counts in both.
 * A past month has only spent per day, a future month only left per day,
 * each over the whole month.
 */
export function perDay(month: MonthKey, today: Date, spent: Paise, left: Paise): PerDay {
  const total = daysIn(month);
  const current = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  if (month < current) {
    return { spent: { perDay: divide(spent, total), days: total, from: 1, to: total }, left: null };
  }
  if (month > current) {
    return { spent: null, left: { perDay: divide(left, total), days: total, from: 1, to: total } };
  }
  const d = today.getDate();
  const remaining = total - d + 1;
  return {
    spent: { perDay: divide(spent, d), days: d, from: 1, to: d },
    left: { perDay: divide(left, remaining), days: remaining, from: d, to: total },
  };
}

interface CategoryLike {
  id: string;
  kind: 'expense' | 'income';
  archived: boolean;
  order: number;
}

export interface BudgetOverview<C extends CategoryLike> {
  /** Categories with a budget this month, in category order (plan M4-5). */
  budgeted: { category: C; budget: BudgetMonth }[];
  /** Active expense categories with no budget this month, with what they spent. */
  unbudgeted: { category: C; spent: Paise }[];
  /** Every category without a budget that spent this month (archived ones too). */
  spentWithout: { category: C; spent: Paise }[];
  totals: { limit: Paise; spent: Paise; left: Paise; spentWithout: Paise };
}

/** The Budgets tab for one month (plan M4-3, M4-8, M4-12). */
export function budgetOverview<C extends CategoryLike>(
  categories: readonly C[],
  rows: readonly Budget[],
  spending: ReadonlyMap<string, ReadonlyMap<MonthKey, Paise>>,
  month: MonthKey,
  rollover: boolean,
): BudgetOverview<C> {
  const rowsBy = new Map<string, Budget[]>();
  for (const r of rows) rowsBy.set(r.categoryId, [...(rowsBy.get(r.categoryId) ?? []), r]);
  const out: BudgetOverview<C> = {
    budgeted: [],
    unbudgeted: [],
    spentWithout: [],
    totals: { limit: 0, spent: 0, left: 0, spentWithout: 0 },
  };
  const expense = categories.filter((c) => c.kind === 'expense').sort((a, b) => a.order - b.order);
  for (const category of expense) {
    const spent = (m: MonthKey) => spending.get(category.id)?.get(m) ?? 0;
    const budget = budgetMonth(planOf(rowsBy.get(category.id) ?? []), month, spent, rollover);
    if (budget) {
      out.budgeted.push({ category, budget });
      out.totals.limit += budget.limit;
      out.totals.spent += budget.spent;
      continue;
    }
    const s = spent(month);
    if (!category.archived) out.unbudgeted.push({ category, spent: s });
    if (s > 0) {
      out.spentWithout.push({ category, spent: s });
      out.totals.spentWithout += s;
    }
  }
  out.totals.left = out.totals.limit - out.totals.spent;
  return out;
}

import {
  budgetMonth,
  changePlan,
  firstMonthOf,
  limitIn,
  planOf,
  type BudgetMonth,
  type BudgetPlan,
  type BudgetScope,
} from '../domain/budgets';
import { MAX_PAISE } from '../domain/money';
import type { Budget, MonthKey, Paise } from '../domain/types';
import { addMonths, isMonthKey, monthKeyOfUtc, nowUtc, utcRangeOfMonth } from '../domain/time';
import type { StatemintDB } from './database';
import { invalid, notFound } from './errors';
import { noteDeleted } from './deletions';
import { newId } from './ids';
import { getSettings } from './settings';

function checkMonth(month: MonthKey): void {
  if (!isMonthKey(month)) throw invalid(`Not a month: ${month}`);
}

/** Every budget row, all categories and months (the table stays small). */
export async function listBudgetRows(db: StatemintDB): Promise<Budget[]> {
  return db.budgets.toArray();
}

/** Writes a category's new plan: changed months are put, months no longer in it are deleted. */
async function writePlan(
  db: StatemintDB,
  categoryId: string,
  rows: Budget[],
  plan: BudgetPlan,
): Promise<void> {
  const updatedAt = nowUtc();
  const byMonth = new Map(rows.map((r) => [r.month, r]));
  const removed = rows.filter((r) => !plan.has(r.month)).map((r) => r.id);
  const put: Budget[] = [];
  for (const [month, limit] of plan) {
    const existing = byMonth.get(month);
    if (existing && existing.limit === limit) continue;
    put.push({ id: existing?.id ?? newId(), month, categoryId, limit, updatedAt });
  }
  await db.budgets.bulkDelete(removed);
  await noteDeleted(db, 'budgets', removed);
  await db.budgets.bulkPut(put);
}

async function change(
  db: StatemintDB,
  categoryId: string,
  month: MonthKey,
  limit: Paise,
  scope: BudgetScope,
): Promise<void> {
  checkMonth(month);
  await db.transaction('rw', db.budgets, db.categories, db.deletions, async () => {
    const category = await db.categories.get(categoryId);
    if (!category) throw notFound('Category', categoryId);
    if (category.kind !== 'expense') throw invalid('Budgets are for expense categories only');
    const rows = await db.budgets.where('categoryId').equals(categoryId).toArray();
    await writePlan(db, categoryId, rows, changePlan(planOf(rows), month, limit, scope));
  });
}

/** Sets a category's limit for `month` only, or for `month` and every later month (plan M4-1). */
export async function setBudget(
  db: StatemintDB,
  input: { categoryId: string; month: MonthKey; limit: Paise; scope: BudgetScope },
): Promise<void> {
  const { limit } = input;
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > MAX_PAISE) {
    throw invalid('Budget limit must be more than zero');
  }
  await change(db, input.categoryId, input.month, limit, input.scope);
}

/** Removes a category's budget for `month` only, or from `month` on. Records are not touched. */
export async function removeBudget(
  db: StatemintDB,
  input: { categoryId: string; month: MonthKey; scope: BudgetScope },
): Promise<void> {
  await change(db, input.categoryId, input.month, 0, input.scope);
}

/** Expense spending per category per month: categoryId -> month -> paise. */
export type Spending = Map<string, Map<MonthKey, Paise>>;

/** Expense records from the start of `from` to the end of `to`, summed by category and local month. */
export async function expenseSpending(
  db: StatemintDB,
  from: MonthKey,
  to: MonthKey,
  categoryId?: string,
): Promise<Spending> {
  const { start } = utcRangeOfMonth(from);
  const { end } = utcRangeOfMonth(to);
  const records = categoryId
    ? await db.records.where('categoryId').equals(categoryId).toArray()
    : await db.records.where('dateTime').between(start, end, true, false).toArray();
  const out: Spending = new Map();
  for (const r of records) {
    if (r.type !== 'expense' || r.dateTime < start || r.dateTime >= end) continue;
    const month = monthKeyOfUtc(r.dateTime);
    const byMonth = out.get(r.categoryId) ?? new Map<MonthKey, Paise>();
    byMonth.set(month, (byMonth.get(month) ?? 0) + r.amount);
    out.set(r.categoryId, byMonth);
  }
  return out;
}

export const spentIn = (spending: Spending, categoryId: string) => (month: MonthKey) =>
  spending.get(categoryId)?.get(month) ?? 0;

/** One category's budget in a month, plus what the set-budget sheet shows about it. */
export interface CategoryBudget {
  plan: BudgetPlan;
  rollover: boolean;
  /** null when the category has no budget in the month. */
  budget: BudgetMonth | null;
  spent: Paise;
  /** What the month would carry in with roll over, if it had a budget. */
  carriedIn: Paise;
  previous: { limit: Paise | null; spent: Paise };
  /** The limit in effect the month after, before any change. */
  nextLimit: Paise | null;
}

export async function getCategoryBudget(
  db: StatemintDB,
  categoryId: string,
  month: MonthKey,
): Promise<CategoryBudget> {
  checkMonth(month);
  const [rows, settings] = await Promise.all([
    db.budgets.where('categoryId').equals(categoryId).toArray(),
    getSettings(db),
  ]);
  const plan = planOf(rows);
  const before = addMonths(month, -1);
  const first = firstMonthOf(plan);
  const from = first !== null && first < before ? first : before;
  const spending = await expenseSpending(db, from, month, categoryId);
  const spent = spentIn(spending, categoryId);
  const budget = budgetMonth(plan, month, spent, settings.budgetRollover);
  // Carried in, as if this month had a budget: what the month before left.
  const previousBudget = budgetMonth(plan, before, spent, settings.budgetRollover);
  return {
    plan,
    rollover: settings.budgetRollover,
    budget,
    spent: spent(month),
    carriedIn: settings.budgetRollover ? (previousBudget?.left ?? 0) : 0,
    previous: { limit: limitIn(plan, before), spent: spent(before) },
    nextLimit: limitIn(plan, addMonths(month, 1)),
  };
}

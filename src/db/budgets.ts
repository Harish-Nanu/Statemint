import { MAX_PAISE } from '../domain/money';
import type { Budget, MonthKey, Paise } from '../domain/types';
import { isMonthKey, nowUtc, previousMonth } from '../domain/time';
import type { StatemintDB } from './database';
import { invalid, notFound } from './errors';
import { newId } from './ids';

function checkMonth(month: MonthKey): void {
  if (!isMonthKey(month)) throw invalid(`Not a month: ${month}`);
}

export async function listBudgets(db: StatemintDB, month: MonthKey): Promise<Budget[]> {
  checkMonth(month);
  return db.budgets.where('month').equals(month).toArray();
}

/** Sets the limit for one expense category in one month (creates or replaces it). */
export async function setBudget(
  db: StatemintDB,
  month: MonthKey,
  categoryId: string,
  limit: Paise,
): Promise<Budget> {
  checkMonth(month);
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > MAX_PAISE) {
    throw invalid('Budget limit must be more than zero');
  }
  return db.transaction('rw', db.budgets, db.categories, async () => {
    const category = await db.categories.get(categoryId);
    if (!category) throw notFound('Category', categoryId);
    if (category.kind !== 'expense') throw invalid('Budgets are for expense categories only');

    const existing = await db.budgets.where({ month, categoryId }).first();
    const budget: Budget = {
      id: existing?.id ?? newId(),
      month,
      categoryId,
      limit,
      updatedAt: nowUtc(),
    };
    await db.budgets.put(budget);
    return budget;
  });
}

export async function deleteBudget(db: StatemintDB, id: string): Promise<void> {
  const budget = await db.budgets.get(id);
  if (!budget) throw notFound('Budget', id);
  await db.budgets.delete(id);
}

/**
 * Copies last month's budgets into `month`. Categories that already have a
 * budget in `month`, and archived categories, are skipped. Returns the new budgets.
 */
export async function copyBudgetsFromPreviousMonth(
  db: StatemintDB,
  month: MonthKey,
): Promise<Budget[]> {
  checkMonth(month);
  return db.transaction('rw', db.budgets, db.categories, async () => {
    const [previous, current] = await Promise.all([
      db.budgets.where('month').equals(previousMonth(month)).toArray(),
      db.budgets.where('month').equals(month).toArray(),
    ]);
    const alreadySet = new Set(current.map((b) => b.categoryId));
    const updatedAt = nowUtc();
    const copies: Budget[] = [];
    for (const budget of previous) {
      if (alreadySet.has(budget.categoryId)) continue;
      const category = await db.categories.get(budget.categoryId);
      if (!category || category.archived) continue;
      copies.push({
        id: newId(),
        month,
        categoryId: budget.categoryId,
        limit: budget.limit,
        updatedAt,
      });
    }
    await db.budgets.bulkAdd(copies);
    return copies;
  });
}

import { db } from '../db/database';
import { getCategoryBudget } from '../db/budgets';
import { formatMoney } from '../domain/money';
import { monthKeyOfUtc, monthName } from '../domain/time';
import type { Category, MoneyRecord, MonthKey, Paise } from '../domain/types';
import { useLiveQuery } from '../state/live';
import { Icon } from '../ui/Icon';

const leftOrOver = (left: Paise) =>
  left < 0 ? `${formatMoney(-left)} over` : `${formatMoney(left)} left`;

/**
 * Under the category grid: the category's budget this month and what is left
 * after this record (plan M4-6). Only informs; saving is never blocked.
 */
export function BudgetLine({
  category,
  month,
  amount,
  original,
}: {
  category: Category;
  month: MonthKey;
  amount: Paise | null;
  /** The record being edited, as stored: its old amount is already in "spent". */
  original: MoneyRecord | null;
}) {
  const info = useLiveQuery(() => getCategoryBudget(db, category.id, month), [category.id, month]);
  const budget = info?.budget;
  if (!budget) return null;
  const counted =
    original?.type === 'expense' &&
    original.categoryId === category.id &&
    monthKeyOfUtc(original.dateTime) === month
      ? original.amount
      : 0;
  const after = budget.left + counted - (amount ?? 0);
  const now =
    budget.left < 0
      ? `Already ${formatMoney(-budget.left)} over ${formatMoney(budget.limit)}`
      : `${formatMoney(budget.left)} left of ${formatMoney(budget.limit)}`;
  return (
    <div class={`budget-line${after < 0 ? ' budget-line--over' : ''}`} role="status">
      <span class="budget-line__title">
        <Icon name={category.icon} size={16} color={category.color} />
        {category.name} budget · {monthName(month).month}
      </span>
      <span class="budget-line__now">{now}</span>
      {amount !== null && amount > 0 && (
        <span class="budget-line__after">After this record: {leftOrOver(after)}</span>
      )}
    </div>
  );
}

import type { Category, CategoryKind } from '../domain/types';
import { nowUtc } from '../domain/time';
import type { CategoryIconName } from '../ui/icons';
import { newId } from './ids';

type Seed = [name: string, icon: CategoryIconName, color: string];

export const DEFAULT_EXPENSE_CATEGORIES: readonly Seed[] = [
  ['Food & dining', 'food', '#C2410C'],
  ['Groceries', 'cart', '#15803D'],
  ['Transport', 'bus', '#1D4ED8'],
  ['Fuel', 'fuel', '#A16207'],
  ['Shopping', 'bag', '#BE185D'],
  ['Bills & utilities', 'bolt', '#4338CA'],
  ['Rent', 'house', '#0F766E'],
  ['Health', 'heart', '#B91C1C'],
  ['Education', 'book', '#1D4ED8'],
  ['Entertainment', 'film', '#7E22CE'],
  ['Travel', 'luggage', '#0F766E'],
  ['Personal care', 'scissors', '#BE185D'],
  ['Gifts & donations', 'gift', '#C2410C'],
  ['EMI & loans', 'receipt', '#475569'],
  ['Other', 'dots', '#475569'],
];

export const DEFAULT_INCOME_CATEGORIES: readonly Seed[] = [
  ['Salary', 'briefcase', '#15803D'],
  ['Business', 'store', '#0F766E'],
  ['Interest', 'percent', '#1D4ED8'],
  ['Dividends', 'growth', '#7E22CE'],
  ['Refunds', 'refund', '#A16207'],
  ['Gifts received', 'gift', '#BE185D'],
  ['Rental income', 'key', '#4338CA'],
  ['Other', 'dots', '#475569'],
];

/** The default categories created the first time the database is opened. */
export function defaultCategories(): Category[] {
  const updatedAt = nowUtc();
  const build = (kind: CategoryKind, seeds: readonly Seed[]) =>
    seeds.map(([name, icon, color], order) => ({
      id: newId(),
      kind,
      name,
      icon,
      color,
      order,
      archived: false,
      inGrid: true,
      updatedAt,
    }));
  return [
    ...build('expense', DEFAULT_EXPENSE_CATEGORIES),
    ...build('income', DEFAULT_INCOME_CATEGORIES),
  ];
}

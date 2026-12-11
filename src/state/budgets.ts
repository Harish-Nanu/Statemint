import { signal } from '@preact/signals';
import { monthKeyOf } from '../domain/time';
import type { MonthKey } from '../domain/types';

/** Month shown on the Budgets tab and a category's budget page; kept while moving between tabs. */
export const budgetsMonth = signal<MonthKey>(monthKeyOf(new Date()));

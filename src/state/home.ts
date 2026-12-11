import { signal } from '@preact/signals';
import { monthKeyOf } from '../domain/time';
import type { MonthKey } from '../domain/types';

/** Month shown on Home; kept while moving between tabs. */
export const homeMonth = signal<MonthKey>(monthKeyOf(new Date()));

/** Home's account filter: null shows all accounts (plan M3-6). */
export const homeAccountId = signal<string | null>(null);

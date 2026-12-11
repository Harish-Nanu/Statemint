import { recordEffect } from './balances';
import { localDayKey } from './time';
import type { MoneyRecord, Paise } from './types';

/** Newest first; records at the same instant keep a fixed order by id. */
export function byNewest(a: MoneyRecord, b: MoneyRecord): number {
  if (a.dateTime !== b.dateTime) return a.dateTime < b.dateTime ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

export interface DayGroup {
  /** Local day, "YYYY-MM-DD". */
  day: string;
  records: MoneyRecord[];
}

/** Groups records by local day, newest day and newest record first (plan M3-3). */
export function groupByDay(records: readonly MoneyRecord[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const record of [...records].sort(byNewest)) {
    const day = localDayKey(record.dateTime);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.records.push(record);
    else groups.push({ day, records: [record] });
  }
  return groups;
}

export interface Totals {
  income: Paise;
  expense: Paise;
  /** income − expense; transfers left out (plan M3-2). */
  net: Paise;
}

export function totals(records: readonly MoneyRecord[]): Totals {
  let income = 0;
  let expense = 0;
  for (const r of records) {
    if (r.type === 'income') income += r.amount;
    else if (r.type === 'expense') expense += r.amount;
  }
  return { income, expense, net: income - expense };
}

/** True if the record moves money in or out of the account. */
export function touchesAccount(record: MoneyRecord, accountId: string): boolean {
  return (
    record.accountId === accountId ||
    (record.type === 'transfer' && record.toAccountId === accountId)
  );
}

/** How much one record changes one account's balance (transfers included, plan M3-18). */
export function effectOn(record: MoneyRecord, accountId: string): Paise {
  return recordEffect(record).get(accountId) ?? 0;
}

export interface LedgerMonth {
  /** Balance after each of the month's records, by record id. */
  balanceAfter: Map<string, Paise>;
  /** Balance when the month began. */
  start: Paise;
  /** Balance when the month ended (or now, for the current month). */
  end: Paise;
  /** The month's records for this account, newest first. */
  records: MoneyRecord[];
}

/**
 * Works a month's running balance backwards from the stored balance (plan M3-8),
 * so nothing extra is stored. `sinceMonthStart` must hold every record of the
 * account from the month's start onwards, later months included.
 */
export function ledgerMonth(
  accountId: string,
  balanceNow: Paise,
  sinceMonthStart: readonly MoneyRecord[],
  monthEnd: string,
): LedgerMonth {
  const sorted = sinceMonthStart.filter((r) => touchesAccount(r, accountId)).sort(byNewest);
  const balanceAfter = new Map<string, Paise>();
  let balance = balanceNow;
  let end: Paise | null = null;
  const records: MoneyRecord[] = [];
  for (const record of sorted) {
    if (record.dateTime < monthEnd) {
      if (end === null) end = balance;
      balanceAfter.set(record.id, balance);
      records.push(record);
    }
    balance -= effectOn(record, accountId);
  }
  return { balanceAfter, start: balance, end: end ?? balance, records };
}

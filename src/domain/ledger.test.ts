import { describe, expect, it } from 'vitest';
import { effectOn, groupByDay, ledgerMonth, totals } from './ledger';
import type { MoneyRecord } from './types';

let n = 0;
const rec = (
  type: 'expense' | 'income' | 'transfer',
  amount: number,
  dateTime: string,
  accountId = 'card',
  toAccountId = 'savings',
): MoneyRecord => {
  const base = {
    id: `r${String(n++).padStart(3, '0')}`,
    amount,
    accountId,
    dateTime,
    note: '',
    updatedAt: dateTime,
  };
  return type === 'transfer'
    ? { ...base, type, toAccountId }
    : { ...base, type, categoryId: 'cat' };
};

// Times are UTC; the tests run in Asia/Kolkata (UTC+05:30).
describe('groupByDay', () => {
  it('groups by local day, newest first', () => {
    const a = rec('expense', 100, '2026-12-10T20:00:00.000Z'); // 11 Dec 01:30 local
    const b = rec('expense', 200, '2026-12-10T10:00:00.000Z'); // 10 Dec
    const c = rec('income', 300, '2026-12-11T05:00:00.000Z'); // 11 Dec
    const groups = groupByDay([b, a, c]);
    expect(groups.map((g) => g.day)).toEqual(['2026-12-11', '2026-12-10']);
    expect(groups[0]?.records.map((r) => r.id)).toEqual([c.id, a.id]);
  });
});

describe('totals', () => {
  it('leaves transfers out of income, expense and net', () => {
    const t = totals([
      rec('income', 85000_00, '2026-12-11T04:00:00.000Z'),
      rec('expense', 450_00, '2026-12-11T07:00:00.000Z'),
      rec('transfer', 20000_00, '2026-12-11T08:00:00.000Z'),
    ]);
    expect(t).toEqual({ income: 85000_00, expense: 450_00, net: 84550_00 });
  });
});

describe('effectOn', () => {
  it('counts transfers for each side (plan M3-18)', () => {
    const t = rec('transfer', 5000_00, '2026-12-08T14:00:00.000Z', 'sbi', 'card');
    expect(effectOn(t, 'card')).toBe(5000_00);
    expect(effectOn(t, 'sbi')).toBe(-5000_00);
    expect(effectOn(t, 'cash')).toBe(0);
  });
});

describe('ledgerMonth', () => {
  it('works balances backwards from the balance now', () => {
    // The preview's HDFC Credit card, December 2026, balance now -45,000.
    const records = [
      rec('expense', 1150_00, '2026-12-03T06:35:00.000Z'),
      rec('expense', 700_00, '2026-12-03T15:40:00.000Z'),
      rec('transfer', 5000_00, '2026-12-08T14:10:00.000Z', 'sbi', 'card'),
      rec('expense', 3499_00, '2026-12-09T15:00:00.000Z'),
      rec('expense', 2000_00, '2026-12-10T03:10:00.000Z'),
      rec('expense', 999_00, '2026-12-05T00:00:00.000Z', 'cash'), // another account
    ];
    const l = ledgerMonth('card', -45000_00, records, '2026-12-31T18:30:00.000Z');
    expect(l.records.map((r) => l.balanceAfter.get(r.id))).toEqual([
      -45000_00, -43000_00, -39501_00, -44501_00, -43801_00,
    ]);
    expect(l.start).toBe(-42651_00);
    expect(l.end).toBe(-45000_00);
  });

  it('takes later months off to find the month end', () => {
    const dec = rec('income', 100_00, '2026-12-15T00:00:00.000Z', 'cash');
    const jan = rec('expense', 30_00, '2027-01-02T00:00:00.000Z', 'cash');
    const l = ledgerMonth('cash', 570_00, [dec, jan], '2026-12-31T18:30:00.000Z');
    expect(l.end).toBe(600_00);
    expect(l.start).toBe(500_00);
    expect(l.records.map((r) => r.id)).toEqual([dec.id]);
  });

  it('gives start = end for a month with no records', () => {
    const l = ledgerMonth('cash', 250_00, [], '2026-12-31T18:30:00.000Z');
    expect(l).toMatchObject({ start: 250_00, end: 250_00, records: [] });
  });
});

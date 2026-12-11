import { describe, expect, it } from 'vitest';
import {
  addMonths,
  isMonthKey,
  isUtcIso,
  monthKeyOfUtc,
  previousMonth,
  utcRangeOfMonth,
} from './time';

// Tests run in Asia/Kolkata (UTC+05:30), set in vite.config.ts.

describe('monthKeyOfUtc', () => {
  it('uses the local month, not the UTC month', () => {
    // 30 Nov 20:00 UTC is 1 Dec 01:30 in India.
    expect(monthKeyOfUtc('2026-11-30T20:00:00.000Z')).toBe('2026-12');
    expect(monthKeyOfUtc('2026-11-30T18:29:59.999Z')).toBe('2026-11');
  });
});

describe('utcRangeOfMonth', () => {
  it('gives the UTC instants where the local month starts and ends', () => {
    expect(utcRangeOfMonth('2026-12')).toEqual({
      start: '2026-11-30T18:30:00.000Z',
      end: '2026-12-31T18:30:00.000Z',
    });
  });
});

describe('month arithmetic', () => {
  it('crosses year boundaries', () => {
    expect(previousMonth('2026-01')).toBe('2025-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-03', -14)).toBe('2025-01');
  });
});

describe('validators', () => {
  it('accepts only YYYY-MM month keys', () => {
    expect(isMonthKey('2026-12')).toBe(true);
    expect(isMonthKey('2026-13')).toBe(false);
    expect(isMonthKey('2026-1')).toBe(false);
  });

  it('accepts only Date.toISOString() output', () => {
    expect(isUtcIso('2026-12-11T09:30:00.000Z')).toBe(true);
    expect(isUtcIso('2026-12-11T09:30:00Z')).toBe(false);
    expect(isUtcIso('2026-12-11T15:00:00.000+05:30')).toBe(false);
    expect(isUtcIso('2026-02-30T09:30:00.000Z')).toBe(false);
  });
});

describe('local date helpers (Asia/Kolkata)', () => {
  it('round-trips form inputs through UTC', async () => {
    const { fromLocalInputs, toLocalInputs, localDayKey } = await import('./time');
    const iso = fromLocalInputs('2026-12-11', '18:20');
    expect(iso).toBe('2026-12-11T12:50:00.000Z');
    expect(toLocalInputs(iso as string)).toEqual({ date: '2026-12-11', time: '18:20' });
    expect(localDayKey('2026-12-10T20:00:00.000Z')).toBe('2026-12-11');
  });

  it('rejects impossible dates and times', async () => {
    const { fromLocalInputs } = await import('./time');
    expect(fromLocalInputs('2026-02-30', '10:00')).toBeNull();
    expect(fromLocalInputs('2026-12-11', '24:00')).toBeNull();
    expect(fromLocalInputs('11/12/2026', '10:00')).toBeNull();
  });

  it('formats headings', async () => {
    const { receiptHeading, shortDate, dayMonth, monthName, lastDayOfMonth } =
      await import('./time');
    expect(receiptHeading('2026-12-11')).toBe('FRI · 11 DEC 2026');
    expect(shortDate('2026-12-11')).toBe('Fri, 11 Dec 2026');
    expect(dayMonth('2026-12-01')).toBe('1 Dec');
    expect(monthName('2026-12')).toEqual({ month: 'December', year: '2026' });
    expect(lastDayOfMonth('2028-02')).toBe('2028-02-29');
  });
});

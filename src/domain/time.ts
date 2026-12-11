import type { MonthKey, UtcIso } from './types';

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const UTC_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function nowUtc(): UtcIso {
  return new Date().toISOString();
}

/** True for strings produced by Date.toISOString(), the only format stored. */
export function isUtcIso(value: string): boolean {
  if (!UTC_ISO_RE.test(value)) return false;
  const time = Date.parse(value);
  // The round trip rejects impossible dates such as 30 February.
  return !Number.isNaN(time) && new Date(time).toISOString() === value;
}

export function isMonthKey(value: string): boolean {
  return MONTH_RE.test(value);
}

/** Local-time month of a date: 2026-12-11 -> "2026-12". */
export function monthKeyOf(date: Date): MonthKey {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** Local-time month a stored UTC instant falls in. */
export function monthKeyOfUtc(iso: UtcIso): MonthKey {
  return monthKeyOf(new Date(iso));
}

function parseMonth(month: MonthKey): [year: number, monthIndex: number] {
  const match = MONTH_RE.exec(month);
  if (!match) throw new RangeError(`Not a month key: ${month}`);
  return [Number(match[1]), Number(match[2]) - 1];
}

export function addMonths(month: MonthKey, count: number): MonthKey {
  const [year, monthIndex] = parseMonth(month);
  return monthKeyOf(new Date(year, monthIndex + count, 1));
}

export function previousMonth(month: MonthKey): MonthKey {
  return addMonths(month, -1);
}

/** UTC bounds of a local-time month: records with start <= dateTime < end belong to it. */
export function utcRangeOfMonth(month: MonthKey): { start: UtcIso; end: UtcIso } {
  const [year, monthIndex] = parseMonth(month);
  return {
    start: new Date(year, monthIndex, 1).toISOString(),
    end: new Date(year, monthIndex + 1, 1).toISOString(),
  };
}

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

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar day of a stored instant, "YYYY-MM-DD". */
export function localDayKey(iso: UtcIso): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local date and time for form inputs: { date: "2026-12-11", time: "18:20" }. */
export function toLocalInputs(iso: UtcIso): { date: string; time: string } {
  const d = new Date(iso);
  return { date: localDayKey(iso), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

/** The UTC instant for a local date ("YYYY-MM-DD") and time ("HH:MM"); null if not valid. */
export function fromLocalInputs(date: string, time: string): UtcIso | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const tm = /^(\d{2}):(\d{2})$/.exec(time);
  if (!dm || !tm) return null;
  const [year, month, day, hour, minute] = [dm[1], dm[2], dm[3], tm[1], tm[2]].map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const d = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  if (hour > 23 || minute > 59) return null;
  return d.toISOString();
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function dayParts(dayKey: string): Date {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

/** "2026-12-11" -> "FRI · 11 DEC 2026" (receipt heading, plan M3-7). */
export function receiptHeading(dayKey: string): string {
  const d = dayParts(dayKey);
  return `${DAYS[d.getDay()]} · ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`.toUpperCase();
}

/** "2026-12-11" -> "Fri, 11 Dec 2026". */
export function shortDate(dayKey: string): string {
  const d = dayParts(dayKey);
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "2026-12-11" -> "11 Dec". */
export function dayMonth(dayKey: string): string {
  const d = dayParts(dayKey);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** "2026-12" -> { month: "December", year: "2026" }. */
export function monthName(month: MonthKey): { month: string; year: string } {
  const [y, m] = month.split('-');
  return { month: MONTHS_LONG[Number(m) - 1] ?? '', year: y ?? '' };
}

/** Last local day of a month, "YYYY-MM-DD". */
export function lastDayOfMonth(month: MonthKey): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${month}-${pad(new Date(y, m, 0).getDate())}`;
}

/** "2026-12-11" -> "11 Dec 2026". */
export function dayMonthYear(dayKey: string): string {
  const d = dayParts(dayKey);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

import { CsvError, parseCsv, writeCsv } from './csv';
import { MAX_PAISE } from './money';
import type { Account, Category, MoneyRecord, Paise, RecordType, UtcIso } from './types';

/**
 * The MyMoney CSV format (plan M5-1): TIME, TYPE, AMOUNT, CATEGORY, ACCOUNT, NOTES,
 * every field quoted. Statemint exports the same format, so its files import back.
 */

export const CSV_COLUMNS = ['TIME', 'TYPE', 'AMOUNT', 'CATEGORY', 'ACCOUNT', 'NOTES'] as const;

export const TYPE_LABELS: Record<RecordType, string> = {
  expense: '(-) Expense',
  income: '(+) Income',
  transfer: '(*) Transfer',
};

/** What MyMoney writes in the category column of a transfer. */
export const TRANSFER_CATEGORY = '  -  ';

/** Joins the two accounts of a transfer: "HSBC Salary Account->HSBC Live+ Card". */
export const TRANSFER_ARROW = '->';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** A file that cannot be imported at all: not CSV, or a column is missing. */
export class ImportFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportFileError';
  }
}

/** A row that cannot be read; it is skipped and listed by line (plan M5-6). */
export interface RowProblem {
  line: number;
  message: string;
}

interface ImportRowBase {
  line: number;
  dateTime: UtcIso;
  amount: Paise;
  /** Account name as written in the file (trimmed). For a transfer, the one money leaves. */
  account: string;
  note: string;
}

export type ImportRow =
  | (ImportRowBase & { type: 'expense' | 'income'; category: string })
  | (ImportRowBase & { type: 'transfer'; toAccount: string });

export interface ReadResult {
  rows: ImportRow[];
  problems: RowProblem[];
}

const TIME_RE = /^([A-Za-z]{3}) (\d{1,2}), (\d{4}) (\d{1,2}):(\d{2})\s*([AaPp][Mm])$/;

/** "Sep 01, 2026 10:25 AM" in local time -> UTC instant; null if not a real time. */
export function parseMyMoneyTime(text: string): UtcIso | null {
  const match = TIME_RE.exec(text.trim());
  if (!match) return null;
  const [, mon = '', dayText, yearText, hourText, minuteText, ampm = ''] = match;
  const monthIndex = MONTHS.findIndex((m) => m.toLowerCase() === mon.toLowerCase());
  const [day, year, hour12, minute] = [dayText, yearText, hourText, minuteText].map(Number) as [
    number,
    number,
    number,
    number,
  ];
  if (monthIndex < 0 || hour12 < 1 || hour12 > 12 || minute > 59) return null;
  const hour = (hour12 % 12) + (ampm.toUpperCase() === 'PM' ? 12 : 0);
  const date = new Date(year, monthIndex, day, hour, minute, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== monthIndex || date.getDate() !== day) {
    return null;
  }
  return date.toISOString();
}

/** UTC instant -> "Sep 01, 2026 4:11 PM" in local time, as MyMoney writes it. */
export function formatMyMoneyTime(iso: UtcIso): string {
  const d = new Date(iso);
  const hour = d.getHours() % 12 || 12;
  const ampm = d.getHours() < 12 ? 'AM' : 'PM';
  return `${MONTHS[d.getMonth()]} ${pad(d.getDate())}, ${d.getFullYear()} ${hour}:${pad(d.getMinutes())} ${ampm}`;
}

/** 1225000 -> "12250.00": no currency sign, no thousands commas. */
export function formatCsvAmount(paise: Paise): string {
  return `${Math.floor(paise / 100)}.${pad(paise % 100)}`;
}

const AMOUNT_RE = /^(\d+|\d{1,3}(,\d{2,3})+)(\.\d{1,2})?$/;

/** "12250.00" -> 1225000. Commas only as digit groups. Null unless more than 0. */
export function parseCsvAmount(text: string): Paise | null {
  const cleaned = text.trim().replace(/^₹\s*/, '');
  if (!AMOUNT_RE.test(cleaned)) return null;
  const [whole = '', fraction = ''] = cleaned.replace(/,/g, '').split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise) || paise <= 0 || paise > MAX_PAISE) return null;
  return paise;
}

function parseType(text: string): RecordType | null {
  const t = text.trim().toLowerCase();
  for (const type of ['expense', 'income', 'transfer'] as const) {
    if (t === TYPE_LABELS[type].toLowerCase() || t === type) return type;
  }
  return null;
}

const show = (text: string) => `“${text}”`;

/**
 * Reads a MyMoney (or Statemint) CSV. Rows that cannot be read become problems;
 * the rest are returned in file order. Throws ImportFileError when the file itself
 * cannot be used.
 */
export function readMyMoneyCsv(text: string): ReadResult {
  let table;
  try {
    table = parseCsv(text);
  } catch (e) {
    if (e instanceof CsvError) throw new ImportFileError(`Line ${e.line}: ${e.message}`);
    throw e;
  }
  const [header, ...body] = table;
  if (!header) throw new ImportFileError('The file is empty');

  const names = header.fields.map((f) => f.trim().toUpperCase());
  const col = Object.fromEntries(CSV_COLUMNS.map((c) => [c, names.indexOf(c)])) as Record<
    (typeof CSV_COLUMNS)[number],
    number
  >;
  const missing = CSV_COLUMNS.filter((c) => c !== 'NOTES' && col[c] < 0);
  if (missing.length) {
    throw new ImportFileError(`The first row needs the columns ${missing.join(', ')}`);
  }
  const needed = Math.max(...Object.values(col)) + 1;

  const rows: ImportRow[] = [];
  const problems: RowProblem[] = [];
  for (const { line, fields } of body) {
    const problem = (message: string) => problems.push({ line, message });
    if (fields.length < needed) {
      problem(`Has ${fields.length} columns; ${needed} are needed`);
      continue;
    }
    const get = (c: (typeof CSV_COLUMNS)[number]) => (col[c] < 0 ? '' : (fields[col[c]] ?? ''));

    const type = parseType(get('TYPE'));
    if (!type) {
      problem(`Type ${show(get('TYPE'))} is not an expense, income or transfer`);
      continue;
    }
    const dateTime = parseMyMoneyTime(get('TIME'));
    if (!dateTime) {
      problem(`${show(get('TIME'))} is not a real date and time`);
      continue;
    }
    const amount = parseCsvAmount(get('AMOUNT'));
    if (amount === null) {
      problem(`Amount ${show(get('AMOUNT'))} is not a number more than 0`);
      continue;
    }
    const account = get('ACCOUNT').trim();
    const note = get('NOTES').trim();
    if (account === '') {
      problem('No account');
      continue;
    }

    if (type === 'transfer') {
      const parts = account.split(TRANSFER_ARROW).map((p) => p.trim());
      if (parts.length !== 2 || !parts[0] || !parts[1]) {
        problem(`Transfer account ${show(account)} is not written as From->To`);
        continue;
      }
      if (parts[0].toLowerCase() === parts[1].toLowerCase()) {
        problem(`Transfer from ${show(parts[0])} to itself`);
        continue;
      }
      rows.push({ line, type, dateTime, amount, account: parts[0], toAccount: parts[1], note });
    } else {
      const category = get('CATEGORY').trim();
      if (category === '' || category === '-') {
        problem(`No category for this ${type}`);
        continue;
      }
      if (account.includes(TRANSFER_ARROW)) {
        problem(`Account ${show(account)} has "->", which only transfers use`);
        continue;
      }
      rows.push({ line, type, dateTime, amount, account, category, note });
    }
  }
  return { rows, problems };
}

/** Records as a MyMoney-style CSV, oldest first (plan M5-9). */
export function writeMyMoneyCsv(
  records: readonly MoneyRecord[],
  accounts: ReadonlyMap<string, Pick<Account, 'name'>>,
  categories: ReadonlyMap<string, Pick<Category, 'name'>>,
): string {
  const sorted = [...records].sort((a, b) =>
    a.dateTime === b.dateTime ? (a.id < b.id ? -1 : 1) : a.dateTime < b.dateTime ? -1 : 1,
  );
  const accountName = (id: string) => accounts.get(id)?.name ?? '';
  const lines = sorted.map((r) => [
    formatMyMoneyTime(r.dateTime),
    TYPE_LABELS[r.type],
    formatCsvAmount(r.amount),
    r.type === 'transfer' ? TRANSFER_CATEGORY : (categories.get(r.categoryId)?.name ?? ''),
    r.type === 'transfer'
      ? `${accountName(r.accountId)}${TRANSFER_ARROW}${accountName(r.toAccountId)}`
      : accountName(r.accountId),
    r.note,
  ]);
  return writeCsv([[...CSV_COLUMNS], ...lines]);
}

/** "statemint_2026-12-11.csv" for a local date (plan M5-10). */
export function exportFileName(today: Date): string {
  return `statemint_${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}.csv`;
}

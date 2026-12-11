import type { MoneyRecord, Paise } from './types';

export const CURRENCY_SYMBOL = '₹';

/** Largest amount accepted: ₹10,00,00,00,00,000.00 (10 lakh crore). */
export const MAX_PAISE: Paise = 100_000_000_000_000;

/** Groups digits the Indian way: 12345678 -> "1,23,45,678". */
export function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const pairs = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${pairs},${last3}`;
}

export interface FormatOptions {
  /** Prefix positive amounts with "+". Zero never gets a sign. */
  plusSign?: boolean;
}

/** Formats paise as rupees with 2 decimals: -50000 -> "-₹500.00". */
export function formatMoney(paise: Paise, options: FormatOptions = {}): string {
  if (!Number.isSafeInteger(paise)) throw new RangeError(`Not a whole paise amount: ${paise}`);
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const fraction = String(abs % 100).padStart(2, '0');
  const sign = paise < 0 ? '-' : paise > 0 && options.plusSign ? '+' : '';
  return `${sign}${CURRENCY_SYMBOL}${groupIndian(String(rupees))}.${fraction}`;
}

export interface ParseOptions {
  /** Accept a leading "-" (opening balances can be negative). */
  allowNegative?: boolean;
}

/**
 * Parses what a person types into paise without floating-point maths.
 * Accepts "1,234.5", "₹ 1,23,456.78", ".75". Rejects more than 2 decimals.
 * Returns null when the text is not a valid amount.
 */
export function parseMoney(text: string, options: ParseOptions = {}): Paise | null {
  const cleaned = text.replace(/[\s,₹]/g, '');
  const match = /^(-)?(\d*)(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!match) return null;
  const [, minus, whole = '', fraction = ''] = match;
  if (whole === '' && fraction === '') return null;
  if (minus && !options.allowNegative) return null;
  const paise = Number(whole || '0') * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise) || paise > MAX_PAISE) return null;
  return minus ? -paise : paise;
}

/** Color role for an amount; the UI maps each tone to a theme color. */
export type AmountTone = 'positive' | 'negative' | 'transfer';

export interface AmountDisplay {
  text: string;
  tone: AmountTone;
}

/** Income "+₹500.00" (positive), expense "-₹500.00" (negative), transfer "₹500.00" (transfer). */
export function recordAmountDisplay(record: Pick<MoneyRecord, 'type' | 'amount'>): AmountDisplay {
  switch (record.type) {
    case 'income':
      return { text: formatMoney(record.amount, { plusSign: true }), tone: 'positive' };
    case 'expense':
      return { text: formatMoney(-record.amount), tone: 'negative' };
    case 'transfer':
      return { text: formatMoney(record.amount), tone: 'transfer' };
  }
}

/** A balance or total: zero and above are positive (green), below zero negative (red). */
export function balanceDisplay(paise: Paise): AmountDisplay {
  return { text: formatMoney(paise), tone: paise < 0 ? 'negative' : 'positive' };
}

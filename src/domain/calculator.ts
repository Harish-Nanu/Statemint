import { MAX_PAISE } from './money';
import type { Paise } from './types';

/** Operators the calculator shows; "*" and "/" are accepted as the same. */
export type CalcOperator = '+' | '-' | '×' | '÷';

export type CalcResult =
  | { ok: true; paise: Paise }
  | { ok: false; reason: 'empty' | 'invalid' | 'divideByZero' | 'tooLarge' };

const TOKEN_RE = /\d+(?:\.\d*)?|\.\d*|[-+×÷]/g;

/** Rounds n / d to the nearest whole number, halves away from zero. d must be positive. */
function roundDiv(n: bigint, d: bigint): bigint {
  const q = n / d;
  const r = n % d;
  if (r === 0n) return q;
  const twice = (r < 0n ? -r : r) * 2n;
  if (twice >= d) return n < 0n ? q - 1n : q + 1n;
  return q;
}

function toPaise(number: string): bigint | null {
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(number);
  if (!match || number === '' || number === '.') return null;
  const [, whole = '', fraction = ''] = match;
  return BigInt(whole || '0') * 100n + BigInt(fraction.padEnd(2, '0'));
}

/**
 * Works out an expression such as "1240+360-15×2" in whole paise (plan M3-19):
 * × and ÷ before + and −, each step rounded to the nearest paisa. A trailing
 * operator is ignored so the result shows while typing.
 */
export function evaluate(expression: string): CalcResult {
  const text = expression
    .replace(/[\s,₹]/g, '')
    .replace(/\*/g, '×')
    .replace(/\//g, '÷');
  if (text === '') return { ok: false, reason: 'empty' };
  const tokens = text.match(TOKEN_RE) ?? [];
  if (tokens.join('') !== text) return { ok: false, reason: 'invalid' };
  const last = tokens[tokens.length - 1];
  if (last !== undefined && /^[-+×÷]$/.test(last)) tokens.pop();
  if (tokens.length === 0) return { ok: false, reason: 'empty' };

  const terms: bigint[] = [];
  let current: bigint | null = null;
  let pending: CalcOperator = '+';
  let expectNumber = true;
  for (const [index, token] of tokens.entries()) {
    if (/^[-+×÷]$/.test(token)) {
      // Only a leading minus may come where a number is expected.
      if (expectNumber && !(index === 0 && token === '-')) return { ok: false, reason: 'invalid' };
      pending = token as CalcOperator;
      expectNumber = true;
      continue;
    }
    const value = toPaise(token);
    if (value === null || !expectNumber) return { ok: false, reason: 'invalid' };
    expectNumber = false;
    if (pending === '×' || pending === '÷') {
      if (current === null) return { ok: false, reason: 'invalid' };
      if (pending === '÷') {
        if (value === 0n) return { ok: false, reason: 'divideByZero' };
        current = roundDiv(current * 100n, value);
      } else {
        current = roundDiv(current * value, 100n);
      }
    } else {
      if (current !== null) terms.push(current);
      current = pending === '-' ? -value : value;
    }
  }
  if (current !== null) terms.push(current);
  const total = terms.reduce((a, b) => a + b, 0n);
  const limit = BigInt(MAX_PAISE);
  if (total > limit || total < -limit) return { ok: false, reason: 'tooLarge' };
  return { ok: true, paise: Number(total) };
}

/** Paise as plain calculator text: 158500 -> "1585", 33333 -> "333.33". */
export function paiseToCalcText(paise: Paise): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const fraction = abs % 100;
  if (fraction === 0) return `${sign}${whole}`;
  return `${sign}${whole}.${String(fraction).padStart(2, '0').replace(/0$/, '')}`;
}

/**
 * What pressing a key does to the expression text. Keeps it well formed:
 * no two operators in a row (the new one replaces the old), one point and at
 * most 2 decimals per number, no operator first except a minus.
 */
export function pressKey(expression: string, key: string): string {
  if (key === 'C') return '';
  if (key === '⌫') return expression.slice(0, -1);
  const lastNumber = /(\d*\.?\d*)$/.exec(expression)?.[1] ?? '';
  if (/^[-+×÷]$/.test(key)) {
    if (expression === '') return key === '-' ? '-' : '';
    if (/[-+×÷]$/.test(expression)) {
      return expression.length === 1 ? expression : expression.slice(0, -1) + key;
    }
    return expression + key;
  }
  if (key === '.') {
    if (lastNumber.includes('.')) return expression;
    return expression + (lastNumber === '' ? '0.' : '.');
  }
  if (/^\d+$/.test(key)) {
    if (/^0+$/.test(key) && (lastNumber === '' || lastNumber === '0')) {
      return lastNumber === '' ? expression + '0' : expression;
    }
    const decimals = lastNumber.includes('.') ? (lastNumber.split('.')[1] ?? '') : null;
    if (decimals !== null && decimals.length + key.length > 2) return expression;
    if (lastNumber === '0' && !lastNumber.includes('.')) return expression.slice(0, -1) + key;
    return expression + key;
  }
  return expression;
}

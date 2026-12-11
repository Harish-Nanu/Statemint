import { describe, expect, it } from 'vitest';
import {
  balanceDisplay,
  formatMoney,
  groupIndian,
  MAX_PAISE,
  parseMoney,
  recordAmountDisplay,
} from './money';

describe('groupIndian', () => {
  it.each([
    ['0', '0'],
    ['999', '999'],
    ['1000', '1,000'],
    ['100000', '1,00,000'],
    ['12345678', '1,23,45,678'],
    ['1000000000', '1,00,00,00,000'],
  ])('%s -> %s', (input, expected) => {
    expect(groupIndian(input)).toBe(expected);
  });
});

describe('formatMoney', () => {
  it('always shows 2 decimals with the rupee symbol', () => {
    expect(formatMoney(0)).toBe('₹0.00');
    expect(formatMoney(5)).toBe('₹0.05');
    expect(formatMoney(50)).toBe('₹0.50');
    expect(formatMoney(125000)).toBe('₹1,250.00');
    expect(formatMoney(1234567850)).toBe('₹1,23,45,678.50');
  });

  it('puts the minus sign before the symbol', () => {
    expect(formatMoney(-50000)).toBe('-₹500.00');
  });

  it('adds a plus sign only when asked and only above zero', () => {
    expect(formatMoney(50000, { plusSign: true })).toBe('+₹500.00');
    expect(formatMoney(0, { plusSign: true })).toBe('₹0.00');
    expect(formatMoney(-50000, { plusSign: true })).toBe('-₹500.00');
  });

  it('rejects amounts that are not whole paise', () => {
    expect(() => formatMoney(1.5)).toThrow(RangeError);
  });
});

describe('parseMoney', () => {
  it.each([
    ['500', 50000],
    ['500.5', 50050],
    ['500.05', 50005],
    ['.75', 75],
    ['1,234.50', 123450],
    ['₹ 1,23,456.78', 12345678],
    ['0', 0],
    ['0.1', 10],
    ['10.', 1000],
  ])('%s -> %d paise', (text, paise) => {
    expect(parseMoney(text)).toBe(paise);
  });

  it('avoids floating-point errors', () => {
    expect(parseMoney('0.29')).toBe(29);
    expect(parseMoney('1.15')).toBe(115);
    expect(parseMoney('4.35')).toBe(435);
  });

  it.each(['', '.', 'abc', '1.234', '1.2.3', '12a', '--5', '+5'])('rejects %j', (text) => {
    expect(parseMoney(text)).toBeNull();
  });

  it('accepts a minus sign only when allowed', () => {
    expect(parseMoney('-250')).toBeNull();
    expect(parseMoney('-250', { allowNegative: true })).toBe(-25000);
  });

  it('rejects amounts above the maximum', () => {
    expect(parseMoney(String(MAX_PAISE / 100))).toBe(MAX_PAISE);
    expect(parseMoney(String(MAX_PAISE / 100 + 1))).toBeNull();
  });
});

describe('recordAmountDisplay', () => {
  it('shows income with + in the positive tone', () => {
    expect(recordAmountDisplay({ type: 'income', amount: 50000 })).toEqual({
      text: '+₹500.00',
      tone: 'positive',
    });
  });

  it('shows expense with - in the negative tone', () => {
    expect(recordAmountDisplay({ type: 'expense', amount: 50000 })).toEqual({
      text: '-₹500.00',
      tone: 'negative',
    });
  });

  it('shows transfers without a sign in the transfer tone', () => {
    expect(recordAmountDisplay({ type: 'transfer', amount: 50000 })).toEqual({
      text: '₹500.00',
      tone: 'transfer',
    });
  });
});

describe('balanceDisplay', () => {
  it('treats zero and above as positive, below zero as negative', () => {
    expect(balanceDisplay(0)).toEqual({ text: '₹0.00', tone: 'positive' });
    expect(balanceDisplay(100)).toEqual({ text: '₹1.00', tone: 'positive' });
    expect(balanceDisplay(-100)).toEqual({ text: '-₹1.00', tone: 'negative' });
  });
});

import { describe, expect, it } from 'vitest';
import { evaluate, paiseToCalcText, pressKey } from './calculator';

const paise = (expr: string) => {
  const r = evaluate(expr);
  return r.ok ? r.paise : r.reason;
};

describe('evaluate', () => {
  it('does × and ÷ before + and −', () => {
    expect(paise('1240+360-15')).toBe(158500);
    expect(paise('1240+360-15×2')).toBe(157000);
    expect(paise('2+3×4')).toBe(1400);
    expect(paise('10-4÷2')).toBe(800);
  });

  it('rounds to the nearest paisa', () => {
    expect(paise('100÷3')).toBe(3333);
    expect(paise('200÷3')).toBe(6667);
    expect(paise('0.05÷2')).toBe(3); // 2.5 paise rounds up
    expect(paise('1.11×1.5')).toBe(167); // 166.5 paise rounds up
  });

  it('keeps decimals exact (no floating point)', () => {
    expect(paise('0.1+0.2')).toBe(30);
    expect(paise('19.99×3')).toBe(5997);
  });

  it('accepts * and / and ignores commas and a trailing operator', () => {
    expect(paise('1,240*2')).toBe(248000);
    expect(paise('9/3')).toBe(300);
    expect(paise('450+')).toBe(45000);
  });

  it('allows a leading minus and negative results', () => {
    expect(paise('-5+9')).toBe(400);
    expect(paise('5-9')).toBe(-400);
  });

  it('refuses division by zero (plan M3-19)', () => {
    expect(paise('5÷0')).toBe('divideByZero');
    expect(paise('5÷0.00')).toBe('divideByZero');
  });

  it('reports empty, invalid and too large', () => {
    expect(paise('')).toBe('empty');
    expect(paise('+')).toBe('empty');
    expect(paise('1..2')).toBe('invalid');
    expect(paise('1.234')).toBe('invalid');
    expect(paise('abc')).toBe('invalid');
    expect(paise('999999999999999')).toBe('tooLarge');
  });
});

describe('pressKey', () => {
  const type = (keys: string[], start = '') => keys.reduce(pressKey, start);

  it('builds an expression', () => {
    expect(type(['1', '2', '4', '0', '+', '3', '6', '0'])).toBe('1240+360');
  });

  it('replaces an operator typed right after another', () => {
    expect(type(['5', '+', '×'])).toBe('5×');
  });

  it('allows only a minus first', () => {
    expect(type(['+'])).toBe('');
    expect(type(['-', '5'])).toBe('-5');
  });

  it('allows one point and two decimals per number', () => {
    expect(type(['1', '.', '5', '.', '5', '5'])).toBe('1.55');
    expect(type(['.', '5'])).toBe('0.5');
    expect(type(['1', '.', '5', '+', '2', '.', '2'])).toBe('1.5+2.2');
    expect(type(['1', '.', '0', '00'])).toBe('1.0');
  });

  it('does not stack leading zeros', () => {
    expect(type(['0', '0', '5'])).toBe('5');
    expect(type(['00'])).toBe('0');
    expect(type(['5', '00'])).toBe('500');
  });

  it('clears and deletes', () => {
    expect(type(['1', '2', '⌫'])).toBe('1');
    expect(type(['1', '2', 'C'])).toBe('');
  });
});

describe('paiseToCalcText', () => {
  it('drops needless decimals', () => {
    expect(paiseToCalcText(158500)).toBe('1585');
    expect(paiseToCalcText(3333)).toBe('33.33');
    expect(paiseToCalcText(150)).toBe('1.5');
    expect(paiseToCalcText(5)).toBe('0.05');
  });
});

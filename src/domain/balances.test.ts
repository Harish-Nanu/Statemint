import { describe, expect, it } from 'vitest';
import { computeBalance, recordChangeEffect, recordEffect } from './balances';

const expense = { type: 'expense', amount: 1000, accountId: 'a' } as const;
const income = { type: 'income', amount: 2500, accountId: 'a' } as const;
const transfer = { type: 'transfer', amount: 700, accountId: 'a', toAccountId: 'b' } as const;

describe('recordEffect', () => {
  it('lowers the balance for an expense and raises it for income', () => {
    expect(recordEffect(expense)).toEqual(new Map([['a', -1000]]));
    expect(recordEffect(income)).toEqual(new Map([['a', 2500]]));
  });

  it('moves money between two accounts for a transfer', () => {
    expect(recordEffect(transfer)).toEqual(
      new Map([
        ['a', -700],
        ['b', 700],
      ]),
    );
  });
});

describe('recordChangeEffect', () => {
  it('adding is the record effect, deleting is its reverse', () => {
    expect(recordChangeEffect(undefined, expense)).toEqual(new Map([['a', -1000]]));
    expect(recordChangeEffect(expense, undefined)).toEqual(new Map([['a', 1000]]));
  });

  it('editing the amount changes the balance by the difference', () => {
    expect(recordChangeEffect(expense, { ...expense, amount: 1500 })).toEqual(
      new Map([['a', -500]]),
    );
  });

  it('moving a record to another account updates both accounts', () => {
    expect(recordChangeEffect(expense, { ...expense, accountId: 'b' })).toEqual(
      new Map([
        ['a', 1000],
        ['b', -1000],
      ]),
    );
  });

  it('leaves out accounts whose balance does not change', () => {
    expect(recordChangeEffect(expense, { ...expense })).toEqual(new Map());
  });

  it('handles a record changing type', () => {
    expect(recordChangeEffect(expense, transfer)).toEqual(
      new Map([
        ['a', 300],
        ['b', 700],
      ]),
    );
  });
});

describe('computeBalance', () => {
  it('adds every record to the opening balance', () => {
    const account = { id: 'a', openingBalance: 10000 };
    expect(computeBalance(account, [expense, income, transfer])).toBe(10000 - 1000 + 2500 - 700);
    expect(computeBalance({ id: 'b', openingBalance: 0 }, [expense, income, transfer])).toBe(700);
  });

  it('can go below zero', () => {
    expect(computeBalance({ id: 'a', openingBalance: -5000 }, [expense])).toBe(-6000);
  });
});

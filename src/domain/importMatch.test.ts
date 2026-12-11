import { describe, expect, it } from 'vitest';
import { defaultCategories } from '../db/seed';
import {
  defaultChoices,
  dropDuplicates,
  guessAccountType,
  resolveRows,
  suggestCategory,
  summarizeFile,
  totalEffect,
  type RecordDraft,
} from './importMatch';
import type { ImportRow } from './mymoney';
import type { Account, Category } from './types';

const categories: Category[] = defaultCategories().map((c, i) => ({ ...c, id: `c${i}` }));
const named = (name: string, kind = 'expense') =>
  categories.find((c) => c.name === name && c.kind === kind);

function account(id: string, name: string, archived = false): Account {
  return {
    id,
    name,
    type: 'bank',
    currency: 'INR',
    openingBalance: 0,
    balance: 0,
    icon: 'bank',
    color: '#0F766E',
    order: 0,
    archived,
    updatedAt: '',
  };
}

describe('suggestCategory (plan M5-14)', () => {
  const suggest = (name: string, kind: 'expense' | 'income' = 'expense') =>
    suggestCategory(categories, kind, name)?.name ?? null;

  it('matches a name contained at a word start, either way round', () => {
    expect(suggest('Food')).toBe('Food & dining');
    expect(suggest('Transportation')).toBe('Transport');
    expect(suggest('dining')).toBe('Food & dining');
  });

  it('does not match inside a word', () => {
    expect(suggest('tainment')).toBeNull();
  });

  it('uses common meanings', () => {
    expect(suggest('Beauty')).toBe('Personal care');
    expect(suggest('Clothing')).toBe('Shopping');
    expect(suggest('Home')).toBe('Rent');
    expect(suggest('Social')).toBe('Entertainment');
    expect(suggest('cashback', 'income')).toBe('Refunds');
  });

  it('only suggests the same type, and nothing for unknown names', () => {
    expect(suggest('cashback', 'expense')).toBeNull();
    expect(suggest('Family')).toBeNull();
    expect(suggest('Grants', 'income')).toBeNull();
  });

  it('skips archived categories', () => {
    const archived = categories.map((c) => (c.name === 'Rent' ? { ...c, archived: true } : c));
    expect(suggestCategory(archived, 'expense', 'Home')).toBeNull();
  });
});

it('guesses account types from names', () => {
  expect(guessAccountType('HSBC Live+ Card')).toBe('credit_card');
  expect(guessAccountType('SBI Savings Account')).toBe('savings');
  expect(guessAccountType('Cash')).toBe('cash');
  expect(guessAccountType('Paytm')).toBe('wallet');
  expect(guessAccountType('HSBC Salary Account')).toBe('bank');
});

const at = (d: number) => new Date(2026, 8, d, 10, 0).toISOString();
const rows: ImportRow[] = [
  {
    line: 2,
    type: 'expense',
    dateTime: at(1),
    amount: 1000,
    account: 'Card',
    category: 'Food',
    note: '',
  },
  {
    line: 3,
    type: 'expense',
    dateTime: at(2),
    amount: 500,
    account: 'card',
    category: 'health',
    note: '',
  },
  {
    line: 4,
    type: 'income',
    dateTime: at(3),
    amount: 9000,
    account: 'Salary',
    category: 'correction',
    note: '',
  },
  {
    line: 5,
    type: 'expense',
    dateTime: at(4),
    amount: 200,
    account: 'Card',
    category: 'correction',
    note: 'x',
  },
  {
    line: 6,
    type: 'transfer',
    dateTime: at(5),
    amount: 3000,
    account: 'Salary',
    toAccount: 'Card',
    note: '',
  },
];

describe('summarizeFile and defaultChoices', () => {
  const accounts = [account('a1', 'salary', true)];
  const summary = summarizeFile(rows, accounts, categories);

  it('counts names, matching any case; archived accounts count as found', () => {
    expect(summary.accounts.map((a) => [a.name, a.records, a.found?.id ?? null])).toEqual([
      ['Card', 4, null],
      ['Salary', 2, 'a1'],
    ]);
    const cats = Object.fromEntries(
      summary.categories.map((c) => [
        c.key,
        [c.records, c.found?.name ?? null, c.suggestion?.name ?? null],
      ]),
    );
    expect(cats).toEqual({
      'expense|food': [1, null, 'Food & dining'],
      'expense|health': [1, 'Health', null],
      'expense|correction': [1, null, null],
      'income|correction': [1, null, null],
    });
    expect(summary.counts).toEqual({
      expense: { records: 3, amount: 1700 },
      income: { records: 1, amount: 9000 },
      transfer: { records: 1, amount: 3000 },
    });
    expect([summary.first, summary.last]).toEqual([at(1), at(5)]);
  });

  it('starts on found items, then suggestions, then Create new', () => {
    const choices = defaultChoices(summary);
    expect(choices.accounts.get('card')).toEqual({ kind: 'new', type: 'credit_card' });
    expect(choices.accounts.get('salary')).toEqual({ kind: 'existing', id: 'a1' });
    expect(choices.categories.get('expense|food')).toEqual({
      kind: 'existing',
      id: named('Food & dining')?.id,
    });
    expect(choices.categories.get('expense|correction')).toEqual({ kind: 'new' });
  });

  it('turns rows into drafts and balance changes', () => {
    const { drafts, problems } = resolveRows(rows, defaultChoices(summary));
    expect(problems).toEqual([]);
    expect(
      drafts.map((d) => [d.accountId, d.type === 'transfer' ? d.toAccountId : d.categoryId]),
    ).toEqual([
      ['new:card', named('Food & dining')?.id],
      ['new:card', named('Health')?.id],
      ['a1', 'new:income|correction'],
      ['new:card', 'new:expense|correction'],
      ['a1', 'new:card'],
    ]);
    expect(totalEffect(drafts)).toEqual(
      new Map([
        ['new:card', 1300],
        ['a1', 6000],
      ]),
    );
  });

  it('skips a transfer whose two accounts were matched to one', () => {
    const choices = defaultChoices(summary);
    choices.accounts.set('card', { kind: 'existing', id: 'a1' });
    const { drafts, problems } = resolveRows(rows, choices);
    expect(drafts).toHaveLength(4);
    expect(problems).toEqual([
      { line: 6, message: 'Transfer from Salary to Card: both are now the same account' },
    ]);
  });
});

describe('dropDuplicates (plan M5-5)', () => {
  const draft = (note: string, amount = 100): RecordDraft => ({
    line: 1,
    type: 'expense',
    amount,
    accountId: 'a',
    categoryId: 'c',
    dateTime: at(1),
    note,
  });

  it('skips drafts the same as saved records, one for one', () => {
    const saved = [{ ...draft('tea'), id: 'r1', updatedAt: '' }];
    const { kept, duplicates } = dropDuplicates(
      [draft('tea'), draft('tea'), draft('coffee'), draft('tea', 200)],
      saved,
    );
    expect(duplicates).toBe(1);
    expect(kept.map((d) => [d.note, d.amount])).toEqual([
      ['tea', 100],
      ['coffee', 100],
      ['tea', 200],
    ]);
  });
});

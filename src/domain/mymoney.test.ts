import { describe, expect, it } from 'vitest';
import { parseCsv, writeCsv } from './csv';
import {
  ImportFileError,
  exportFileName,
  formatCsvAmount,
  formatMyMoneyTime,
  parseCsvAmount,
  parseMyMoneyTime,
  readMyMoneyCsv,
  writeMyMoneyCsv,
} from './mymoney';
import type { MoneyRecord } from './types';

const HEADER = '"TIME","TYPE","AMOUNT","CATEGORY","ACCOUNT","NOTES" \n';

describe('parseCsv', () => {
  it('reads quoted fields with commas, doubled quotes and line breaks', () => {
    const rows = parseCsv('"a,b","say ""hi""","two\nlines"\n"x",y , z\n');
    expect(rows).toEqual([
      { line: 1, fields: ['a,b', 'say "hi"', 'two\nlines'] },
      { line: 3, fields: ['x', 'y', 'z'] },
    ]);
  });

  it('tolerates a BOM, CRLF, a space after the last quote and blank lines', () => {
    const rows = parseCsv('﻿"a","b" \r\n\r\n"c","d" \r\n');
    expect(rows).toEqual([
      { line: 1, fields: ['a', 'b'] },
      { line: 3, fields: ['c', 'd'] },
    ]);
  });

  it('keeps empty fields and rejects a quote never closed', () => {
    expect(parseCsv('"",""\n')).toEqual([{ line: 1, fields: ['', ''] }]);
    expect(() => parseCsv('"a","b\n')).toThrow('never closed');
  });

  it('writes every field quoted with LF line ends', () => {
    const text = writeCsv([
      ['a', 'b "c"'],
      ['', 'x,y'],
    ]);
    expect(text).toBe('"a","b ""c"""\n"","x,y"\n');
    expect(parseCsv(text).map((r) => r.fields)).toEqual([
      ['a', 'b "c"'],
      ['', 'x,y'],
    ]);
  });
});

describe('MyMoney time', () => {
  it('reads both hour styles in local time', () => {
    expect(parseMyMoneyTime('Sep 01, 2026 10:25 AM')).toBe(
      new Date(2026, 8, 1, 10, 25).toISOString(),
    );
    expect(parseMyMoneyTime('Sep 15, 2026 4:11 PM')).toBe(
      new Date(2026, 8, 15, 16, 11).toISOString(),
    );
    expect(parseMyMoneyTime('Oct 3, 2026 12:05 AM')).toBe(new Date(2026, 9, 3, 0, 5).toISOString());
    expect(parseMyMoneyTime('Oct 03, 2026 12:05 PM')).toBe(
      new Date(2026, 9, 3, 12, 5).toISOString(),
    );
  });

  it('rejects impossible dates and times', () => {
    expect(parseMyMoneyTime('Sep 31, 2026 10:00 AM')).toBeNull();
    expect(parseMyMoneyTime('Sep 01, 2026 13:00 PM')).toBeNull();
    expect(parseMyMoneyTime('Sep 01, 2026 10:60 AM')).toBeNull();
    expect(parseMyMoneyTime('Foo 01, 2026 10:00 AM')).toBeNull();
    expect(parseMyMoneyTime('2026-09-01 10:00')).toBeNull();
  });

  it('writes a 2-digit day and an hour without a leading 0', () => {
    expect(formatMyMoneyTime(new Date(2026, 8, 1, 10, 25).toISOString())).toBe(
      'Sep 01, 2026 10:25 AM',
    );
    expect(formatMyMoneyTime(new Date(2026, 8, 15, 16, 11).toISOString())).toBe(
      'Sep 15, 2026 4:11 PM',
    );
    expect(formatMyMoneyTime(new Date(2026, 9, 3, 0, 5).toISOString())).toBe(
      'Oct 03, 2026 12:05 AM',
    );
    expect(formatMyMoneyTime(new Date(2026, 9, 3, 12, 0).toISOString())).toBe(
      'Oct 03, 2026 12:00 PM',
    );
  });
});

describe('CSV amounts', () => {
  it('reads plain and grouped amounts', () => {
    expect(parseCsvAmount('12250.00')).toBe(1225000);
    expect(parseCsvAmount('0.5')).toBe(50);
    expect(parseCsvAmount('1,23,456.78')).toBe(12345678);
    expect(parseCsvAmount('12,250')).toBe(1225000);
  });

  it('rejects bad, zero and negative amounts', () => {
    for (const bad of ['1,2.00', '12.345', '0.00', '-5.00', '', 'abc', '1.']) {
      expect(parseCsvAmount(bad)).toBeNull();
    }
  });

  it('writes 2 decimals without commas', () => {
    expect(formatCsvAmount(1225000)).toBe('12250.00');
    expect(formatCsvAmount(5)).toBe('0.05');
  });
});

describe('readMyMoneyCsv', () => {
  it('reads expenses, incomes and transfers', () => {
    const text =
      HEADER +
      '"Sep 01, 2026 10:25 AM","(-) Expense","120.50","Food","HSBC Live+ Card","tea " \n' +
      '"Sep 02, 2026 9:00 AM","(+) Income","5000.00","cashback","HSBC Salary Account","" \n' +
      '"Sep 03, 2026 6:30 PM","(*) Transfer","2000.00","  -  ","HSBC Salary Account->HSBC Live+ Card","" \n';
    const { rows, problems } = readMyMoneyCsv(text);
    expect(problems).toEqual([]);
    expect(rows).toEqual([
      {
        line: 2,
        type: 'expense',
        dateTime: new Date(2026, 8, 1, 10, 25).toISOString(),
        amount: 12050,
        account: 'HSBC Live+ Card',
        category: 'Food',
        note: 'tea',
      },
      {
        line: 3,
        type: 'income',
        dateTime: new Date(2026, 8, 2, 9, 0).toISOString(),
        amount: 500000,
        account: 'HSBC Salary Account',
        category: 'cashback',
        note: '',
      },
      {
        line: 4,
        type: 'transfer',
        dateTime: new Date(2026, 8, 3, 18, 30).toISOString(),
        amount: 200000,
        account: 'HSBC Salary Account',
        toAccount: 'HSBC Live+ Card',
        note: '',
      },
    ]);
  });

  it('skips rows that cannot be read and lists them by line', () => {
    const text =
      HEADER +
      '"Sep 31, 2026 10:00 AM","(-) Expense","10.00","Food","A","" \n' +
      '"Sep 01, 2026 10:00 AM","(-) Expense","1,2.00","Food","A","" \n' +
      '"Sep 01, 2026 10:00 AM","Refund","10.00","Food","A","" \n' +
      '"Sep 01, 2026 10:00 AM","(-) Expense","10.00","","A","" \n' +
      '"Sep 01, 2026 10:00 AM","(*) Transfer","10.00","  -  ","A","" \n' +
      '"Sep 01, 2026 10:00 AM","(*) Transfer","10.00","  -  ","A->a","" \n' +
      '"Sep 01, 2026 10:00 AM","(-) Expense","10.00","Food","A->B","" \n' +
      '"Sep 01, 2026 10:00 AM","(-) Expense" \n' +
      '"Sep 01, 2026 10:00 AM","(-) Expense","10.00","Food","A","ok" \n';
    const { rows, problems } = readMyMoneyCsv(text);
    expect(rows).toHaveLength(1);
    expect(problems.map((p) => p.line)).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
    expect(problems[0]?.message).toBe('“Sep 31, 2026 10:00 AM” is not a real date and time');
  });

  it('finds columns by name in any order and case; NOTES is optional', () => {
    const text =
      'account,amount,type,category,time\nCash,5.00,Expense,Food,"Sep 01, 2026 10:00 AM"\n';
    const { rows } = readMyMoneyCsv(text);
    expect(rows[0]).toMatchObject({ type: 'expense', amount: 500, account: 'Cash', note: '' });
  });

  it('refuses a file without the needed columns', () => {
    expect(() => readMyMoneyCsv('')).toThrow(ImportFileError);
    expect(() => readMyMoneyCsv('"TIME","TYPE","AMOUNT"\n')).toThrow('CATEGORY, ACCOUNT');
  });
});

describe('writeMyMoneyCsv', () => {
  const accounts = new Map([
    ['a', { name: 'HSBC Salary Account' }],
    ['b', { name: 'HSBC Live+ Card' }],
  ]);
  const categories = new Map([['food', { name: 'Food & dining' }]]);
  const at = (d: number, h: number) => new Date(2026, 8, d, h, 0).toISOString();
  const records: MoneyRecord[] = [
    {
      id: '2',
      type: 'transfer',
      amount: 200000,
      accountId: 'a',
      toAccountId: 'b',
      dateTime: at(3, 18),
      note: '',
      updatedAt: '',
    },
    {
      id: '1',
      type: 'expense',
      amount: 12050,
      accountId: 'b',
      categoryId: 'food',
      dateTime: at(1, 10),
      note: 'said "hi"',
      updatedAt: '',
    },
  ];

  it('writes oldest first in the MyMoney layout, without trailing spaces', () => {
    expect(writeMyMoneyCsv(records, accounts, categories)).toBe(
      '"TIME","TYPE","AMOUNT","CATEGORY","ACCOUNT","NOTES"\n' +
        '"Sep 01, 2026 10:00 AM","(-) Expense","120.50","Food & dining","HSBC Live+ Card","said ""hi"""\n' +
        '"Sep 03, 2026 6:00 PM","(*) Transfer","2000.00","  -  ","HSBC Salary Account->HSBC Live+ Card",""\n',
    );
  });

  it('reads back what it writes', () => {
    const { rows, problems } = readMyMoneyCsv(writeMyMoneyCsv(records, accounts, categories));
    expect(problems).toEqual([]);
    expect(rows.map((r) => [r.type, r.amount, r.dateTime, r.note])).toEqual([
      ['expense', 12050, at(1, 10), 'said "hi"'],
      ['transfer', 200000, at(3, 18), ''],
    ]);
  });

  it('names the file by the local date', () => {
    expect(exportFileName(new Date(2026, 11, 11, 23, 59))).toBe('statemint_2026-12-11.csv');
  });
});

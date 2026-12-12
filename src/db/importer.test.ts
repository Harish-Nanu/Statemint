import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultChoices, summarizeFile } from '../domain/importMatch';
import { readMyMoneyCsv, writeMyMoneyCsv } from '../domain/mymoney';
import { testDb } from '../test/db';
import { createAccount } from './accounts';
import type { StatemintDB } from './database';
import { previewImport, runImport } from './importer';
import { getSettings, setSetting } from './settings';

let db: StatemintDB;
beforeEach(() => {
  db = testDb();
});
afterEach(async () => {
  await db.delete();
});

const FILE =
  '"TIME","TYPE","AMOUNT","CATEGORY","ACCOUNT","NOTES" \n' +
  '"Sep 01, 2026 10:25 AM","(-) Expense","120.50","Food","HSBC Live+ Card","tea" \n' +
  '"Sep 02, 2026 9:00 AM","(+) Income","5000.00","Grants","HSBC Salary Account","" \n' +
  '"Sep 03, 2026 6:30 PM","(*) Transfer","2000.00","  -  ","HSBC Salary Account->HSBC Live+ Card","" \n' +
  '"Sep 04, 2026 8:00 AM","(-) Expense","300.00","Health","SBI Savings Account","" \n' +
  '"Sep 31, 2026 8:00 AM","(-) Expense","1.00","Health","SBI Savings Account","" \n';

async function load(text = FILE) {
  const { rows, problems } = readMyMoneyCsv(text);
  const accounts = await db.accounts.toArray();
  const categories = (await db.categories.toArray()).sort((a, b) => a.order - b.order);
  const { importMemory } = await getSettings(db);
  const summary = summarizeFile(rows, accounts, categories, importMemory);
  return { rows, problems, summary, choices: defaultChoices(summary) };
}

describe('runImport', () => {
  beforeEach(async () => {
    await db.open();
    await createAccount(db, {
      name: 'SBI Savings Account',
      type: 'savings',
      openingBalance: 4830000,
      icon: 'safe',
      color: '#0F766E',
    });
  });

  it('previews counts and balances without saving', async () => {
    const { rows, problems, summary, choices } = await load();
    expect(problems.map((p) => p.line)).toEqual([6]);
    const preview = await previewImport(db, rows, summary, choices);
    expect(preview.drafts).toHaveLength(4);
    expect(preview.newAccounts).toEqual([
      {
        key: 'hsbc live+ card',
        name: 'HSBC Live+ Card',
        type: 'credit_card',
        icon: 'card',
        color: '#BE185D',
      },
      {
        key: 'hsbc salary account',
        name: 'HSBC Salary Account',
        type: 'bank',
        icon: 'bank',
        color: '#1D4ED8',
      },
    ]);
    expect(preview.newCategories).toEqual([
      { key: 'income|grants', name: 'Grants', kind: 'income', icon: 'dots', color: '#475569' },
    ]);
    expect(preview.balances.map((b) => [b.name, b.isNew, b.before, b.after])).toEqual([
      ['HSBC Live+ Card', true, 0, 187950],
      ['HSBC Salary Account', true, 0, 300000],
      ['SBI Savings Account', false, 4830000, 4800000],
    ]);
    expect(await db.records.count()).toBe(0);
  });

  it('saves records, new accounts at ₹0.00 and new categories, then skips them the second time', async () => {
    const first = await load();
    const result = await runImport(db, first.rows, first.summary, first.choices);
    expect(result).toEqual({
      added: 4,
      duplicates: 0,
      problems: [],
      accountsCreated: 2,
      categoriesCreated: 1,
    });

    const accounts = await db.accounts.toArray();
    const byName = Object.fromEntries(accounts.map((a) => [a.name, a]));
    expect(byName['HSBC Live+ Card']).toMatchObject({
      type: 'credit_card',
      openingBalance: 0,
      balance: 187950,
      icon: 'card',
    });
    expect(byName['HSBC Salary Account']).toMatchObject({
      type: 'bank',
      openingBalance: 0,
      balance: 300000,
    });
    expect(byName['SBI Savings Account']?.balance).toBe(4800000);
    const grants = (await db.categories.toArray()).find((c) => c.name === 'Grants');
    expect(grants).toMatchObject({
      kind: 'income',
      icon: 'dots',
      color: '#475569',
      archived: false,
    });
    expect(await db.records.count()).toBe(4);

    const again = await load();
    expect(again.summary.accounts.every((a) => a.found)).toBe(true);
    const second = await runImport(db, again.rows, again.summary, again.choices);
    expect(second).toEqual({
      added: 0,
      duplicates: 4,
      problems: [],
      accountsCreated: 0,
      categoriesCreated: 0,
    });
    expect(await db.records.count()).toBe(4);
    expect(
      (await db.accounts.toArray()).find((a) => a.name === 'SBI Savings Account')?.balance,
    ).toBe(4800000);
  });

  it('imports its own export back as duplicates', async () => {
    const first = await load();
    await runImport(db, first.rows, first.summary, first.choices);
    const records = await db.records.toArray();
    const accounts = new Map((await db.accounts.toArray()).map((a) => [a.id, a]));
    const categories = new Map((await db.categories.toArray()).map((c) => [c.id, c]));
    const again = await load(writeMyMoneyCsv(records, accounts, categories));
    expect(again.problems).toEqual([]);
    const preview = await previewImport(db, again.rows, again.summary, again.choices);
    expect([preview.drafts.length, preview.duplicates]).toEqual([0, 4]);
  });

  it('saves nothing when a chosen category is gone', async () => {
    const { rows, summary, choices } = await load();
    choices.categories.set('income|grants', { kind: 'existing', id: 'missing' });
    await expect(runImport(db, rows, summary, choices)).rejects.toThrow('not found');
    expect(await db.records.count()).toBe(0);
    expect(await db.accounts.count()).toBe(1);
  });
});

it('blocks "->" in account names (plan M5-11)', async () => {
  await expect(
    createAccount(db, {
      name: 'A->B',
      type: 'bank',
      openingBalance: 0,
      icon: 'bank',
      color: '#0F766E',
    }),
  ).rejects.toThrow('->');
});

describe('import memory (plan M5-17)', () => {
  beforeEach(async () => {
    await db.open();
  });

  it('starts the next import on the choices saved last time', async () => {
    const first = await load();
    const health = (await db.categories.toArray()).find(
      (c) => c.name === 'Health' && c.kind === 'expense',
    );
    const gifts = (await db.categories.toArray()).find((c) => c.name === 'Gifts & donations');
    // Food -> Gifts & donations instead of the suggestion; Grants created new.
    first.choices.categories.set('expense|food', { kind: 'existing', id: gifts?.id ?? '' });
    await runImport(db, first.rows, first.summary, first.choices);
    expect((await getSettings(db)).importMemory.categories).toEqual({
      'expense|food': gifts?.id,
      'expense|health': health?.id,
    });

    const again = await load();
    expect(again.summary.categories.find((c) => c.key === 'expense|food')?.remembered?.id).toBe(
      gifts?.id,
    );
    expect(again.choices.categories.get('expense|food')).toEqual({
      kind: 'existing',
      id: gifts?.id,
    });
    const preview = await previewImport(db, again.rows, again.summary, again.choices);
    expect([preview.drafts.length, preview.duplicates]).toEqual([0, 4]);
  });

  it('forgets a match when the name is created new, and ignores deleted items', async () => {
    await setSetting(db, 'importMemory', {
      accounts: { 'hsbc live+ card': 'gone' },
      categories: { 'income|grants': 'gone-too' },
    });
    const first = await load();
    expect(first.summary.accounts.find((a) => a.key === 'hsbc live+ card')?.remembered).toBeNull();
    expect(first.choices.categories.get('income|grants')).toEqual({ kind: 'new' });
    await runImport(db, first.rows, first.summary, first.choices);
    const memory = (await getSettings(db)).importMemory;
    expect(memory.accounts['hsbc live+ card']).toBeUndefined();
    expect(memory.categories['income|grants']).toBeUndefined();
  });

  it('creates new items with the edited name, icon and color, and remembers renamed ones', async () => {
    const first = await load();
    first.choices.accounts.set('hsbc live+ card', {
      kind: 'new',
      type: 'credit_card',
      look: { name: ' Live+ Card ', icon: 'wallet', color: '#15803D' },
    });
    first.choices.categories.set('income|grants', {
      kind: 'new',
      look: { name: 'Grants', icon: 'gift', color: '#BE185D' },
    });
    await runImport(db, first.rows, first.summary, first.choices);
    const card = (await db.accounts.toArray()).find((a) => a.name === 'Live+ Card');
    expect([card?.icon, card?.color, card?.balance]).toEqual(['wallet', '#15803D', 187950]);
    const grants = (await db.categories.toArray()).find((c) => c.name === 'Grants');
    expect([grants?.icon, grants?.color]).toEqual(['gift', '#BE185D']);
    const memory = (await getSettings(db)).importMemory;
    expect(memory.accounts['hsbc live+ card']).toBe(card?.id); // renamed: remembered
    expect(memory.categories['income|grants']).toBeUndefined(); // same name: found next time
    const again = await load();
    expect(again.choices.accounts.get('hsbc live+ card')).toEqual({
      kind: 'existing',
      id: card?.id,
    });
  });

  it('refuses a new account without a name or with the transfer arrow', async () => {
    const first = await load();
    const look = { icon: 'bank', color: '#1D4ED8' };
    first.choices.accounts.set('hsbc live+ card', {
      kind: 'new',
      type: 'bank',
      look: { ...look, name: '  ' },
    });
    await expect(runImport(db, first.rows, first.summary, first.choices)).rejects.toThrow(
      'no name',
    );
    first.choices.accounts.set('hsbc live+ card', {
      kind: 'new',
      type: 'bank',
      look: { ...look, name: 'A->B' },
    });
    await expect(runImport(db, first.rows, first.summary, first.choices)).rejects.toThrow('->');
    expect(await db.records.count()).toBe(0);
  });

  it('refuses a badly shaped memory', async () => {
    await expect(setSetting(db, 'importMemory', { accounts: [] } as never)).rejects.toThrow();
  });
});

import { describe, expect, it } from 'vitest';
import type { Account, Budget, Category, MoneyRecord } from '../domain/types';
import { matchToDrive, mergeAll, type MergeInput } from './merge';
import { emptyData, SYNC_FORMAT, type DataSet, type DeviceFile } from './model';

const T = (minute: number) => new Date(Date.UTC(2026, 11, 13, 10, minute)).toISOString();

const account = (id: string, over: Partial<Account> = {}): Account => ({
  id,
  name: id,
  type: 'bank',
  currency: 'INR',
  openingBalance: 1000,
  balance: 0,
  icon: 'bank',
  color: '#000',
  order: 0,
  archived: false,
  updatedAt: T(0),
  ...over,
});
const category = (id: string, over: Partial<Category> = {}): Category => ({
  id,
  kind: 'expense',
  name: id,
  icon: 'food',
  color: '#000',
  order: 0,
  archived: false,
  inGrid: true,
  updatedAt: T(0),
  ...over,
});
const expense = (id: string, over: Partial<MoneyRecord> = {}): MoneyRecord =>
  ({
    id,
    type: 'expense',
    amount: 100,
    accountId: 'a1',
    categoryId: 'c1',
    dateTime: T(0),
    note: '',
    updatedAt: T(0),
    ...over,
  }) as MoneyRecord;
const budget = (id: string, over: Partial<Budget> = {}): Budget => ({
  id,
  month: '2026-12',
  categoryId: 'c1',
  limit: 500,
  updatedAt: T(0),
  ...over,
});

const data = (over: Partial<DataSet> = {}): DataSet => ({
  ...emptyData(),
  accounts: [account('a1')],
  categories: [category('c1')],
  ...over,
});
const device = (deviceId: string, d: DataSet, deletions: DeviceFile['deletions'] = []) => ({
  format: SYNC_FORMAT,
  deviceId,
  syncedAt: T(30),
  data: d,
  deletions,
});
const merge = (over: Partial<MergeInput>) =>
  mergeAll({
    local: data(),
    localDeletions: [],
    lastSyncAt: T(5),
    appliedBaseAt: null,
    remotes: [],
    base: null,
    now: T(30),
    ...over,
  });

describe('mergeAll', () => {
  it('keeps the later edit of each item', () => {
    const result = merge({
      local: data({ records: [expense('r1', { amount: 100, updatedAt: T(1) })] }),
      remotes: [device('b', data({ records: [expense('r1', { amount: 200, updatedAt: T(8) })] }))],
    });
    expect(result.data.records[0]?.amount).toBe(200);
    expect(result.conflicts).toEqual([]);
  });

  it('adds items from other devices and works out balances', () => {
    const result = merge({
      local: data({ records: [expense('r1', { amount: 100 })] }),
      remotes: [device('b', data({ records: [expense('r2', { amount: 250 })] }))],
    });
    expect(result.data.records.map((r) => r.id).sort()).toEqual(['r1', 'r2']);
    expect(result.data.accounts[0]?.balance).toBe(1000 - 350);
  });

  it('asks when both devices changed an item less than a minute apart', () => {
    const local = expense('r1', { amount: 450, updatedAt: T(10) });
    const remote = expense('r1', {
      amount: 540,
      updatedAt: new Date(Date.parse(T(10)) + 26_000).toISOString(),
    });
    const result = merge({
      local: data({ records: [local] }),
      remotes: [device('b', data({ records: [remote] }))],
    });
    expect(result.conflicts).toEqual([{ table: 'records', local, remote }]);
    expect(result.data.records[0]?.amount).toBe(450);
  });

  it('asks even when the other edit was made before this device’s last sync but not yet sent', () => {
    const result = merge({
      lastSyncAt: new Date(Date.parse(T(10)) + 50_000).toISOString(),
      local: data({ records: [expense('r1', { amount: 540, updatedAt: T(11) })] }),
      remotes: [
        device(
          'b',
          data({
            records: [
              expense('r1', {
                amount: 450,
                updatedAt: new Date(Date.parse(T(10)) + 40_000).toISOString(),
              }),
            ],
          }),
        ),
      ],
      seen: { b: T(8) },
    });
    expect(result.conflicts).toHaveLength(1);
  });

  it('does not ask about a version of the other device’s that was already seen here', () => {
    const result = merge({
      lastSyncAt: T(10),
      local: data({ records: [expense('r1', { amount: 540, updatedAt: T(11) })] }),
      remotes: [device('b', data({ records: [expense('r1', { amount: 450, updatedAt: T(9) })] }))],
      seen: { b: T(9) },
    });
    expect(result.conflicts).toEqual([]);
    expect(result.data.records[0]?.amount).toBe(540);
  });

  it('does not ask when the edits are a minute or more apart', () => {
    const result = merge({
      local: data({ records: [expense('r1', { amount: 450, updatedAt: T(10) })] }),
      remotes: [device('b', data({ records: [expense('r1', { amount: 540, updatedAt: T(11) })] }))],
    });
    expect(result.conflicts).toEqual([]);
    expect(result.data.records[0]?.amount).toBe(540);
  });

  it('does not ask when only the other device changed it since the last sync', () => {
    const result = merge({
      local: data({ records: [expense('r1', { amount: 450, updatedAt: T(4) })] }),
      remotes: [device('b', data({ records: [expense('r1', { amount: 540, updatedAt: T(6) })] }))],
    });
    expect(result.conflicts).toEqual([]);
    expect(result.data.records[0]?.amount).toBe(540);
  });

  it('keeps this device’s version while a choice is waiting', () => {
    const result = merge({
      local: data({ records: [expense('r1', { amount: 450, updatedAt: T(4) })] }),
      remotes: [device('b', data({ records: [expense('r1', { amount: 540, updatedAt: T(6) })] }))],
      waiting: new Set(['r1']),
    });
    expect(result.conflicts).toEqual([]);
    expect(result.data.records[0]?.amount).toBe(450);
  });

  it('deletes everywhere what any device deleted, and counts edits that were lost', () => {
    const result = merge({
      local: data({ records: [expense('r1', { updatedAt: T(9) }), expense('r2')] }),
      remotes: [
        device('b', data({ records: [expense('r2')] }), [
          { id: 'r1', table: 'records', deletedAt: T(7) },
        ]),
      ],
    });
    expect(result.data.records.map((r) => r.id)).toEqual(['r2']);
    expect(result.editedButDeleted).toBe(1);
    expect(result.deletions.map((d) => d.id)).toEqual(['r1']);
  });

  it('tells about an edit already sent that the deleting device hadn’t seen', () => {
    const result = merge({
      lastSyncAt: T(12),
      local: data({ records: [expense('r1', { updatedAt: T(9) })] }),
      remotes: [
        device('b', data(), [{ id: 'r1', table: 'records', deletedAt: T(10), version: T(1) }]),
      ],
    });
    expect(result.data.records).toEqual([]);
    expect(result.editedButDeleted).toBe(1);
  });

  it('says nothing when the deleting device had seen the edit', () => {
    const result = merge({
      lastSyncAt: T(5),
      local: data({ records: [expense('r1', { updatedAt: T(9) })] }),
      remotes: [
        device('b', data(), [{ id: 'r1', table: 'records', deletedAt: T(10), version: T(9) }]),
      ],
    });
    expect(result.editedButDeleted).toBe(0);
  });

  it('a device that still has a deleted item cannot bring it back', () => {
    const result = merge({
      local: data({ records: [expense('r1')] }),
      localDeletions: [{ id: 'r1', table: 'records', deletedAt: T(6) }],
      remotes: [device('b', data({ records: [expense('r1', { updatedAt: T(1) })] }))],
    });
    expect(result.data.records).toEqual([]);
    expect(result.editedButDeleted).toBe(0);
  });

  it('keeps an account another device deleted while a record still uses it', () => {
    const result = merge({
      local: data({ records: [expense('r1')] }),
      remotes: [device('b', data(), [{ id: 'a1', table: 'accounts', deletedAt: T(7) }])],
    });
    expect(result.data.accounts.map((a) => a.id)).toEqual(['a1']);
  });

  it('keeps one budget per category and month, and notes the other as deleted', () => {
    const result = merge({
      local: data({ budgets: [budget('b1', { limit: 500, updatedAt: T(6) })] }),
      remotes: [device('b', data({ budgets: [budget('b2', { limit: 900, updatedAt: T(8) })] }))],
    });
    expect(result.data.budgets.map((b) => b.id)).toEqual(['b2']);
    expect(result.deletions).toEqual([{ id: 'b1', table: 'budgets', deletedAt: T(30) }]);
  });

  it('syncs only the shared settings', () => {
    const result = merge({
      local: data({
        settings: [
          { key: 'budgetRollover', value: false, updatedAt: T(1) },
          { key: 'theme', value: 'dark', updatedAt: T(9) },
        ],
      }),
      remotes: [
        device('b', data({ settings: [{ key: 'budgetRollover', value: true, updatedAt: T(8) }] })),
      ],
    });
    expect(result.data.settings).toEqual([{ key: 'budgetRollover', value: true, updatedAt: T(8) }]);
  });

  it('starts again from a new base, keeping only later changes', () => {
    const base = { format: SYNC_FORMAT, baseAt: T(20), data: data({ records: [expense('r1')] }) };
    const result = merge({
      local: data({
        records: [expense('r2', { updatedAt: T(10) }), expense('r3', { updatedAt: T(21) })],
      }),
      localDeletions: [{ id: 'r1', table: 'records', deletedAt: T(15) }],
      remotes: [device('b', data({ records: [expense('r4', { updatedAt: T(12) })] }))],
      base,
    });
    expect(result.data.records.map((r) => r.id).sort()).toEqual(['r1', 'r3']);
    expect(result.appliedBaseAt).toBe(T(20));
  });

  it('forgets delete notes after 90 days', () => {
    const old = new Date(Date.parse(T(30)) - 91 * 24 * 3600 * 1000).toISOString();
    const result = merge({ localDeletions: [{ id: 'x', table: 'records', deletedAt: old }] });
    expect(result.deletions).toEqual([]);
  });
});

describe('matchToDrive', () => {
  it('joins accounts and categories by name and keeps a shared record once', () => {
    const drive = data({ records: [expense('r1', { note: 'Tea' })] });
    const local = {
      ...emptyData(),
      accounts: [account('x1', { name: ' A1 ' })],
      categories: [category('y1', { name: 'c1' }), category('y2', { name: 'Fuel' })],
      records: [
        expense('s1', { accountId: 'x1', categoryId: 'y1', note: 'Tea' }),
        expense('s2', { accountId: 'x1', categoryId: 'y2' }),
      ],
      budgets: [budget('b1', { categoryId: 'y1' })],
    };
    const matched = matchToDrive(local, drive);
    expect(matched.accounts).toEqual([]);
    expect(matched.categories.map((c) => c.id)).toEqual(['y2']);
    expect(matched.records).toEqual([expense('s2', { accountId: 'a1', categoryId: 'y2' })]);
    expect(matched.budgets[0]?.categoryId).toBe('c1');
  });
});

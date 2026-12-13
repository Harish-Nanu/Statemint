import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { testDb } from '../test/db';
import { createAccount } from '../db/accounts';
import { listCategories } from '../db/categories';
import type { StatemintDB } from '../db/database';
import { addRecord, deleteRecord, updateRecord } from '../db/records';
import {
  listSnapshots,
  othersChanged,
  readState,
  resolveConflict,
  restoreSnapshot,
  syncOnce,
} from './engine';
import { MemoryStore } from './store';

function must<T>(value: T | undefined | null): T {
  if (value === undefined || value === null) throw new Error('missing');
  return value;
}

const tick = () => new Promise((r) => setTimeout(r, 3));

let a: StatemintDB;
let b: StatemintDB;
let drive: MemoryStore;
beforeEach(async () => {
  a = testDb();
  b = testDb();
  await Promise.all([a.open(), b.open()]);
  drive = new MemoryStore();
});
afterEach(async () => {
  await Promise.all([a.delete(), b.delete()]);
});

async function spend(db: StatemintDB, amount: number, note = '') {
  const account =
    (await db.accounts.toCollection().first()) ??
    (await createAccount(db, {
      name: 'Cash',
      type: 'cash',
      openingBalance: 10_000,
      icon: 'cash',
      color: '#000',
    }));
  const food = (await listCategories(db)).find((c) => c.name === 'Food & dining');
  return addRecord(db, {
    type: 'expense',
    amount,
    accountId: account.id,
    categoryId: must(food).id,
    dateTime: new Date(Date.UTC(2026, 11, 13, 9)).toISOString(),
    note,
  });
}

const amounts = async (db: StatemintDB) =>
  (await db.records.toArray()).map((r) => r.amount).sort((x, y) => x - y);

describe('syncOnce', () => {
  it('a new device takes Drive’s data without doubling the default categories', async () => {
    await spend(a, 450);
    expect((await syncOnce(a, drive)).kind).toBe('synced');
    expect((await syncOnce(b, drive)).kind).toBe('synced');
    expect(await amounts(b)).toEqual([450]);
    expect(await b.categories.count()).toBe(await a.categories.count());
    expect((await b.accounts.toArray())[0]?.balance).toBe(10_000 - 450);
  });

  it('carries edits and deletes both ways', async () => {
    const r1 = await spend(a, 100);
    await spend(a, 200);
    await syncOnce(a, drive);
    await syncOnce(b, drive);
    await tick();
    const onB = must(await b.records.get(r1.id));
    await updateRecord(b, r1.id, {
      ...onB,
      type: 'expense',
      categoryId: (onB as { categoryId: string }).categoryId,
      amount: 150,
    });
    await syncOnce(b, drive);
    expect(await othersChanged(drive, await readState(a))).toBe(true);
    await syncOnce(a, drive);
    expect(await amounts(a)).toEqual([150, 200]);
    expect((await a.accounts.toArray())[0]?.balance).toBe(10_000 - 350);

    await deleteRecord(a, r1.id);
    await syncOnce(a, drive);
    await syncOnce(b, drive);
    expect(await amounts(b)).toEqual([200]);
    expect(await othersChanged(drive, await readState(b))).toBe(false);
  });

  it('asks when both sides have records, and merging keeps a shared record once', async () => {
    await spend(a, 100, 'same');
    await spend(b, 100, 'same');
    await spend(b, 300);
    await syncOnce(a, drive);
    expect(await syncOnce(b, drive)).toEqual({ kind: 'ask', deviceRecords: 2, driveRecords: 1 });
    await syncOnce(b, drive, { choice: 'merge' });
    await syncOnce(a, drive);
    expect(await amounts(a)).toEqual([100, 300]);
    expect(await a.accounts.count()).toBe(1);
    expect(await a.categories.count()).toBe(await b.categories.count());
  });

  it('"keep this device’s data" replaces every device’s, and keeps the day’s copy', async () => {
    await spend(a, 100);
    await syncOnce(a, drive);
    await spend(b, 300);
    await syncOnce(b, drive, { choice: 'device' });
    await syncOnce(a, drive);
    expect(await amounts(a)).toEqual([300]);
    const days = await listSnapshots(drive);
    expect(days).toHaveLength(1);
    expect(days[0]?.records).toBe(1);
  });

  it('asks which version when both devices change a record at the same time', async () => {
    const r1 = await spend(a, 100);
    await syncOnce(a, drive);
    await syncOnce(b, drive);
    await tick();
    const edit = async (db: StatemintDB, amount: number) => {
      const r = (await db.records.get(r1.id)) as { categoryId: string };
      await updateRecord(db, r1.id, { ...r1, type: 'expense', categoryId: r.categoryId, amount });
    };
    await edit(a, 450);
    await edit(b, 540);
    await syncOnce(a, drive);
    const outcome = await syncOnce(b, drive);
    expect(outcome.kind === 'synced' && outcome.conflicts.length).toBe(1);
    expect(await amounts(b)).toEqual([540]);
    expect((await readState(b)).waiting).toHaveLength(1);

    // Still waiting: another sync doesn't decide on its own.
    await syncOnce(b, drive);
    expect(await amounts(b)).toEqual([540]);

    if (outcome.kind !== 'synced') throw new Error('expected a sync');
    await tick();
    await resolveConflict(b, must(outcome.conflicts[0]), 'remote');
    expect((await readState(b)).waiting).toEqual([]);
    await syncOnce(b, drive);
    await syncOnce(a, drive);
    expect(await amounts(a)).toEqual([450]);
    expect(await amounts(b)).toEqual([450]);
  });

  it('says when a record edited here was deleted on another device', async () => {
    const r1 = await spend(a, 100);
    await syncOnce(a, drive);
    await syncOnce(b, drive);
    await tick();
    await deleteRecord(a, r1.id);
    await syncOnce(a, drive);
    await tick();
    const r = (await b.records.get(r1.id)) as { categoryId: string };
    await updateRecord(b, r1.id, { ...r1, type: 'expense', categoryId: r.categoryId, amount: 999 });
    const outcome = await syncOnce(b, drive);
    expect(outcome).toEqual({ kind: 'synced', conflicts: [], editedButDeleted: 1 });
    expect(await amounts(b)).toEqual([]);
  });

  it('restoring a day puts every device back to it', async () => {
    await spend(a, 100);
    await syncOnce(a, drive, { now: new Date(Date.UTC(2026, 11, 12, 12)) });
    await syncOnce(b, drive);
    await spend(a, 200);
    await syncOnce(a, drive);
    const day = must((await listSnapshots(drive)).find((d) => d.day === '2026-12-12'));
    await restoreSnapshot(b, drive, day.file);
    expect(await amounts(b)).toEqual([100]);
    await syncOnce(a, drive);
    expect(await amounts(a)).toEqual([100]);
  });

  it('writes records.csv', async () => {
    await spend(a, 12_345, 'Tea');
    await syncOnce(a, drive);
    const csv = must((await drive.list('root')).find((f) => f.name === 'records.csv'));
    expect(await drive.read(csv)).toContain('123.45');
  });
});

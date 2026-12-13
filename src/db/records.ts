import { recordChangeEffect } from '../domain/balances';
import { MAX_PAISE } from '../domain/money';
import type { MoneyRecord, Paise, UtcIso } from '../domain/types';
import { isUtcIso, nowUtc } from '../domain/time';
import type { StatemintDB } from './database';
import { invalid, notFound } from './errors';
import { noteDeleted } from './deletions';
import { newId } from './ids';

interface RecordInputBase {
  amount: Paise;
  accountId: string;
  dateTime: UtcIso;
  note?: string;
}

export type RecordInput =
  | (RecordInputBase & { type: 'expense' | 'income'; categoryId: string })
  | (RecordInputBase & { type: 'transfer'; toAccountId: string });

async function buildRecord(db: StatemintDB, id: string, input: RecordInput): Promise<MoneyRecord> {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > MAX_PAISE) {
    throw invalid('Amount must be more than zero');
  }
  if (!isUtcIso(input.dateTime)) throw invalid(`Not a UTC date-time: ${input.dateTime}`);
  if (!(await db.accounts.get(input.accountId))) throw notFound('Account', input.accountId);

  const base = {
    id,
    amount: input.amount,
    accountId: input.accountId,
    dateTime: input.dateTime,
    note: input.note?.trim() ?? '',
    updatedAt: nowUtc(),
  };

  if (input.type === 'transfer') {
    if (input.toAccountId === input.accountId) throw invalid('Transfer to the same account');
    if (!(await db.accounts.get(input.toAccountId))) throw notFound('Account', input.toAccountId);
    return { ...base, type: 'transfer', toAccountId: input.toAccountId };
  }

  const category = await db.categories.get(input.categoryId);
  if (!category) throw notFound('Category', input.categoryId);
  if (category.kind !== input.type) {
    throw invalid(`A ${input.type} needs a ${input.type} category`);
  }
  return { ...base, type: input.type, categoryId: input.categoryId };
}

async function applyToBalances(
  db: StatemintDB,
  before: MoneyRecord | undefined,
  after: MoneyRecord | undefined,
): Promise<void> {
  // The balance follows from the records, so moving it is not an edit of the account:
  // updatedAt stays, and sync doesn't see a change on both devices (plan N1-2).
  for (const [accountId, delta] of recordChangeEffect(before, after)) {
    const account = await db.accounts.get(accountId);
    if (!account) throw notFound('Account', accountId);
    await db.accounts.update(accountId, { balance: account.balance + delta });
  }
}

/** Saves a new record and updates the balances it affects, all or nothing. */
export async function addRecord(db: StatemintDB, input: RecordInput): Promise<MoneyRecord> {
  return db.transaction('rw', db.records, db.accounts, db.categories, async () => {
    const record = await buildRecord(db, newId(), input);
    await db.records.add(record);
    await applyToBalances(db, undefined, record);
    return record;
  });
}

/** Replaces a record; balances lose the old record's effect and gain the new one's. */
export async function updateRecord(
  db: StatemintDB,
  id: string,
  input: RecordInput,
): Promise<MoneyRecord> {
  return db.transaction('rw', db.records, db.accounts, db.categories, async () => {
    const before = await db.records.get(id);
    if (!before) throw notFound('Record', id);
    const after = await buildRecord(db, id, input);
    await db.records.put(after);
    await applyToBalances(db, before, after);
    return after;
  });
}

/** Removes a record and reverses its effect on balances. Returns what was deleted. */
export async function deleteRecord(db: StatemintDB, id: string): Promise<MoneyRecord> {
  return db.transaction('rw', db.records, db.accounts, db.deletions, async () => {
    const record = await db.records.get(id);
    if (!record) throw notFound('Record', id);
    await db.records.delete(id);
    await noteDeleted(db, 'records', [id], record.updatedAt);
    await applyToBalances(db, record, undefined);
    return record;
  });
}

/** Records with start <= dateTime < end, newest first. */
export async function listRecordsBetween(
  db: StatemintDB,
  start: UtcIso,
  end: UtcIso,
): Promise<MoneyRecord[]> {
  const records = await db.records.where('dateTime').between(start, end, true, false).toArray();
  return records.reverse();
}

/** Every record that moves money in or out of an account at or after `start`. */
export async function listAccountRecordsFrom(
  db: StatemintDB,
  accountId: string,
  start: UtcIso,
): Promise<MoneyRecord[]> {
  const [out, incoming] = await Promise.all([
    db.records.where('accountId').equals(accountId).toArray(),
    db.records.where('toAccountId').equals(accountId).toArray(),
  ]);
  const byId = new Map<string, MoneyRecord>();
  for (const r of [...out, ...incoming]) if (r.dateTime >= start) byId.set(r.id, r);
  return [...byId.values()];
}

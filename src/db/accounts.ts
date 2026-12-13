import { MAX_PAISE } from '../domain/money';
import { computeBalance } from '../domain/balances';
import { ACCOUNT_TYPES, type Account, type AccountType, type Paise } from '../domain/types';
import { nowUtc } from '../domain/time';
import type { StatemintDB } from './database';
import { RuleError, invalid, notFound } from './errors';
import { noteDeleted } from './deletions';
import { newId } from './ids';

export interface AccountInput {
  name: string;
  type: AccountType;
  openingBalance: Paise;
  icon: string;
  color: string;
}

function checkAccountInput(input: Partial<AccountInput>): void {
  if (input.name !== undefined && input.name.trim() === '') throw invalid('Account name is empty');
  // CSV export writes a transfer's accounts as "From->To" (plan M5-11).
  if (input.name?.includes('->')) throw invalid('Account name cannot contain "->"');
  if (input.type !== undefined && !ACCOUNT_TYPES.includes(input.type)) {
    throw invalid(`Unknown account type: ${input.type}`);
  }
  if (
    input.openingBalance !== undefined &&
    (!Number.isSafeInteger(input.openingBalance) || Math.abs(input.openingBalance) > MAX_PAISE)
  ) {
    throw invalid('Opening balance must be a whole number of paise');
  }
}

export async function listAccounts(
  db: StatemintDB,
  { includeArchived = false } = {},
): Promise<Account[]> {
  const all = await db.accounts.toArray();
  return all.filter((a) => includeArchived || !a.archived).sort((a, b) => a.order - b.order);
}

export async function createAccount(db: StatemintDB, input: AccountInput): Promise<Account> {
  checkAccountInput(input);
  return db.transaction('rw', db.accounts, async () => {
    const last = await db.accounts.toArray();
    const account: Account = {
      id: newId(),
      name: input.name.trim(),
      type: input.type,
      currency: 'INR',
      openingBalance: input.openingBalance,
      balance: input.openingBalance,
      icon: input.icon,
      color: input.color,
      order: last.reduce((max, a) => Math.max(max, a.order), -1) + 1,
      archived: false,
      updatedAt: nowUtc(),
    };
    await db.accounts.add(account);
    return account;
  });
}

/** Edits an account. Changing the opening balance moves the stored balance by the same amount. */
export async function updateAccount(
  db: StatemintDB,
  id: string,
  changes: Partial<AccountInput> & { order?: number },
): Promise<Account> {
  checkAccountInput(changes);
  return db.transaction('rw', db.accounts, async () => {
    const account = await db.accounts.get(id);
    if (!account) throw notFound('Account', id);
    const updated: Account = {
      ...account,
      ...changes,
      name: changes.name?.trim() ?? account.name,
      balance:
        account.balance +
        (changes.openingBalance ?? account.openingBalance) -
        account.openingBalance,
      updatedAt: nowUtc(),
    };
    await db.accounts.put(updated);
    return updated;
  });
}

export async function setAccountArchived(
  db: StatemintDB,
  id: string,
  archived: boolean,
): Promise<void> {
  const changed = await db.accounts.update(id, { archived, updatedAt: nowUtc() });
  if (!changed) throw notFound('Account', id);
}

export async function accountHasRecords(db: StatemintDB, id: string): Promise<boolean> {
  const [from, to] = await Promise.all([
    db.records.where('accountId').equals(id).count(),
    db.records.where('toAccountId').equals(id).count(),
  ]);
  return from + to > 0;
}

/** Deletes an account that has no records. An account with records can only be archived. */
export async function deleteAccount(db: StatemintDB, id: string): Promise<void> {
  await db.transaction('rw', db.accounts, db.records, db.deletions, async () => {
    if (!(await db.accounts.get(id))) throw notFound('Account', id);
    if (await accountHasRecords(db, id)) {
      throw new RuleError('ACCOUNT_HAS_RECORDS', 'This account has records; archive it instead');
    }
    await db.accounts.delete(id);
    await noteDeleted(db, 'accounts', [id]);
  });
}

/** Rebuilds the stored balance from the opening balance and all records. */
export async function recalculateBalance(db: StatemintDB, id: string): Promise<Paise> {
  return db.transaction('rw', db.accounts, db.records, async () => {
    const account = await db.accounts.get(id);
    if (!account) throw notFound('Account', id);
    const records = await db.records
      .where('accountId')
      .equals(id)
      .or('toAccountId')
      .equals(id)
      .toArray();
    const balance = computeBalance(account, records);
    if (balance !== account.balance) await db.accounts.update(id, { balance });
    return balance;
  });
}

export async function countAccountRecords(db: StatemintDB, id: string): Promise<number> {
  const [from, to] = await Promise.all([
    db.records.where('accountId').equals(id).count(),
    db.records.where('toAccountId').equals(id).count(),
  ]);
  return from + to;
}

/** Saves the user's order: each id gets its position in `ids` as its order. */
export async function reorderAccounts(db: StatemintDB, ids: readonly string[]): Promise<void> {
  const updatedAt = nowUtc();
  await db.transaction('rw', db.accounts, async () => {
    for (const [order, id] of ids.entries()) {
      const account = await db.accounts.get(id);
      if (account && account.order !== order) await db.accounts.update(id, { order, updatedAt });
    }
  });
}

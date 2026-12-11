import type { Account, MoneyRecord, Paise } from './types';

type BalanceFields = Pick<MoneyRecord, 'type' | 'amount' | 'accountId'> & {
  toAccountId?: string;
};

/** How one record changes account balances: accountId -> change in paise. */
export function recordEffect(record: BalanceFields): Map<string, Paise> {
  const effect = new Map<string, Paise>();
  const add = (accountId: string, delta: Paise) =>
    effect.set(accountId, (effect.get(accountId) ?? 0) + delta);

  switch (record.type) {
    case 'income':
      add(record.accountId, record.amount);
      break;
    case 'expense':
      add(record.accountId, -record.amount);
      break;
    case 'transfer':
      if (record.toAccountId === undefined) throw new Error('Transfer without toAccountId');
      add(record.accountId, -record.amount);
      add(record.toAccountId, record.amount);
      break;
  }
  return effect;
}

/**
 * Balance changes for adding (no `before`), deleting (no `after`) or editing a record.
 * Accounts whose balance does not change are left out.
 */
export function recordChangeEffect(
  before?: BalanceFields,
  after?: BalanceFields,
): Map<string, Paise> {
  const total = new Map<string, Paise>();
  const merge = (effect: Map<string, Paise>, factor: 1 | -1) => {
    for (const [id, delta] of effect) total.set(id, (total.get(id) ?? 0) + factor * delta);
  };
  if (before) merge(recordEffect(before), -1);
  if (after) merge(recordEffect(after), 1);
  for (const [id, delta] of total) if (delta === 0) total.delete(id);
  return total;
}

/** Balance worked out from scratch: opening balance plus the effect of every record. */
export function computeBalance(
  account: Pick<Account, 'id' | 'openingBalance'>,
  records: Iterable<BalanceFields>,
): Paise {
  let balance = account.openingBalance;
  for (const record of records) balance += recordEffect(record).get(account.id) ?? 0;
  return balance;
}

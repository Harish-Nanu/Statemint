import { ACCOUNT_TYPES, type Account, type AccountType, type Paise } from './types';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: 'Cash',
  bank: 'Bank',
  savings: 'Savings',
  investment: 'Investment',
  credit_card: 'Credit card',
  wallet: 'Wallet',
  other: 'Other',
};

export interface AccountGroup {
  type: AccountType;
  accounts: Account[];
  /** Sum of the group's balances. */
  subtotal: Paise;
}

function byOrder(a: Account, b: Account): number {
  return a.order - b.order;
}

/**
 * Active (not archived) accounts grouped by type, in the order of
 * ACCOUNT_TYPES, each group in the user's own order. Empty groups are left out.
 */
export function groupAccountsByType(accounts: readonly Account[]): AccountGroup[] {
  const active = accounts.filter((a) => !a.archived);
  return ACCOUNT_TYPES.map((type) => {
    const inGroup = active.filter((a) => a.type === type).sort(byOrder);
    return { type, accounts: inGroup, subtotal: inGroup.reduce((sum, a) => sum + a.balance, 0) };
  }).filter((g) => g.accounts.length > 0);
}

export function archivedAccounts(accounts: readonly Account[]): Account[] {
  return accounts.filter((a) => a.archived).sort(byOrder);
}

/** Net worth: the sum of all balances of accounts that are not archived. */
export function netWorth(accounts: readonly Account[]): Paise {
  return accounts.reduce((sum, a) => (a.archived ? sum : sum + a.balance), 0);
}

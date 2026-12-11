import { describe, expect, it } from 'vitest';
import { archivedAccounts, groupAccountsByType, netWorth } from './accounts';
import type { Account, AccountType } from './types';

let n = 0;
function account(type: AccountType, balance: number, extra: Partial<Account> = {}): Account {
  n += 1;
  return {
    id: `a${n}`,
    name: `Account ${n}`,
    type,
    currency: 'INR',
    openingBalance: balance,
    balance,
    icon: 'bank',
    color: '#0F766E',
    order: n,
    archived: false,
    updatedAt: '2026-12-11T00:00:00.000Z',
    ...extra,
  };
}

describe('groupAccountsByType', () => {
  it('groups in the fixed type order, keeps the user order inside a group and adds subtotals', () => {
    const card = account('credit_card', -45000);
    const sbi = account('bank', 48300, { order: 5 });
    const kotak = account('bank', 12000, { order: 2 });
    const cash = account('cash', 2450);
    const groups = groupAccountsByType([card, sbi, kotak, cash]);
    expect(groups.map((g) => g.type)).toEqual(['cash', 'bank', 'credit_card']);
    expect(groups[1]?.accounts.map((a) => a.id)).toEqual([kotak.id, sbi.id]);
    expect(groups.map((g) => g.subtotal)).toEqual([2450, 60300, -45000]);
  });

  it('leaves archived accounts out', () => {
    const old = account('bank', 500, { archived: true });
    expect(groupAccountsByType([old])).toEqual([]);
    expect(archivedAccounts([old, account('cash', 1)])).toEqual([old]);
  });
});

describe('netWorth', () => {
  it('adds active balances, negative ones included, and skips archived accounts', () => {
    const accounts = [
      account('bank', 100000),
      account('credit_card', -45000),
      account('savings', 999, { archived: true }),
    ];
    expect(netWorth(accounts)).toBe(55000);
  });

  it('counts an account again once it is unarchived', () => {
    const saved = account('savings', 999, { archived: true });
    expect(netWorth([saved])).toBe(0);
    expect(netWorth([{ ...saved, archived: false }])).toBe(999);
  });
});

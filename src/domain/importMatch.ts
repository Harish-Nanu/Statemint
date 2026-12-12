import { recordEffect } from './balances';
import type { ImportRow, RowProblem } from './mymoney';
import type {
  Account,
  AccountType,
  Category,
  CategoryKind,
  ImportMemory,
  MoneyRecord,
  Paise,
  RecordType,
  UtcIso,
} from './types';

/** Names are compared trimmed and ignoring upper/lower case. */
export function normName(name: string): string {
  return name.trim().toLowerCase();
}

/** Key for a category name in the file: the same name can be an expense and an income. */
export function categoryKey(kind: CategoryKind, name: string): string {
  return `${kind}|${normName(name)}`;
}

/** Type a new account starts with, guessed from its name; the person can change it. */
export function guessAccountType(name: string): AccountType {
  const n = normName(name);
  if (/\bcard\b/.test(n)) return 'credit_card';
  if (/\bcash\b/.test(n)) return 'cash';
  if (/\b(wallet|paytm)\b/.test(n)) return 'wallet';
  if (/\bsavings?\b/.test(n)) return 'savings';
  return 'bank';
}

/** Common meanings for names that share no words with a default category (plan M5-14). */
const SAME_MEANING: Record<string, string> = {
  beauty: 'personal care',
  clothing: 'shopping',
  home: 'rent',
  social: 'entertainment',
  cashback: 'refunds',
};

/** True when `inner` is in `outer` and starts a word there: "food" in "food & dining". */
function containsAtWordStart(outer: string, inner: string): boolean {
  let at = outer.indexOf(inner);
  while (at >= 0) {
    if (at === 0 || !/[\p{L}\p{N}]/u.test(outer[at - 1] ?? '')) return true;
    at = outer.indexOf(inner, at + 1);
  }
  return false;
}

/** A category of this type with the same name; archived ones count (plan M5-8). Active first. */
export function findCategory(
  categories: readonly Category[],
  kind: CategoryKind,
  name: string,
): Category | null {
  const n = normName(name);
  const same = categories.filter((c) => c.kind === kind && normName(c.name) === n);
  return same.find((c) => !c.archived) ?? same[0] ?? null;
}

/**
 * The closest active category of the same type for a name not found (plan M5-14):
 * one name contains the other at a word start, else a common meaning. Null if none.
 * `categories` must be in the person's order; the first match wins.
 */
export function suggestCategory(
  categories: readonly Category[],
  kind: CategoryKind,
  name: string,
): Category | null {
  const n = normName(name);
  if (n === '') return null;
  const pool = categories.filter((c) => c.kind === kind && !c.archived);
  const contains = pool.find((c) => {
    const cn = normName(c.name);
    return containsAtWordStart(cn, n) || containsAtWordStart(n, cn);
  });
  if (contains) return contains;
  const meaning = SAME_MEANING[n];
  return meaning ? (pool.find((c) => normName(c.name) === meaning) ?? null) : null;
}

export function findAccount(accounts: readonly Account[], name: string): Account | null {
  const n = normName(name);
  const same = accounts.filter((a) => normName(a.name) === n);
  return same.find((a) => !a.archived) ?? same[0] ?? null;
}

/** An account name in the file, with how it would be matched. */
export interface FileAccount {
  key: string;
  /** As first written in the file. */
  name: string;
  records: number;
  found: Account | null;
  /** The account this name was matched to in an earlier import, if it still exists. */
  remembered: Account | null;
}

/** A category name in the file (per type), with how it would be matched. */
export interface FileCategory {
  key: string;
  kind: CategoryKind;
  name: string;
  records: number;
  found: Category | null;
  suggestion: Category | null;
  /** The category this name was matched to in an earlier import, if it still exists. */
  remembered: Category | null;
}

export interface FileSummary {
  accounts: FileAccount[];
  categories: FileCategory[];
  counts: Record<RecordType, { records: number; amount: Paise }>;
  first: UtcIso | null;
  last: UtcIso | null;
}

const NO_MEMORY: ImportMemory = { accounts: {}, categories: {} };

/** What the file holds, and which names are already in Statemint or were matched before. */
export function summarizeFile(
  rows: readonly ImportRow[],
  accounts: readonly Account[],
  categories: readonly Category[],
  memory: ImportMemory = NO_MEMORY,
): FileSummary {
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const rememberedAccount = (key: string) => {
    const id = memory.accounts[key];
    return (id && accountById.get(id)) || null;
  };
  const rememberedCategory = (kind: CategoryKind, key: string) => {
    const id = memory.categories[key];
    const category = id ? categoryById.get(id) : undefined;
    return category && category.kind === kind ? category : null;
  };
  const fileAccounts = new Map<string, FileAccount>();
  const fileCategories = new Map<string, FileCategory>();
  const counts: FileSummary['counts'] = {
    expense: { records: 0, amount: 0 },
    income: { records: 0, amount: 0 },
    transfer: { records: 0, amount: 0 },
  };
  let first: UtcIso | null = null;
  let last: UtcIso | null = null;

  const countAccount = (name: string) => {
    const key = normName(name);
    const entry = fileAccounts.get(key) ?? {
      key,
      name,
      records: 0,
      found: findAccount(accounts, name),
      remembered: rememberedAccount(key),
    };
    entry.records++;
    fileAccounts.set(key, entry);
  };

  for (const row of rows) {
    counts[row.type].records++;
    counts[row.type].amount += row.amount;
    if (first === null || row.dateTime < first) first = row.dateTime;
    if (last === null || row.dateTime > last) last = row.dateTime;
    countAccount(row.account);
    if (row.type === 'transfer') {
      countAccount(row.toAccount);
    } else {
      const key = categoryKey(row.type, row.category);
      const found = findCategory(categories, row.type, row.category);
      const entry = fileCategories.get(key) ?? {
        key,
        kind: row.type,
        name: row.category,
        records: 0,
        found,
        suggestion: found ? null : suggestCategory(categories, row.type, row.category),
        remembered: rememberedCategory(row.type, key),
      };
      entry.records++;
      fileCategories.set(key, entry);
    }
  }

  const byRecords = <T extends { records: number; name: string }>(a: T, b: T) =>
    b.records - a.records || a.name.localeCompare(b.name);
  return {
    accounts: [...fileAccounts.values()].sort(byRecords),
    categories: [...fileCategories.values()].sort(byRecords),
    counts,
    first,
    last,
  };
}

/** Name, icon and color picked for an account or category the import creates. */
export interface NewLook {
  name: string;
  icon: string;
  color: string;
}

/** What happens to an account name in the file; `look` is set once the user edits it. */
export type AccountChoice =
  { kind: 'new'; type: AccountType; look?: NewLook } | { kind: 'existing'; id: string };

/** What happens to a category name in the file (plan M5-13). */
export type CategoryChoice = { kind: 'new'; look?: NewLook } | { kind: 'existing'; id: string };

export interface ImportChoices {
  accounts: Map<string, AccountChoice>;
  categories: Map<string, CategoryChoice>;
}

/**
 * The choices each name starts on: what it was matched to last time (plan M5-17), else
 * the same name, else the suggestion, else Create new.
 */
export function defaultChoices(summary: FileSummary): ImportChoices {
  return {
    accounts: new Map(
      summary.accounts.map((a): [string, AccountChoice] => {
        const pick = a.remembered ?? a.found;
        return [
          a.key,
          pick
            ? { kind: 'existing', id: pick.id }
            : { kind: 'new', type: guessAccountType(a.name) },
        ];
      }),
    ),
    categories: new Map(
      summary.categories.map((c): [string, CategoryChoice] => {
        const pick = c.remembered ?? c.found ?? c.suggestion;
        return [c.key, pick ? { kind: 'existing', id: pick.id } : { kind: 'new' }];
      }),
    ),
  };
}

/**
 * Memory after an import is saved: names matched to an existing item remember it;
 * names created new forget any old match, since the same name is found next time,
 * unless the new item was renamed: `created` (key -> id) remembers those.
 */
export function rememberChoices(
  memory: ImportMemory,
  choices: ImportChoices,
  created: ReadonlyMap<string, string> = new Map(),
): ImportMemory {
  const update = (
    old: Record<string, string>,
    picked: Map<string, AccountChoice | CategoryChoice>,
  ): Record<string, string> => {
    const next = new Map(Object.entries(old));
    for (const [key, choice] of picked) {
      const id = choice.kind === 'existing' ? choice.id : created.get(key);
      if (id) next.set(key, id);
      else next.delete(key);
    }
    return Object.fromEntries(next);
  };
  return {
    accounts: update(memory.accounts, choices.accounts),
    categories: update(memory.categories, choices.categories),
  };
}

/** Prefix of a placeholder id for an account or category the import will create. */
export const NEW_REF = 'new:';

/** A record to add, before new accounts and categories have ids (they use NEW_REF ids). */
export type RecordDraft = (MoneyRecord extends infer R
  ? R extends MoneyRecord
    ? Omit<R, 'id' | 'updatedAt'>
    : never
  : never) & { line: number };

/** Turns rows into records using the choices. Transfers that end up on one account are problems. */
export function resolveRows(
  rows: readonly ImportRow[],
  choices: ImportChoices,
): { drafts: RecordDraft[]; problems: RowProblem[] } {
  const accountRef = (name: string) => {
    const key = normName(name);
    const choice = choices.accounts.get(key);
    return !choice || choice.kind === 'new' ? `${NEW_REF}${key}` : choice.id;
  };
  const drafts: RecordDraft[] = [];
  const problems: RowProblem[] = [];
  for (const row of rows) {
    const base = {
      line: row.line,
      amount: row.amount,
      accountId: accountRef(row.account),
      dateTime: row.dateTime,
      note: row.note,
    };
    if (row.type === 'transfer') {
      const toAccountId = accountRef(row.toAccount);
      if (toAccountId === base.accountId) {
        problems.push({
          line: row.line,
          message: `Transfer from ${row.account} to ${row.toAccount}: both are now the same account`,
        });
        continue;
      }
      drafts.push({ ...base, type: 'transfer', toAccountId });
    } else {
      const key = categoryKey(row.type, row.category);
      const choice = choices.categories.get(key);
      const categoryId = !choice || choice.kind === 'new' ? `${NEW_REF}${key}` : choice.id;
      drafts.push({ ...base, type: row.type, categoryId });
    }
  }
  return { drafts, problems };
}

type KeyFields = Pick<MoneyRecord, 'dateTime' | 'type' | 'amount' | 'accountId' | 'note'> & {
  categoryId?: string;
  toAccountId?: string;
};

/** Records with the same key are the same record (plan M5-5). */
export function duplicateKey(r: KeyFields): string {
  return [
    r.dateTime,
    r.type,
    r.amount,
    r.categoryId ?? '',
    r.accountId,
    r.toAccountId ?? '',
    r.note.trim(),
  ].join('|');
}

/**
 * Drops drafts already in Statemint. Each existing record cancels one draft, so two
 * identical rows in the file with one already saved still add one.
 */
export function dropDuplicates<T extends KeyFields>(
  drafts: readonly T[],
  existing: Iterable<KeyFields>,
): { kept: T[]; duplicates: number } {
  const saved = new Map<string, number>();
  for (const r of existing) {
    const key = duplicateKey(r);
    saved.set(key, (saved.get(key) ?? 0) + 1);
  }
  const kept: T[] = [];
  let duplicates = 0;
  for (const d of drafts) {
    const key = duplicateKey(d);
    const left = saved.get(key) ?? 0;
    if (left > 0) {
      saved.set(key, left - 1);
      duplicates++;
    } else {
      kept.push(d);
    }
  }
  return { kept, duplicates };
}

/** Summed balance changes of many records: account id (or NEW_REF id) -> paise. */
export function totalEffect(drafts: readonly RecordDraft[]): Map<string, Paise> {
  const total = new Map<string, Paise>();
  for (const d of drafts) {
    for (const [id, delta] of recordEffect(d)) total.set(id, (total.get(id) ?? 0) + delta);
  }
  return total;
}

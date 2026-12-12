import {
  NEW_REF,
  dropDuplicates,
  rememberChoices,
  resolveRows,
  totalEffect,
  type FileSummary,
  type ImportChoices,
  type RecordDraft,
} from '../domain/importMatch';
import type { ImportRow, RowProblem } from '../domain/mymoney';
import type {
  Account,
  AccountType,
  Category,
  CategoryKind,
  MoneyRecord,
  Paise,
} from '../domain/types';
import { nowUtc } from '../domain/time';
import { DEFAULT_ACCOUNT_ICON } from '../ui/icons';
import type { StatemintDB } from './database';
import { invalid, notFound } from './errors';
import { newId } from './ids';
import { settleGrid } from './categories';
import { getSettings, setSetting } from './settings';

/** Icon and color of a category the import creates (Other icon, slate). */
export const NEW_CATEGORY_LOOK = { icon: 'dots', color: '#475569' } as const;

/** Color of an account the import creates, by type. */
const NEW_ACCOUNT_COLOR: Partial<Record<AccountType, string>> = {
  bank: '#1D4ED8',
  credit_card: '#BE185D',
  savings: '#0F766E',
};

export interface BalanceAfter {
  id: string;
  name: string;
  type: AccountType;
  isNew: boolean;
  before: Paise;
  after: Paise;
}

export interface ImportPreview {
  /** Records that will be added. */
  drafts: RecordDraft[];
  /** Rows skipped because the same record is already in Statemint (plan M5-5). */
  duplicates: number;
  /** Rows skipped because of the choices, e.g. a transfer now between one account. */
  problems: RowProblem[];
  newAccounts: { key: string; name: string; type: AccountType }[];
  newCategories: { key: string; name: string; kind: CategoryKind }[];
  balances: BalanceAfter[];
}

async function buildPreview(
  db: StatemintDB,
  rows: readonly ImportRow[],
  summary: FileSummary,
  choices: ImportChoices,
): Promise<ImportPreview> {
  const { drafts, problems } = resolveRows(rows, choices);

  const existing =
    summary.first && summary.last
      ? await db.records
          .where('dateTime')
          .between(summary.first, summary.last, true, true)
          .toArray()
      : [];
  const { kept, duplicates } = dropDuplicates(drafts, existing);

  const used = new Set<string>();
  for (const d of kept) {
    used.add(d.accountId);
    if (d.type === 'transfer') used.add(d.toAccountId);
    else used.add(d.categoryId);
  }

  const newAccounts = summary.accounts.flatMap((a) => {
    const choice = choices.accounts.get(a.key);
    return choice?.kind === 'new' && used.has(NEW_REF + a.key)
      ? [{ key: a.key, name: a.name, type: choice.type }]
      : [];
  });
  const newCategories = summary.categories.flatMap((c) =>
    choices.categories.get(c.key)?.kind === 'new' && used.has(NEW_REF + c.key)
      ? [{ key: c.key, name: c.name, kind: c.kind }]
      : [],
  );

  const effect = totalEffect(kept);
  const balances: BalanceAfter[] = [];
  for (const a of newAccounts) {
    const id = NEW_REF + a.key;
    balances.push({
      id,
      name: a.name,
      type: a.type,
      isNew: true,
      before: 0,
      after: effect.get(id) ?? 0,
    });
  }
  for (const [id, delta] of effect) {
    if (id.startsWith(NEW_REF)) continue;
    const account = await db.accounts.get(id);
    if (!account) throw notFound('Account', id);
    balances.push({
      id,
      name: account.name,
      type: account.type,
      isNew: false,
      before: account.balance,
      after: account.balance + delta,
    });
  }
  return { drafts: kept, duplicates, problems, newAccounts, newCategories, balances };
}

/** What the import would do with these choices. Saves nothing. */
export async function previewImport(
  db: StatemintDB,
  rows: readonly ImportRow[],
  summary: FileSummary,
  choices: ImportChoices,
): Promise<ImportPreview> {
  return db.transaction('r', db.records, db.accounts, () =>
    buildPreview(db, rows, summary, choices),
  );
}

export interface ImportResult {
  added: number;
  duplicates: number;
  problems: RowProblem[];
  accountsCreated: number;
  categoriesCreated: number;
}

/**
 * Saves the import in one transaction (plan M5-2): new accounts (opening balance 0,
 * plan M5-4), new categories, the records, the balance changes and the choices to
 * start on next time (plan M5-17). All or nothing.
 */
export async function runImport(
  db: StatemintDB,
  rows: readonly ImportRow[],
  summary: FileSummary,
  choices: ImportChoices,
): Promise<ImportResult> {
  return db.transaction('rw', [db.records, db.accounts, db.categories, db.settings], async () => {
    // Chosen existing items must still be there and of the right type.
    for (const choice of choices.accounts.values()) {
      if (choice.kind === 'existing' && !(await db.accounts.get(choice.id))) {
        throw notFound('Account', choice.id);
      }
    }
    for (const [key, choice] of choices.categories) {
      if (choice.kind !== 'existing') continue;
      const category = await db.categories.get(choice.id);
      if (!category) throw notFound('Category', choice.id);
      if (!key.startsWith(`${category.kind}|`)) throw invalid('A category of the wrong type');
    }

    const preview = await buildPreview(db, rows, summary, choices);
    const updatedAt = nowUtc();
    const ids = new Map<string, string>();

    const accounts = await db.accounts.toArray();
    let accountOrder = accounts.reduce((max, a) => Math.max(max, a.order), -1);
    const newAccounts: Account[] = preview.newAccounts.map((a) => {
      const id = newId();
      ids.set(NEW_REF + a.key, id);
      return {
        id,
        name: a.name.trim(),
        type: a.type,
        currency: 'INR',
        openingBalance: 0,
        balance: 0,
        icon: DEFAULT_ACCOUNT_ICON[a.type],
        color: NEW_ACCOUNT_COLOR[a.type] ?? '#0F766E',
        order: ++accountOrder,
        archived: false,
        updatedAt,
      };
    });

    const categories = await db.categories.toArray();
    const order = { expense: -1, income: -1 };
    for (const c of categories) order[c.kind] = Math.max(order[c.kind], c.order);
    const newCategories: Category[] = preview.newCategories.map((c) => {
      const id = newId();
      ids.set(NEW_REF + c.key, id);
      return {
        id,
        kind: c.kind,
        name: c.name.trim(),
        icon: NEW_CATEGORY_LOOK.icon,
        color: NEW_CATEGORY_LOOK.color,
        order: ++order[c.kind],
        archived: false,
        // Cleared below for those the full grid cannot show (plan M3-25).
        inGrid: true,
        updatedAt,
      };
    });

    const real = (id: string) => ids.get(id) ?? id;
    const records: MoneyRecord[] = preview.drafts.map((d) => {
      const base = {
        id: newId(),
        amount: d.amount,
        accountId: real(d.accountId),
        dateTime: d.dateTime,
        note: d.note,
        updatedAt,
      };
      return d.type === 'transfer'
        ? { ...base, type: 'transfer', toAccountId: real(d.toAccountId) }
        : { ...base, type: d.type, categoryId: real(d.categoryId) };
    });

    await db.accounts.bulkAdd(newAccounts);
    await db.categories.bulkAdd(newCategories);
    await settleGrid(db);
    await db.records.bulkAdd(records);
    for (const b of preview.balances) {
      const id = real(b.id);
      const account = await db.accounts.get(id);
      if (!account) throw notFound('Account', id);
      const delta = b.after - b.before;
      if (delta !== 0)
        await db.accounts.update(id, { balance: account.balance + delta, updatedAt });
    }

    // Next time, the same names start on today's choices (plan M5-17).
    const { importMemory } = await getSettings(db);
    await setSetting(db, 'importMemory', rememberChoices(importMemory, choices));

    return {
      added: records.length,
      duplicates: preview.duplicates,
      problems: preview.problems,
      accountsCreated: newAccounts.length,
      categoriesCreated: newCategories.length,
    };
  });
}

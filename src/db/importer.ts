import {
  NEW_REF,
  dropDuplicates,
  rememberChoices,
  resolveRows,
  totalEffect,
  type FileSummary,
  type ImportChoices,
  type NewLook,
  type RecordDraft,
} from '../domain/importMatch';
import { TRANSFER_ARROW, type ImportRow, type RowProblem } from '../domain/mymoney';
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

/** How a new account looks unless the user edits it: the type's icon and color. */
export function newAccountLook(name: string, type: AccountType): NewLook {
  return { name, icon: DEFAULT_ACCOUNT_ICON[type], color: NEW_ACCOUNT_COLOR[type] ?? '#0F766E' };
}

/** How a new category looks unless the user edits it: the Other icon in slate. */
export function newCategoryLook(name: string): NewLook {
  return { name, icon: NEW_CATEGORY_LOOK.icon, color: NEW_CATEGORY_LOOK.color };
}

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
  newAccounts: { key: string; name: string; type: AccountType; icon: string; color: string }[];
  newCategories: { key: string; name: string; kind: CategoryKind; icon: string; color: string }[];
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
    if (choice?.kind !== 'new' || !used.has(NEW_REF + a.key)) return [];
    const look = choice.look ?? newAccountLook(a.name, choice.type);
    return [{ key: a.key, type: choice.type, ...look, name: look.name.trim() }];
  });
  const newCategories = summary.categories.flatMap((c) => {
    const choice = choices.categories.get(c.key);
    if (choice && choice.kind !== 'new') return [];
    if (!used.has(NEW_REF + c.key)) return [];
    const look = choice?.look ?? newCategoryLook(c.name);
    return [{ key: c.key, kind: c.kind, ...look, name: look.name.trim() }];
  });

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

/** A new account or category needs a name; an account's cannot hold the transfer arrow. */
function checkNewName(name: string, account: boolean): void {
  if (name === '') throw invalid('A new account or category has no name');
  if (account && name.includes(TRANSFER_ARROW))
    throw invalid(`An account name contains "${TRANSFER_ARROW}"`);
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
    for (const a of preview.newAccounts) checkNewName(a.name, true);
    for (const c of preview.newCategories) checkNewName(c.name, false);
    const updatedAt = nowUtc();
    const ids = new Map<string, string>();

    const accounts = await db.accounts.toArray();
    let accountOrder = accounts.reduce((max, a) => Math.max(max, a.order), -1);
    const newAccounts: Account[] = preview.newAccounts.map((a) => {
      const id = newId();
      ids.set(NEW_REF + a.key, id);
      return {
        id,
        name: a.name,
        type: a.type,
        currency: 'INR',
        openingBalance: 0,
        balance: 0,
        icon: a.icon,
        color: a.color,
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
        name: c.name,
        icon: c.icon,
        color: c.color,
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
    // A renamed new item is no longer found by the file's name, so remember it.
    const created = new Map<string, string>();
    const fileName = new Map(
      [...summary.accounts, ...summary.categories].map((x) => [x.key, x.name.trim()]),
    );
    for (const x of [...preview.newAccounts, ...preview.newCategories]) {
      const id = ids.get(NEW_REF + x.key);
      if (id && x.name !== fileName.get(x.key)) created.set(x.key, id);
    }
    await setSetting(db, 'importMemory', rememberChoices(importMemory, choices, created));

    return {
      added: records.length,
      duplicates: preview.duplicates,
      problems: preview.problems,
      accountsCreated: newAccounts.length,
      categoriesCreated: newCategories.length,
    };
  });
}

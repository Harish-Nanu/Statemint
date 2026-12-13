import { computeBalance } from '../domain/balances';
import {
  SYNCED_TABLES,
  type Budget,
  type Deletion,
  type MoneyRecord,
  type SettingRow,
  type UtcIso,
} from '../domain/types';
import {
  FORGET_AFTER_MS,
  SAME_TIME_MS,
  SYNCED_SETTINGS,
  type BaseFile,
  type Conflict,
  type DataSet,
  type DeviceFile,
  type SyncedItem,
} from './model';

export interface MergeInput {
  /** This device's data. */
  local: DataSet;
  localDeletions: readonly Deletion[];
  /** When this device last synced; null asks no "same time" questions (a first sync). */
  lastSyncAt: UtcIso | null;
  /** The base.json this device has already started again from, if any. */
  appliedBaseAt: UtcIso | null;
  /** The other devices' files. */
  remotes: readonly DeviceFile[];
  base: BaseFile | null;
  now: UtcIso;
  /** Items waiting for "Which version?": this device's version stays until one is picked. */
  waiting?: ReadonlySet<string>;
  /**
   * For each other device, the syncedAt of its file when this device last merged
   * it: anything in that file then has been seen here already.
   */
  seen?: Readonly<Record<string, UtcIso>>;
}

export interface MergeResult {
  data: DataSet;
  deletions: Deletion[];
  /** Items changed here and on another device at the same time (plan N1-5). */
  conflicts: Conflict[];
  /** Records edited here since the last sync that another device deleted (plan N1-20). */
  editedButDeleted: number;
  appliedBaseAt: UtcIso | null;
}

/** JSON with object keys sorted, so equal content gives equal text. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** What the user edited: an account's balance follows from the records, so it is left out. */
function content(item: object): string {
  return stableJson({ ...item, balance: undefined });
}

/** The later of two versions; equal times pick the same one on every device. */
function later<T extends { updatedAt: UtcIso }>(a: T, b: T): T {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  return content(a) >= content(b) ? a : b;
}

/**
 * `mine` was changed here since the last sync, `theirs` is new to this device
 * (it came after the other device's file was last read), and the two are less
 * than a minute apart (plan N1-5).
 */
function sameTime(
  mine: SyncedItem,
  theirs: SyncedItem,
  lastSyncAt: UtcIso | null,
  seenUntil: UtcIso | undefined,
): boolean {
  return (
    lastSyncAt !== null &&
    mine.updatedAt > lastSyncAt &&
    (seenUntil === undefined || theirs.updatedAt > seenUntil) &&
    Math.abs(Date.parse(mine.updatedAt) - Date.parse(theirs.updatedAt)) < SAME_TIME_MS
  );
}

function itemsOf(data: DataSet, table: (typeof SYNCED_TABLES)[number]): SyncedItem[] {
  return data[table] as SyncedItem[];
}

/** `under` with `over`'s items laid on top, the later version winning (base + newer edits). */
function overlay(under: DataSet, over: DataSet): DataSet {
  const out = { ...under };
  for (const table of SYNCED_TABLES) {
    const byId = new Map(itemsOf(under, table).map((i) => [i.id, i]));
    for (const item of itemsOf(over, table)) {
      const had = byId.get(item.id);
      byId.set(item.id, had ? later(had, item) : item);
    }
    (out as Record<string, unknown>)[table] = [...byId.values()];
  }
  const settings = new Map(under.settings.map((s) => [s.key, s]));
  for (const s of over.settings) {
    const had = settings.get(s.key);
    settings.set(s.key, had ? later(had, s) : s);
  }
  out.settings = [...settings.values()];
  return out;
}

function changedAfter(data: DataSet, at: UtcIso): DataSet {
  const keep = <T extends { updatedAt: UtcIso }>(items: T[]) =>
    items.filter((i) => i.updatedAt > at);
  return {
    accounts: keep(data.accounts),
    categories: keep(data.categories),
    records: keep(data.records),
    budgets: keep(data.budgets),
    settings: keep(data.settings),
  };
}

/**
 * Merges this device's data with the other devices' files (plan N1-2, N1-17):
 * the later edit of each item wins, a delete on any device wins, and an item
 * changed here and elsewhere less than a minute apart is returned as a conflict
 * (this device's version is kept until one is picked).
 */
export function mergeAll(input: MergeInput): MergeResult {
  const { base, lastSyncAt, now } = input;
  const baseAt = base?.baseAt ?? null;
  const counts = (at: UtcIso) => baseAt === null || at > baseAt;
  const freshBase =
    base !== null && (input.appliedBaseAt === null || base.baseAt > input.appliedBaseAt);

  let local = input.local;
  let localDeletions = input.localDeletions;
  if (freshBase) {
    // Start again from base.json, keeping only what changed here after it.
    local = overlay(base.data, changedAfter(local, base.baseAt));
    localDeletions = localDeletions.filter((d) => counts(d.deletedAt));
  }

  // Delete notes from every device.
  const deletions = new Map<string, Deletion>();
  const deletedHere = new Set(localDeletions.map((d) => d.id));
  for (const d of [...localDeletions, ...input.remotes.flatMap((r) => r.deletions)]) {
    if (!counts(d.deletedAt)) continue;
    const had = deletions.get(d.id);
    if (!had || d.deletedAt < had.deletedAt) deletions.set(d.id, d);
  }

  // The later version of each item.
  const conflicts = new Map<string, Conflict>();
  const merged = { ...local };
  for (const table of SYNCED_TABLES) {
    const own = new Map(itemsOf(local, table).map((i) => [i.id, i]));
    const byId = new Map(own);
    for (const remote of input.remotes) {
      for (const item of itemsOf(remote.data, table)) {
        if (!counts(item.updatedAt)) continue;
        const had = byId.get(item.id);
        if (!had) {
          byId.set(item.id, item);
          continue;
        }
        // Changed here too: wait for a pick, or ask if the two edits were at the same time.
        const mine = own.get(item.id);
        const clash = mine !== undefined && had === mine && content(mine) !== content(item);
        if (clash && input.waiting?.has(item.id)) continue;
        if (clash && sameTime(mine, item, lastSyncAt, input.seen?.[remote.deviceId])) {
          conflicts.set(item.id, { table, local: mine, remote: item });
          continue;
        }
        if (later(had, item) !== had) byId.set(item.id, item);
      }
    }
    (merged as Record<string, unknown>)[table] = [...byId.values()];
  }

  // Deletes. Records go first: an account or category a remaining record still
  // uses stays, so no record is left pointing at nothing.
  const records = merged.records.filter((r) => !deletions.has(r.id));
  // Edited here, and the device that deleted it hadn't seen that edit.
  let editedButDeleted = 0;
  if (lastSyncAt !== null) {
    for (const r of local.records) {
      const d = deletions.get(r.id);
      if (!d || deletedHere.has(r.id)) continue;
      if (r.updatedAt > (d.version ?? lastSyncAt)) editedButDeleted += 1;
    }
  }
  const used = new Set<string>();
  for (const r of records) {
    used.add(r.accountId);
    used.add(r.type === 'transfer' ? r.toAccountId : r.categoryId);
  }
  const kept = <T extends { id: string }>(items: T[]) =>
    items.filter((i) => !deletions.has(i.id) || used.has(i.id));
  const accounts = kept(merged.accounts);
  const categories = kept(merged.categories);

  // One budget per category and month (the database insists): the later one stays.
  const categoryIds = new Set(categories.map((c) => c.id));
  const budgets = new Map<string, Budget>();
  const dropBudget = (b: Budget) =>
    deletions.set(b.id, { id: b.id, table: 'budgets', deletedAt: now });
  for (const b of merged.budgets) {
    if (deletions.has(b.id)) continue;
    if (!categoryIds.has(b.categoryId)) {
      dropBudget(b);
      continue;
    }
    const key = `${b.month}|${b.categoryId}`;
    const had = budgets.get(key);
    if (!had) {
      budgets.set(key, b);
      continue;
    }
    const keep = later(had, b);
    budgets.set(key, keep);
    dropBudget(keep === had ? b : had);
  }

  // Settings that sync: the later value wins.
  const settings = new Map<string, SettingRow>();
  for (const s of [...local.settings, ...input.remotes.flatMap((r) => r.data.settings)]) {
    if (!SYNCED_SETTINGS.includes(s.key) || !counts(s.updatedAt)) continue;
    const had = settings.get(s.key);
    settings.set(s.key, had ? later(had, s) : s);
  }

  const forgetBefore = Date.parse(now) - FORGET_AFTER_MS;
  return {
    data: {
      accounts: accounts.map((a) => ({ ...a, balance: computeBalance(a, records) })),
      categories,
      records,
      budgets: [...budgets.values()],
      settings: [...settings.values()],
    },
    deletions: [...deletions.values()].filter((d) => Date.parse(d.deletedAt) >= forgetBefore),
    conflicts: [...conflicts.values()].filter((c) => !deletions.has(c.local.id)),
    editedButDeleted,
    appliedBaseAt: base !== null ? base.baseAt : input.appliedBaseAt,
  };
}

function recordKey(r: MoneyRecord): string {
  const to = r.type === 'transfer' ? r.toAccountId : r.categoryId;
  return [r.type, r.amount, r.dateTime, r.accountId, to, r.note].join('|');
}

/**
 * First sync, "Merge both" (plan N1-3): this device's accounts and categories
 * that have the same name as one on Drive become that one, and a record that
 * is on both (the same import, say) is kept once.
 */
export function matchToDrive(local: DataSet, drive: DataSet): DataSet {
  const norm = (s: string) => s.trim().toLowerCase();
  const onDrive = new Set(SYNCED_TABLES.flatMap((t) => itemsOf(drive, t).map((i) => i.id)));
  const accountByName = new Map(drive.accounts.map((a) => [norm(a.name), a.id]));
  const categoryByName = new Map(drive.categories.map((c) => [`${c.kind}|${norm(c.name)}`, c.id]));
  const sameAccount = new Map<string, string>();
  const sameCategory = new Map<string, string>();
  for (const a of local.accounts) {
    const id = onDrive.has(a.id) ? undefined : accountByName.get(norm(a.name));
    if (id) sameAccount.set(a.id, id);
  }
  for (const c of local.categories) {
    const id = onDrive.has(c.id) ? undefined : categoryByName.get(`${c.kind}|${norm(c.name)}`);
    if (id) sameCategory.set(c.id, id);
  }
  const account = (id: string) => sameAccount.get(id) ?? id;
  const category = (id: string) => sameCategory.get(id) ?? id;

  const driveRecords = new Set(drive.records.map(recordKey));
  const records: MoneyRecord[] = [];
  for (const r of local.records) {
    const moved: MoneyRecord =
      r.type === 'transfer'
        ? { ...r, accountId: account(r.accountId), toAccountId: account(r.toAccountId) }
        : { ...r, accountId: account(r.accountId), categoryId: category(r.categoryId) };
    if (!onDrive.has(r.id) && driveRecords.has(recordKey(moved))) continue;
    records.push(moved);
  }
  return {
    accounts: local.accounts.filter((a) => !sameAccount.has(a.id)),
    categories: local.categories.filter((c) => !sameCategory.has(c.id)),
    records,
    budgets: local.budgets.map((b) => ({ ...b, categoryId: category(b.categoryId) })),
    settings: local.settings,
  };
}

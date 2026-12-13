import { computeBalance } from '../domain/balances';
import { writeMyMoneyCsv } from '../domain/mymoney';
import { localDayKey } from '../domain/time';
import { SYNCED_TABLES, type Deletion, type SettingRow, type UtcIso } from '../domain/types';
import type { StatemintDB } from '../db/database';
import { newId } from '../db/ids';
import { matchToDrive, mergeAll, stableJson } from './merge';
import {
  emptyData,
  FORGET_AFTER_MS,
  hasData,
  SYNC_FORMAT,
  SYNCED_SETTINGS,
  type BaseFile,
  type Conflict,
  type DataSet,
  type DeviceFile,
  type SyncedItem,
} from './model';
import type { StoredFile, SyncStore } from './store';

/** Daily copies kept on Drive (plan N1-6). */
export const KEEP_SNAPSHOTS = 30;
const BASE = 'base.json';
const CSV = 'records.csv';

/** Sync's state on this device, kept in the syncState table. */
export interface SyncState {
  deviceId: string;
  /** Start of the last good sync; null before the first. */
  lastSyncAt: UtcIso | null;
  appliedBaseAt: UtcIso | null;
  /** What this device last uploaded, so an unchanged file isn't sent again. */
  uploadedHash: string | null;
  uploadedAt: UtcIso | null;
  csvHash: string | null;
  /** The other devices' files (and base.json) as last read: name -> modifiedTime. */
  seen: Record<string, string>;
  /** Clashes waiting for "Which version?" (plan N1-13). */
  waiting: Conflict[];
  /** Other devices' files as last merged: deviceId -> their syncedAt. */
  merged: Record<string, UtcIso>;
}

const STATE_DEFAULTS: Omit<SyncState, 'deviceId'> = {
  lastSyncAt: null,
  appliedBaseAt: null,
  uploadedHash: null,
  uploadedAt: null,
  csvHash: null,
  seen: {},
  waiting: [],
  merged: {},
};

export async function readState(db: StatemintDB): Promise<SyncState> {
  const rows = await db.syncState.toArray();
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Partial<SyncState>;
  const state = { ...STATE_DEFAULTS, ...stored } as SyncState;
  if (!state.deviceId) {
    state.deviceId = `device-${newId().slice(0, 8)}`;
    await db.syncState.put({ key: 'deviceId', value: state.deviceId });
  }
  return state;
}

export async function writeState(db: StatemintDB, changes: Partial<SyncState>): Promise<void> {
  await db.syncState.bulkPut(Object.entries(changes).map(([key, value]) => ({ key, value })));
}

/** Forgets everything about syncing on this device except its id (sign out). */
export async function clearState(db: StatemintDB): Promise<void> {
  const keys = (await db.syncState.toCollection().primaryKeys()).filter((k) => k !== 'deviceId');
  await db.syncState.bulkDelete(keys);
}

export async function readLocal(
  db: StatemintDB,
): Promise<{ data: DataSet; deletions: Deletion[] }> {
  return db.transaction(
    'r',
    [db.accounts, db.categories, db.records, db.budgets, db.settings, db.deletions],
    async () => {
      const [accounts, categories, records, budgets, settings, deletions] = await Promise.all([
        db.accounts.toArray(),
        db.categories.toArray(),
        db.records.toArray(),
        db.budgets.toArray(),
        db.settings.toArray(),
        db.deletions.toArray(),
      ]);
      return {
        data: {
          accounts,
          categories,
          records,
          budgets,
          settings: settings.filter((s) => SYNCED_SETTINGS.includes(s.key)),
        },
        deletions,
      };
    },
  );
}

/**
 * Writes a merge into the database. An item changed on this device while the
 * sync ran keeps that change (the next sync sends it). Balances are worked out
 * again from the records.
 */
async function applyMerged(
  db: StatemintDB,
  before: { data: DataSet; deletions: Deletion[] },
  after: { data: DataSet; deletions: Deletion[] },
): Promise<void> {
  await db.transaction(
    'rw',
    [db.accounts, db.categories, db.records, db.budgets, db.settings, db.deletions],
    async () => {
      for (const table of SYNCED_TABLES) {
        const store = db.table<SyncedItem, string>(table);
        const was = new Map((before.data[table] as SyncedItem[]).map((i) => [i.id, i]));
        const now = new Map((after.data[table] as SyncedItem[]).map((i) => [i.id, i]));
        const put: SyncedItem[] = [];
        const remove: string[] = [];
        for (const [id, item] of now) {
          const old = was.get(id);
          if (!old || stableJson({ ...old, balance: 0 }) !== stableJson({ ...item, balance: 0 })) {
            put.push(item);
          }
        }
        for (const id of was.keys()) if (!now.has(id)) remove.push(id);
        const touched = [...put.map((i) => i.id), ...remove];
        if (touched.length === 0) continue;
        const current = await store.bulkGet(touched);
        const untouched = (id: string, i: number) =>
          current[i]?.updatedAt === was.get(id)?.updatedAt;
        const changedHere = new Set(touched.filter((id, i) => !untouched(id, i)));
        await store.bulkPut(put.filter((i) => !changedHere.has(i.id)));
        await store.bulkDelete(remove.filter((id) => !changedHere.has(id)));
      }

      const settingsBefore = new Map(before.data.settings.map((s) => [s.key, s.updatedAt]));
      const changedSettings: SettingRow[] = after.data.settings.filter(
        (s) => settingsBefore.get(s.key) !== s.updatedAt,
      );
      if (changedSettings.length > 0) await db.settings.bulkPut(changedSettings);

      const kept = new Set(after.deletions.map((d) => d.id));
      const had = new Set(before.deletions.map((d) => d.id));
      const dropped = before.deletions.filter((d) => !kept.has(d.id)).map((d) => d.id);
      const added = after.deletions.filter((d) => !had.has(d.id));
      if (dropped.length > 0) await db.deletions.bulkDelete(dropped);
      if (added.length > 0) await db.deletions.bulkPut(added);

      const [accounts, records] = await Promise.all([db.accounts.toArray(), db.records.toArray()]);
      for (const account of accounts) {
        const balance = computeBalance(account, records);
        if (balance !== account.balance) await db.accounts.update(account.id, { balance });
      }
    },
  );
}

/** A short fingerprint of some text (FNV-1a), to tell whether a file changed. */
export function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16)}:${text.length}`;
}

export class SyncError extends Error {
  constructor(
    readonly code: 'newer-app',
    message: string,
  ) {
    super(message);
  }
}

/** The other devices' files, downloaded only when they changed. */
const fileCaches = new WeakMap<
  SyncStore,
  Map<string, { modifiedTime: string; file: DeviceFile }>
>();

async function readDevices(
  store: SyncStore,
  files: StoredFile[],
  deviceId: string,
  now: number,
): Promise<DeviceFile[]> {
  const fileCache = fileCaches.get(store) ?? new Map();
  fileCaches.set(store, fileCache);
  const remotes: DeviceFile[] = [];
  const others = files.filter((f) => f.name !== `${deviceId}.json`);
  const read = await Promise.all(
    others.map(async (f) => {
      let cached = fileCache.get(f.id);
      if (!cached || cached.modifiedTime !== f.modifiedTime) {
        cached = {
          modifiedTime: f.modifiedTime,
          file: JSON.parse(await store.read(f)) as DeviceFile,
        };
        fileCache.set(f.id, cached);
      }
      return cached.file;
    }),
  );
  for (const file of read) {
    if (file.format > SYNC_FORMAT) {
      throw new SyncError('newer-app', 'Another device has a newer Statemint');
    }
    // A device that hasn't synced for 90 days must start fresh (plan N1-19).
    if (Date.parse(file.syncedAt) < now - FORGET_AFTER_MS) continue;
    remotes.push(file);
  }
  return remotes;
}

async function readBase(
  store: SyncStore,
  root: StoredFile[],
  appliedBaseAt: UtcIso | null,
): Promise<BaseFile | null> {
  const file = root.find((f) => f.name === BASE);
  if (!file) return null;
  const baseAt = file.appProperties?.baseAt;
  // Already started again from this base: only its time matters.
  if (baseAt && baseAt === appliedBaseAt) {
    return { format: SYNC_FORMAT, baseAt, data: emptyData() };
  }
  return JSON.parse(await store.read(file)) as BaseFile;
}

function seenOf(files: StoredFile[], root: StoredFile[], deviceId: string) {
  const seen: Record<string, string> = {};
  for (const f of files) if (f.name !== `${deviceId}.json`) seen[f.name] = f.modifiedTime;
  const base = root.find((f) => f.name === BASE);
  if (base) seen[BASE] = base.modifiedTime;
  return seen;
}

/** True when this device has changes it hasn't uploaded yet. */
export async function localChanged(db: StatemintDB, state: SyncState): Promise<boolean> {
  return fingerprint(stableJson(await readLocal(db))) !== state.uploadedHash;
}

/** True when another device wrote since this one last synced (the 30-second check, N1-21). */
export async function othersChanged(store: SyncStore, state: SyncState): Promise<boolean> {
  const [files, root] = await Promise.all([store.list('devices'), store.list('root')]);
  const seen = seenOf(files, root, state.deviceId);
  const names = new Set([...Object.keys(seen), ...Object.keys(state.seen)]);
  return [...names].some((n) => seen[n] !== state.seen[n]);
}

export type FirstChoice = 'merge' | 'drive' | 'device';

export type SyncOutcome =
  | { kind: 'synced'; conflicts: Conflict[]; editedButDeleted: number }
  /** First sync and both sides have records: ask (plan N1-3). */
  | { kind: 'ask'; deviceRecords: number; driveRecords: number };

async function writeSnapshot(store: SyncStore, data: DataSet, now: Date): Promise<void> {
  const files = await store.list('snapshots');
  const name = `${localDayKey(now.toISOString())}.json`;
  if (!files.some((f) => f.name === name)) {
    await store.write('snapshots', name, JSON.stringify(data), {
      mime: 'application/json',
      appProperties: { records: String(data.records.length) },
    });
    files.push({ id: '', name, modifiedTime: '' });
  }
  const old = files
    .filter((f) => f.id !== '')
    .sort((a, b) => (a.name < b.name ? 1 : -1))
    .slice(KEEP_SNAPSHOTS - 1);
  for (const f of old) if (f.name !== name) await store.remove(f);
}

/**
 * One sync: read the other devices' files, merge, write the result here, then
 * upload this device's file, the day's copy and records.csv (plan N1).
 */
export async function syncOnce(
  db: StatemintDB,
  store: SyncStore,
  options: {
    now?: Date;
    choice?: FirstChoice;
    /** Called once the merged data is in this device's database, before the uploads. */
    onApplied?: () => void;
  } = {},
): Promise<SyncOutcome> {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const state = await readState(db);
  const [files, root] = await Promise.all([store.list('devices'), store.list('root')]);
  const remotes = await readDevices(store, files, state.deviceId, now.getTime());
  const local = await readLocal(db);

  const firstSync =
    state.lastSyncAt === null || Date.parse(state.lastSyncAt) < now.getTime() - FORGET_AFTER_MS;
  let merged;
  if (firstSync) {
    const base = await readBase(store, root, null);
    const drive = mergeAll({
      local: emptyData(),
      localDeletions: [],
      lastSyncAt: null,
      appliedBaseAt: null,
      remotes,
      base,
      now: nowIso,
    });
    let choice = options.choice;
    if (!hasData(drive.data)) choice = 'merge';
    else if (!hasData(local.data)) choice = 'drive';
    if (!choice) {
      return {
        kind: 'ask',
        deviceRecords: local.data.records.length,
        driveRecords: drive.data.records.length,
      };
    }
    if (choice === 'drive') {
      merged = drive;
    } else if (choice === 'device') {
      // Keep the day's copy of Drive first, so the replace can be undone (plan N1-9).
      if (hasData(drive.data)) await writeSnapshot(store, drive.data, now);
      merged = mergeAll({
        local: local.data,
        localDeletions: [],
        lastSyncAt: null,
        appliedBaseAt: null,
        remotes: [],
        base: null,
        now: nowIso,
      });
      await store.write(
        'root',
        BASE,
        JSON.stringify({ format: SYNC_FORMAT, baseAt: nowIso, data: merged.data }),
        { mime: 'application/json', appProperties: { baseAt: nowIso } },
      );
      merged.appliedBaseAt = nowIso;
    } else {
      // Drive's side is already worked out (base included), so it joins as one device.
      const driveDevice: DeviceFile = {
        format: SYNC_FORMAT,
        deviceId: 'drive',
        syncedAt: nowIso,
        data: drive.data,
        deletions: drive.deletions,
      };
      merged = mergeAll({
        local: matchToDrive(local.data, drive.data),
        localDeletions: local.deletions,
        lastSyncAt: null,
        appliedBaseAt: null,
        remotes: [driveDevice],
        base: null,
        now: nowIso,
      });
      merged.appliedBaseAt = drive.appliedBaseAt;
    }
  } else {
    merged = mergeAll({
      local: local.data,
      localDeletions: local.deletions,
      lastSyncAt: state.lastSyncAt,
      appliedBaseAt: state.appliedBaseAt,
      remotes,
      base: await readBase(store, root, state.appliedBaseAt),
      now: nowIso,
      waiting: new Set(state.waiting.map((c) => c.local.id)),
      seen: state.merged,
    });
  }

  await applyMerged(db, local, merged);
  options.onApplied?.();

  // Upload what this device now has.
  const after = await readLocal(db);
  const hash = fingerprint(stableJson(after));
  const stale =
    !state.uploadedAt || Date.parse(state.uploadedAt) < now.getTime() - 24 * 60 * 60 * 1000;
  const missing = !files.some((f) => f.name === `${state.deviceId}.json`);
  const upload = hash !== state.uploadedHash || stale || missing;
  const file: DeviceFile = {
    format: SYNC_FORMAT,
    deviceId: state.deviceId,
    syncedAt: nowIso,
    data: after.data,
    deletions: after.deletions,
  };
  const csv = writeMyMoneyCsv(
    after.data.records,
    new Map(after.data.accounts.map((a) => [a.id, a])),
    new Map(after.data.categories.map((c) => [c.id, c])),
  );
  const csvHash = fingerprint(csv);
  // This device's file, the day's copy and records.csv go up side by side.
  await Promise.all([
    upload
      ? store.write('devices', `${state.deviceId}.json`, JSON.stringify(file), {
          mime: 'application/json',
        })
      : null,
    hasData(after.data) ? writeSnapshot(store, after.data, now) : null,
    csvHash !== state.csvHash ? store.write('root', CSV, csv, { mime: 'text/csv' }) : null,
  ]);

  const [filesNow, rootNow] = await Promise.all([store.list('devices'), store.list('root')]);
  const waiting = [
    ...state.waiting.filter((w) => !merged.conflicts.some((c) => c.local.id === w.local.id)),
    ...merged.conflicts,
  ].filter((w) => after.data[w.table].some((i) => i.id === w.local.id));
  await writeState(db, {
    lastSyncAt: nowIso,
    appliedBaseAt: merged.appliedBaseAt,
    uploadedHash: hash,
    uploadedAt: upload ? nowIso : state.uploadedAt,
    csvHash,
    seen: seenOf(filesNow, rootNow, state.deviceId),
    merged: Object.fromEntries(remotes.map((r) => [r.deviceId, r.syncedAt])),
    waiting,
  });
  return { kind: 'synced', conflicts: merged.conflicts, editedButDeleted: merged.editedButDeleted };
}

/** The daily copies on Drive, newest first, with their record counts (Restore a day). */
export async function listSnapshots(
  store: SyncStore,
): Promise<{ file: StoredFile; day: string; records: number }[]> {
  const files = await store.list('snapshots');
  return files
    .map((file) => ({
      file,
      day: file.name.replace(/\.json$/, ''),
      records: Number(file.appProperties?.records ?? 0),
    }))
    .sort((a, b) => (a.day < b.day ? 1 : -1));
}

/** Puts every device back to a daily copy (plan N1-10): it becomes the new base. */
export async function restoreSnapshot(
  db: StatemintDB,
  store: SyncStore,
  file: StoredFile,
  now = new Date(),
): Promise<SyncOutcome> {
  const data = JSON.parse(await store.read(file)) as DataSet;
  const baseAt = now.toISOString();
  await store.write('root', BASE, JSON.stringify({ format: SYNC_FORMAT, baseAt, data }), {
    mime: 'application/json',
    appProperties: { baseAt },
  });
  return syncOnce(db, store, { now: new Date(now.getTime() + 1) });
}

/** Keeps one version of a clash (plan N1-5); it is saved as the newest edit so every device takes it. */
export async function resolveConflict(
  db: StatemintDB,
  conflict: Conflict,
  keep: 'local' | 'remote',
): Promise<void> {
  const chosen = { ...(keep === 'local' ? conflict.local : conflict.remote) };
  chosen.updatedAt = new Date().toISOString();
  const state = await readState(db);
  await db.transaction('rw', [db.accounts, db.categories, db.records, db.budgets], async () => {
    await db.table<SyncedItem, string>(conflict.table).put(chosen);
    const [accounts, records] = await Promise.all([db.accounts.toArray(), db.records.toArray()]);
    for (const account of accounts) {
      const balance = computeBalance(account, records);
      if (balance !== account.balance) await db.accounts.update(account.id, { balance });
    }
  });
  await writeState(db, {
    waiting: state.waiting.filter((w) => w.local.id !== conflict.local.id),
  });
}

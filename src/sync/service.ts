import { signal } from '@preact/signals';
import { db } from '../db/database';
import { eraseAllData } from '../db/erase';
import { devAuth, devSyncOn, DevStore } from './devStore';
import { DriveStore } from './drive';
import {
  clearState,
  listSnapshots,
  localChanged,
  othersChanged,
  readState,
  resolveConflict,
  restoreSnapshot,
  syncOnce,
  SyncError,
  type FirstChoice,
  type SyncOutcome,
} from './engine';
import { googleAuth, SignInCancelled, SignInNeeded, type GoogleAuth } from './google';
import type { Conflict } from './model';
import type { StoredFile } from './store';

/** Sync's state, for the Settings screen (plan N1-12). */
export type SyncPhase =
  /** Not signed in. */
  | 'off'
  | 'idle'
  | 'syncing'
  | 'offline'
  /** Google needs the person to sign in again. */
  | 'signin'
  /** Another device has a newer Statemint. */
  | 'update'
  | 'error';

export interface SyncStatus {
  phase: SyncPhase;
  email: string | null;
  lastSyncAt: string | null;
}

export const syncStatus = signal<SyncStatus>({ phase: 'off', email: null, lastSyncAt: null });
/** First sync with records on both sides: the choice sheet (plan N1-3). */
export const firstSyncAsk = signal<{ deviceRecords: number; driveRecords: number } | null>(null);
/** "Which version?" (plan N1-13): shown as soon as there is one. */
export const syncConflicts = signal<Conflict[]>([]);
/** Sign-in progress, for the button: Google's sign-in, then bringing in the data. */
export const signInStage = signal<'idle' | 'google' | 'loading'>('idle');
/** Records edited here that another device had deleted (plan N1-20). */
export const lostEdits = signal(0);

/** Wait after a change before syncing it (plan N1-1). */
const AFTER_CHANGE_MS = 5000;
/** Look for other devices' changes this often while the app is open (plan N1-21). */
const CHECK_EVERY_MS = 30_000;

type Store = DriveStore | DevStore;

const auth: GoogleAuth | null = devSyncOn() ? devAuth() : googleAuth(db);
let store: Store | null = null;

/** Sync is offered here (not in a plain browser). */
export const syncAvailable = auth !== null;

function makeStore(): Store {
  if (devSyncOn()) return new DevStore();
  const source = auth;
  if (!source) throw new Error('Sync is not available here');
  return new DriveStore((fresh) => source.token(fresh));
}

function setStatus(changes: Partial<SyncStatus>): void {
  syncStatus.value = { ...syncStatus.value, ...changes };
}

const online = () => navigator.onLine;

let running: Promise<void> | null = null;
let again = false;
let pendingChoice: FirstChoice | undefined;
/** True while sync writes to the database, so its own writes don't start another sync. */
let writing = false;
/** Waiting for the next sync's data to be in the database (sign-in). */
let appliedWaiters: (() => void)[] = [];
function dataApplied(): void {
  const waiters = appliedWaiters;
  appliedWaiters = [];
  for (const done of waiters) done();
}

async function runOnce(): Promise<void> {
  if (!store) return;
  if (!online()) {
    setStatus({ phase: 'offline' });
    dataApplied();
    return;
  }
  setStatus({ phase: 'syncing' });
  const choice = pendingChoice;
  pendingChoice = undefined;
  let outcome: SyncOutcome;
  try {
    writing = true;
    outcome = await syncOnce(
      db,
      store,
      choice ? { choice, onApplied: dataApplied } : { onApplied: dataApplied },
    );
  } catch (e) {
    if (e instanceof SignInNeeded) setStatus({ phase: 'signin' });
    else if (e instanceof SyncError) setStatus({ phase: 'update' });
    else if (e instanceof TypeError || !online()) setStatus({ phase: 'offline' });
    else setStatus({ phase: 'error' });
    return;
  } finally {
    writing = false;
    dataApplied();
  }
  const state = await readState(db);
  if (outcome.kind === 'ask') {
    firstSyncAsk.value = {
      deviceRecords: outcome.deviceRecords,
      driveRecords: outcome.driveRecords,
    };
    setStatus({ phase: 'idle', lastSyncAt: state.lastSyncAt });
    return;
  }
  if (outcome.editedButDeleted > 0) lostEdits.value += outcome.editedButDeleted;
  syncConflicts.value = state.waiting;
  setStatus({ phase: 'idle', lastSyncAt: state.lastSyncAt });
}

/** Syncs now, or once more after the sync that is running. */
export function syncSoon(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await runOnce();
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

/** "Sync now": false when offline, so Settings can say so (plan N1-15). */
export async function syncNow(): Promise<boolean> {
  if (!online()) {
    setStatus({ phase: 'offline' });
    return false;
  }
  if (syncStatus.value.phase === 'signin') {
    await signIn();
    return true;
  }
  await syncSoon();
  return true;
}

/**
 * Signs in and starts the first sync. Resolves as soon as Drive's data is in
 * this device's database; the uploads carry on in the background.
 */
export async function signIn(): Promise<void> {
  if (!auth) return;
  signInStage.value = 'google';
  try {
    try {
      await auth.signIn();
    } catch (e) {
      if (e instanceof SignInCancelled) return;
      throw e;
    }
    signInStage.value = 'loading';
    store = makeStore();
    const email = await store.email();
    await db.syncState.put({ key: 'email', value: email });
    setStatus({ phase: 'idle', email });
    const applied = new Promise<void>((resolve) => appliedWaiters.push(resolve));
    void syncSoon();
    await applied;
  } finally {
    signInStage.value = 'idle';
  }
}

/** First sync: the person's choice (plan N1-3). */
export async function chooseFirstSync(choice: FirstChoice): Promise<void> {
  firstSyncAsk.value = null;
  pendingChoice = choice;
  await syncSoon();
}

/** Sign out (plan N1-8): keeps or erases this device's data; Drive is not touched. */
export async function signOut(erase: boolean): Promise<void> {
  await auth?.signOut().catch(() => undefined);
  store = null;
  await clearState(db);
  firstSyncAsk.value = null;
  syncConflicts.value = [];
  setStatus({ phase: 'off', email: null, lastSyncAt: null });
  if (erase) await eraseAllData(db);
}

/** "Which version?": keeps one, and every device takes it. */
export async function pickVersion(conflict: Conflict, keep: 'local' | 'remote'): Promise<void> {
  await resolveConflict(db, conflict, keep);
  syncConflicts.value = syncConflicts.value.filter((c) => c.local.id !== conflict.local.id);
}

export async function snapshots(): Promise<Awaited<ReturnType<typeof listSnapshots>>> {
  if (!store) return [];
  return listSnapshots(store);
}

/** Restore a day (plan N1-10): every device goes back to it. */
export async function restoreDay(file: StoredFile): Promise<void> {
  const current = store;
  if (!current) return;
  await running;
  writing = true;
  try {
    await restoreSnapshot(db, current, file);
  } finally {
    writing = false;
  }
  setStatus({ lastSyncAt: (await readState(db)).lastSyncAt });
}

export async function openDriveFolder(): Promise<void> {
  if (!auth || !store) return;
  await auth.open(await store.folderLink());
}

/**
 * Before editing a record: sync first, when that's possible, so a record
 * deleted on another device is caught (plan N1-18). Gives up after a few seconds.
 */
export async function syncBeforeEdit(): Promise<void> {
  if (!store || !online() || syncStatus.value.phase === 'signin') return;
  await Promise.race([syncSoon(), new Promise((r) => setTimeout(r, 6000))]);
}

let changeTimer: ReturnType<typeof setTimeout> | undefined;

/** Starts sync for a signed-in device: on opening, after changes, every 30 s, back online. */
export async function startSync(): Promise<void> {
  if (!auth) return;
  const state = await readState(db);
  const email = (await db.syncState.get('email'))?.value;
  if (typeof email === 'string') {
    store = makeStore();
    syncConflicts.value = state.waiting;
    setStatus({ phase: online() ? 'idle' : 'offline', email, lastSyncAt: state.lastSyncAt });
    void syncSoon();
  }

  db.onDataChange(() => {
    if (!store || writing) return;
    clearTimeout(changeTimer);
    changeTimer = setTimeout(() => void syncSoon(), AFTER_CHANGE_MS);
  });
  addEventListener('online', () => void syncSoon());
  addEventListener('offline', () => {
    if (store) setStatus({ phase: 'offline' });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && store) void syncSoon();
  });
  setInterval(() => {
    const current = store;
    if (!current || running || !online() || document.visibilityState !== 'visible') return;
    if (syncStatus.value.phase === 'signin' || firstSyncAsk.value) return;
    void (async () => {
      const now = await readState(db);
      if ((await othersChanged(current, now)) || (await localChanged(db, now))) await syncSoon();
    })().catch(() => undefined);
  }, CHECK_EVERY_MS);
}

import { useEffect, useState } from 'preact/hooks';
import { db } from '../db/database';
import { ACCOUNT_TYPE_LABELS } from '../domain/accounts';
import { formatMoney, recordAmountDisplay } from '../domain/money';
import { dayMonth, localDayKey, monthName, toLocalInputs } from '../domain/time';
import type { Account, Budget, Category, MoneyRecord } from '../domain/types';
import { navigate } from '../state/router';
import { useLiveQuery } from '../state/live';
import type { FirstChoice } from '../sync/engine';
import type { Conflict } from '../sync/model';
import {
  chooseFirstSync,
  firstSyncAsk,
  lostEdits,
  openDriveFolder,
  pickVersion,
  restoreDay,
  signIn,
  signInStage,
  signOut,
  snapshots,
  syncConflicts,
  syncNow,
  syncStatus,
  type SyncStatus,
} from '../sync/service';
import type { StoredFile } from '../sync/store';
import { Icon } from '../ui/Icon';
import { Sheet } from '../ui/Sheet';

/** Google's "G", for the sign-in button. */
export function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M45 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.8-2.1 5.1-4.4 6.7v5.5h7.1c4.2-3.8 6.5-9.5 6.5-16.2z"
      />
      <path
        fill="#34A853"
        d="M24 46c5.9 0 10.9-2 14.5-5.3l-7.1-5.5c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.6-3.9-12.3-9.1H4.4v5.7C8 41.1 15.4 46 24 46z"
      />
      <path
        fill="#FBBC05"
        d="M11.7 28.2c-.4-1.3-.7-2.7-.7-4.2s.3-2.9.7-4.2v-5.7H4.4C2.9 17.1 2 20.4 2 24s.9 6.9 2.4 9.9z"
      />
      <path
        fill="#EA4335"
        d="M24 10.7c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.2 29.9 2 24 2 15.4 2 8 6.9 4.4 14.1l7.3 5.7c1.7-5.2 6.6-9.1 12.3-9.1z"
      />
    </svg>
  );
}

function ago(iso: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `on ${dayMonth(localDayKey(iso))}`;
}

/** The line under the email (plan N1-15). */
function statusLine(s: SyncStatus, now: number): { text: string; icon: string; tone: string } {
  switch (s.phase) {
    case 'syncing':
      return { text: 'Syncing…', icon: 'sync', tone: 'muted' };
    case 'offline':
      return { text: 'Offline · syncing paused', icon: 'offline', tone: 'warn' };
    case 'signin':
      return { text: 'Signed out by Google · sign in again', icon: 'warning', tone: 'warn' };
    case 'update':
      return { text: 'Update Statemint to keep syncing', icon: 'warning', tone: 'warn' };
    case 'error':
      return { text: 'Couldn’t sync · try again', icon: 'warning', tone: 'warn' };
    default:
      return s.lastSyncAt
        ? { text: `Synced · ${ago(s.lastSyncAt, now)}`, icon: 'check', tone: 'ok' }
        : { text: 'Not synced yet', icon: 'sync', tone: 'muted' };
  }
}

function useNow(every = 30_000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

/** "Sync now" while offline (plan N1-15). */
function OfflineSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="You’re offline" onClose={onClose}>
      <div class="sync-offline" aria-hidden="true">
        <Icon name="offline" size={28} />
      </div>
      <p class="sheet__text sync-center">
        Syncing is paused. It continues when this device is back online.
      </p>
      <div class="sheet__actions">
        <button type="button" class="btn btn--primary" onClick={onClose}>
          OK
        </button>
      </div>
    </Sheet>
  );
}

/** Sign out (plan N1-8, N1-14): keep this device's data, or type ERASE to erase it. */
function SignOutSheet({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState<'ask' | 'erase'>('ask');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (erase: boolean) => {
    setBusy(true);
    await signOut(erase);
    if (erase) navigate('/welcome');
    else onClose();
  };
  if (step === 'erase') {
    return (
      <Sheet title="Erase this device?" onClose={onClose}>
        <div class="field">
          <label class="field__label" for="signout-erase">
            Type ERASE to confirm
          </label>
          <input
            id="signout-erase"
            class="input-line"
            autoComplete="off"
            autoCapitalize="characters"
            value={typed}
            onInput={(e) => setTyped(e.currentTarget.value)}
          />
        </div>
        <div class="sheet__actions">
          <button
            type="button"
            class="btn btn--danger-solid"
            disabled={typed.trim().toUpperCase() !== 'ERASE' || busy}
            onClick={() => void go(true)}
          >
            Sign out and erase
          </button>
          <button type="button" class="btn btn--outline" onClick={onClose}>
            Cancel
          </button>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet title="Sign out of Google?" onClose={onClose}>
      <p class="sheet__text">Syncing stops on this device.</p>
      <div class="sheet__actions">
        <button
          type="button"
          class="btn btn--primary"
          disabled={busy}
          onClick={() => void go(false)}
        >
          Sign out, keep data here
        </button>
        <button type="button" class="btn btn--danger" onClick={() => setStep('erase')}>
          Sign out and erase this device
        </button>
        <button type="button" class="btn btn--ghost" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Sheet>
  );
}

/** Settings › Sync (plan N1, boards 1, 3, 3b). */
export function SyncSection() {
  const status = syncStatus.value;
  const now = useNow();
  const [sheet, setSheet] = useState<'offline' | 'signout' | null>(null);
  const [failed, setFailed] = useState(false);
  const stage = signInStage.value;
  const busy = stage !== 'idle';

  const start = async () => {
    setFailed(false);
    try {
      await signIn();
    } catch {
      setFailed(true);
    }
  };

  if (status.phase === 'off' || !status.email || busy) {
    return (
      <div class="sync-card">
        <div class="sync-card__lead">
          <Icon name="cloud" />
          <span class="row__name">Keep the records in sync across all your devices</span>
        </div>
        <button
          type="button"
          class="btn btn--outline sync-google"
          disabled={busy}
          onClick={() => void start()}
        >
          {busy ? <span class="spinner" aria-hidden="true" /> : <GoogleMark />}
          {stage === 'loading'
            ? 'Bringing in your records…'
            : busy
              ? 'Signing in…'
              : 'Sign in with Google'}
        </button>
        {failed && (
          <p class="error" role="alert">
            Couldn’t sign in. Check the connection and try again.
          </p>
        )}
      </div>
    );
  }

  const line = statusLine(status, now);
  const syncing = status.phase === 'syncing';
  return (
    <>
      <div class="sync-account">
        <span class="sync-account__avatar" aria-hidden="true">
          {status.email.slice(0, 1).toUpperCase()}
        </span>
        <span class="row__text">
          <span class="row__name sync-account__email">{status.email}</span>
          <span class={`sync-status sync-status--${line.tone}`}>
            <Icon name={line.icon} size={14} />
            {line.text}
          </span>
        </span>
        <button
          type="button"
          class="btn btn--outline btn--small sync-now"
          disabled={syncing}
          onClick={() =>
            void syncNow().then((ok) => {
              if (!ok) setSheet('offline');
            })
          }
        >
          <Icon name="sync" size={16} />
          {status.phase === 'signin' ? 'Sign in' : 'Sync now'}
        </button>
      </div>
      <a class="row" href="#/settings/restore">
        <Icon name="history" />
        <span class="row__name">Restore a day</span>
        <Icon name="chevronRight" size={16} color="var(--faint)" />
      </a>
      <button type="button" class="row row--button" onClick={() => void openDriveFolder()}>
        <Icon name="folder" />
        <span class="row__name">Open the Drive folder</span>
        <Icon name="chevronRight" size={16} color="var(--faint)" />
      </button>
      <button type="button" class="row row--button" onClick={() => setSheet('signout')}>
        <Icon name="signOut" />
        <span class="row__name">Sign out of Google</span>
      </button>
      {sheet === 'offline' && <OfflineSheet onClose={() => setSheet(null)} />}
      {sheet === 'signout' && <SignOutSheet onClose={() => setSheet(null)} />}
    </>
  );
}

const CHOICES: { value: FirstChoice; label: string }[] = [
  { value: 'merge', label: 'Merge both' },
  { value: 'drive', label: 'Keep Drive’s data' },
  { value: 'device', label: 'Keep this device’s data' },
];

/** First sync, both sides have records (plan N1-3, board 2). Closing it cancels the sign-in. */
function FirstSyncSheet({ ask }: { ask: { deviceRecords: number; driveRecords: number } }) {
  const [choice, setChoice] = useState<FirstChoice>('merge');
  const n = (count: number) =>
    `${count.toLocaleString('en-IN')} ${count === 1 ? 'record' : 'records'}`;
  const captions: Record<FirstChoice, string> = {
    merge: `This device ${n(ask.deviceRecords)} · Drive ${n(ask.driveRecords)}`,
    drive: 'Replace this device’s records',
    device: 'Replace Drive’s records',
  };
  return (
    <Sheet title="Both have data" onClose={() => void signOut(false)}>
      <div class="sheet__list">
        {CHOICES.map((c) => {
          const on = c.value === choice;
          return (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={on}
              class={`choice${on ? ' choice--on' : ''}`}
              onClick={() => setChoice(c.value)}
            >
              <span class={`radio${on ? ' radio--on' : ''}`} aria-hidden="true" />
              <span class="row__text">
                <span class="row__name">{c.label}</span>
                <span class="caption">{captions[c.value]}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div class="sheet__actions">
        <button type="button" class="btn btn--primary" onClick={() => void chooseFirstSync(choice)}>
          Continue
        </button>
      </div>
    </Sheet>
  );
}

type Field = [label: string, value: string];

function timeOf(iso: string): string {
  const { date, time } = toLocalInputs(iso);
  return `${dayMonth(date)}, ${time}`;
}

/** The fields shown side by side for each kind of item. */
function fieldsOf(
  conflict: Conflict,
  item: Conflict['local'],
  names: { accounts: Map<string, string>; categories: Map<string, string> },
): Field[] {
  const account = (id: string) => names.accounts.get(id) ?? '—';
  const category = (id: string) => names.categories.get(id) ?? '—';
  switch (conflict.table) {
    case 'records': {
      const r = item as MoneyRecord;
      return [
        ['Amount', recordAmountDisplay(r).text],
        r.type === 'transfer'
          ? ['To', account(r.toAccountId)]
          : ['Category', category(r.categoryId)],
        ['Account', account(r.accountId)],
        ['Date', timeOf(r.dateTime)],
        ['Note', r.note || '—'],
      ];
    }
    case 'accounts': {
      const a = item as Account;
      return [
        ['Name', a.name],
        ['Type', ACCOUNT_TYPE_LABELS[a.type]],
        ['Opening', formatMoney(a.openingBalance)],
        ['Archived', a.archived ? 'Yes' : 'No'],
      ];
    }
    case 'categories': {
      const c = item as Category;
      return [
        ['Name', c.name],
        ['Kind', c.kind === 'expense' ? 'Expense' : 'Income'],
        ['Archived', c.archived ? 'Yes' : 'No'],
      ];
    }
    case 'budgets': {
      const b = item as Budget;
      const { month, year } = monthName(b.month);
      return [
        ['Category', category(b.categoryId)],
        ['From', `${month} ${year}`],
        ['Limit', b.limit > 0 ? formatMoney(b.limit) : 'No budget'],
      ];
    }
  }
}

const NOUN = { records: 'record', accounts: 'account', categories: 'category', budgets: 'budget' };

/** "Which version?" (plan N1-5, N1-13, board 4). */
function ConflictSheet({ conflict, onClose }: { conflict: Conflict; onClose: () => void }) {
  const names = useLiveQuery(async () => {
    const [accounts, categories] = await Promise.all([
      db.accounts.toArray(),
      db.categories.toArray(),
    ]);
    return {
      accounts: new Map(accounts.map((a) => [a.id, a.name])),
      categories: new Map(categories.map((c) => [c.id, c.name])),
    };
  }, []);
  const [keep, setKeep] = useState<'local' | 'remote'>('local');
  if (!names) return null;
  const mine = fieldsOf(conflict, conflict.local, names);
  const theirs = fieldsOf(conflict, conflict.remote, names);
  const side = (who: 'local' | 'remote', fields: Field[], other: Field[]) => (
    <button
      type="button"
      class={`version${keep === who ? ' version--on' : ''}`}
      aria-pressed={keep === who}
      onClick={() => setKeep(who)}
    >
      <span class="version__who">{who === 'local' ? 'This device' : 'Other device'}</span>
      <span class="caption">
        saved {toLocalInputs((who === 'local' ? conflict.local : conflict.remote).updatedAt).time}
      </span>
      {fields.map(([label, value], i) => (
        <span key={label} class="version__field">
          <span class="eyebrow">{label}</span>
          <span class={value !== other[i]?.[1] ? 'version__changed' : ''}>{value}</span>
        </span>
      ))}
    </button>
  );
  const choose = async (which: 'local' | 'remote') => {
    await pickVersion(conflict, which);
  };
  return (
    <Sheet title="Which version?" onClose={onClose}>
      <p class="sheet__text">
        This {NOUN[conflict.table]} was changed on two devices at the same time.
      </p>
      <div class="versions">
        {side('local', mine, theirs)}
        {side('remote', theirs, mine)}
      </div>
      <div class="sheet__actions">
        <button type="button" class="btn btn--primary" onClick={() => void choose('local')}>
          Keep this device’s
        </button>
        <button type="button" class="btn btn--outline" onClick={() => void choose('remote')}>
          Keep other device’s
        </button>
      </div>
    </Sheet>
  );
}

/**
 * What sync may need to show on any screen: the first-sync choice, "Which
 * version?" and the note about edits lost to a delete (plan N1-20, board 9).
 */
export function SyncPopups() {
  const ask = firstSyncAsk.value;
  const conflicts = syncConflicts.value;
  const lost = lostEdits.value;
  const [hidden, setHidden] = useState<string | null>(null);
  const conflict = conflicts.find((c) => c.local.id !== hidden);
  return (
    <>
      {ask && <FirstSyncSheet ask={ask} />}
      {!ask && conflict && (
        <ConflictSheet
          key={conflict.local.id}
          conflict={conflict}
          onClose={() => setHidden(conflict.local.id)}
        />
      )}
      {lost > 0 && (
        <div class="toast" role="status">
          <span>
            {lost === 1
              ? 'A record you edited was deleted on another device.'
              : `${lost} records you edited were deleted on another device.`}
          </span>
          <button type="button" class="toast__action" onClick={() => (lostEdits.value = 0)}>
            OK
          </button>
        </div>
      )}
    </>
  );
}

/** Settings › Restore a day (plan N1-10, board 5). */
export function RestoreScreen() {
  const [days, setDays] = useState<Awaited<ReturnType<typeof snapshots>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState<{ file: StoredFile; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    snapshots()
      .then(setDays)
      .catch(() => setFailed(true));
  }, []);
  const today = localDayKey(new Date().toISOString());
  const label = (day: string) => (day === today ? `Today, ${dayMonth(day)}` : dayMonth(day));
  const restore = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      await restoreDay(confirm.file);
      navigate('/home');
    } catch {
      setFailed(true);
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="page">
      <a href="#/settings" class="back-link">
        <Icon name="chevronLeft" size={20} />
        Settings
      </a>
      <h1 class="page-title page-title--medium">Restore a day</h1>
      <p class="sheet__text">All your devices go back to the day you pick.</p>
      <h2 class="section-head eyebrow">Last 30 days</h2>
      {failed && <p class="note-italic">Couldn’t reach Google Drive. Check the connection.</p>}
      {!failed && days === null && <p class="note-italic">Loading…</p>}
      {days?.length === 0 && <p class="note-italic">No daily copies yet.</p>}
      {days?.map((d) => (
        <div key={d.file.id} class="row">
          <span class="row__name">{label(d.day)}</span>
          <span class="caption">
            {d.records.toLocaleString('en-IN')} {d.records === 1 ? 'record' : 'records'}
          </span>
          <button
            type="button"
            class="btn btn--outline btn--small"
            onClick={() => setConfirm({ file: d.file, label: label(d.day) })}
          >
            Restore
          </button>
        </div>
      ))}
      {confirm && (
        <Sheet title={`Restore ${confirm.label}?`} onClose={() => setConfirm(null)}>
          <p class="sheet__text">All your devices go back to this day.</p>
          <div class="sheet__actions">
            <button
              type="button"
              class="btn btn--primary"
              disabled={busy}
              onClick={() => void restore()}
            >
              Restore
            </button>
            <button type="button" class="btn btn--outline" onClick={() => setConfirm(null)}>
              Cancel
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

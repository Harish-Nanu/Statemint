import { useState } from 'preact/hooks';
import { db } from '../db/database';
import { exportFileName, writeMyMoneyCsv } from '../domain/mymoney';
import {
  addMonths,
  dayMonthYear,
  fromLocalInputs,
  localDayKey,
  monthKeyOf,
  utcRangeOfMonth,
} from '../domain/time';
import type { MoneyRecord, RecordType, UtcIso } from '../domain/types';
import { saveCsv, shareSaved, type SaveResult } from '../platform/files';
import { navigate } from '../state/router';
import { useLiveQuery } from '../state/live';
import { Icon } from '../ui/Icon';

type Period = 'all' | 'month' | 'last' | 'year' | 'dates';

const PERIODS: { value: Period; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'month', label: 'This month' },
  { value: 'last', label: 'Last month' },
  { value: 'year', label: 'This year' },
  { value: 'dates', label: 'Dates' },
];

const TYPES: { value: RecordType; label: string }[] = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
];

/** UTC bounds of a period: start <= dateTime < end. Null means no bound. */
function periodRange(
  period: Period,
  from: string,
  to: string,
  now: Date,
): { start: UtcIso | null; end: UtcIso | null } | null {
  const month = monthKeyOf(now);
  switch (period) {
    case 'all':
      return { start: null, end: null };
    case 'month':
      return utcRangeOfMonth(month);
    case 'last':
      return utcRangeOfMonth(addMonths(month, -1));
    case 'year':
      return {
        start: new Date(now.getFullYear(), 0, 1).toISOString(),
        end: new Date(now.getFullYear() + 1, 0, 1).toISOString(),
      };
    case 'dates': {
      const start = fromLocalInputs(from, '00:00');
      const last = fromLocalInputs(to, '00:00');
      if (!start || !last || last < start) return null;
      const end = new Date(last);
      end.setDate(end.getDate() + 1);
      return { start, end: end.toISOString() };
    }
  }
}

function CheckRow({
  label,
  note,
  checked,
  onToggle,
}: {
  label: string;
  note?: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <label class="check-row check-row--short">
      <input type="checkbox" checked={checked} onChange={onToggle} />
      <span class="check-row__box" aria-hidden="true">
        <Icon name="check" size={14} color="var(--on-ink)" strokeWidth={3.2} />
      </span>
      <span class="check-row__text">
        <span>{label}</span>
        {note && <span class="caption">{note}</span>}
      </span>
    </label>
  );
}

/** Settings › Export records (CSV): MyMoney format, oldest first (plan M5-9, M5-15). */
export function ExportScreen() {
  const today = localDayKey(new Date().toISOString());
  const data = useLiveQuery(async () => {
    const [records, accounts, categories] = await Promise.all([
      db.records.toArray(),
      db.accounts.toArray(),
      db.categories.toArray(),
    ]);
    accounts.sort((a, b) => Number(a.archived) - Number(b.archived) || a.order - b.order);
    return { records, accounts, categories };
  }, []);

  const [period, setPeriod] = useState<Period>('all');
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [skipAccounts, setSkipAccounts] = useState<Set<string>>(new Set());
  const [skipTypes, setSkipTypes] = useState<Set<RecordType>>(new Set());
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<SaveResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggle = <T,>(set: Set<T>, value: T) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    return next;
  };

  const range = periodRange(period, from, to, new Date());
  const ticked = (id: string) => !skipAccounts.has(id);
  const picked: MoneyRecord[] =
    data && range
      ? data.records.filter(
          (r) =>
            (range.start === null || r.dateTime >= range.start) &&
            (range.end === null || r.dateTime < range.end) &&
            !skipTypes.has(r.type) &&
            // A transfer counts when either of its accounts is ticked (plan M5-15).
            (ticked(r.accountId) || (r.type === 'transfer' && ticked(r.toAccountId))),
        )
      : [];
  picked.sort((a, b) => (a.dateTime < b.dateTime ? -1 : a.dateTime > b.dateTime ? 1 : 0));
  const first = picked[0];
  const last = picked[picked.length - 1];
  const span =
    first && last
      ? [first, last].map((r) => dayMonthYear(localDayKey(r.dateTime))).join(' – ')
      : 'No records';
  const name = exportFileName(new Date());

  const doExport = async () => {
    if (!data) return;
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const text = writeMyMoneyCsv(
        picked,
        new Map(data.accounts.map((a) => [a.id, a])),
        new Map(data.categories.map((c) => [c.id, c])),
      );
      const result = await saveCsv(name, text);
      if (result.kind !== 'cancelled') setSaved(result);
    } catch {
      setError('The file could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="form">
      <header class="form-header">
        <button
          type="button"
          class="icon-btn"
          aria-label="Back"
          onClick={() => navigate('/settings')}
        >
          <Icon name="chevronLeft" size={22} />
        </button>
        <h1 class="form-header__title">Export records</h1>
      </header>
      <div class="form__body">
        <fieldset class="field">
          <legend class="field__label">Period</legend>
          <div class="chips">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                class={`chip${period === p.value ? ' chip--on' : ''}`}
                aria-pressed={period === p.value}
                onClick={() => setPeriod(p.value)}
              >
                {p.label}
              </button>
            ))}
          </div>
          {period === 'dates' && (
            <div class="date-pair">
              <label class="field">
                <span class="field__label">From</span>
                <input
                  type="date"
                  class="input-line input-line--date"
                  value={from}
                  onInput={(e) => setFrom(e.currentTarget.value)}
                />
              </label>
              <label class="field">
                <span class="field__label">To</span>
                <input
                  type="date"
                  class="input-line input-line--date"
                  value={to}
                  onInput={(e) => setTo(e.currentTarget.value)}
                />
              </label>
            </div>
          )}
          {period === 'dates' && !range && (
            <p class="error" role="alert">
              Choose a From date on or before the To date.
            </p>
          )}
        </fieldset>

        {data && data.accounts.length > 0 && (
          <fieldset class="field">
            <legend class="field__label">Accounts</legend>
            <div class="checks checks--flush">
              {data.accounts.map((a) => (
                <CheckRow
                  key={a.id}
                  label={a.name}
                  {...(a.archived ? { note: 'Archived' } : {})}
                  checked={ticked(a.id)}
                  onToggle={() => setSkipAccounts(toggle(skipAccounts, a.id))}
                />
              ))}
            </div>
            <p class="caption">A transfer is included when either of its accounts is ticked.</p>
          </fieldset>
        )}

        <fieldset class="field">
          <legend class="field__label">Types</legend>
          <div class="checks checks--flush">
            {TYPES.map((t) => (
              <CheckRow
                key={t.value}
                label={t.label}
                checked={!skipTypes.has(t.value)}
                onToggle={() => setSkipTypes(toggle(skipTypes, t.value))}
              />
            ))}
          </div>
        </fieldset>

        <div class="file-card">
          <Icon name="file" size={22} color="var(--accent)" />
          <span class="file-card__text">
            <span class="file-card__name">{name}</span>
            <span class="caption">
              {span}
              {picked.length > 0 && ' · oldest first'}
            </span>
          </span>
        </div>

        <button
          type="button"
          class="btn btn--primary"
          disabled={!data || picked.length === 0 || busy}
          onClick={() => void doExport()}
        >
          <Icon name="download" size={18} />
          {picked.length === 0
            ? 'Nothing to export'
            : `Export ${picked.length.toLocaleString('en-IN')} ${picked.length === 1 ? 'record' : 'records'}`}
        </button>

        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        {saved && <SavedMessage result={saved} />}
      </div>
    </div>
  );
}

function SavedMessage({ result }: { result: SaveResult }) {
  const [error, setError] = useState(false);
  if (result.kind === 'cancelled') return null;
  return (
    <div class="saved-box" role="status">
      <Icon name="check" size={20} color="var(--accent)" strokeWidth={2.4} />
      <span class="saved-box__text">
        {result.kind === 'saved' && (
          <>
            Saved
            <span class="file-card__name">{result.path}</span>
          </>
        )}
        {result.kind === 'downloads' && (
          <>
            Saved to Downloads
            <span class="file-card__name">{result.name}</span>
          </>
        )}
        {result.kind === 'browser' && (
          <>
            Downloaded
            <span class="file-card__name">{result.name}</span>
          </>
        )}
        {error && <span class="caption">Sharing could not start.</span>}
      </span>
      {result.kind === 'downloads' && (
        <button
          type="button"
          class="btn btn--outline btn--small"
          onClick={() => {
            setError(false);
            shareSaved(result.uri, result.name).catch(() => setError(true));
          }}
        >
          <Icon name="share" size={16} />
          Share
        </button>
      )}
    </div>
  );
}

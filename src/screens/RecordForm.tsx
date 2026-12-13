import { useEffect, useState } from 'preact/hooks';
import { db } from '../db/database';
import { listAccounts } from '../db/accounts';
import { listCategories } from '../db/categories';
import { addRecord, deleteRecord, updateRecord, type RecordInput } from '../db/records';
import { getSettings, setSetting } from '../db/settings';
import { groupAccountsByType } from '../domain/accounts';
import { recordChangeEffect } from '../domain/balances';
import { categoryGrid } from '../domain/grid';
import { formatMoney, parseMoney, recordAmountDisplay } from '../domain/money';
import { fromLocalInputs, localDayKey, nowUtc, shortDate, toLocalInputs } from '../domain/time';
import type {
  Account,
  Category,
  CategoryKind,
  MoneyRecord,
  RecordType,
  SettingsValues,
} from '../domain/types';
import { showAfterSave } from '../state/focus';
import { navigate } from '../state/router';
import { useLiveQuery } from '../state/live';
import { syncBeforeEdit, syncStatus } from '../sync/service';
import { Icon } from '../ui/Icon';
import { Amount, Balance } from '../ui/Money';
import { Segmented } from '../ui/Pickers';
import { Sheet } from '../ui/Sheet';
import { BudgetLine } from './BudgetLine';
import { useBackHandler } from '../state/back';
import { CalculatorSheet } from './Calculator';
import { CategoryForm } from './CategoryForm';
import { FormHeader } from './common';

interface Draft {
  type: RecordType;
  amount: string;
  categoryId: string | null;
  accountId: string | null;
  toAccountId: string | null;
  date: string;
  time: string;
  note: string;
}

type Picker = 'account' | 'from' | 'to' | 'more' | 'calc' | 'newCategory' | 'delete' | null;

export interface RecordFormProps {
  /** Edit this record; leave out to add a new one. */
  recordId?: string;
  /** New record on this local day, "YYYY-MM-DD" (long-press on Home, plan M3-13). */
  date?: string;
  /** New record with this account already picked (from an account's page). */
  accountId?: string;
  /** New expense with this category already picked (from a category's budget). */
  categoryId?: string;
  /** Route to return to after Save, Delete or Back. */
  backTo: string;
}

const amountText = (paise: number) => formatMoney(paise).replace('₹', '');

function nowInputs(): { date: string; time: string } {
  return toLocalInputs(nowUtc());
}

function activeAccounts(accounts: Account[]): Account[] {
  return groupAccountsByType(accounts).flatMap((g) => g.accounts);
}

function newDraft(accounts: Account[], settings: SettingsValues, props: RecordFormProps): Draft {
  const active = activeAccounts(accounts);
  const isActive = (id: string | null | undefined) => !!id && active.some((a) => a.id === id);
  const accountId = isActive(props.accountId)
    ? (props.accountId as string)
    : isActive(settings.lastAccountId)
      ? settings.lastAccountId
      : (active[0]?.id ?? null);
  const now = nowInputs();
  return {
    type: 'expense',
    amount: '',
    categoryId: props.categoryId ?? null,
    accountId,
    toAccountId: null,
    date: props.date ?? now.date,
    time: now.time,
    note: '',
  };
}

function fromRecord(r: MoneyRecord): Draft {
  const { date, time } = toLocalInputs(r.dateTime);
  return {
    type: r.type,
    amount: amountText(r.amount),
    categoryId: r.type === 'transfer' ? null : r.categoryId,
    accountId: r.accountId,
    toAccountId: r.type === 'transfer' ? r.toAccountId : null,
    date,
    time,
    note: r.note,
  };
}

/** What "Save and add another" starts the next record with (plan M3-21). */
function nextDraft(
  saved: Draft,
  keep: SettingsValues['addAnotherKeeps'],
  categories: Category[],
): Draft {
  const now = nowInputs();
  const type = keep.includes('type') ? saved.type : 'expense';
  const kept = categories.find((c) => c.id === saved.categoryId);
  return {
    type,
    amount: keep.includes('amount') ? saved.amount : '',
    categoryId: keep.includes('category') && kept && kept.kind === type ? kept.id : null,
    accountId: saved.accountId,
    toAccountId: type === 'transfer' && keep.includes('type') ? saved.toAccountId : null,
    date: keep.includes('date') ? saved.date : now.date,
    time: keep.includes('time') ? saved.time : now.time,
    note: '',
  };
}

function AccountRowButton({
  label,
  account,
  onClick,
}: {
  label: string;
  account: Account | undefined;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      class="pick-row"
      aria-label={`${label}: ${account?.name ?? 'none'}`}
      onClick={onClick}
    >
      {account ? (
        <>
          <Icon name={account.icon} color={account.color} />
          <span class="row__name">
            {account.name}
            {account.archived && <span class="caption"> · archived</span>}
          </span>
          <Balance paise={account.balance} class="amount--small" />
        </>
      ) : (
        <span class="row__name pick-row__empty">Pick an account</span>
      )}
      <Icon name="chevronDown" size={18} color="var(--muted)" />
    </button>
  );
}

function AccountSheet({
  title,
  accounts,
  selectedId,
  onPick,
  onClose,
}: {
  title: string;
  accounts: Account[];
  selectedId: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <div class="sheet__list">
        {accounts.map((a) => (
          <button
            key={a.id}
            type="button"
            class={`row row--button${a.id === selectedId ? ' row--picked' : ''}`}
            aria-pressed={a.id === selectedId}
            onClick={() => onPick(a.id)}
          >
            <Icon name={a.icon} color={a.color} />
            <span class="row__name">{a.name}</span>
            <Balance paise={a.balance} class="amount--small" />
            <span class="row__check">
              {a.id === selectedId && (
                <Icon name="check" size={20} color="var(--accent)" strokeWidth={2.4} />
              )}
            </span>
          </button>
        ))}
      </div>
      <p class="caption">Archived accounts are not listed.</p>
    </Sheet>
  );
}

function CategoryTiles({
  kind,
  categories,
  selectedId,
  onPick,
  onMore,
  onNew,
}: {
  kind: CategoryKind;
  categories: Category[];
  selectedId: string | null;
  onPick: (id: string) => void;
  onMore: () => void;
  onNew: () => void;
}) {
  const active = categories.filter((c) => c.kind === kind && !c.archived);
  const { tiles, more } = categoryGrid(active);
  const selected = categories.find((c) => c.id === selectedId);
  const inMore = selected && more.some((c) => c.id === selected.id) ? selected : null;
  const tileStyle = (c: Category, on: boolean) =>
    on ? { borderColor: c.color, background: `${c.color}14` } : undefined;
  return (
    <fieldset class="field">
      <legend class="field__label">Category</legend>
      {selected?.archived && selected.kind === kind && (
        <p class="caption">
          <Icon name={selected.icon} size={16} color={selected.color} /> {selected.name} (archived)
          is kept on this record. Pick another to change it.
        </p>
      )}
      <div class="cat-grid">
        {tiles.map((c) => (
          <button
            key={c.id}
            type="button"
            class={`cat-tile${c.id === selectedId ? ' cat-tile--on' : ''}`}
            style={tileStyle(c, c.id === selectedId)}
            aria-pressed={c.id === selectedId}
            onClick={() => onPick(c.id)}
          >
            <Icon name={c.icon} size={22} color={c.color} />
            <span class="cat-tile__name">{c.name}</span>
          </button>
        ))}
        {more.length > 0 && (
          <button
            type="button"
            class={`cat-tile cat-tile--more${inMore ? ' cat-tile--on' : ''}`}
            style={inMore ? tileStyle(inMore, true) : undefined}
            aria-label={
              inMore ? `More categories; ${inMore.name} picked` : `More categories (${more.length})`
            }
            onClick={onMore}
          >
            {/* Always looks like More; a category picked from it is named below the grid. */}
            <Icon name="grid" size={22} {...(inMore ? { color: inMore.color } : {})} />
            <span class="cat-tile__name">More · {more.length}</span>
          </button>
        )}
        <button type="button" class="cat-tile cat-tile--new" onClick={onNew}>
          <Icon name="plus" size={22} />
          <span class="cat-tile__name">New</span>
        </button>
      </div>
      {inMore && (
        <p class="caption picked-in-more">
          <Icon name={inMore.icon} size={16} color={inMore.color} />
          <span>
            <strong>{inMore.name}</strong> · under More
          </span>
        </p>
      )}
    </fieldset>
  );
}

/** Add or edit an expense, income or transfer (plan M3-10 to M3-17). */
export function RecordForm(props: RecordFormProps) {
  const { recordId, backTo } = props;
  const data = useLiveQuery(async () => {
    const [accounts, categories, settings, record] = await Promise.all([
      listAccounts(db, { includeArchived: true }),
      listCategories(db, { includeArchived: true }),
      getSettings(db),
      recordId ? db.records.get(recordId).then((r) => r ?? null) : Promise.resolve(null),
    ]);
    return { accounts, categories, settings, record };
  }, [recordId]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picker, setPicker] = useState<Picker>(null);
  useBackHandler(() => setPicker(null), picker === 'newCategory');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Sync first, so a record deleted on another device isn't edited (plan N1-18).
  useEffect(() => {
    if (recordId) void syncBeforeEdit();
  }, [recordId]);

  useEffect(() => {
    if (!data || draft) return;
    if (recordId) {
      if (data.record) setDraft(fromRecord(data.record));
    } else {
      setDraft(newDraft(data.accounts, data.settings, props));
    }
  }, [data]);

  const back = () => navigate(backTo);

  if (!data) return <div class="page" />;
  if (recordId && data.record === null) {
    const synced = syncStatus.value.phase !== 'off';
    return (
      <div class="page">
        <header class="form-header">
          <button type="button" class="icon-btn" aria-label="Back" onClick={back}>
            <Icon name="chevronLeft" size={22} />
          </button>
          <h1 class="form-header__title">Edit record</h1>
        </header>
        <p class="note-italic">
          {synced ? 'This record was deleted on another device.' : 'This record no longer exists.'}
        </p>
        <button type="button" class="btn btn--outline" onClick={back}>
          {backTo === '/home' ? 'Back to Home' : 'Back'}
        </button>
      </div>
    );
  }
  if (!draft) return <div class="page" />;

  const { accounts, categories, settings, record } = data;
  const active = activeAccounts(accounts);
  const byId = (id: string | null) => accounts.find((a) => a.id === id);
  const pickable = (selected: string | null) => {
    const current = byId(selected);
    return current && current.archived ? [current, ...active] : active;
  };
  const set = (changes: Partial<Draft>) => {
    setDraft({ ...draft, ...changes });
    setError(null);
    setSaved(null);
  };
  const setType = (type: RecordType) => {
    const current = categories.find((c) => c.id === draft.categoryId);
    set({ type, categoryId: current && current.kind === type ? current.id : null });
  };
  const parsedAmount = parseMoney(draft.amount);
  const pickedCategory = categories.find((c) => c.id === draft.categoryId);
  // Budgets follow the record's local month (plan M4-6).
  const budgetMonthKey = /^\d{4}-\d{2}-\d{2}$/.test(draft.date) ? draft.date.slice(0, 7) : null;
  const isTransfer = draft.type === 'transfer';
  const signText = draft.type === 'expense' ? '-₹' : draft.type === 'income' ? '+₹' : '₹';
  const tone = draft.type === 'expense' ? 'neg' : draft.type === 'income' ? 'pos' : 'transfer';

  const buildInput = (): RecordInput | string => {
    if (active.length === 0 && !record) return 'Add an account first, in Accounts.';
    if (parsedAmount === null || parsedAmount <= 0) return 'Enter an amount like 450.00.';
    const dateTime = fromLocalInputs(draft.date, draft.time);
    if (!dateTime) return 'Pick a valid date and time.';
    const note = draft.note.trim();
    if (isTransfer) {
      if (!draft.accountId || !draft.toAccountId) return 'Pick both accounts.';
      if (draft.accountId === draft.toAccountId) return 'From and To must be different accounts.';
      return {
        type: 'transfer',
        amount: parsedAmount,
        accountId: draft.accountId,
        toAccountId: draft.toAccountId,
        dateTime,
        note,
      };
    }
    if (!draft.categoryId) return 'Pick a category.';
    if (!draft.accountId) return 'Pick an account.';
    const kind: CategoryKind = draft.type === 'income' ? 'income' : 'expense';
    return {
      type: kind,
      amount: parsedAmount,
      accountId: draft.accountId,
      categoryId: draft.categoryId,
      dateTime,
      note,
    };
  };

  const save = async (addAnother: boolean) => {
    const input = buildInput();
    if (typeof input === 'string') return setError(input);
    setBusy(true);
    let stored: MoneyRecord;
    try {
      stored = recordId ? await updateRecord(db, recordId, input) : await addRecord(db, input);
      await setSetting(db, 'lastAccountId', input.accountId);
    } catch (e) {
      setBusy(false);
      return setError(e instanceof Error ? e.message : 'Could not save the record.');
    }
    setBusy(false);
    if (!addAnother) {
      showAfterSave(backTo, stored.id, stored.dateTime);
      return back();
    }
    setDraft(nextDraft(draft, settings.addAnotherKeeps, categories));
    setError(null);
    setSaved(
      `Saved ${recordAmountDisplay({ type: input.type, amount: input.amount }).text}. Add the next one.`,
    );
  };

  const deleteEffects = record
    ? [...recordChangeEffect(record, undefined)].map(([id, delta]) => {
        const account = byId(id);
        const name = account?.name ?? 'An account';
        const after = (account?.balance ?? 0) + delta;
        return { name, delta, after };
      })
    : [];

  return (
    <>
      <form
        class="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
      >
        <FormHeader title={recordId ? 'Edit record' : 'Add record'} onBack={back} />
        <div class="form__body">
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
          {saved && (
            <p class="saved-note" role="status">
              <Icon name="check" size={18} color="var(--accent)" strokeWidth={2.4} />
              {saved}
            </p>
          )}
          <Segmented<RecordType>
            label="Record type"
            options={[
              { value: 'expense', label: 'Expense' },
              { value: 'income', label: 'Income' },
              { value: 'transfer', label: 'Transfer' },
            ]}
            value={draft.type}
            onChange={setType}
          />

          <div class="field">
            <label class="field__label" for="rec-amount">
              Amount
            </label>
            <div class={`money-input money-input--big money-input--${tone}`}>
              <span class="money-input__sign">{signText}</span>
              <input
                id="rec-amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={draft.amount}
                onInput={(e) => set({ amount: e.currentTarget.value })}
              />
              <button
                type="button"
                class="icon-btn icon-btn--ring"
                aria-label="Open calculator"
                onClick={() => setPicker('calc')}
              >
                <Icon name="calculator" size={20} />
              </button>
            </div>
          </div>

          {isTransfer ? (
            <div class="field">
              <div class="transfer-pair">
                <span class="field__label transfer-pair__from-label">From</span>
                <div class="transfer-pair__from">
                  <AccountRowButton
                    label="From"
                    account={byId(draft.accountId)}
                    onClick={() => setPicker('from')}
                  />
                </div>
                <span class="field__label transfer-pair__to-label">To</span>
                <div class="transfer-pair__to">
                  <AccountRowButton
                    label="To"
                    account={byId(draft.toAccountId)}
                    onClick={() => setPicker('to')}
                  />
                </div>
                {/* Halfway between the two rows, on the right (spans rows 2 to 4). */}
                <button
                  type="button"
                  class="icon-btn icon-btn--ring transfer-pair__swap"
                  aria-label="Swap From and To"
                  onClick={() =>
                    set({ accountId: draft.toAccountId, toAccountId: draft.accountId })
                  }
                >
                  <Icon name="swap" size={18} />
                </button>
              </div>
              <p class="caption">
                Moves money between your accounts; not counted as income or expense.
              </p>
            </div>
          ) : (
            <>
              <CategoryTiles
                kind={draft.type as CategoryKind}
                categories={categories}
                selectedId={draft.categoryId}
                onPick={(categoryId) => set({ categoryId })}
                onMore={() => setPicker('more')}
                onNew={() => setPicker('newCategory')}
              />
              {draft.type === 'expense' && pickedCategory && budgetMonthKey && (
                <BudgetLine
                  key={`${pickedCategory.id}-${budgetMonthKey}`}
                  category={pickedCategory}
                  month={budgetMonthKey}
                  amount={parsedAmount}
                  original={record}
                />
              )}
              <div class="field">
                <span class="field__label">Account</span>
                <AccountRowButton
                  label="Account"
                  account={byId(draft.accountId)}
                  onClick={() => setPicker('account')}
                />
              </div>
            </>
          )}

          <div class="field-pair">
            <div class="field">
              <label class="field__label" for="rec-date">
                Date
              </label>
              <input
                id="rec-date"
                type="date"
                class="input-line"
                value={draft.date}
                onInput={(e) => set({ date: e.currentTarget.value })}
              />
            </div>
            <div class="field">
              <label class="field__label" for="rec-time">
                Time
              </label>
              <input
                id="rec-time"
                type="time"
                class="input-line input-line--mono"
                value={draft.time}
                onInput={(e) => set({ time: e.currentTarget.value })}
              />
            </div>
          </div>
          {draft.date && <p class="caption field-after">{shortDate(draft.date)}</p>}

          <div class="field">
            <label class="field__label" for="rec-note">
              Note
            </label>
            <input
              id="rec-note"
              class="input-line input-line--note"
              value={draft.note}
              autoComplete="off"
              placeholder="Optional, e.g. Lunch with team"
              onInput={(e) => set({ note: e.currentTarget.value })}
            />
          </div>

          {recordId ? (
            <button type="button" class="btn btn--danger" onClick={() => setPicker('delete')}>
              <Icon name="trash" size={18} />
              Delete record
            </button>
          ) : (
            <div class="field">
              <button
                type="button"
                class="btn btn--outline"
                disabled={busy}
                onClick={() => void save(true)}
              >
                <Icon name="plus" size={18} />
                Save and add another
              </button>
              <p class="caption caption--center">
                Keeps{' '}
                {settings.addAnotherKeeps.length ? settings.addAnotherKeeps.join(', ') : 'nothing'}{' '}
                from this record; change it in Settings.
              </p>
            </div>
          )}
        </div>
      </form>

      {(picker === 'account' || picker === 'from' || picker === 'to') && (
        <AccountSheet
          title={
            picker === 'account' ? 'Account' : picker === 'from' ? 'From account' : 'To account'
          }
          accounts={pickable(picker === 'to' ? draft.toAccountId : draft.accountId)}
          selectedId={picker === 'to' ? draft.toAccountId : draft.accountId}
          onPick={(id) => {
            set(picker === 'to' ? { toAccountId: id } : { accountId: id });
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}

      {picker === 'more' && (
        <Sheet title="More categories" onClose={() => setPicker(null)}>
          <div class="sheet__list">
            {categoryGrid(categories.filter((c) => c.kind === draft.type && !c.archived)).more.map(
              (c) => (
                <button
                  key={c.id}
                  type="button"
                  class={`row row--button${c.id === draft.categoryId ? ' row--picked' : ''}`}
                  aria-pressed={c.id === draft.categoryId}
                  onClick={() => {
                    set({ categoryId: c.id });
                    setPicker(null);
                  }}
                >
                  <Icon name={c.icon} color={c.color} />
                  <span class="row__name">{c.name}</span>
                  <span class="row__check">
                    {c.id === draft.categoryId && (
                      <Icon name="check" size={20} color="var(--accent)" strokeWidth={2.4} />
                    )}
                  </span>
                </button>
              ),
            )}
          </div>
          <a class="caption link" href="#/settings/categories">
            Choose which categories show in the grid
          </a>
        </Sheet>
      )}

      {picker === 'calc' && (
        <CalculatorSheet
          start={parsedAmount}
          onUse={(paise) => {
            set({ amount: amountText(paise) });
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}

      {picker === 'newCategory' && (
        <div class="overlay" role="dialog" aria-modal="true" aria-label="Add category">
          <CategoryForm
            id={draft.type === 'income' ? 'new-income' : 'new-expense'}
            onDone={(savedId) => {
              if (savedId) set({ categoryId: savedId });
              setPicker(null);
            }}
          />
        </div>
      )}

      {picker === 'delete' && record && (
        <Sheet title="Delete this record?" onClose={() => setPicker(null)}>
          <div class="mini-receipt">
            <span class="mini-receipt__line">
              <span class="caption">{toLocalInputs(record.dateTime).time}</span>
              <span class="mini-receipt__what">
                {record.type === 'transfer'
                  ? 'TRANSFER'
                  : (
                      categories.find((c) => c.id === record.categoryId)?.name ?? 'Record'
                    ).toUpperCase()}
              </span>
              <Amount display={recordAmountDisplay(record)} />
            </span>
            <span class="caption">
              {shortDate(localDayKey(record.dateTime))} ·{' '}
              {record.type === 'transfer'
                ? `${byId(record.accountId)?.name ?? '?'} → ${byId(record.toAccountId)?.name ?? '?'}`
                : (byId(record.accountId)?.name ?? '?')}
              {record.note ? ` · ${record.note}` : ''}
            </span>
          </div>
          <p class="sheet__text">
            {deleteEffects.map((e, i) => (
              <span key={e.name}>
                {i > 0 ? ' ' : ''}
                {e.name} goes {e.delta > 0 ? 'up' : 'down'} by {formatMoney(Math.abs(e.delta))} to{' '}
                <Balance paise={e.after} class="amount--small" />.
              </span>
            ))}{' '}
            This can't be undone.
          </p>
          <div class="sheet__actions">
            <button
              type="button"
              class="btn btn--danger-solid"
              onClick={async () => {
                await deleteRecord(db, record.id);
                back();
              }}
            >
              Delete record
            </button>
            <button type="button" class="btn btn--outline" onClick={() => setPicker(null)}>
              Cancel
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}

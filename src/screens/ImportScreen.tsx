import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { listAccounts } from '../db/accounts';
import { listCategories } from '../db/categories';
import { db } from '../db/database';
import { getSettings } from '../db/settings';
import {
  NEW_CATEGORY_LOOK,
  newAccountLook,
  newCategoryLook,
  previewImport,
  runImport,
  type ImportPreview,
  type ImportResult,
} from '../db/importer';
import { ACCOUNT_TYPE_LABELS } from '../domain/accounts';
import {
  defaultChoices,
  summarizeFile,
  type AccountChoice,
  type CategoryChoice,
  type FileAccount,
  type FileCategory,
  type FileSummary,
  type ImportChoices,
  type NewLook,
} from '../domain/importMatch';
import { formatMoney, recordAmountDisplay } from '../domain/money';
import { CSV_COLUMNS, ImportFileError, readMyMoneyCsv, type ReadResult } from '../domain/mymoney';
import { dayMonthYear, localDayKey } from '../domain/time';
import { ACCOUNT_TYPES, type Account, type Category, type CategoryKind } from '../domain/types';
import { useBackHandler } from '../state/back';
import { navigate } from '../state/router';
import { Icon } from '../ui/Icon';
import { ACCOUNT_ICONS, CATEGORY_ICONS } from '../ui/icons';
import { ColorPicker, IconPicker } from '../ui/Pickers';
import { Amount, Balance } from '../ui/Money';
import { Sheet } from '../ui/Sheet';

type Step = 1 | 2 | 3 | 4 | 5 | 'done';
const NEW_CATEGORY_COLOR = NEW_CATEGORY_LOOK.color;
const STEPS = 5;

interface Loaded {
  fileName: string;
  size: number;
  read: ReadResult;
  summary: FileSummary;
  accounts: Account[];
  categories: Category[];
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

function fileSize(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

function dayRange(first: string | null, last: string | null): string {
  if (!first || !last) return '';
  const [a, b] = [dayMonthYear(localDayKey(first)), dayMonthYear(localDayKey(last))];
  return a === b ? a : `${a} – ${b}`;
}

function StepHeader({
  step,
  onBack,
  action,
}: {
  step: number;
  onBack: () => void;
  action?: { label: string; disabled?: boolean; run: () => void };
}) {
  return (
    <>
      <header class="form-header">
        <button type="button" class="icon-btn" aria-label="Back" onClick={onBack}>
          <Icon name="chevronLeft" size={22} />
        </button>
        <h1 class="form-header__title">Import records</h1>
        {action && (
          <button
            type="button"
            class="btn btn--primary btn--small"
            disabled={action.disabled}
            onClick={action.run}
          >
            {action.label}
          </button>
        )}
      </header>
      <div class="steps" aria-label={`Step ${step} of ${STEPS}`}>
        {Array.from({ length: STEPS }, (_, i) => (
          <span
            key={i}
            class={`steps__dot${i + 1 === step ? ' steps__dot--on' : i + 1 < step ? ' steps__dot--done' : ''}`}
          />
        ))}
        <span class="caption">
          Step {step} of {STEPS}
        </span>
      </div>
    </>
  );
}

function Kv({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div class="hint-row">
      <span>{label}</span>
      {children}
    </div>
  );
}

function Found({ label = 'Found' }: { label?: string }) {
  return (
    <span class="found">
      <Icon name="check" size={16} color="var(--accent)" strokeWidth={2.4} />
      {label}
    </span>
  );
}

/** Settings › Import records (CSV): five steps, saved at the end in one go (plan M5-2). */
export function ImportScreen() {
  const [step, setStep] = useState<Step>(1);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [choices, setChoices] = useState<ImportChoices | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  const readFile = async (file: File) => {
    setError(null);
    try {
      const read = readMyMoneyCsv(await file.text());
      const [accounts, categories, settings] = await Promise.all([
        listAccounts(db, { includeArchived: true }),
        listCategories(db, { includeArchived: true }),
        getSettings(db),
      ]);
      const summary = summarizeFile(read.rows, accounts, categories, settings.importMemory);
      setLoaded({ fileName: file.name, size: file.size, read, summary, accounts, categories });
      setChoices(defaultChoices(summary));
    } catch (e) {
      setLoaded(null);
      setError(e instanceof ImportFileError ? e.message : 'This file could not be read as CSV.');
    }
  };

  const back = () => {
    if (step === 1 || step === 'done') navigate('/settings');
    else setStep((step - 1) as Step);
  };
  // The phone's back button steps back through the import, like the back arrow.
  useBackHandler(back, step !== 1 && step !== 'done');

  if (step === 'done' && result && loaded) {
    return (
      <ImportDone
        result={result}
        fileName={loaded.fileName}
        skipped={loaded.read.problems.length}
      />
    );
  }

  if (step === 1 || !loaded || !choices) {
    return (
      <div class="form">
        <StepHeader
          step={1}
          onBack={back}
          action={{ label: 'Next', disabled: !loaded?.read.rows.length, run: () => setStep(2) }}
        />
        <div class="form__body">
          <p class="lead lead--flush">
            Bring in records from a CSV file: a MyMoney export, or a file Statemint exported.
          </p>
          <label class="file-drop">
            <input
              type="file"
              accept=".csv,text/csv,text/comma-separated-values"
              class="visually-hidden"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                if (file) void readFile(file);
                e.currentTarget.value = '';
              }}
            />
            <Icon name="upload" size={30} />
            <span class="file-drop__title">
              {loaded ? 'Choose another file' : 'Choose a CSV file'}
            </span>
            <span class="caption">From this device, Google Drive or Downloads</span>
          </label>
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
          {loaded && (
            <div class="file-card">
              <Icon name="file" size={22} color="var(--accent)" />
              <span class="file-card__text">
                <span class="file-card__name">{loaded.fileName}</span>
                <span class="caption">
                  {fileSize(loaded.size)} ·{' '}
                  {loaded.read.rows.length
                    ? plural(loaded.read.rows.length, 'record')
                    : 'no records can be read'}
                </span>
              </span>
            </div>
          )}
          <div class="field">
            <span class="field__label">The file needs these columns</span>
            <div class="col-tags">
              {CSV_COLUMNS.map((c) => (
                <span key={c} class="col-tag">
                  {c}
                </span>
              ))}
            </div>
            <p class="caption">
              One row per record, with a header row first. Nothing is saved until the last step.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const { summary, read } = loaded;

  if (step === 2) {
    // Names matched in an earlier import count as found (plan M5-17).
    const newAccounts = summary.accounts.filter((a) => !a.found && !a.remembered).length;
    const newCategories = summary.categories.filter((c) => !c.found && !c.remembered).length;
    return (
      <div class="form">
        <StepHeader step={2} onBack={back} action={{ label: 'Next', run: () => setStep(3) }} />
        <div class="form__body form__body--tight">
          <div class="file-line">
            <Icon name="file" size={22} color="var(--accent)" />
            <span class="file-card__name">{loaded.fileName}</span>
          </div>
          <div>
            <h2 class="section-head eyebrow section-head--flush">
              In the file · {plural(read.rows.length, 'record')}
            </h2>
            {(['expense', 'income', 'transfer'] as const).map((type) => {
              const c = summary.counts[type];
              if (!c.records) return null;
              const label =
                type === 'expense'
                  ? plural(c.records, 'expense')
                  : type === 'income'
                    ? `${c.records.toLocaleString('en-IN')} income`
                    : plural(c.records, 'transfer');
              return (
                <Kv key={type} label={label}>
                  <Amount
                    display={recordAmountDisplay({ type, amount: c.amount })}
                    class="amount--small"
                  />
                </Kv>
              );
            })}
            <Kv label="Dates">
              <span>{dayRange(summary.first, summary.last)}</span>
            </Kv>
            <Kv label={plural(summary.accounts.length, 'account')}>
              <span>
                {newAccounts} new · {summary.accounts.length - newAccounts} found
              </span>
            </Kv>
            <Kv label={plural(summary.categories.length, 'category', 'categories')}>
              <span>
                {newCategories} new · {summary.categories.length - newCategories} found
              </span>
            </Kv>
          </div>
          {read.problems.length > 0 && <ProblemBox problems={read.problems} />}
          <p class="caption">
            Rows the same as a record already in Statemint are skipped; the review step counts them.
          </p>
        </div>
      </div>
    );
  }

  if (step === 3) {
    return (
      <AccountsStep
        loaded={loaded}
        choices={choices}
        onChoose={(key, choice) =>
          setChoices({ ...choices, accounts: new Map(choices.accounts).set(key, choice) })
        }
        onBack={back}
        onNext={() => setStep(4)}
      />
    );
  }

  if (step === 4) {
    return (
      <CategoriesStep
        loaded={loaded}
        choices={choices}
        onChoose={(key, choice) =>
          setChoices({ ...choices, categories: new Map(choices.categories).set(key, choice) })
        }
        onBack={back}
        onNext={() => setStep(5)}
      />
    );
  }

  return (
    <ReviewStep
      loaded={loaded}
      choices={choices}
      onBack={back}
      onDone={(r) => {
        setResult(r);
        setStep('done');
      }}
    />
  );
}

function ProblemBox({ problems }: { problems: { line: number; message: string }[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? problems : problems.slice(0, 8);
  return (
    <div class="problem-box">
      <div class="problem-box__title">
        <Icon name="warning" size={18} color="var(--neg)" />
        {plural(problems.length, "row can't", "rows can't")} be read; skipped
      </div>
      {shown.map((p) => (
        <div key={`${p.line}-${p.message}`} class="problem-box__row">
          <span class="problem-box__line">Line {p.line}</span>
          <span>{p.message}</span>
        </div>
      ))}
      {problems.length > shown.length && (
        <button type="button" class="link-btn" onClick={() => setAll(true)}>
          Show all {problems.length}
        </button>
      )}
    </div>
  );
}

function recordsLabel(n: number) {
  return plural(n, 'record');
}

function AccountsStep({
  loaded,
  choices,
  onChoose,
  onBack,
  onNext,
}: {
  loaded: Loaded;
  choices: ImportChoices;
  onChoose: (key: string, choice: AccountChoice) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const [open, setOpen] = useState<FileAccount | null>(null);
  const [editing, setEditing] = useState<FileAccount | null>(null);
  const byId = new Map(loaded.accounts.map((a) => [a.id, a]));

  return (
    <div class="form">
      <StepHeader step={3} onBack={onBack} action={{ label: 'Next', run: onNext }} />
      <div class="form__body form__body--tight">
        <div>
          <h2 class="step-title">Accounts in the file</h2>
          <p class="caption caption--spaced">
            Each name is matched to one of your accounts. Tap a choice to create it as a new account
            (pick its type) or to use one you already have.
          </p>
        </div>
        <div class="match-list">
          {loaded.summary.accounts.map((a) => {
            const choice = choices.accounts.get(a.key);
            const picked = choice?.kind === 'existing' ? byId.get(choice.id) : undefined;
            const newLook =
              choice?.kind === 'new'
                ? (choice.look ?? newAccountLook(a.name, choice.type))
                : newAccountLook(a.name, 'bank');
            return (
              <div key={a.key} class="match">
                <div class="match__top">
                  <span class="match__name">
                    {a.name}
                    <span class="caption">{recordsLabel(a.records)}</span>
                  </span>
                  {choice?.kind === 'new' ? (
                    <span class="badge">New</span>
                  ) : picked && picked.id === a.found?.id ? (
                    <Found />
                  ) : picked && picked.id === a.remembered?.id ? (
                    <Found label="As last import" />
                  ) : null}
                </div>
                <div class="pick-line">
                  <button type="button" class="pick-box" onClick={() => setOpen(a)}>
                    {choice?.kind === 'new' ? (
                      <>
                        <Icon name={newLook.icon} size={18} color={newLook.color} />
                        <span class="pick-box__text">Create “{newLook.name}”</span>
                        <span class="caption">{ACCOUNT_TYPE_LABELS[choice.type]}</span>
                      </>
                    ) : picked ? (
                      <>
                        <Icon name={picked.icon} size={18} color={picked.color} />
                        <span class="pick-box__text">
                          {picked.name}
                          {picked.archived && <span class="caption"> · archived</span>}
                        </span>
                        <Balance paise={picked.balance} class="amount--small" />
                      </>
                    ) : null}
                    <Icon name="chevronDown" size={16} color="var(--muted)" />
                  </button>
                  {choice?.kind === 'new' && (
                    <button
                      type="button"
                      class="icon-btn icon-btn--ring"
                      aria-label={`Edit the new account “${newLook.name}”`}
                      onClick={() => setEditing(a)}
                    >
                      <Icon name="more" size={20} strokeWidth={3} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <p class="caption">
          A new account starts at ₹0.00; its balance comes from the imported records. Tap ⋯ next to
          one to change its name, icon or color.
        </p>
      </div>
      {open && (
        <AccountChoiceSheet
          fileAccount={open}
          choice={choices.accounts.get(open.key)}
          accounts={loaded.accounts.filter(
            (a) => !a.archived || a.id === open.found?.id || a.id === open.remembered?.id,
          )}
          onPick={(choice) => {
            // Changing the type of a new account keeps a name and look already edited.
            const before = choices.accounts.get(open.key);
            onChoose(
              open.key,
              choice.kind === 'new' && before?.kind === 'new' && before.look
                ? { ...choice, look: before.look }
                : choice,
            );
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {editing &&
        (() => {
          const choice = choices.accounts.get(editing.key);
          if (choice?.kind !== 'new') return null;
          return (
            <NewLookSheet
              title="New account"
              look={choice.look ?? newAccountLook(editing.name, choice.type)}
              icons={Object.keys(ACCOUNT_ICONS)}
              columns={8}
              account
              onSave={(look) => {
                onChoose(editing.key, { ...choice, look });
                setEditing(null);
              }}
              onClose={() => setEditing(null)}
            />
          );
        })()}
    </div>
  );
}

/** Name, icon and color of an account or category the import will create (the ⋯ button). */
function NewLookSheet({
  title,
  look,
  icons,
  columns,
  account = false,
  onSave,
  onClose,
}: {
  title: string;
  look: NewLook;
  icons: string[];
  columns: number;
  account?: boolean;
  onSave: (look: NewLook) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState(look);
  const name = form.name.trim();
  const error =
    name === ''
      ? 'Give it a name.'
      : account && name.includes('->')
        ? 'The name cannot contain "->"; CSV export uses it for transfers.'
        : null;
  return (
    <Sheet title={title} onClose={onClose}>
      <div class="field">
        <label class="field__label" for="new-look-name">
          Name
        </label>
        <input
          id="new-look-name"
          class="input-line"
          value={form.name}
          autoComplete="off"
          onInput={(e) => setForm({ ...form, name: e.currentTarget.value })}
        />
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
      </div>
      <IconPicker
        icons={icons}
        value={form.icon}
        color={form.color}
        columns={columns}
        onChange={(icon) => setForm({ ...form, icon })}
      />
      <ColorPicker value={form.color} onChange={(color) => setForm({ ...form, color })} />
      <div class="sheet__actions">
        <button
          type="button"
          class="btn btn--primary"
          disabled={error !== null}
          onClick={() => onSave({ ...form, name })}
        >
          Done
        </button>
      </div>
    </Sheet>
  );
}

function AccountChoiceSheet({
  fileAccount,
  choice,
  accounts,
  onPick,
  onClose,
}: {
  fileAccount: FileAccount;
  choice: AccountChoice | undefined;
  accounts: Account[];
  onPick: (choice: AccountChoice) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={`“${fileAccount.name}”`} onClose={onClose}>
      <p class="field__label">Create a new account, of type</p>
      <div class="chips">
        {ACCOUNT_TYPES.map((type) => {
          const on = choice?.kind === 'new' && choice.type === type;
          return (
            <button
              key={type}
              type="button"
              class={`chip${on ? ' chip--on' : ''}`}
              aria-pressed={on}
              onClick={() => onPick({ kind: 'new', type })}
            >
              {ACCOUNT_TYPE_LABELS[type]}
            </button>
          );
        })}
      </div>
      {accounts.length > 0 && (
        <>
          <p class="field__label sheet__gap">Or use one of your accounts</p>
          <div class="sheet__list">
            {accounts.map((a) => {
              const on = choice?.kind === 'existing' && choice.id === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  class={`row row--button${on ? ' row--picked' : ''}`}
                  aria-pressed={on}
                  onClick={() => onPick({ kind: 'existing', id: a.id })}
                >
                  <Icon name={a.icon} color={a.color} />
                  <span class="row__name">
                    {a.name}
                    {a.archived && <span class="caption"> · archived</span>}
                  </span>
                  <Balance paise={a.balance} class="amount--small" />
                  <span class="row__check">
                    {on && <Icon name="check" size={20} color="var(--accent)" strokeWidth={2.4} />}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </Sheet>
  );
}

function CategoriesStep({
  loaded,
  choices,
  onChoose,
  onBack,
  onNext,
}: {
  loaded: Loaded;
  choices: ImportChoices;
  onChoose: (key: string, choice: CategoryChoice) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const [open, setOpen] = useState<FileCategory | null>(null);
  const [editing, setEditing] = useState<FileCategory | null>(null);
  const byId = new Map(loaded.categories.map((c) => [c.id, c]));
  // A found name goes in the choice lists too when an earlier import matched it elsewhere.
  const needsChoice = (c: FileCategory) =>
    !c.found || (c.remembered !== null && c.remembered.id !== c.found.id);
  const notFound = (kind: CategoryKind) =>
    loaded.summary.categories.filter((c) => c.kind === kind && needsChoice(c));
  const found = loaded.summary.categories.filter((c) => !needsChoice(c));

  const row = (c: FileCategory) => {
    const choice = choices.categories.get(c.key);
    const isNew = !choice || choice.kind === 'new';
    const newLook = (choice?.kind === 'new' ? choice.look : undefined) ?? newCategoryLook(c.name);
    // The same name, else the closest one: the first pill.
    const closest = c.found ?? c.suggestion;
    const usesClosest = choice?.kind === 'existing' && choice.id === closest?.id;
    const other = choice?.kind === 'existing' && !usesClosest ? byId.get(choice.id) : undefined;
    const asLast = choice?.kind === 'existing' && choice.id === c.remembered?.id;
    return (
      <div key={c.key} class="match">
        <span class="match__name match__name--inline">
          {c.name} <span class="spent-note">· {c.records}</span>
          {asLast && <span class="caption"> · as last import</span>}
        </span>
        <div class="pills">
          {closest && (
            <button
              type="button"
              class={`pill${usesClosest ? ' pill--on' : ''}`}
              aria-pressed={usesClosest}
              onClick={() => onChoose(c.key, { kind: 'existing', id: closest.id })}
            >
              <Icon name={closest.icon} size={16} />
              Use {closest.name}
            </button>
          )}
          {!c.found && (
            <button
              type="button"
              class={`pill${isNew ? ' pill--on' : ''}`}
              aria-pressed={isNew}
              onClick={() => onChoose(c.key, choice?.kind === 'new' ? choice : { kind: 'new' })}
            >
              {choice?.kind === 'new' && choice.look ? (
                <Icon name={newLook.icon} size={16} />
              ) : (
                <Icon name="plus" size={14} strokeWidth={2.2} />
              )}
              Create “{newLook.name}”
            </button>
          )}
          {!c.found && isNew && (
            <button
              type="button"
              class="pill pill--icon"
              aria-label={`Edit the new category “${newLook.name}”`}
              onClick={() => setEditing(c)}
            >
              <Icon name="more" size={18} strokeWidth={3} />
            </button>
          )}
          <button
            type="button"
            class={`pill${other ? ' pill--on' : ''}`}
            aria-pressed={!!other}
            onClick={() => setOpen(c)}
          >
            {other ? (
              <>
                <Icon name={other.icon} size={16} />
                {other.name}
              </>
            ) : (
              'Choose…'
            )}
            <Icon name="chevronDown" size={14} />
          </button>
        </div>
      </div>
    );
  };

  const expense = notFound('expense');
  const income = notFound('income');
  return (
    <div class="form">
      <StepHeader step={4} onBack={onBack} action={{ label: 'Review', run: onNext }} />
      <div class="form__body form__body--tight">
        <div>
          <h2 class="step-title">Categories in the file</h2>
          <p class="caption caption--spaced">
            For each name not in Statemint: use the closest category you have, create a new one, or
            choose any of yours.
          </p>
        </div>
        {expense.length > 0 && (
          <div>
            <h2 class="section-head eyebrow section-head--flush">
              Expense · not found <span class="section-head__note">{expense.length}</span>
            </h2>
            {expense.map(row)}
          </div>
        )}
        {income.length > 0 && (
          <div>
            <h2 class="section-head eyebrow section-head--flush">
              Income · not found <span class="section-head__note">{income.length}</span>
            </h2>
            {income.map(row)}
          </div>
        )}
        {found.length > 0 && (
          <div>
            <h2 class="section-head eyebrow section-head--flush">
              Found · same name <span class="section-head__note">{found.length}</span>
            </h2>
            {found.map((c) => (
              <div key={c.key} class="row">
                <Icon name={c.found?.icon ?? 'dots'} color={c.found?.color ?? NEW_CATEGORY_COLOR} />
                <span class="row__name">
                  {c.found?.name ?? c.name} <span class="spent-note">· {c.records}</span>
                  {c.found?.archived && <span class="caption"> · archived</span>}
                </span>
                <span class="caption">{c.kind === 'expense' ? 'Expense' : 'Income'}</span>
                <Found label="" />
              </div>
            ))}
          </div>
        )}
        {loaded.summary.categories.length === 0 && (
          <p class="caption">The file has only transfers, so no categories are needed.</p>
        )}
        <p class="caption">
          New categories get the Other icon in slate; tap ⋯ next to one to change its name, icon or
          color.
        </p>
      </div>
      {open && (
        <Sheet title={`“${open.name}” · ${open.kind}`} onClose={() => setOpen(null)}>
          <div class="sheet__list">
            {loaded.categories
              .filter((c) => c.kind === open.kind && !c.archived)
              .map((c) => {
                const choice = choices.categories.get(open.key);
                const on = choice?.kind === 'existing' && choice.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    class={`row row--button${on ? ' row--picked' : ''}`}
                    aria-pressed={on}
                    onClick={() => {
                      onChoose(open.key, { kind: 'existing', id: c.id });
                      setOpen(null);
                    }}
                  >
                    <Icon name={c.icon} color={c.color} />
                    <span class="row__name">{c.name}</span>
                    <span class="row__check">
                      {on && (
                        <Icon name="check" size={20} color="var(--accent)" strokeWidth={2.4} />
                      )}
                    </span>
                  </button>
                );
              })}
          </div>
        </Sheet>
      )}
      {editing && (
        <NewLookSheet
          title={`New ${editing.kind} category`}
          look={(() => {
            const choice = choices.categories.get(editing.key);
            return (
              (choice?.kind === 'new' ? choice.look : undefined) ?? newCategoryLook(editing.name)
            );
          })()}
          icons={Object.keys(CATEGORY_ICONS)}
          columns={7}
          onSave={(look) => {
            onChoose(editing.key, { kind: 'new', look });
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ReviewStep({
  loaded,
  choices,
  onBack,
  onDone,
}: {
  loaded: Loaded;
  choices: ImportChoices;
  onBack: () => void;
  onDone: (result: ImportResult) => void;
}) {
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    previewImport(db, loaded.read.rows, loaded.summary, choices).then(
      (p) => live && setPreview(p),
      () => live && setError('Could not prepare the import. Go back and check the choices.'),
    );
    return () => {
      live = false;
    };
  }, [loaded, choices]);

  const count = preview?.drafts.length ?? 0;
  const doImport = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await runImport(db, loaded.read.rows, loaded.summary, choices));
    } catch {
      setError('Nothing was imported: something changed or failed. Try again.');
      setBusy(false);
    }
  };

  const newCats = preview?.newCategories ?? [];
  const newExpense = newCats.filter((c) => c.kind === 'expense').length;
  const skippedRead = loaded.read.problems.length + (preview?.problems.length ?? 0);

  return (
    <div class="form">
      <StepHeader
        step={5}
        onBack={onBack}
        action={{
          label: 'Import',
          disabled: !preview || count === 0 || busy,
          run: () => void doImport(),
        }}
      />
      <div class="form__body form__body--tight">
        <h2 class="step-title">Ready to import</h2>
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        {preview && (
          <>
            <div class="hints">
              <Kv label="Records to add">
                <span class="amount amount--small">{count.toLocaleString('en-IN')}</span>
              </Kv>
              <Kv label="Skipped: can't be read">
                <span class="amount amount--small">{skippedRead}</span>
              </Kv>
              <Kv label="Skipped: already in Statemint">
                <span class="amount amount--small">{preview.duplicates}</span>
              </Kv>
              <Kv label="New accounts">
                <span class="amount amount--small">{preview.newAccounts.length}</span>
              </Kv>
              <Kv label="New categories">
                <span>
                  {newCats.length}
                  {newCats.length > 0 &&
                    ` (${newExpense} expense, ${newCats.length - newExpense} income)`}
                </span>
              </Kv>
            </div>
            {preview.problems.length > 0 && <ProblemBox problems={preview.problems} />}
            {preview.balances.length > 0 && (
              <div>
                <h2 class="section-head eyebrow section-head--flush">Balances after the import</h2>
                {preview.balances.map((b) => (
                  <div key={b.id} class="balance-after">
                    <span>{b.name}</span>
                    <Balance paise={b.after} class="amount--small" />
                    <span class="caption">
                      {b.isNew ? `new · ${ACCOUNT_TYPE_LABELS[b.type]}` : 'existing'}
                    </span>
                    <span class="spent-note">was {formatMoney(b.before)}</span>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              class="btn btn--primary"
              disabled={count === 0 || busy}
              onClick={() => void doImport()}
            >
              {count === 0 ? 'Nothing new to import' : `Import ${recordsLabel(count)}`}
            </button>
            <p class="caption caption--center">
              Everything is saved in one step: all of it, or nothing if something fails.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function ImportDone({
  result,
  fileName,
  skipped,
}: {
  result: ImportResult;
  fileName: string;
  skipped: number;
}) {
  const added: string[] = [];
  if (result.accountsCreated) added.push(plural(result.accountsCreated, 'account'));
  if (result.categoriesCreated) {
    added.push(plural(result.categoriesCreated, 'category', 'categories'));
  }
  const skippedTotal = skipped + result.problems.length;
  return (
    <div class="page done-page">
      <span class="done-page__mark">
        <Icon name="check" size={30} color="#FFFFFF" strokeWidth={2.6} />
      </span>
      <h1 class="page-title page-title--medium">{plural(result.added, 'record')} imported</h1>
      <p class="lead">
        From {fileName}.{' '}
        {added.length > 0 &&
          `${added.join(' and ')} ${result.accountsCreated + result.categoriesCreated === 1 ? 'was' : 'were'} added. `}
        {result.duplicates > 0 &&
          `${plural(result.duplicates, 'record')} already in Statemint skipped. `}
        {skippedTotal > 0 && `${plural(skippedTotal, 'row')} that can't be read skipped.`}
      </p>
      <button type="button" class="btn btn--primary" onClick={() => navigate('/home')}>
        Go to Home
      </button>
      <button type="button" class="btn btn--outline" onClick={() => navigate('/settings')}>
        Back to Settings
      </button>
      {result.categoriesCreated > 0 && (
        <p class="caption">
          New categories use the Other icon in slate; change them in Settings › Categories.
        </p>
      )}
    </div>
  );
}

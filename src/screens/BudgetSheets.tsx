import type { ComponentChild } from 'preact';
import { useState } from 'preact/hooks';
import { db } from '../db/database';
import { getCategoryBudget, removeBudget, setBudget } from '../db/budgets';
import type { BudgetScope } from '../domain/budgets';
import { formatMoney, parseMoney } from '../domain/money';
import { addMonths, monthName } from '../domain/time';
import type { Category, MonthKey, Paise } from '../domain/types';
import { useLiveQuery } from '../state/live';
import { Icon } from '../ui/Icon';
import { Balance } from '../ui/Money';
import { Segmented } from '../ui/Pickers';
import { Sheet } from '../ui/Sheet';
import { CalculatorSheet } from './Calculator';

const amountText = (paise: Paise) => formatMoney(paise).replace('₹', '');

function Hint({ label, value }: { label: string; value: ComponentChild }) {
  return (
    <div class="hint-row">
      <span>{label}</span>
      {value}
    </div>
  );
}

const plain = (paise: Paise) => <span class="amount amount--small">{formatMoney(paise)}</span>;

/**
 * Set or change a category's budget for a month (plan M4-1, M4-18), and remove it
 * after a confirmation (plan M4-9).
 */
export function BudgetEditor({
  category,
  month,
  onClose,
}: {
  category: Category;
  month: MonthKey;
  onClose: () => void;
}) {
  const info = useLiveQuery(() => getCategoryBudget(db, category.id, month), [category.id, month]);
  const [mode, setMode] = useState<'set' | 'calc' | 'remove'>('set');
  const [amount, setAmount] = useState<string | null>(null);
  const [scope, setScope] = useState<BudgetScope>('later');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!info) return null;
  const current = info.budget?.base ?? null;
  const text = amount ?? (current !== null ? amountText(current) : '');
  const parsed = parseMoney(text);
  const name = monthName(month).month;
  const before = monthName(addMonths(month, -1)).month;
  const after = monthName(addMonths(month, 1)).month;
  const scopes = [
    { value: 'month' as const, label: `${name} only` },
    { value: 'later' as const, label: `${name} and later` },
  ];

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the budget.');
      setBusy(false);
    }
  };

  if (mode === 'calc') {
    return (
      <CalculatorSheet
        start={parsed}
        onUse={(paise) => {
          setAmount(amountText(paise));
          setMode('set');
        }}
        onClose={() => setMode('set')}
      />
    );
  }

  if (mode === 'remove') {
    return (
      <Sheet title={`Remove the ${category.name} budget?`} onClose={() => setMode('set')}>
        <div class="field">
          <span class="field__label">Remove it from</span>
          <Segmented<BudgetScope>
            label="Remove it from"
            options={scopes}
            value={scope}
            onChange={setScope}
          />
        </div>
        <p class="sheet__text">
          {scope === 'later'
            ? `${category.name} will have no budget from ${name} on. ${before} and earlier keep theirs.`
            : `Only ${name} loses its budget. ${
                info.nextLimit !== null
                  ? `${after} goes back to ${formatMoney(info.nextLimit)}.`
                  : `${after} has no budget either.`
              }`}
        </p>
        <p class="caption">Your records are not changed.</p>
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        <div class="sheet__actions">
          <button
            type="button"
            class="btn btn--danger-solid"
            disabled={busy}
            onClick={() =>
              void run(() => removeBudget(db, { categoryId: category.id, month, scope }))
            }
          >
            Remove budget
          </button>
          <button type="button" class="btn btn--outline" onClick={() => setMode('set')}>
            Cancel
          </button>
        </div>
      </Sheet>
    );
  }

  const save = () => {
    if (parsed === null || parsed <= 0) {
      setError('Enter a limit like 5,000.00.');
      return;
    }
    void run(() => setBudget(db, { categoryId: category.id, month, limit: parsed, scope }));
  };
  const typed = parsed ?? current ?? 0;

  return (
    <Sheet title={category.name} onClose={onClose}>
      <p class="caption sheet__sub">
        Budget for {name} {monthName(month).year}
        {category.archived ? ' · archived category' : ''}
      </p>
      <form
        class="budget-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div class="field">
          <label class="field__label" for="budget-amount">
            Limit for the month
          </label>
          <div class="money-input money-input--big">
            <span class="money-input__sign">₹</span>
            <input
              id="budget-amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={text}
              onInput={(e) => {
                setAmount(e.currentTarget.value);
                setError(null);
              }}
            />
            <button
              type="button"
              class="icon-btn icon-btn--ring"
              aria-label="Open calculator"
              onClick={() => setMode('calc')}
            >
              <Icon name="calculator" size={20} />
            </button>
          </div>
        </div>

        <div class="field">
          <span class="field__label">Applies to</span>
          <Segmented<BudgetScope>
            label="Applies to"
            options={scopes}
            value={scope}
            onChange={setScope}
          />
          <p class="caption">
            {scope === 'later'
              ? `Every month from ${name} on uses ${parsed && parsed > 0 ? formatMoney(parsed) : 'this limit'} until you change it. ${before} and earlier keep theirs.`
              : info.nextLimit !== null
                ? `Only ${name} changes. ${after} goes back to ${formatMoney(info.nextLimit)}.`
                : `Only ${name} changes. ${after} has no budget.`}
          </p>
        </div>

        <div class="hints">
          {info.rollover ? (
            <>
              <Hint
                label={`Left from ${before} (roll over)`}
                value={<Balance paise={info.carriedIn} class="amount--small" />}
              />
              <Hint
                label={`${name} budget with roll over`}
                value={<Balance paise={typed + info.carriedIn} class="amount--small" />}
              />
              <Hint label={`Spent so far in ${name}`} value={plain(info.spent)} />
            </>
          ) : (
            <>
              <Hint label={`Spent so far in ${name}`} value={plain(info.spent)} />
              <Hint
                label={`${before} budget`}
                value={
                  info.previous.limit !== null ? (
                    plain(info.previous.limit)
                  ) : (
                    <span class="caption">None</span>
                  )
                }
              />
              <Hint label={`${before} spent`} value={plain(info.previous.spent)} />
            </>
          )}
        </div>

        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        <div class="sheet__actions">
          <button type="submit" class="btn btn--primary" disabled={busy}>
            Save budget
          </button>
          {current !== null && (
            <button type="button" class="btn btn--danger" onClick={() => setMode('remove')}>
              <Icon name="trash" size={18} />
              Remove budget
            </button>
          )}
        </div>
      </form>
    </Sheet>
  );
}

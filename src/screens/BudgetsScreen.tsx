import { useState } from 'preact/hooks';
import { db } from '../db/database';
import { expenseSpending, listBudgetRows } from '../db/budgets';
import { listCategories } from '../db/categories';
import { getSettings } from '../db/settings';
import { budgetOverview, firstMonthOf, planOf } from '../domain/budgets';
import { formatMoney } from '../domain/money';
import { addMonths, lastDayOfMonth, monthKeyOf, monthName } from '../domain/time';
import type { Category, MonthKey, Paise } from '../domain/types';
import { budgetsMonth } from '../state/budgets';
import { useLiveQuery } from '../state/live';
import { Icon } from '../ui/Icon';
import { BudgetEditor } from './BudgetSheets';
import { MonthHeader, TotalsStrip } from './HomeScreen';

/** Bar for spent of limit: dark green, red when over (plan M4-4). */
export function BudgetBar({
  limit,
  spent,
  thick = false,
}: {
  limit: Paise;
  spent: Paise;
  thick?: boolean;
}) {
  const over = spent > limit;
  const pct = limit > 0 ? Math.min(100, Math.round((spent * 100) / limit)) : spent > 0 ? 100 : 0;
  return (
    <div class={`bar${thick ? ' bar--thick' : ''}`} aria-hidden="true">
      <div class={`bar__fill${over ? ' bar__fill--over' : ''}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** "₹5,860.00 left" in green, or "₹350.00 over" in red. */
export function LeftText({ left, class: className = '' }: { left: Paise; class?: string }) {
  return left < 0 ? (
    <span class={`amount amount--negative ${className}`}>{formatMoney(-left)} over</span>
  ) : (
    <span class={`amount amount--positive ${className}`}>{formatMoney(left)} left</span>
  );
}

/** Plain amount in ink, no sign (limits and spending, plan M4-4). */
export function Plain({ paise, class: className = '' }: { paise: Paise; class?: string }) {
  return <span class={`amount ${className}`}>{formatMoney(paise)}</span>;
}

/** Budget / Spent / Left; Left shows "over" in red below zero. */
export function budgetCells(limit: Paise, spent: Paise) {
  const left = limit - spent;
  return [
    { label: 'Budget', value: <Plain paise={limit} /> },
    { label: 'Spent', value: <Plain paise={spent} /> },
    {
      label: 'Left',
      value:
        left < 0 ? (
          <span class="amount amount--negative double">{formatMoney(-left)} over</span>
        ) : (
          <span class="amount amount--positive double">{formatMoney(left)}</span>
        ),
    },
  ];
}

export function monthStatus(month: MonthKey, now = new Date()): string {
  const current = monthKeyOf(now);
  const { month: name } = monthName(month);
  if (month < current) return `${name} has ended`;
  if (month > current) return `${name} has not started`;
  const last = Number(lastDayOfMonth(month).slice(-2));
  const left = last - now.getDate() + 1;
  return `${left} ${left === 1 ? 'day' : 'days'} left in ${name}`;
}

/** The Budgets tab (plan M4-3 to M4-8). */
export function BudgetsScreen({ selectedId }: { selectedId: string | undefined }) {
  const wanted = budgetsMonth.value;
  const data = useLiveQuery(async () => {
    const [categories, rows, settings] = await Promise.all([
      listCategories(db, { kind: 'expense', includeArchived: true }),
      listBudgetRows(db),
      getSettings(db),
    ]);
    const first = firstMonthOf(planOf(rows));
    const spending = await expenseSpending(
      db,
      first !== null && first < wanted ? first : wanted,
      wanted,
    );
    return { month: wanted, categories, rows, settings, spending };
  }, [wanted]);
  const [editing, setEditing] = useState<Category | null>(null);
  const [openWithout, setOpenWithout] = useState(false);

  if (!data) return <div class="page" />;
  // The month on screen is the one the data was loaded for; until the next month's
  // data arrives, only the month header shows the new month.
  const month = data.month;
  const rollover = data.settings.budgetRollover;
  const o = budgetOverview(data.categories, data.rows, data.spending, month, rollover);
  const { month: name } = monthName(month);
  const before = monthName(addMonths(month, -1)).month;

  return (
    <div class="page">
      <MonthHeader month={wanted} onChange={(m) => (budgetsMonth.value = m)}>
        <TotalsStrip cells={budgetCells(o.totals.limit, o.totals.spent)} />
        <p class="caption">
          {monthStatus(month)} · expense records only, from all accounts
          {rollover ? ' · roll over is on' : ''}
        </p>
      </MonthHeader>

      {o.spentWithout.length > 0 && (
        <>
          <div class="without-row">
            <span class="caption">Spent without a budget:</span>
            <button
              type="button"
              class="drop-chip"
              aria-expanded={openWithout}
              aria-controls="spent-without"
              onClick={() => setOpenWithout(!openWithout)}
            >
              {formatMoney(o.totals.spentWithout)}
              <Icon name={openWithout ? 'chevronUp' : 'chevronDown'} size={14} strokeWidth={2} />
            </button>
          </div>
          {openWithout && (
            <div class="drop-panel" id="spent-without">
              {o.spentWithout.map(({ category, spent }) => (
                <div key={category.id} class="drop-panel__row">
                  <Icon name={category.icon} size={18} color={category.color} />
                  <span class="drop-panel__name">{category.name}</span>
                  <Plain paise={spent} class="amount--small" />
                  {category.archived ? (
                    <span class="caption drop-panel__gap">Archived</span>
                  ) : (
                    <button
                      type="button"
                      class="btn btn--outline btn--chip"
                      aria-label={`Set a budget for ${category.name}`}
                      onClick={() => setEditing(category)}
                    >
                      <Icon name="plus" size={12} strokeWidth={2.2} />
                      Set
                    </button>
                  )}
                </div>
              ))}
              <div class="drop-panel__total">
                <span>TOTAL</span>
                <span class="amount amount--small double">
                  {formatMoney(o.totals.spentWithout)}
                </span>
              </div>
            </div>
          )}
        </>
      )}

      <h2 class="section-head eyebrow">
        With a budget · {o.budgeted.length}
        {o.budgeted.length > 0 && <span class="section-head__note">tap to see its records</span>}
      </h2>
      {o.budgeted.length === 0 && (
        <p class="note-italic empty-note">No budgets in {name} yet. Set one below.</p>
      )}
      {o.budgeted.map(({ category, budget }) => {
        const pct = budget.limit > 0 ? Math.round((budget.spent * 100) / budget.limit) : null;
        return (
          <a
            key={category.id}
            href={`#/budgets/c/${category.id}`}
            class={`budget-row${category.id === selectedId ? ' budget-row--on' : ''}`}
          >
            <span class="budget-row__top">
              <Icon name={category.icon} color={category.color} />
              <span class="budget-row__name">
                {category.name}
                {category.archived && <span class="caption"> · Archived</span>}
              </span>
              <LeftText left={budget.left} class="amount--small" />
            </span>
            <span class="budget-row__indent">
              <BudgetBar limit={budget.limit} spent={budget.spent} />
            </span>
            <span class="budget-row__indent budget-row__nums">
              <span>
                {formatMoney(budget.spent)} of {formatMoney(budget.limit)}
              </span>
              <span>{pct === null ? '' : `${pct}%`}</span>
            </span>
            {budget.carried !== 0 && (
              <span class="budget-row__indent caption">
                includes{' '}
                <span
                  class={`amount amount--small amount--${budget.carried < 0 ? 'negative' : 'positive'}`}
                >
                  {formatMoney(budget.carried)}
                </span>{' '}
                {budget.carried < 0 ? `overspent in ${before}` : `left from ${before}`}
              </span>
            )}
          </a>
        );
      })}

      <h2 class="section-head eyebrow">No budget · {o.unbudgeted.length}</h2>
      {o.unbudgeted.map(({ category, spent }) => (
        <div key={category.id} class="row">
          <Icon name={category.icon} color={category.color} />
          <span class="row__name">{category.name}</span>
          {spent > 0 && <span class="spent-note">{formatMoney(spent)} spent</span>}
          <button
            type="button"
            class="btn btn--outline btn--tiny"
            aria-label={`Set a budget for ${category.name}`}
            onClick={() => setEditing(category)}
          >
            <Icon name="plus" size={14} strokeWidth={2.2} />
            Set
          </button>
        </div>
      ))}

      {editing && (
        <BudgetEditor category={editing} month={month} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

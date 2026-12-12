import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { db } from '../db/database';
import { listAccounts } from '../db/accounts';
import { getCategoryBudget } from '../db/budgets';
import { listRecordsBetween } from '../db/records';
import { perDay } from '../domain/budgets';
import { formatMoney } from '../domain/money';
import {
  addMonths,
  localDayKey,
  monthName,
  receiptHeading,
  toLocalInputs,
  utcRangeOfMonth,
} from '../domain/time';
import type { MoneyRecord, Paise } from '../domain/types';
import { budgetsMonth } from '../state/budgets';
import { useFocusRecord } from '../state/focus';
import { navigate } from '../state/router';
import { useLiveQuery } from '../state/live';
import { AddButton } from '../ui/AddButton';
import { DaySheet, useLongPress } from '../ui/dayMenu';
import { Icon } from '../ui/Icon';
import { Amount } from '../ui/Money';
import { BudgetEditor } from './BudgetSheets';
import { BudgetBar, Plain } from './BudgetsScreen';
import { MonthHeader } from './HomeScreen';

function DropCell({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean | null;
  onToggle: () => void;
  children: ComponentChildren;
}) {
  return (
    <div class="totals__cell">
      <span class="eyebrow">{label}</span>
      {open === null ? (
        children
      ) : (
        <button type="button" class="drop-value" aria-expanded={open} onClick={onToggle}>
          {children}
          <Icon
            name={open ? 'chevronUp' : 'chevronDown'}
            size={14}
            strokeWidth={2}
            color="var(--muted)"
          />
        </button>
      )}
    </div>
  );
}

function PerDayPanel({ title, value, sub }: { title: string; value: Paise; sub: string }) {
  return (
    <div class="per-day">
      <span class="per-day__text">
        <span class="per-day__title">{title}</span>
        <span class="caption">{sub}</span>
      </span>
      <span class={`amount amount--small${value < 0 ? ' amount--negative' : ''}`}>
        {formatMoney(value)}
      </span>
    </div>
  );
}

/** A category's month: limit, spent, left, per-day figures and its records (plan M4-7, M4-19). */
export function CategoryBudget({ id, wide }: { id: string; wide: boolean }) {
  const wanted = budgetsMonth.value;
  const data = useLiveQuery(async () => {
    const { start, end } = utcRangeOfMonth(wanted);
    const [category, info, records, accounts] = await Promise.all([
      db.categories.get(id),
      getCategoryBudget(db, id, wanted),
      listRecordsBetween(db, start, end),
      listAccounts(db, { includeArchived: true }),
    ]);
    return {
      month: wanted,
      category: category ?? null,
      info,
      records: records.filter((r) => r.type === 'expense' && r.categoryId === id),
      accounts,
    };
  }, [id, wanted]);
  const [open, setOpen] = useState({ spent: false, left: false });
  const [editing, setEditing] = useState(false);
  const [dayMenu, setDayMenu] = useState<string | null>(null);
  useFocusRecord(data?.month === wanted);

  if (!data) return <div class="page" />;
  // The month on screen is the one the data was loaded for; until the next month's
  // data arrives, only the month header shows the new month.
  const { month, category, info, records } = data;
  if (!category || category.kind !== 'expense') {
    return (
      <div class="page">
        <p class="note-italic">This category no longer exists.</p>
        <button type="button" class="btn btn--outline" onClick={() => navigate('/budgets')}>
          Back to budgets
        </button>
      </div>
    );
  }

  const { month: name, year } = monthName(month);
  const before = monthName(addMonths(month, -1)).month;
  const budget = info.budget;
  const days = budget ? perDay(month, new Date(), budget.spent, budget.left) : null;
  const accountName = new Map(data.accounts.map((a) => [a.id, a.name]));
  const short = (day: number) => `${day} ${monthName(month).month.slice(0, 3)}`;
  const pct = budget && budget.limit > 0 ? Math.round((budget.spent * 100) / budget.limit) : null;

  return (
    <div class="page">
      {!wide && (
        <a href="#/budgets" class="back-link">
          <Icon name="chevronLeft" size={20} />
          Budgets
        </a>
      )}
      <div class="ledger-title">
        <Icon name={category.icon} size={26} color={category.color} />
        <h1 class="ledger-title__name">{category.name}</h1>
        <button
          type="button"
          class="icon-btn icon-btn--ring"
          aria-label={budget ? 'Change budget' : 'Set budget'}
          onClick={() => setEditing(true)}
        >
          <Icon name="pencil" size={18} />
        </button>
      </div>
      {category.archived && <p class="caption">Archived category</p>}

      {wide ? (
        <p class="caption budget-month">
          {name} {year}
        </p>
      ) : (
        <MonthHeader month={wanted} onChange={(m) => (budgetsMonth.value = m)} small />
      )}

      {budget ? (
        <>
          <div class="totals">
            <div class="totals__cell">
              <span class="eyebrow">Budget</span>
              <Plain paise={budget.limit} />
            </div>
            <DropCell
              label="Spent"
              open={days?.spent ? open.spent : null}
              onToggle={() => setOpen({ ...open, spent: !open.spent })}
            >
              <Plain paise={budget.spent} />
            </DropCell>
            <DropCell
              label="Left"
              open={days?.left ? open.left : null}
              onToggle={() => setOpen({ ...open, left: !open.left })}
            >
              {budget.left < 0 ? (
                <span class="amount amount--negative double">{formatMoney(-budget.left)} over</span>
              ) : (
                <span class="amount amount--positive double">{formatMoney(budget.left)}</span>
              )}
            </DropCell>
          </div>
          {budget.carried !== 0 && (
            <p class="caption">
              Budget = {formatMoney(budget.base)}{' '}
              {budget.carried > 0
                ? `+ ${formatMoney(budget.carried)} left from ${before}`
                : `− ${formatMoney(-budget.carried)} overspent in ${before}`}
            </p>
          )}
          {open.spent && days?.spent && (
            <PerDayPanel
              title="Spent so far per day"
              value={days.spent.perDay}
              sub={`${formatMoney(budget.spent)} over ${days.spent.days} days (${short(days.spent.from)}–${short(days.spent.to)})`}
            />
          )}
          {open.left && days?.left && (
            <PerDayPanel
              title="Left per day"
              value={days.left.perDay}
              sub={`${formatMoney(budget.left)} for ${days.left.days} days (${short(days.left.from)}–${short(days.left.to)})`}
            />
          )}
          <div class="budget-detail__bar">
            <BudgetBar limit={budget.limit} spent={budget.spent} thick />
          </div>
          <p class="caption amount budget-detail__pct">{pct === null ? '' : `${pct}% used`}</p>
        </>
      ) : (
        <div class="no-budget">
          <p class="note-italic">
            No budget for {category.name} in {name}. Spent: {formatMoney(info.spent)}.
          </p>
          {!category.archived && (
            <button
              type="button"
              class="btn btn--outline btn--small"
              onClick={() => setEditing(true)}
            >
              <Icon name="plus" size={16} strokeWidth={2.2} />
              Set budget
            </button>
          )}
        </div>
      )}

      {records.length === 0 ? (
        <p class="note-italic empty-note">
          No expense records in {category.name} in {name}.
        </p>
      ) : (
        <section class="receipt" aria-label={`${category.name} records in ${name}`}>
          <div class="receipt__paper">
            <h2 class="receipt__head">
              {category.name.toUpperCase()} · {name.toUpperCase()} {year}
            </h2>
            <div class="receipt__rule" />
            {records.map((r) => (
              <BudgetLine
                key={r.id}
                record={r}
                categoryId={id}
                accountName={accountName.get(r.accountId) ?? '?'}
                onDayMenu={setDayMenu}
              />
            ))}
            <div class="receipt__rule" />
            <div class="receipt__net">
              <span>SPENT</span>
              <span class="amount amount--negative double">{formatMoney(-info.spent)}</span>
            </div>
          </div>
          <div class="receipt__edge" aria-hidden="true" />
        </section>
      )}
      <p class="caption caption--spaced">
        {budget && (days?.spent || days?.left) ? 'Tap Spent or Left to see it per day. ' : ''}
        Tap a line to edit the record; long-press or right-click it to add a record on its date.
        Only expense records count.
      </p>

      <AddButton label="Add record" wide={wide} onClick={() => navigate(`/budgets/c/${id}/new`)} />

      {editing && (
        <BudgetEditor category={category} month={month} onClose={() => setEditing(false)} />
      )}
      {dayMenu && (
        <DaySheet
          day={dayMenu}
          onAdd={() => navigate(`/budgets/c/${id}/new/${dayMenu}`)}
          onClose={() => setDayMenu(null)}
        />
      )}
    </div>
  );
}

/** One record of the month: tap to edit; long-press or right-click to add one on its day. */
function BudgetLine({
  record,
  categoryId,
  accountName,
  onDayMenu,
}: {
  record: MoneyRecord;
  categoryId: string;
  accountName: string;
  onDayMenu: (day: string) => void;
}) {
  const press = useLongPress(() => onDayMenu(localDayKey(record.dateTime)));
  return (
    <a
      href={`#/budgets/c/${categoryId}/r/${record.id}`}
      class="receipt__line"
      data-record={record.id}
      {...press}
    >
      <span class="receipt__main">
        <span class="receipt__time">{toLocalInputs(record.dateTime).time}</span>
        <span class="receipt__what">
          {receiptHeading(localDayKey(record.dateTime))
            .replace(/ \d{4}$/, '')
            .replace(' · ', ' ')}
        </span>
        <Amount
          display={{ text: formatMoney(-record.amount), tone: 'negative' }}
          class="receipt__amt"
        />
      </span>
      <span class="receipt__sub">
        {accountName}
        {record.note ? ` · ${record.note}` : ''}
      </span>
    </a>
  );
}

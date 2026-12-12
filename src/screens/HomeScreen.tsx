import type { ComponentChild, ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { db } from '../db/database';
import { listAccounts } from '../db/accounts';
import { listCategories } from '../db/categories';
import { listRecordsBetween } from '../db/records';
import { getSettings, setSetting } from '../db/settings';
import { groupAccountsByType } from '../domain/accounts';
import { groupByDay, totals, touchesAccount, type DayGroup } from '../domain/ledger';
import { formatMoney, recordAmountDisplay } from '../domain/money';
import {
  addMonths,
  monthName,
  receiptHeading,
  shortDate,
  toLocalInputs,
  utcRangeOfMonth,
} from '../domain/time';
import type { Account, Category, MonthKey } from '../domain/types';
import { homeAccountId, homeMonth } from '../state/home';
import { navigate } from '../state/router';
import { useLiveQuery } from '../state/live';
import { Icon } from '../ui/Icon';
import { Amount, Balance } from '../ui/Money';
import { MonthWheelSheet } from '../ui/MonthWheel';
import { Sheet } from '../ui/Sheet';
import { fromHereDown, slideIn, useSwipe } from '../ui/swipe';

const LONG_PRESS_MS = 550;

export function MonthSwitcher({
  month,
  onChange,
  onPick,
  small = false,
}: {
  month: MonthKey;
  onChange: (month: MonthKey) => void;
  /** Given: the month name is a button that opens a month picker. */
  onPick?: () => void;
  small?: boolean;
}) {
  const { month: name, year } = monthName(month);
  // A small switcher sits under a page's own title, so it is a sub-heading.
  const Title = small ? 'h2' : 'h1';
  return (
    <div class={`month-switch${small ? ' month-switch--small' : ''}`}>
      <button
        type="button"
        class="icon-btn"
        aria-label="Previous month"
        onClick={() => onChange(addMonths(month, -1))}
      >
        <Icon name="chevronLeft" size={22} />
      </button>
      {onPick ? (
        <Title class="month-switch__title">
          <button
            type="button"
            class="month-switch__pick"
            aria-label={`${name} ${year}, choose another month`}
            onClick={onPick}
          >
            {name} <span class="month-switch__year">{year}</span>
          </button>
        </Title>
      ) : small ? (
        <h2 class="month-switch__title">
          {name} <span class="month-switch__year">{year}</span>
        </h2>
      ) : (
        <h1 class="month-switch__title">
          {name} <span class="month-switch__year">{year}</span>
        </h1>
      )}
      <button
        type="button"
        class="icon-btn"
        aria-label="Next month"
        onClick={() => onChange(addMonths(month, 1))}
      >
        <Icon name="chevronRight" size={22} />
      </button>
    </div>
  );
}

/** The year of the first record, so the month wheels reach back to it. */
function useFirstRecordYear(): number | undefined {
  return useLiveQuery(
    () =>
      db.records
        .orderBy('dateTime')
        .first()
        .then((r) => (r ? new Date(r.dateTime).getFullYear() : undefined)),
    [],
  );
}

/**
 * The top of Home and Budgets: the month with its arrows, the month wheels
 * (tap the month) and the summary in `children`. A sideways swipe anywhere on
 * it changes the month; right to left is the next one. Swipes elsewhere on
 * the screen change the tab instead (App).
 */
export function MonthHeader({
  month,
  onChange,
  small = false,
  children,
}: {
  month: MonthKey;
  onChange: (month: MonthKey) => void;
  /** The smaller month title, as on an account's page. */
  small?: boolean;
  children?: ComponentChildren;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [picking, setPicking] = useState(false);
  const firstYear = useFirstRecordYear();
  const go = (next: MonthKey) => {
    if (next === month) return;
    onChange(next);
    // Only the month and what follows it move; a page's title and balance stay put.
    slideIn(fromHereDown(ref.current), next > month ? 'right' : 'left');
  };
  useSwipe(ref, {
    onForward: () => go(addMonths(month, 1)),
    onBack: () => go(addMonths(month, -1)),
  });
  return (
    <div class="month-head" ref={ref}>
      <MonthSwitcher month={month} onChange={go} onPick={() => setPicking(true)} small={small} />
      {picking && (
        <MonthWheelSheet
          value={month}
          firstYear={firstYear}
          onPick={(m) => {
            go(m);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
      {children}
    </div>
  );
}

/** One-time tips (plan M6-5), until "Got it". Touch screens get the swipe tips. */
function TipsCard() {
  const seen = useLiveQuery(() => getSettings(db).then((s) => s.tipsSeen), []);
  if (seen !== false) return null;
  const touch = matchMedia('(pointer: coarse)').matches;
  return (
    <div class="tips" role="note">
      <span class="eyebrow">Tips</span>
      <span class="tips__text">
        {touch
          ? 'Swipe the month to change it, swipe the rest of the screen to change tabs, and long-press a day to add a record on it.'
          : 'Tap the month to jump to another, and right-click a day to add a record on it.'}
      </span>
      <button type="button" class="tips__ok" onClick={() => void setSetting(db, 'tipsSeen', true)}>
        Got it
      </button>
    </div>
  );
}

export function TotalsStrip({ cells }: { cells: { label: string; value: ComponentChild }[] }) {
  return (
    <div class="totals">
      {cells.map((c) => (
        <div key={c.label} class="totals__cell">
          <span class="eyebrow">{c.label}</span>
          {c.value}
        </div>
      ))}
    </div>
  );
}

/** Long-press (touch) or right-click / context-menu key (Windows) on a day (plan M3-13, M3-20). */
function useLongPress(onLongPress: () => void) {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancel = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return; // mouse uses right-click
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      cancel();
      timer.current = window.setTimeout(() => {
        fired.current = true;
        onLongPress();
      }, LONG_PRESS_MS);
    },
    onPointerMove: (e: PointerEvent) => {
      const s = start.current;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu: (e: Event) => {
      e.preventDefault();
      cancel();
      if (!fired.current) onLongPress();
      fired.current = true;
    },
    onClickCapture: (e: Event) => {
      // The tap that ends a long-press must not also open a record.
      if (fired.current) {
        e.preventDefault();
        e.stopPropagation();
        fired.current = false;
      }
    },
  };
}

function Receipt({
  group,
  accounts,
  categories,
  selectedId,
  onDayMenu,
}: {
  group: DayGroup;
  accounts: Map<string, Account>;
  categories: Map<string, Category>;
  selectedId: string | undefined;
  onDayMenu: (day: string) => void;
}) {
  const press = useLongPress(() => onDayMenu(group.day));
  const net = totals(group.records).net;
  return (
    <section class="receipt" aria-label={receiptHeading(group.day)} {...press}>
      <div class="receipt__paper">
        <h2 class="receipt__head">{receiptHeading(group.day)}</h2>
        <div class="receipt__rule" />
        {group.records.map((r) => {
          const what =
            r.type === 'transfer' ? 'Transfer' : (categories.get(r.categoryId)?.name ?? 'Record');
          const where =
            r.type === 'transfer'
              ? `${accounts.get(r.accountId)?.name ?? '?'} → ${accounts.get(r.toAccountId)?.name ?? '?'}`
              : (accounts.get(r.accountId)?.name ?? '?');
          return (
            <a
              key={r.id}
              href={`#/home/r/${r.id}`}
              class={`receipt__line${r.id === selectedId ? ' receipt__line--on' : ''}`}
            >
              <span class="receipt__main">
                <span class="receipt__time">{toLocalInputs(r.dateTime).time}</span>
                <span class="receipt__what">{what.toUpperCase()}</span>
                <Amount display={recordAmountDisplay(r)} class="receipt__amt" />
              </span>
              <span class="receipt__sub">
                {where}
                {r.note ? ` · ${r.note}` : ''}
              </span>
            </a>
          );
        })}
        <div class="receipt__rule" />
        <div class="receipt__net">
          <span>NET</span>
          <Balance paise={net} class="double" />
        </div>
      </div>
      <div class="receipt__edge" aria-hidden="true" />
    </section>
  );
}

/** Home: the month's records from all accounts as day receipts (plan M3-1 to M3-9). */
export function HomeScreen({
  selectedId,
  wide,
}: {
  selectedId: string | undefined;
  wide: boolean;
}) {
  const wanted = homeMonth.value;
  const filterId = homeAccountId.value;
  const data = useLiveQuery(async () => {
    const { start, end } = utcRangeOfMonth(wanted);
    const [records, accounts, categories] = await Promise.all([
      listRecordsBetween(db, start, end),
      listAccounts(db, { includeArchived: true }),
      listCategories(db, { includeArchived: true }),
    ]);
    return { month: wanted, records, accounts, categories };
  }, [wanted]);
  const [sheet, setSheet] = useState<{ kind: 'filter' } | { kind: 'day'; day: string } | null>(
    null,
  );

  if (!data) return <div class="page" />;
  // The month on screen is the one the data was loaded for; until the next month's
  // data arrives, only the month header shows the new month.
  const month = data.month;
  const accounts = new Map(data.accounts.map((a) => [a.id, a]));
  const categories = new Map(data.categories.map((c) => [c.id, c]));
  const filterAccount = filterId ? accounts.get(filterId) : undefined;
  const records = filterAccount
    ? data.records.filter((r) => touchesAccount(r, filterAccount.id))
    : data.records;
  const t = totals(records);
  const groups = groupByDay(records);
  const active = groupAccountsByType(data.accounts).flatMap((g) => g.accounts);
  const { month: name, year } = monthName(month);

  return (
    <div class="page">
      <MonthHeader month={wanted} onChange={(m) => (homeMonth.value = m)}>
        <div class="filter-row">
          <button type="button" class="filter-chip" onClick={() => setSheet({ kind: 'filter' })}>
            {filterAccount?.name ?? 'All accounts'}
            <Icon name="chevronDown" size={16} strokeWidth={2} />
          </button>
        </div>
        <TotalsStrip
          cells={[
            {
              label: 'Income',
              value: (
                <Amount
                  display={{ text: formatMoney(t.income, { plusSign: true }), tone: 'positive' }}
                />
              ),
            },
            {
              label: 'Expense',
              value: <Amount display={{ text: formatMoney(-t.expense), tone: 'negative' }} />,
            },
            { label: 'Net', value: <Balance paise={t.net} class="double" /> },
          ]}
        />
        <p class="caption">
          Transfers not counted in income or expense
          {groups.length > 0 ? ' · long-press or right-click a day to add a record on it' : ''}
        </p>
      </MonthHeader>
      <TipsCard />

      {groups.length === 0 && (
        <p class="note-italic empty-note">
          {active.length === 0
            ? 'No accounts yet. Add one in Accounts, then add your first record here.'
            : `No records in ${name} ${year}${filterAccount ? ` for ${filterAccount.name}` : ''}.`}
        </p>
      )}

      {groups.map((g) => (
        <Receipt
          key={g.day}
          group={g}
          accounts={accounts}
          categories={categories}
          selectedId={selectedId}
          onDayMenu={(day) => setSheet({ kind: 'day', day })}
        />
      ))}

      <button
        type="button"
        class={wide ? 'btn btn--primary add-inline' : 'fab'}
        onClick={() => navigate('/home/new')}
      >
        <Icon name="plus" size={20} strokeWidth={2.2} />
        Add record
      </button>

      {sheet?.kind === 'filter' && (
        <Sheet title="Show records from" onClose={() => setSheet(null)}>
          <div class="sheet__list">
            {[null, ...active, ...(filterAccount?.archived ? [filterAccount] : [])].map((a) => {
              const on = (a?.id ?? null) === (filterAccount?.id ?? null);
              return (
                <button
                  key={a?.id ?? 'all'}
                  type="button"
                  class={`row row--button${on ? ' row--picked' : ''}`}
                  aria-pressed={on}
                  onClick={() => {
                    homeAccountId.value = a?.id ?? null;
                    setSheet(null);
                  }}
                >
                  {a ? <Icon name={a.icon} color={a.color} /> : <span class="row__icon-gap" />}
                  <span class={`row__name${a ? '' : ' row__name--strong'}`}>
                    {a?.name ?? 'All accounts'}
                  </span>
                  {a && <Balance paise={a.balance} class="amount--small" />}
                  <span class="row__check">
                    {on && <Icon name="check" size={20} color="var(--accent)" strokeWidth={2.4} />}
                  </span>
                </button>
              );
            })}
          </div>
          <p class="caption">Archived accounts are not listed.</p>
        </Sheet>
      )}

      {sheet?.kind === 'day' && (
        <Sheet title={shortDate(sheet.day)} onClose={() => setSheet(null)}>
          <div class="sheet__actions">
            <button
              type="button"
              class="btn btn--primary"
              onClick={() => navigate(`/home/new/${sheet.day}`)}
            >
              <Icon name="plus" size={18} strokeWidth={2.2} />
              Add record on this date
            </button>
            <p class="caption caption--center">
              The time is set to now; you can change it in the form.
            </p>
            <button type="button" class="btn btn--outline" onClick={() => setSheet(null)}>
              Cancel
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

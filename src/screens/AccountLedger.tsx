import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { db } from '../db/database';
import { listAccounts } from '../db/accounts';
import { listCategories } from '../db/categories';
import { listAccountRecordsFrom } from '../db/records';
import { effectOn, groupByDay, ledgerMonth } from '../domain/ledger';
import { formatMoney } from '../domain/money';
import {
  dayMonth,
  lastDayOfMonth,
  monthKeyOf,
  receiptHeading,
  toLocalInputs,
  utcRangeOfMonth,
} from '../domain/time';
import type { MoneyRecord, MonthKey } from '../domain/types';
import { accountMonth, useFocusRecord } from '../state/focus';
import { navigate } from '../state/router';
import { useLiveQuery } from '../state/live';
import { AddButton } from '../ui/AddButton';
import { DaySheet, useLongPress } from '../ui/dayMenu';
import { Icon } from '../ui/Icon';
import { Amount, Balance } from '../ui/Money';
import { MonthHeader, TotalsStrip } from './HomeScreen';

/** Tapping an account: its records month by month, with the balance after each (plan M3-8, 7b). */
export function AccountLedger({ id, wide }: { id: string; wide: boolean }) {
  // Kept outside the page, so opening a record and saving it comes back to this month.
  const kept = accountMonth.value;
  const wanted = kept?.id === id ? kept.month : monthKeyOf(new Date());
  const setMonth = (month: MonthKey) => (accountMonth.value = { id, month });
  const [dayMenu, setDayMenu] = useState<string | null>(null);
  const data = useLiveQuery(async () => {
    const { start } = utcRangeOfMonth(wanted);
    const [accounts, categories, records] = await Promise.all([
      listAccounts(db, { includeArchived: true }),
      listCategories(db, { includeArchived: true }),
      listAccountRecordsFrom(db, id, start),
    ]);
    return { month: wanted, accounts, categories, records };
  }, [id, wanted]);

  useFocusRecord(data?.month === wanted);

  if (!data) return <div class="page" />;
  // The month on screen is the one the data was loaded for; until the next month's
  // data arrives, only the month header shows the new month.
  const month = data.month;
  const account = data.accounts.find((a) => a.id === id);
  if (!account) {
    return (
      <div class="page">
        <p class="note-italic">This account no longer exists.</p>
        <button type="button" class="btn btn--outline" onClick={() => navigate('/accounts')}>
          Back to accounts
        </button>
      </div>
    );
  }

  const names = new Map(data.accounts.map((a) => [a.id, a.name]));
  const categoryName = new Map(data.categories.map((c) => [c.id, c.name]));
  const ledger = ledgerMonth(id, account.balance, data.records, utcRangeOfMonth(month).end);
  const isCurrent = month === monthKeyOf(new Date());
  const firstDay = dayMonth(`${month}-01`);

  const describe = (r: MoneyRecord) => {
    if (r.type !== 'transfer') {
      return { what: categoryName.get(r.categoryId) ?? 'Record', flow: '' };
    }
    return r.toAccountId === id
      ? { what: 'Transfer in', flow: `From ${names.get(r.accountId) ?? '?'}` }
      : { what: 'Transfer out', flow: `To ${names.get(r.toAccountId) ?? '?'}` };
  };

  return (
    <div class="page">
      {!wide && (
        <a href="#/accounts" class="back-link">
          <Icon name="chevronLeft" size={20} />
          Accounts
        </a>
      )}
      <div class="ledger-title">
        <Icon name={account.icon} size={26} color={account.color} />
        <h1 class="ledger-title__name">{account.name}</h1>
        <a href={`#/accounts/${id}/edit`} class="icon-btn icon-btn--ring" aria-label="Edit account">
          <Icon name="pencil" size={18} />
        </a>
      </div>
      {account.archived && <p class="caption">Archived · not counted in net worth</p>}
      <div class="net-worth">
        <span class="note-italic">Balance now</span>
        <Balance paise={account.balance} class="amount--large double" />
      </div>

      <MonthHeader month={wanted} onChange={setMonth} small>
        <TotalsStrip
          cells={[
            { label: firstDay, value: <Balance paise={ledger.start} /> },
            { label: 'Change', value: <Balance paise={ledger.end - ledger.start} /> },
            {
              label: isCurrent ? 'Now' : dayMonth(lastDayOfMonth(month)),
              value: <Balance paise={ledger.end} />,
            },
          ]}
        />
        <p class="caption">
          Right column: balance after each record
          {ledger.records.length > 0
            ? ' · long-press or right-click a day to add a record on it'
            : ''}
        </p>
      </MonthHeader>

      {ledger.records.length === 0 && (
        <p class="note-italic empty-note">No records for this account in this month.</p>
      )}

      {groupByDay(ledger.records).map((g) => (
        <LedgerDay key={g.day} day={g.day} onDayMenu={setDayMenu}>
          <h2 class="ledger-day eyebrow">{receiptHeading(g.day).replace(/ \d{4}$/, '')}</h2>
          {g.records.map((r) => {
            const { what, flow } = describe(r);
            const delta = effectOn(r, id);
            const after = ledger.balanceAfter.get(r.id) ?? 0;
            return (
              <a
                key={r.id}
                href={`#/accounts/${id}/r/${r.id}`}
                class="ledger-row"
                data-record={r.id}
              >
                <span class="ledger-row__what">{what}</span>
                <Amount
                  display={{
                    text: formatMoney(delta, { plusSign: true }),
                    tone: delta < 0 ? 'negative' : 'positive',
                  }}
                  class="ledger-row__amt"
                />
                <span class="ledger-row__sub">
                  {[toLocalInputs(r.dateTime).time, flow, r.note].filter(Boolean).join(' · ')}
                </span>
                <span class="ledger-row__bal">
                  bal <Balance paise={after} />
                </span>
              </a>
            );
          })}
        </LedgerDay>
      ))}

      <div class="ledger-foot">
        <span class="note-italic">Balance on {firstDay}</span>
        <Balance paise={ledger.start} />
      </div>

      <AddButton label="Add record" wide={wide} onClick={() => navigate(`/accounts/${id}/new`)} />

      {dayMenu && (
        <DaySheet
          day={dayMenu}
          onAdd={() => navigate(`/accounts/${id}/new/${dayMenu}`)}
          onClose={() => setDayMenu(null)}
        />
      )}
    </div>
  );
}

/** One day of the ledger: long-press or right-click it to add a record on that day. */
function LedgerDay({
  day,
  onDayMenu,
  children,
}: {
  day: string;
  onDayMenu: (day: string) => void;
  children: ComponentChildren;
}) {
  const press = useLongPress(() => onDayMenu(day));
  return (
    <section class="ledger-group" {...press}>
      {children}
    </section>
  );
}

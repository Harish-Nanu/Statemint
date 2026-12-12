import { useState } from 'preact/hooks';
import { db } from '../db/database';
import { listAccounts, reorderAccounts } from '../db/accounts';
import {
  ACCOUNT_TYPE_LABELS,
  archivedAccounts,
  groupAccountsByType,
  netWorth,
  type AccountGroup,
} from '../domain/accounts';
import type { Account } from '../domain/types';
import { navigate } from '../state/router';
import { useLiveQuery } from '../state/live';
import { Icon } from '../ui/Icon';
import { Balance } from '../ui/Money';
import { ReorderList } from '../ui/ReorderList';
import { TitleRow } from './common';

function AccountRow({ account, selected }: { account: Account; selected: boolean }) {
  return (
    <a
      href={`#/accounts/${account.id}`}
      class={`row${selected ? ' row--selected' : ''}${account.archived ? ' row--archived' : ''}`}
    >
      <Icon name={account.icon} color={account.archived ? 'var(--muted)' : account.color} />
      <span class="row__name">{account.name}</span>
      <Balance paise={account.balance} />
      <Icon name="chevronRight" size={16} color="var(--faint)" />
    </a>
  );
}

function GroupHeader({ group }: { group: AccountGroup }) {
  return (
    <div class="group-head">
      <span class="eyebrow">
        {ACCOUNT_TYPE_LABELS[group.type]} · {group.accounts.length}
      </span>
      <Balance paise={group.subtotal} class="group-head__total" />
    </div>
  );
}

export function AccountsScreen({
  selectedId,
  wide,
}: {
  selectedId: string | undefined;
  wide: boolean;
}) {
  const accounts = useLiveQuery(() => listAccounts(db, { includeArchived: true }), []);
  const [showArchived, setShowArchived] = useState(false);
  const [reorder, setReorder] = useState<AccountGroup[] | null>(null);

  if (!accounts) return <div class="page" />;
  const groups = groupAccountsByType(accounts);
  const archived = archivedAccounts(accounts);
  const active = accounts.length - archived.length;

  const finishReorder = async () => {
    if (reorder) {
      const ids = [...reorder.flatMap((g) => g.accounts), ...archived].map((a) => a.id);
      await reorderAccounts(db, ids);
    }
    setReorder(null);
  };

  return (
    <div class="page">
      <TitleRow
        title="Accounts"
        action={
          reorder ? (
            <button type="button" class="btn btn--primary btn--small" onClick={finishReorder}>
              Done
            </button>
          ) : (
            groups.length > 0 && (
              <button
                type="button"
                class="icon-btn"
                aria-label="Reorder accounts"
                onClick={() => setReorder(groups)}
              >
                <Icon name="reorder" size={22} />
              </button>
            )
          )
        }
      />
      <div class="net-worth">
        <span class="note-italic">Net worth</span>
        <Balance paise={netWorth(accounts)} class="amount--large double" />
      </div>
      <p class="caption caption--right">
        {active} {active === 1 ? 'account' : 'accounts'}
        {archived.length > 0 ? ' · archived accounts not included' : ''}
      </p>

      {accounts.length === 0 && (
        <p class="note-italic empty-note">
          No accounts yet. Add your bank accounts, cash, cards and wallets.
        </p>
      )}

      {reorder
        ? reorder.map((group, gi) => (
            <section key={group.type}>
              <GroupHeader group={group} />
              <ReorderList
                items={group.accounts}
                label={(a) => a.name}
                render={(a) => (
                  <>
                    <Icon name={a.icon} color={a.color} />
                    <span class="row__name">{a.name}</span>
                  </>
                )}
                onChange={(items) =>
                  setReorder(reorder.map((g, i) => (i === gi ? { ...g, accounts: items } : g)))
                }
              />
            </section>
          ))
        : groups.map((group) => (
            <section key={group.type}>
              <GroupHeader group={group} />
              {group.accounts.map((a) => (
                <AccountRow key={a.id} account={a} selected={wide && a.id === selectedId} />
              ))}
            </section>
          ))}

      {!reorder && archived.length > 0 && (
        <>
          <button
            type="button"
            class="archived-toggle"
            aria-expanded={showArchived}
            onClick={() => setShowArchived(!showArchived)}
          >
            <Icon name="archive" size={18} />
            <span class="archived-toggle__label">Archived ({archived.length})</span>
            <span class="caption">{showArchived ? 'Hide' : 'Show'}</span>
          </button>
          {showArchived &&
            archived.map((a) => (
              <AccountRow key={a.id} account={a} selected={wide && a.id === selectedId} />
            ))}
        </>
      )}

      {!reorder && (
        <button
          type="button"
          class={wide ? 'btn btn--primary add-inline' : 'fab'}
          onClick={() => navigate('/accounts/new')}
        >
          <Icon name="plus" size={20} strokeWidth={2.2} />
          Add account
        </button>
      )}
    </div>
  );
}

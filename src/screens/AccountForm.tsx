import { useEffect, useState } from 'preact/hooks';
import { db } from '../db/database';
import {
  countAccountRecords,
  createAccount,
  deleteAccount,
  setAccountArchived,
  updateAccount,
} from '../db/accounts';
import { ACCOUNT_TYPE_LABELS } from '../domain/accounts';
import { formatMoney, parseMoney } from '../domain/money';
import { ACCOUNT_TYPES, type Account, type AccountType } from '../domain/types';
import { navigate } from '../state/router';
import { useLiveQuery } from '../state/live';
import { Icon } from '../ui/Icon';
import { ACCOUNT_ICONS, DEFAULT_ACCOUNT_ICON, PALETTE } from '../ui/icons';
import { Balance } from '../ui/Money';
import { ColorPicker, IconPicker, Segmented } from '../ui/Pickers';
import { FormHeader } from './common';
import { ConfirmDeleteSheet, DeleteBlockedSheet } from './DeleteSheets';

type Sign = 'have' | 'owe';
type Dialog = { kind: 'blocked'; records: number } | { kind: 'confirm' } | null;

interface FormState {
  name: string;
  type: AccountType;
  sign: Sign;
  amount: string;
  icon: string;
  iconPicked: boolean;
  color: string;
}

const NEW_ACCOUNT: FormState = {
  name: '',
  type: 'bank',
  sign: 'have',
  amount: '',
  icon: DEFAULT_ACCOUNT_ICON.bank,
  iconPicked: false,
  color: PALETTE[0].hex,
};

function fromAccount(a: Account): FormState {
  return {
    name: a.name,
    type: a.type,
    sign: a.openingBalance < 0 ? 'owe' : 'have',
    amount: formatMoney(Math.abs(a.openingBalance)).replace('₹', ''),
    icon: a.icon,
    iconPicked: true,
    color: a.color,
  };
}

/** Add (id "new") or edit an account. `backTo` is where Save and Back return. */
export function AccountForm({ id, backTo = '/accounts' }: { id: string; backTo?: string }) {
  const isNew = id === 'new';
  const account = useLiveQuery(
    () => (isNew ? Promise.resolve(null) : db.accounts.get(id).then((a) => a ?? null)),
    [id],
  );
  const [form, setForm] = useState<FormState>(NEW_ACCOUNT);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);

  useEffect(() => {
    setError(null);
    setDialog(null);
    if (isNew) setForm(NEW_ACCOUNT);
  }, [id, isNew]);
  useEffect(() => {
    if (account) setForm(fromAccount(account));
  }, [account?.id]);

  const back = () => navigate(backTo);
  const toList = () => navigate('/accounts');
  const set = (changes: Partial<FormState>) => setForm({ ...form, ...changes });

  if (!isNew && account === null) {
    return (
      <div class="page">
        <p class="note-italic">This account no longer exists.</p>
        <button type="button" class="btn btn--outline" onClick={back}>
          Back to accounts
        </button>
      </div>
    );
  }
  if (!isNew && !account) return <div class="page" />;

  const save = async (e: Event) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) return setError('Give the account a name.');
    if (name.includes('->'))
      return setError('The name cannot contain "->"; CSV export uses it for transfers.');
    const parsed = form.amount.trim() === '' ? 0 : parseMoney(form.amount);
    if (parsed === null) return setError('Opening balance must be an amount like 20,000.00.');
    const input = {
      name,
      type: form.type,
      openingBalance: form.sign === 'owe' ? -parsed : parsed,
      icon: form.icon,
      color: form.color,
    };
    if (isNew) await createAccount(db, input);
    else await updateAccount(db, id, input);
    back();
  };

  const askDelete = async () => {
    const records = await countAccountRecords(db, id);
    setDialog(records > 0 ? { kind: 'blocked', records } : { kind: 'confirm' });
  };

  const toggleArchived = async () => {
    if (!account) return;
    await setAccountArchived(db, id, !account.archived);
    back();
  };

  const signColor = form.sign === 'owe' ? 'var(--neg)' : 'var(--pos)';

  return (
    <form class="form" onSubmit={save} noValidate>
      <FormHeader title={isNew ? 'Add account' : 'Edit account'} onBack={back} />
      <div class="form__body">
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        <div class="field">
          <label class="field__label" for="acc-name">
            Name
          </label>
          <input
            id="acc-name"
            class="input-line"
            value={form.name}
            autoComplete="off"
            placeholder="e.g. HDFC Savings"
            onInput={(e) => set({ name: e.currentTarget.value })}
          />
        </div>

        <fieldset class="field">
          <legend class="field__label">Type</legend>
          <div class="chips">
            {ACCOUNT_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                class={`chip${form.type === type ? ' chip--on' : ''}`}
                aria-pressed={form.type === type}
                onClick={() =>
                  set({ type, ...(form.iconPicked ? {} : { icon: DEFAULT_ACCOUNT_ICON[type] }) })
                }
              >
                {ACCOUNT_TYPE_LABELS[type]}
              </button>
            ))}
          </div>
        </fieldset>

        <div class="field">
          <label class="field__label" for="acc-open">
            Opening balance
          </label>
          <Segmented<Sign>
            label="Balance sign"
            options={[
              { value: 'have', label: 'I have money' },
              { value: 'owe', label: 'I owe money' },
            ]}
            value={form.sign}
            onChange={(sign) => set({ sign })}
          />
          <div class="money-input" style={{ color: signColor }}>
            <span class="money-input__sign">{form.sign === 'owe' ? '-₹' : '₹'}</span>
            <input
              id="acc-open"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={form.amount}
              onInput={(e) => set({ amount: e.currentTarget.value })}
            />
          </div>
          {account && (
            <p class="caption">
              Current balance <Balance paise={account.balance} class="amount--small" /> (opening
              balance plus records)
            </p>
          )}
        </div>

        <div class="field">
          <span class="field__label">Currency</span>
          <div class="locked-row">
            <Icon name="lock" size={18} />
            <span>₹ Indian rupee (INR)</span>
            <span class="caption locked-row__end">More in v1.1.0</span>
          </div>
        </div>

        <IconPicker
          icons={Object.keys(ACCOUNT_ICONS)}
          value={form.icon}
          color={form.color}
          columns={8}
          onChange={(icon) => set({ icon, iconPicked: true })}
        />
        <ColorPicker value={form.color} onChange={(color) => set({ color })} />

        {account && (
          <div class="form__actions">
            <button type="button" class="btn btn--outline" onClick={toggleArchived}>
              <Icon name="archive" size={18} />
              {account.archived ? 'Unarchive' : 'Archive'}
            </button>
            <button type="button" class="btn btn--danger" onClick={askDelete}>
              <Icon name="trash" size={18} />
              Delete
            </button>
          </div>
        )}
      </div>

      {account && dialog?.kind === 'blocked' && (
        <DeleteBlockedSheet
          name={account.name}
          what="account"
          records={dialog.records}
          archived={account.archived}
          onArchive={async () => {
            await setAccountArchived(db, id, true);
            back();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {account && dialog?.kind === 'confirm' && (
        <ConfirmDeleteSheet
          name={account.name}
          what="account"
          onDelete={async () => {
            await deleteAccount(db, id);
            toList();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </form>
  );
}

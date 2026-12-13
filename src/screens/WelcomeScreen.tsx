import { useState } from 'preact/hooks';
import { createAccount } from '../db/accounts';
import { db } from '../db/database';
import { newAccountLook } from '../db/importer';
import { setSetting } from '../db/settings';
import { ACCOUNT_TYPE_LABELS } from '../domain/accounts';
import { parseMoney } from '../domain/money';
import { ACCOUNT_TYPES, type AccountType } from '../domain/types';
import { navigate } from '../state/router';
import { AppIcon } from '../ui/AppIcon';
import { Icon } from '../ui/Icon';
import { signIn, signInStage, syncAvailable, syncStatus } from '../sync/service';
import { GoogleMark } from './SyncScreens';

function Steps({ step }: { step: 1 | 2 }) {
  return (
    <div class="welcome__steps">
      <span class={`welcome__dot${step === 1 ? ' welcome__dot--on' : ''}`} />
      <span class={`welcome__dot${step === 2 ? ' welcome__dot--on' : ''}`} />
      <span class="caption">Step {step} of 2</span>
    </div>
  );
}

/**
 * First run, step 1 (plan M6-1, M6-2): start fresh, import a CSV file, or sign
 * in with Google to bring in the data from other devices (plan N1).
 */
export function WelcomeScreen() {
  const [failed, setFailed] = useState(false);
  // While signing in, nothing else can be started (it would mix with the data coming in).
  const stage = signInStage.value;
  const busy = stage !== 'idle';
  const google = async () => {
    setFailed(false);
    try {
      await signIn();
      if (syncStatus.value.phase === 'off') return; // Closed Google's sign-in.
      if ((await db.accounts.count()) > 0) {
        await setSetting(db, 'welcomeDone', true);
        navigate('/home');
      } else {
        // Nothing on Drive yet: carry on with a first account.
        navigate('/welcome/account');
      }
    } catch {
      setFailed(true);
    }
  };
  return (
    <div class="welcome">
      <Steps step={1} />
      <div class="welcome__intro">
        <AppIcon size={64} />
        <h1 class="welcome__title">Welcome to Statemint</h1>
        <p class="welcome__text">
          Track what comes in, what goes out and what is left, account by account.
          {syncAvailable
            ? ' Everything stays on your devices.'
            : ' Everything stays on this device.'}
        </p>
      </div>
      <div class="welcome__actions">
        <button
          type="button"
          class="btn btn--primary welcome__btn"
          disabled={busy}
          onClick={() => navigate('/welcome/account')}
        >
          Start fresh
        </button>
        <button
          type="button"
          class="btn btn--outline welcome__btn"
          disabled={busy}
          onClick={() => navigate('/settings/import')}
        >
          <Icon name="upload" size={18} />
          Import from CSV
        </button>
        {syncAvailable && (
          <button
            type="button"
            class="btn btn--outline welcome__btn"
            disabled={busy}
            onClick={() => void google()}
          >
            {busy ? <span class="spinner" aria-hidden="true" /> : <GoogleMark />}
            {stage === 'loading'
              ? 'Bringing in your records…'
              : busy
                ? 'Signing in…'
                : 'Sign in with Google'}
          </button>
        )}
        {failed && (
          <p class="error" role="alert">
            Couldn’t sign in. Check the connection and try again.
          </p>
        )}
      </div>
    </div>
  );
}

/** First run, step 2 (plan M6-3): name, type and today's balance of a first account. */
export function FirstAccountScreen() {
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);

  const finish = async () => {
    await setSetting(db, 'welcomeDone', true);
    navigate('/home');
  };
  const save = async (e: Event) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError('Give the account a name.');
    if (trimmed.includes('->'))
      return setError('The name cannot contain "->"; CSV export uses it for transfers.');
    const balance = amount.trim() === '' ? 0 : parseMoney(amount, { allowNegative: true });
    if (balance === null) return setError('The balance must be an amount like 20,000.00.');
    const { icon, color } = newAccountLook(trimmed, type);
    await createAccount(db, { name: trimmed, type, openingBalance: balance, icon, color });
    await finish();
  };

  return (
    <form class="welcome" onSubmit={save} noValidate>
      <div class="welcome__top">
        <button
          type="button"
          class="icon-btn"
          aria-label="Back"
          onClick={() => navigate('/welcome')}
        >
          <Icon name="chevronLeft" size={22} />
        </button>
        <Steps step={2} />
      </div>
      <h1 class="welcome__title welcome__title--small">Your first account</h1>
      <p class="welcome__text">
        Where does your money sit? Start with one; add the rest later in Accounts.
      </p>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <div class="field">
        <label class="field__label" for="first-name">
          Name
        </label>
        <input
          id="first-name"
          class="input-line"
          value={name}
          autoComplete="off"
          placeholder="e.g. SBI Savings"
          onInput={(e) => setName(e.currentTarget.value)}
        />
      </div>
      <fieldset class="field">
        <legend class="field__label">Type</legend>
        <div class="chips">
          {ACCOUNT_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              class={`chip${t === type ? ' chip--on' : ''}`}
              aria-pressed={t === type}
              onClick={() => setType(t)}
            >
              {ACCOUNT_TYPE_LABELS[t]}
            </button>
          ))}
        </div>
      </fieldset>
      <div class="field">
        <label class="field__label" for="first-balance">
          Balance today
        </label>
        <div class="welcome__amount">
          <span class="welcome__rupee">₹</span>
          <input
            id="first-balance"
            class="input-line welcome__amount-input"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={amount}
            onInput={(e) => setAmount(e.currentTarget.value)}
          />
        </div>
        <span class="caption">
          Becomes the account's opening balance. A card you owe on: enter it with a minus.
        </span>
      </div>
      <div class="welcome__actions">
        <button type="submit" class="btn btn--primary welcome__btn">
          Add account and finish
        </button>
        <button type="button" class="link welcome__skip" onClick={() => void finish()}>
          Skip, I'll add accounts later
        </button>
      </div>
    </form>
  );
}

import type { ComponentChild } from 'preact';
import { useState } from 'preact/hooks';
import type { CategoryKind } from './domain/types';
import { route, routeParts } from './state/router';
import { useMediaQuery, WIDE_QUERY } from './state/media';
import { Nav, type Tab } from './ui/Nav';
import { AccountForm } from './screens/AccountForm';
import { AccountLedger } from './screens/AccountLedger';
import { AccountsScreen } from './screens/AccountsScreen';
import { AddAnotherScreen } from './screens/AddAnotherScreen';
import { CategoriesScreen } from './screens/CategoriesScreen';
import { CategoryForm } from './screens/CategoryForm';
import { HomeScreen } from './screens/HomeScreen';
import { RecordForm } from './screens/RecordForm';
import { SettingsScreen } from './screens/SettingsScreen';
import { EmptyPane, Placeholder } from './screens/common';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** List and editor: side by side on wide screens, one at a time on phones. */
function TwoPane({
  wide,
  list,
  editor,
  empty,
}: {
  wide: boolean;
  list: ComponentChild;
  editor: ComponentChild | null;
  empty: string;
}) {
  if (!wide) return <>{editor ?? list}</>;
  return (
    <div class="two-pane">
      <div class="two-pane__list">{list}</div>
      <div class="two-pane__editor">{editor ?? <EmptyPane text={empty} />}</div>
    </div>
  );
}

/**
 * Routes:
 *   /home, /home/new, /home/new/YYYY-MM-DD, /home/r/:record
 *   /accounts, /accounts/new, /accounts/:id, /accounts/:id/edit,
 *   /accounts/:id/new, /accounts/:id/r/:record
 *   /settings, /settings/categories[/:id], /settings/add-another
 */
export function App() {
  const wide = useMediaQuery(WIDE_QUERY);
  const [categoryKind, setCategoryKind] = useState<CategoryKind>('expense');
  const path = route.value;
  const [first = 'home', second, third, fourth] = routeParts(path);
  const tab: Tab =
    first === 'accounts' || first === 'budgets' || first === 'settings' ? first : 'home';

  let content: ComponentChild;
  let isForm = false;

  if (tab === 'home') {
    let editor: ComponentChild | null = null;
    if (second === 'new') {
      editor = (
        <RecordForm
          key={path}
          backTo="/home"
          {...(third && DAY_RE.test(third) ? { date: third } : {})}
        />
      );
    } else if (second === 'r' && third) {
      editor = <RecordForm key={path} recordId={third} backTo="/home" />;
    }
    isForm = editor !== null;
    content = (
      <TwoPane
        wide={wide}
        list={<HomeScreen selectedId={second === 'r' ? third : undefined} wide={wide} />}
        editor={editor}
        empty="Select a record to edit it, or add a new one."
      />
    );
  } else if (tab === 'accounts') {
    let editor: ComponentChild | null = null;
    if (second === 'new') {
      editor = <AccountForm key={path} id="new" />;
      isForm = true;
    } else if (second && third === 'edit') {
      editor = <AccountForm key={path} id={second} backTo={`/accounts/${second}`} />;
      isForm = true;
    } else if (second && third === 'new') {
      editor = <RecordForm key={path} accountId={second} backTo={`/accounts/${second}`} />;
      isForm = true;
    } else if (second && third === 'r' && fourth) {
      editor = <RecordForm key={path} recordId={fourth} backTo={`/accounts/${second}`} />;
      isForm = true;
    } else if (second) {
      editor = <AccountLedger key={second} id={second} wide={wide} />;
    }
    content = (
      <TwoPane
        wide={wide}
        list={<AccountsScreen selectedId={second === 'new' ? undefined : second} wide={wide} />}
        editor={editor}
        empty="Select an account to see its records, or add a new one."
      />
    );
  } else if (tab === 'settings' && second === 'categories') {
    const kind =
      third === 'new-income' ? 'income' : third === 'new-expense' ? 'expense' : categoryKind;
    isForm = !!third;
    content = (
      <TwoPane
        wide={wide}
        list={
          <CategoriesScreen kind={kind} onKind={setCategoryKind} selectedId={third} wide={wide} />
        }
        editor={third ? <CategoryForm key={third} id={third} /> : null}
        empty="Select a category to edit it, or add a new one."
      />
    );
  } else if (tab === 'settings' && second === 'add-another') {
    content = <AddAnotherScreen />;
  } else if (tab === 'settings') {
    content = <SettingsScreen />;
  } else {
    content = (
      <Placeholder
        title="Budgets"
        text="Monthly budgets per category arrive in a later update (M4)."
      />
    );
  }

  // On phones a form takes the whole screen, so the tab bar is hidden.
  const hideNav = !wide && isForm;
  return (
    <div class={wide ? 'shell shell--wide' : hideNav ? 'shell shell--form' : 'shell'}>
      {!hideNav && <Nav active={tab} wide={wide} />}
      <main class="shell__main">{content}</main>
    </div>
  );
}

import type { ComponentChild } from 'preact';
import { useState } from 'preact/hooks';
import type { CategoryKind } from './domain/types';
import { route, routeParts } from './state/router';
import { useMediaQuery, WIDE_QUERY } from './state/media';
import { Nav, type Tab } from './ui/Nav';
import { AccountForm } from './screens/AccountForm';
import { AccountsScreen } from './screens/AccountsScreen';
import { CategoriesScreen } from './screens/CategoriesScreen';
import { CategoryForm } from './screens/CategoryForm';
import { SettingsScreen } from './screens/SettingsScreen';
import { EmptyPane, Placeholder } from './screens/common';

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

export function App() {
  const wide = useMediaQuery(WIDE_QUERY);
  const [categoryKind, setCategoryKind] = useState<CategoryKind>('expense');
  const [first = 'home', second, third] = routeParts(route.value);
  const tab: Tab =
    first === 'accounts' || first === 'budgets' || first === 'settings' ? first : 'home';

  // On phones a form takes the whole screen, so the tab bar is hidden.
  const editing =
    (tab === 'accounts' && !!second) || (tab === 'settings' && second === 'categories' && !!third);
  const hideNav = !wide && editing;

  let content: ComponentChild;
  if (tab === 'accounts') {
    content = (
      <TwoPane
        wide={wide}
        list={<AccountsScreen selectedId={second} wide={wide} />}
        editor={second ? <AccountForm key={second} id={second} /> : null}
        empty="Select an account to edit it, or add a new one."
      />
    );
  } else if (tab === 'settings' && second === 'categories') {
    const kind =
      third === 'new-income' ? 'income' : third === 'new-expense' ? 'expense' : categoryKind;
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
  } else if (tab === 'settings') {
    content = <SettingsScreen />;
  } else if (tab === 'budgets') {
    content = (
      <Placeholder
        title="Budgets"
        text="Monthly budgets per category arrive in a later update (M4)."
      />
    );
  } else {
    content = (
      <Placeholder
        title="Home"
        text="Your month of records, as day receipts, arrives in the next update (M3)."
      />
    );
  }

  return (
    <div class={wide ? 'shell shell--wide' : hideNav ? 'shell shell--form' : 'shell'}>
      {!hideNav && <Nav active={tab} wide={wide} />}
      <main class="shell__main">{content}</main>
    </div>
  );
}

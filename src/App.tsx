import type { ComponentChild } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { db } from './db/database';
import { getSettings } from './db/settings';
import type { CategoryKind } from './domain/types';
import { navigate, route, routeParts } from './state/router';
import { useLiveQuery } from './state/live';
import { RAIL_QUERY, useMediaQuery, WIDE_QUERY } from './state/media';
import { applyTheme } from './state/theme';
import { Nav, TAB_ORDER, type Tab } from './ui/Nav';
import { slideIn, useSwipe } from './ui/swipe';
import { AccountForm } from './screens/AccountForm';
import { AccountLedger } from './screens/AccountLedger';
import { AccountsScreen } from './screens/AccountsScreen';
import { AddAnotherScreen } from './screens/AddAnotherScreen';
import { BudgetsScreen } from './screens/BudgetsScreen';
import { CategoriesScreen } from './screens/CategoriesScreen';
import { CategoryBudget } from './screens/CategoryBudget';
import { CategoryForm } from './screens/CategoryForm';
import { ExportScreen } from './screens/ExportScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ImportScreen } from './screens/ImportScreen';
import { RecordForm } from './screens/RecordForm';
import { SettingsScreen } from './screens/SettingsScreen';
import { FirstAccountScreen, WelcomeScreen } from './screens/WelcomeScreen';
import { HelpScreen } from './screens/HelpScreen';
import { RestoreScreen, SyncPopups } from './screens/SyncScreens';
import { EmptyPane } from './screens/common';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * List and editor: side by side on wide screens, one at a time on phones. Both layouts
 * keep the editor in the same place in the tree, so turning the phone (which switches
 * between them) keeps an open form and what was typed in it.
 */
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
  const showList = wide || editor === null;
  const showEditor = wide || editor !== null;
  return (
    <div class={wide ? 'two-pane' : undefined}>
      {showList && <div class={wide ? 'two-pane__list' : undefined}>{list}</div>}
      {showEditor && (
        <div class={wide ? 'two-pane__editor' : undefined}>
          {editor ?? <EmptyPane text={empty} />}
        </div>
      )}
    </div>
  );
}

/**
 * Routes:
 *   /home, /home/new, /home/new/YYYY-MM-DD, /home/r/:record
 *   /accounts, /accounts/new, /accounts/:id, /accounts/:id/edit,
 *   /accounts/:id/new[/:day], /accounts/:id/r/:record
 *   /budgets, /budgets/c/:category, /budgets/c/:category/r/:record,
 *   /budgets/c/:category/new[/:day]
 *   /settings, /settings/categories[/:id], /settings/add-another,
 *   /settings/import, /settings/export, /settings/help[/questions], /settings/restore
 *   /welcome, /welcome/account (first run only)
 */

/** Routes the first run may visit: the welcome steps, and the import it offers. */
function allowedBeforeWelcome(path: string): boolean {
  return path.startsWith('/welcome') || path === '/settings/import';
}
export function App() {
  const rail = useMediaQuery(RAIL_QUERY);
  // A phone held sideways gets the side-by-side layout too, with the rail as its menu.
  const wide = useMediaQuery(WIDE_QUERY) || rail;
  const [categoryKind, setCategoryKind] = useState<CategoryKind>('expense');
  const path = route.value;
  const [first = 'home', second, third, fourth, fifth] = routeParts(path);
  const tab: Tab =
    first === 'accounts' || first === 'budgets' || first === 'settings' ? first : 'home';

  // The theme setting, and whether this is the first run (plan M6-1): no accounts, no
  // records and the welcome never finished. Phones that have data never see it.
  const boot = useLiveQuery(async () => {
    const [settings, accounts, records] = await Promise.all([
      getSettings(db),
      db.accounts.count(),
      db.records.count(),
    ]);
    return { theme: settings.theme, firstRun: !settings.welcomeDone && !accounts && !records };
  }, []);
  useEffect(() => {
    if (boot) applyTheme(boot.theme);
  }, [boot?.theme]);
  const redirect = !boot
    ? null
    : boot.firstRun && !allowedBeforeWelcome(path)
      ? '/welcome'
      : !boot.firstRun && first === 'welcome'
        ? '/home'
        : null;
  useEffect(() => {
    if (redirect) location.replace(`#${redirect}`);
  }, [redirect]);
  const shown = !!boot && !redirect;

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
      editor = (
        <RecordForm
          key={path}
          accountId={second}
          backTo={`/accounts/${second}`}
          {...(fourth && DAY_RE.test(fourth) ? { date: fourth } : {})}
        />
      );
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
  } else if (tab === 'settings' && second === 'import') {
    content = <ImportScreen />;
    isForm = true;
  } else if (tab === 'settings' && second === 'export') {
    content = <ExportScreen />;
    isForm = true;
  } else if (tab === 'settings' && second === 'restore') {
    content = <RestoreScreen />;
  } else if (tab === 'settings' && second === 'help') {
    content = <HelpScreen key={path} start={third === 'questions' ? 'questions' : 'how'} />;
  } else if (tab === 'settings') {
    content = <SettingsScreen />;
  } else {
    let editor: ComponentChild | null = null;
    const categoryId = second === 'c' ? third : undefined;
    if (categoryId && fourth === 'r' && fifth) {
      editor = <RecordForm key={path} recordId={fifth} backTo={`/budgets/c/${categoryId}`} />;
      isForm = true;
    } else if (categoryId && fourth === 'new') {
      editor = (
        <RecordForm
          key={path}
          categoryId={categoryId}
          backTo={`/budgets/c/${categoryId}`}
          {...(fifth && DAY_RE.test(fifth) ? { date: fifth } : {})}
        />
      );
      isForm = true;
    } else if (categoryId) {
      editor = <CategoryBudget key={categoryId} id={categoryId} wide={wide} />;
    }
    content = (
      <TwoPane
        wide={wide}
        list={<BudgetsScreen selectedId={categoryId} />}
        editor={editor}
        empty="Select a category to see its budget and records."
      />
    );
  }

  // On phones a form takes the whole screen, so the tab bar is hidden.
  const hideNav = !wide && isForm;

  // Phones: a sideways swipe on a tab's main screen moves to the next or previous
  // tab (right to left is forward). The month header handles its own swipes, and
  // nothing moves while a list is being reordered.
  const main = useRef<HTMLElement>(null);
  // The slide starts once the next tab has rendered, so the new screen is what moves.
  const pendingSlide = useRef<'left' | 'right' | null>(null);
  const toTab = (step: 1 | -1) => {
    if (document.querySelector('.reorder-list')) return;
    const next = TAB_ORDER[TAB_ORDER.indexOf(tab) + step];
    if (!next) return;
    pendingSlide.current = step === 1 ? 'right' : 'left';
    navigate(`/${next}`);
  };
  useLayoutEffect(() => {
    const from = pendingSlide.current;
    pendingSlide.current = null;
    if (!from) return;
    // A tab shows an empty page until its data loads (a frame or two): hold the
    // slide at its start until the page has content, so the content is what slides.
    const slides = slideIn(main.current, from);
    slides.forEach((a) => a.pause());
    let frames = 0;
    let wait = 0;
    const start = () => {
      const page = main.current?.querySelector('.page');
      if (page && page.childElementCount === 0 && ++frames < 12) {
        wait = requestAnimationFrame(start);
      } else {
        slides.forEach((a) => a.play());
      }
    };
    start();
    return () => cancelAnimationFrame(wait);
  }, [path]);
  // The whole shell listens, so a swipe along the tab bar changes tabs too.
  const shellRef = useRef<HTMLDivElement>(null);
  useSwipe(shellRef, {
    onForward: () => toTab(1),
    onBack: () => toTab(-1),
    skip: '.month-head',
    // Off until the tabs are on screen: the hook attaches to <main> when this turns
    // on, and before the first-run check is done there is no <main> to attach to.
    enabled: shown && first !== 'welcome' && !isForm && second === undefined && (!wide || rail),
  });
  const shell = rail
    ? 'shell shell--wide shell--rail'
    : wide
      ? 'shell shell--wide'
      : hideNav
        ? 'shell shell--form'
        : 'shell';
  if (!shown) return <div class="shell" />;
  if (first === 'welcome') {
    return <main class="shell__main">{second ? <FirstAccountScreen /> : <WelcomeScreen />}</main>;
  }
  return (
    <div class={shell} ref={shellRef}>
      {!hideNav && <Nav active={tab} variant={rail ? 'rail' : wide ? 'sidebar' : 'tabs'} />}
      <main class="shell__main" ref={main}>
        {content}
      </main>
      <SyncPopups />
    </div>
  );
}

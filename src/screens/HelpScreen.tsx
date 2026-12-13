import { useState } from 'preact/hooks';
import { Icon } from '../ui/Icon';
import { Segmented } from '../ui/Pickers';

type HelpTab = 'how' | 'questions';

const STEPS: { title: string; text: string }[] = [
  {
    title: 'Add your accounts',
    text: 'Accounts › Add account. Give each one a name, a type and today’s balance. A credit card you owe on starts below zero.',
  },
  {
    title: 'Add records',
    text: 'Tap Add record. Pick Expense, Income or Transfer, type the amount (the calculator button does sums), pick a category and an account, then Save. Save and add another keeps the date and time for the next one.',
  },
  {
    title: 'Read your month',
    text: 'Home shows one month, grouped by day, with income, expense and net on top. Swipe the month to change it, or tap it to jump. All accounts filters to one account. Long-press a day to add a record on it.',
  },
  {
    title: 'Set budgets',
    text: 'Budgets › tap a category › Set budget. The bar fills as you spend; red means over. Budget roll over in Settings carries what is left, or overspent, into the next month.',
  },
  {
    title: 'Keep a copy',
    text: 'Your records live only on this device. Settings › Export records (CSV) saves a file you can keep, and Import records (CSV) brings one back.',
  },
];

const QUESTIONS: { q: string; a: string }[] = [
  {
    q: 'Where is my data kept?',
    a: 'On this device. With sync on (Settings › Sync), also in a Statemint folder in your own Google Drive, so your other devices have it too. Nothing goes anywhere else.',
  },
  {
    q: 'How do I move money between my accounts?',
    a: 'Add a record and pick Transfer, then choose From and To. Transfers change both balances but are not counted as income or expense.',
  },
  {
    q: 'How do I pay my credit card bill?',
    a: 'Add a Transfer from the bank account to the card. The bank goes down and the card’s debt goes down by the same amount.',
  },
  {
    q: 'An account balance is wrong. How do I fix it?',
    a: 'Open the account and change its opening balance, or add the record that is missing. The balance is the opening balance plus every record.',
  },
  {
    q: 'Why can’t I delete an account or category?',
    a: 'It has records. Archive it instead: it disappears from the pickers but its records stay. Delete the records first if you really want it gone.',
  },
  {
    q: 'How do I choose what shows in the category grid?',
    a: 'Settings › Categories. Use “To grid” and “To More”. The grid shows up to 15; the rest wait under More, and any of them can take a free place.',
  },
  {
    q: 'Can I bring in records from another app?',
    a: 'Yes, from a CSV file: Settings › Import records (CSV). You check new accounts and categories before anything is saved.',
  },
  {
    q: 'Will importing the same file twice add everything twice?',
    a: 'No. Records already in Statemint are skipped, and the summary tells you how many.',
  },
  {
    q: 'What does budget roll over do?',
    a: 'With it on, what is left of a budget moves into next month’s budget, and an overspend comes off it.',
  },
  {
    q: 'Can I use it on my phone and on Windows?',
    a: 'Yes, both, but in v1.0.0 each keeps its own records. Move them across with export and import; sync arrives in v1.1.0.',
  },
  {
    q: 'How do I start over?',
    a: 'Settings › Erase all data, then type ERASE. Export first if you want a copy.',
  },
];

const TABS = [
  { value: 'how', label: 'How to use' },
  { value: 'questions', label: 'Questions' },
] as const;

/** Settings › Help (plan M6-10): how to use the app, and common questions. */
export function HelpScreen({ start }: { start: HelpTab }) {
  const [tab, setTab] = useState<HelpTab>(start);
  const [open, setOpen] = useState(0);
  const touch = matchMedia('(pointer: coarse)').matches;

  return (
    <div class="page">
      <a href="#/settings" class="back-link">
        <Icon name="chevronLeft" size={20} />
        Settings
      </a>
      <h1 class="page-title page-title--medium">Help</h1>
      <div class="help__tabs">
        <Segmented label="Help" options={TABS} value={tab} onChange={setTab} />
      </div>

      {tab === 'how' ? (
        <>
          <ol class="help__steps">
            {STEPS.map((s, i) => (
              <li key={s.title} class="help__step">
                <span class="help__num">{i + 1}</span>
                <span class="help__body">
                  <span class="help__title">{s.title}</span>
                  <span class="help__text">{s.text}</span>
                </span>
              </li>
            ))}
          </ol>
          <p class="note-italic">
            {touch
              ? 'On Windows the same steps apply; right-click a day instead of long-pressing it.'
              : 'On a phone the same steps apply; long-press a day instead of right-clicking it.'}
          </p>
        </>
      ) : (
        <div class="help__faq">
          {QUESTIONS.map((item, i) => {
            const isOpen = open === i;
            return (
              <div key={item.q} class="help__item">
                <button
                  type="button"
                  class="help__q"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? -1 : i)}
                >
                  <span>{item.q}</span>
                  <span class={`help__sign${isOpen ? ' help__sign--open' : ''}`} aria-hidden="true">
                    +
                  </span>
                </button>
                {isOpen && <p class="help__a">{item.a}</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

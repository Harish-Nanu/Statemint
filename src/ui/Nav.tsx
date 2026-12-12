import { Icon } from './Icon';

export type Tab = 'home' | 'accounts' | 'budgets' | 'settings';

const TABS: readonly { tab: Tab; label: string; icon: string }[] = [
  { tab: 'home', label: 'Home', icon: 'home' },
  { tab: 'accounts', label: 'Accounts', icon: 'wallet' },
  { tab: 'budgets', label: 'Budgets', icon: 'target' },
  { tab: 'settings', label: 'Settings', icon: 'sliders' },
];

/** The tabs from left to right, as swiping moves through them. */
export const TAB_ORDER: readonly Tab[] = TABS.map((t) => t.tab);

const NAV_CLASS = { tabs: 'tabbar', sidebar: 'sidenav', rail: 'rail' } as const;

/** Bottom bar on phones, a rail of icons on phones held sideways, a sidebar on wide screens. */
export function Nav({ active, variant }: { active: Tab; variant: keyof typeof NAV_CLASS }) {
  const base = NAV_CLASS[variant];
  return (
    <nav class={base} aria-label="Main">
      {variant === 'sidebar' && <p class="sidenav__brand">Statemint</p>}
      {TABS.map(({ tab, label, icon }) => (
        <a
          key={tab}
          href={`#/${tab}`}
          class={`${base}__item${tab === active ? ' is-active' : ''}`}
          aria-current={tab === active ? 'page' : undefined}
        >
          <Icon name={icon} size={22} />
          {label}
        </a>
      ))}
    </nav>
  );
}

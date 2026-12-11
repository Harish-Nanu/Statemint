import { Icon } from './Icon';

export type Tab = 'home' | 'accounts' | 'budgets' | 'settings';

const TABS: readonly { tab: Tab; label: string; icon: string }[] = [
  { tab: 'home', label: 'Home', icon: 'home' },
  { tab: 'accounts', label: 'Accounts', icon: 'wallet' },
  { tab: 'budgets', label: 'Budgets', icon: 'target' },
  { tab: 'settings', label: 'Settings', icon: 'sliders' },
];

/** Bottom bar on phones, sidebar on wide screens. */
export function Nav({ active, wide }: { active: Tab; wide: boolean }) {
  return (
    <nav class={wide ? 'sidenav' : 'tabbar'} aria-label="Main">
      {wide && <p class="sidenav__brand">Statemint</p>}
      {TABS.map(({ tab, label, icon }) => (
        <a
          key={tab}
          href={`#/${tab}`}
          class={`${wide ? 'sidenav' : 'tabbar'}__item${tab === active ? ' is-active' : ''}`}
          aria-current={tab === active ? 'page' : undefined}
        >
          <Icon name={icon} size={22} />
          {label}
        </a>
      ))}
    </nav>
  );
}

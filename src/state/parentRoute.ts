/** Where back goes from a route: the same place as the screen's back arrow. Null on Home. */
export function parentRoute(path: string): string | null {
  const [first = 'home', second, third, fourth] = path.split('/').filter(Boolean);
  switch (first) {
    case 'home':
      return second ? '/home' : null;
    case 'accounts':
      if (!second || second === 'new') return second ? '/accounts' : '/home';
      return third ? `/accounts/${second}` : '/accounts';
    case 'budgets':
      if (second === 'c' && third) return fourth ? `/budgets/c/${third}` : '/budgets';
      return '/home';
    case 'welcome':
      return second ? '/welcome' : null;
    case 'settings':
      if (second === 'categories' && third) return '/settings/categories';
      return second ? '/settings' : '/home';
    default:
      return '/home';
  }
}

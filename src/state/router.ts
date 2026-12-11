import { signal } from '@preact/signals';

/** Current route, e.g. "/accounts/abc". Kept in the URL hash so reloads keep the screen. */
export const route = signal(readHash());

function readHash(): string {
  const path = location.hash.replace(/^#/, '');
  return path.startsWith('/') ? path : '/home';
}

addEventListener('hashchange', () => {
  route.value = readHash();
});

export function navigate(path: string): void {
  if (path === route.value) return;
  location.hash = path;
}

/** Route split into its parts: "/settings/categories/x" -> ["settings", "categories", "x"]. */
export function routeParts(path: string): string[] {
  return path.split('/').filter(Boolean);
}

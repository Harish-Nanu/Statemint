import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import type { ThemeChoice } from '../domain/types';

/** The last choice, kept outside the database so the first paint has the right colors. */
const CACHE_KEY = 'statemint-theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

let choice: ThemeChoice = readCache();

function readCache(): ThemeChoice {
  try {
    const saved = localStorage.getItem(CACHE_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

/** Light or dark for a choice; system follows the phone or Windows setting. */
export function resolveTheme(pick: ThemeChoice, systemDark: boolean): 'light' | 'dark' {
  return pick === 'system' ? (systemDark ? 'dark' : 'light') : pick;
}

function paint() {
  const theme = resolveTheme(choice, matchMedia(DARK_QUERY).matches);
  document.documentElement.dataset.theme = theme;
  // Android: dark icons on the light paper, light icons on the dark one.
  if (Capacitor.getPlatform() === 'android') {
    void SystemBars.setStyle({
      style: theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
    }).catch(() => undefined);
  }
}

/** Applies the theme setting (plan M6-6) to the page and the system bars or title bar. */
export function applyTheme(pick: ThemeChoice) {
  choice = pick;
  try {
    localStorage.setItem(CACHE_KEY, pick);
  } catch {
    // Private mode: the database still has the choice.
  }
  paint();
  if ('__TAURI_INTERNALS__' in window) {
    // Windows title bar; null follows Windows.
    void import('@tauri-apps/api/window')
      .then(({ getCurrentWindow }) => getCurrentWindow().setTheme(pick === 'system' ? null : pick))
      .catch(() => undefined);
  }
}

paint();
matchMedia(DARK_QUERY).addEventListener('change', paint);

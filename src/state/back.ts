import { useEffect, useRef } from 'preact/hooks';
import { parentRoute } from './parentRoute';
import { route } from './router';

/**
 * The phone's back button (Android): closes the open popup first, then goes where the
 * screen's own back arrow goes. Returns false on Home, where Android leaves the app.
 */

const handlers: { current: () => void }[] = [];

/**
 * While mounted and `active`, the back button calls `onBack` instead of leaving the
 * screen. The last one mounted goes first (a sheet opened over a form closes first).
 */
export function useBackHandler(onBack: () => void, active = true): void {
  const ref = useRef(onBack);
  ref.current = onBack;
  useEffect(() => {
    if (!active) return;
    const entry = { current: () => ref.current() };
    handlers.push(entry);
    return () => {
      const at = handlers.indexOf(entry);
      if (at >= 0) handlers.splice(at, 1);
    };
  }, [active]);
}

/** Handles one press of the back button. False means nothing is left to go back to. */
export function handleBack(): boolean {
  const top = handlers[handlers.length - 1];
  if (top) {
    top.current();
    return true;
  }
  const parent = parentRoute(route.value);
  if (parent === null) return false;
  // Replace rather than push, so going back never builds up history to step through.
  location.replace(`#${parent}`);
  return true;
}

declare global {
  interface Window {
    /** Called by MainActivity.java when the back button is pressed. */
    statemintBack?: () => boolean;
  }
}

window.statemintBack = handleBack;

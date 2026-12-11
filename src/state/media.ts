import { useEffect, useState } from 'preact/hooks';

/** Windows (and wide browser windows) get the sidebar and two-pane layout from this width. */
export const WIDE_QUERY = '(min-width: 900px)';

/**
 * Phones held sideways: too short for a bottom tab bar, so they get a rail of icons
 * on the left and the two-pane layout.
 */
export const RAIL_QUERY = '(orientation: landscape) and (max-height: 520px)';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const onChange = () => setMatches(list.matches);
    list.addEventListener('change', onChange);
    onChange();
    return () => list.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

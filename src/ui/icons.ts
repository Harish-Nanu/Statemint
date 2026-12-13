/** Stroke icons on a 24×24 grid, each one SVG path. Stored on items by name. */

export const ACCOUNT_ICONS = {
  cash: 'M2 6h20v12H2z M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6 M6 12h.01 M18 12h.01',
  bank: 'M3 21h18 M5 21V10 M9 21V10 M15 21V10 M19 21V10 M2 10l10-6 10 6z',
  safe: 'M3 5h18v13H3z M12 8.5a3 3 0 1 0 0 6 3 3 0 1 0 0-6 M6 18v2 M18 18v2',
  growth: 'M3 17l6-6 4 4 8-8 M15 7h6v6',
  card: 'M2 6h20v12H2z M2 10h20 M6 15h4',
  phone: 'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z M11 18h2',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4 M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z M16 14h1',
  other: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M8 12h.01 M12 12h.01 M16 12h.01',
} as const;

export const CATEGORY_ICONS = {
  food: 'M4 3v7a3 3 0 0 0 6 0V3 M7 3v18 M17 3c-2 2-3 5-3 8h4V3 M18 11v10',
  cart: 'M3 4h2l2.5 11h11l2-8H6.5 M9 20h.01 M18 20h.01',
  bus: 'M5 4h14a1 1 0 0 1 1 1v12H4V5a1 1 0 0 1 1-1z M4 11h16 M7 17v3 M17 17v3 M8 14h.01 M16 14h.01',
  fuel: 'M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16 M3 21h12 M4 10h10 M14 8l4 3v6a2 2 0 0 0 4 0V9l-3-3',
  bag: 'M5 7h14l-1 14H6z M9 7a3 3 0 0 1 6 0',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  house: 'M3 11l9-8 9 8 M5 9.5V21h14V9.5 M10 21v-6h4v6',
  heart: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  book: 'M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2z M4 21a2 2 0 0 1 2-2h14',
  film: 'M3 5h18v14H3z M7 5v14 M17 5v14 M3 9h4 M3 15h4 M17 9h4 M17 15h4',
  luggage:
    'M6 7h12a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z M9 7V4h6v3 M9 11v5 M15 11v5',
  scissors:
    'M6 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5 M6 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5 M8 8l12 10 M8 16L20 6',
  gift: 'M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8c-2-4-6-4-6-1.5S10 8 12 8c2 0 6 1 6-1.5S14 4 12 8',
  receipt: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z M9 8h6 M9 12h6',
  briefcase: 'M3 7h18v13H3z M8 7V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2 M3 12h18',
  store: 'M4 4h16l1 5H3z M5 9v12h14V9 M10 21v-5h4v5',
  percent: 'M19 5L5 19 M7 5a2 2 0 1 0 0 4 2 2 0 1 0 0-4 M17 15a2 2 0 1 0 0 4 2 2 0 1 0 0-4',
  growth: 'M3 17l6-6 4 4 8-8 M15 7h6v6',
  refund: 'M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5',
  key: 'M8 11a4 4 0 1 0 0 8 4 4 0 1 0 0-8 M11 13l9-9 M17 7l3 3 M15 9l2 2',
  paw: 'M12 13c-3 0-5 3-5 5a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2c0-2-2-5-5-5z M6 10a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3 M18 10a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3 M9.5 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3 M14.5 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3',
  dots: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M8 12h.01 M12 12h.01 M16 12h.01',
} as const;

export const UI_ICONS = {
  home: 'M3 11l9-8 9 8 M5 9.5V21h14V9.5 M10 21v-6h4v6',
  wallet: ACCOUNT_ICONS.wallet,
  target:
    'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10 M12 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2',
  sliders: 'M4 6h9 M17 6h3 M4 12h3 M11 12h9 M4 18h11 M19 18h1 M15 4v4 M9 10v4 M17 16v4',
  tag: 'M3 3h8l10 10-8 8L3 11z M7.5 7.5h.01',
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronRight: 'M9 6l6 6-6 6',
  chevronDown: 'M6 9l6 6 6-6',
  chevronUp: 'M6 15l6-6 6 6',
  plus: 'M12 5v14 M5 12h14',
  reorder: 'M8 4v16 M4 8l4-4 4 4 M16 20V4 M12 16l4 4 4-4',
  grip: 'M9 6h.01 M9 12h.01 M9 18h.01 M15 6h.01 M15 12h.01 M15 18h.01',
  archive: 'M3 4h18v4H3z M5 8v12h14V8 M10 12h4',
  trash: 'M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3',
  lock: 'M6 11h12v10H6z M8 11V7a4 4 0 0 1 8 0v4',
  check: 'M5 12l5 5 9-10',
  upload: 'M12 21V9 M7 14l5-5 5 5 M4 3h16',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 21h16',
  moon: 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z',
  rupee: 'M6 4h12 M6 9h12 M6 4c5 0 7 2 7 5s-2 5-7 5l8 7',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M12 11v5 M12 8h.01',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14 M12 17h.01',
  guide: 'M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4z M20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z',
  star: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z',
  calculator:
    'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M8 7h8v3H8z M8.5 14h.01 M12 14h.01 M15.5 14h.01 M8.5 17.5h.01 M12 17.5h.01 M15.5 17.5h.01',
  swap: 'M7 4v16 M3 8l4-4 4 4 M17 20V4 M13 16l4 4 4-4',
  grid: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  pencil: 'M4 20h4L19 9l-4-4L4 16z M14 6l4 4',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  file: 'M6 2h9l5 5v15H6z M14 2v6h6 M9 13h6 M9 17h6',
  warning: 'M12 3l10 18H2z M12 10v5 M12 18h.01',
  share: 'M12 3v13 M7 8l5-5 5 5 M5 12v8h14v-8',
  cloud: 'M7 18a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5z',
  sync: 'M20 11a8 8 0 0 0-14.5-4.5L4 8 M4 4v4h4 M4 13a8 8 0 0 0 14.5 4.5L20 16 M20 20v-4h-4',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5 M12 7v5l3 2',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  signOut: 'M15 4h4v16h-4 M10 8l-4 4 4 4 M6 12h10',
  offline:
    'M2 2l20 20 M8.5 16.5a5 5 0 0 1 7 0 M5 12.9a10 10 0 0 1 4.3-2.6 M19 12.9a10 10 0 0 0-2-1.5 M2 8.8a15 15 0 0 1 4.2-2.7 M22 8.8a15 15 0 0 0-10-3.8 M12 20h.01',
} as const;

export type AccountIconName = keyof typeof ACCOUNT_ICONS;
export type CategoryIconName = keyof typeof CATEGORY_ICONS;
export type UiIconName = keyof typeof UI_ICONS;

const ALL_ICONS: Record<string, string> = { ...ACCOUNT_ICONS, ...CATEGORY_ICONS, ...UI_ICONS };

/** Path for a stored icon name; unknown names fall back to the "other" icon. */
export function iconPath(name: string): string {
  return ALL_ICONS[name] ?? ACCOUNT_ICONS.other;
}

export const PALETTE = [
  { name: 'Teal', hex: '#0F766E' },
  { name: 'Blue', hex: '#1D4ED8' },
  { name: 'Indigo', hex: '#4338CA' },
  { name: 'Purple', hex: '#7E22CE' },
  { name: 'Pink', hex: '#BE185D' },
  { name: 'Red', hex: '#B91C1C' },
  { name: 'Orange', hex: '#C2410C' },
  { name: 'Amber', hex: '#A16207' },
  { name: 'Green', hex: '#15803D' },
  { name: 'Slate', hex: '#475569' },
] as const;

/** Icon suggested for a new account of each type, until one is picked. */
export const DEFAULT_ACCOUNT_ICON = {
  cash: 'cash',
  bank: 'bank',
  savings: 'safe',
  investment: 'growth',
  credit_card: 'card',
  wallet: 'phone',
  other: 'other',
} as const satisfies Record<string, AccountIconName>;

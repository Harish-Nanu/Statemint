import { balanceDisplay } from '../domain/money';
import type { Paise } from '../domain/types';

/** A balance or total: green at zero and above, red below zero, no + sign. */
export function Balance({ paise, class: className }: { paise: Paise; class?: string }) {
  const { text, tone } = balanceDisplay(paise);
  return <span class={`amount amount--${tone}${className ? ` ${className}` : ''}`}>{text}</span>;
}

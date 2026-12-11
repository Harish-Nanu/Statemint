import { balanceDisplay, type AmountDisplay } from '../domain/money';
import type { Paise } from '../domain/types';

/** A balance or total: green at zero and above, red below zero, no + sign. */
export function Balance({ paise, class: className }: { paise: Paise; class?: string }) {
  return <Amount display={balanceDisplay(paise)} {...(className ? { class: className } : {})} />;
}

/** Any amount with its color role (positive, negative or transfer). */
export function Amount({ display, class: className }: { display: AmountDisplay; class?: string }) {
  return (
    <span class={`amount amount--${display.tone}${className ? ` ${className}` : ''}`}>
      {display.text}
    </span>
  );
}

import { createPortal } from 'preact/compat';
import { Icon } from './Icon';

/**
 * The Add button of a list. Wide windows show it inline. Phones float it over the
 * screen, drawn straight into <body> rather than inside the screen: a slide moves
 * the screen with a transform, which would carry a fixed button along with it.
 */
export function AddButton({
  label,
  wide,
  onClick,
}: {
  label: string;
  wide: boolean;
  onClick: () => void;
}) {
  const button = (
    <button type="button" class={wide ? 'btn btn--primary add-inline' : 'fab'} onClick={onClick}>
      <Icon name="plus" size={20} strokeWidth={2.2} />
      {label}
    </button>
  );
  return wide ? button : createPortal(button, document.body);
}

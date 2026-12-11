import { Icon } from './Icon';
import { PALETTE } from './icons';

interface IconPickerProps {
  icons: readonly string[];
  value: string;
  color: string;
  columns: number;
  onChange: (name: string) => void;
}

export function IconPicker({ icons, value, color, columns, onChange }: IconPickerProps) {
  return (
    <fieldset class="field">
      <legend class="field__label">Icon</legend>
      <div class="icon-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {icons.map((name) => {
          const on = name === value;
          return (
            <button
              key={name}
              type="button"
              class={`icon-opt${on ? ' icon-opt--on' : ''}`}
              style={on ? { color, borderColor: color, background: `${color}14` } : undefined}
              aria-label={name}
              aria-pressed={on}
              onClick={() => onChange(name)}
            >
              <Icon name={name} />
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function ColorPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (hex: string) => void;
}) {
  return (
    <fieldset class="field">
      <legend class="field__label">Color</legend>
      <div class="color-grid">
        {PALETTE.map(({ name, hex }) => {
          const on = hex === value;
          return (
            <button
              key={hex}
              type="button"
              class="color-opt"
              style={{
                background: hex,
                boxShadow: on ? `0 0 0 3px var(--paper), 0 0 0 4.5px ${hex}` : 'none',
              }}
              aria-label={name}
              aria-pressed={on}
              onClick={() => onChange(hex)}
            >
              {on && <Icon name="check" size={18} color="#FFFFFF" strokeWidth={3} />}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  disabled = false,
  onChange,
}: SegmentedProps<T>) {
  return (
    <div class="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          class={`segmented__opt${o.value === value ? ' segmented__opt--on' : ''}`}
          aria-pressed={o.value === value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

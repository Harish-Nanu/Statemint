import { useState } from 'preact/hooks';
import { evaluate, paiseToCalcText, pressKey } from '../domain/calculator';
import { formatMoney } from '../domain/money';
import type { Paise } from '../domain/types';
import { Sheet } from '../ui/Sheet';

const KEYS: readonly [key: string, label: string, name: string][] = [
  ['C', 'C', 'Clear'],
  ['÷', '÷', 'Divide'],
  ['×', '×', 'Multiply'],
  ['⌫', '⌫', 'Delete'],
  ['7', '7', '7'],
  ['8', '8', '8'],
  ['9', '9', '9'],
  ['-', '−', 'Minus'],
  ['4', '4', '4'],
  ['5', '5', '5'],
  ['6', '6', '6'],
  ['+', '+', 'Plus'],
  ['1', '1', '1'],
  ['2', '2', '2'],
  ['3', '3', '3'],
  ['=', '=', 'Equals'],
  ['00', '00', 'Double zero'],
  ['0', '0', '0'],
  ['.', '.', 'Point'],
];

const BLOCKED: Record<string, string> = {
  empty: 'Type an amount',
  invalid: 'Check the sum',
  divideByZero: "Can't divide by 0",
  tooLarge: 'That amount is too large',
};

/** Calculator for the amount field (plan M3-19). Starts with the amount already typed. */
export function CalculatorSheet({
  start,
  onUse,
  onClose,
}: {
  start: Paise | null;
  onUse: (paise: Paise) => void;
  onClose: () => void;
}) {
  const [expr, setExpr] = useState(start !== null && start > 0 ? paiseToCalcText(start) : '');
  const result = evaluate(expr);
  const ok = result.ok && result.paise > 0;
  const press = (key: string) => {
    if (key === '=') {
      if (result.ok) setExpr(paiseToCalcText(result.paise));
      return;
    }
    setExpr(pressKey(expr, key));
  };
  const pretty = expr.replace(/[-+×÷]/g, (op, i: number) =>
    i === 0 ? '−' : ` ${op === '-' ? '−' : op} `,
  );
  const why = result.ok ? 'The amount must be more than 0' : BLOCKED[result.reason];

  return (
    <Sheet title="Calculator" onClose={onClose}>
      <div class="calc__display" aria-live="polite">
        <span class="calc__expr">{pretty || ' '}</span>
        <span class="calc__result">{result.ok ? formatMoney(result.paise) : '—'}</span>
      </div>
      <div class="calc__keys">
        {KEYS.map(([key, label, name]) => (
          <button
            key={key}
            type="button"
            aria-label={name}
            class={`calc__key${/^[-+×÷=]$/.test(key) ? ' calc__key--op' : key === 'C' || key === '⌫' ? ' calc__key--fn' : ''}${key === '=' ? ' calc__key--tall' : ''}`}
            onClick={() => press(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <button
        type="button"
        class="btn btn--primary"
        disabled={!ok}
        onClick={() => result.ok && onUse(result.paise)}
      >
        {ok && result.ok ? `Use ${formatMoney(result.paise)}` : why}
      </button>
      <p class="caption caption--center">Worked out in paise, rounded to the nearest paisa.</p>
    </Sheet>
  );
}

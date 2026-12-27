'use client';

import { type ReactNode, useState } from 'react';
import { decimal } from '../../../../server/stock/amounts.ts';

const formats = {
  euro: new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, useGrouping: false }),
  number: new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2, useGrouping: false }),
};

/**
 * Zahl in deutscher Schreibweise. Gemeldet wird nur, was sich lesen lässt; sonst bleibt der alte Wert
 * und das Feld ist beim Verlassen wieder richtig. Geld ist in Cent.
 */
export function NumberInput({
  label,
  hideLabel = false,
  value,
  format = 'number',
  max,
  isWhole = false,
  placeholder,
  hint,
  onChange,
}: {
  label: string;
  /** Wenn die Spalte schon eine Überschrift hat. */
  hideLabel?: boolean;
  value: number | null;
  format?: keyof typeof formats;
  max: number;
  isWhole?: boolean;
  /** Mit Platzhalter darf das Feld leer sein, dann ist der Wert null. */
  placeholder?: string;
  hint?: ReactNode;
  onChange: (value: number | null) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const isEuro = format === 'euro';
  const shown = value === null ? '' : formats[format].format(isEuro ? value / 100 : value);
  function read(text: string): number | null | undefined {
    const trimmed = text.replace(/\s*€$/, '').trim();
    if (!trimmed) return placeholder === undefined ? undefined : null;
    const number = decimal(trimmed);
    if (number === null || number > max || (isWhole && !Number.isInteger(number))) return undefined;
    return isEuro ? Math.round(number * 100) : number;
  }
  return (
    <label className="cs-field">
      <span className={hideLabel ? 'app-visually-hidden' : 'cs-field__label'}>{label}</span>
      <input
        className="cs-input doc-number"
        inputMode={isWhole ? 'numeric' : 'decimal'}
        autoComplete="off"
        placeholder={placeholder}
        value={typed ?? shown}
        aria-invalid={typed !== null && read(typed) === undefined ? true : undefined}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          setTyped(event.target.value);
          const next = read(event.target.value);
          if (next !== undefined) onChange(next);
        }}
        onBlur={() => setTyped(null)}
      />
      {hint && <span className="cs-field__hint">{hint}</span>}
    </label>
  );
}

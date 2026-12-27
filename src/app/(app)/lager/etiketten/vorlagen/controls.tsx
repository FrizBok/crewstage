'use client';

import { Minus, Plus } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { type Place, places } from '../../../../../server/stock/label-model.ts';

/* Bedienelemente des Editors. Alle melden jede Änderung sofort, die Vorschau zieht mit. */

const areas: Record<Place, { x: number; y: number; width: number; height: number }> = {
  head: { x: 1, y: 1, width: 26, height: 4 },
  main: { x: 1, y: 6.5, width: 15, height: 6 },
  side: { x: 17.5, y: 6.5, width: 9.5, height: 6 },
  foot: { x: 1, y: 14, width: 26, height: 4 },
};

/** Kleines Etikett, auf dem ein Bereich hervorgehoben ist. */
export function PlacePlan({ place }: { place: Place }) {
  return (
    <svg className="label-plan" viewBox="0 0 28 19" aria-hidden>
      {places.map((one) => (
        <rect key={one} data-on={one === place || undefined} rx={1} {...areas[one]} />
      ))}
    </svg>
  );
}

const inGerman = (value: number) => value.toLocaleString('de-DE', { maximumFractionDigits: 1 });

/** Regler mit Knöpfen für einzelne Schritte. isStep: eigener Schritt beim Rückgängigmachen. */
export function Amount({
  label,
  value,
  range: [min, max],
  unit,
  onChange,
  onActive,
}: {
  label: string;
  value: number;
  range: readonly [number, number];
  unit: string;
  onChange: (value: number, isStep: boolean) => void;
  onActive?: (isActive: boolean) => void;
}) {
  const id = useId();
  const step = 0.5;
  const by = (difference: number) =>
    onChange(Math.min(max, Math.max(min, value + difference)), true);
  return (
    <div
      className="label-setting"
      onFocus={() => onActive?.(true)}
      onBlur={() => onActive?.(false)}
    >
      <label className="label-amount__label" htmlFor={id}>
        {label}
        <output htmlFor={id}>
          {inGerman(value)} {unit}
        </output>
      </label>
      <div className="label-amount">
        <button
          type="button"
          className="cs-button cs-button--icon cs-button--secondary"
          aria-label={`${label} kleiner`}
          disabled={value <= min}
          onClick={() => by(-step)}
        >
          <Minus className="cs-icon" aria-hidden />
        </button>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={`${inGerman(value)} ${unit}`}
          onChange={(event) => onChange(Number(event.target.value), false)}
        />
        <button
          type="button"
          className="cs-button cs-button--icon cs-button--secondary"
          aria-label={`${label} größer`}
          disabled={value >= max}
          onClick={() => by(step)}
        >
          <Plus className="cs-icon" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** Wenige Möglichkeiten nebeneinander, eine davon gilt. */
export function Choice<T extends string | number>({
  label,
  value,
  options,
  isTall = false,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, ReactNode])[];
  isTall?: boolean;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="label-setting">
      <span className="cs-field__label" id={id}>
        {label}
      </span>
      <div
        className="label-choice"
        data-tall={isTall || undefined}
        role="group"
        aria-labelledby={id}
      >
        {options.map(([option, content]) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === value}
            onClick={() => onChange(option)}
          >
            {content}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Check({
  label,
  isOn,
  onChange,
}: {
  label: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}) {
  return (
    <label className="label-check">
      <input type="checkbox" checked={isOn} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

export function TextInput({
  label,
  value,
  maxLength,
  onChange,
}: {
  label: string;
  value: string;
  maxLength: number;
  onChange: (value: string) => void;
}) {
  return (
    <label className="cs-field">
      <span className="cs-field__label">{label}</span>
      <input
        className="cs-input"
        value={value}
        maxLength={maxLength}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

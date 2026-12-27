import { CalendarDays, ChevronDown, TriangleAlert } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import type { FormState } from '../server/form.ts';

interface CommonProps {
  name: string;
  label: string;
  hint?: ReactNode;
  state?: FormState;
}

/** Beschriftung, Eingabe, Hilfetext und Fehler, so verknüpft, dass Vorleseprogramme sie finden. */
function Field({
  name,
  label,
  hint,
  error,
  className = '',
  children,
}: Omit<CommonProps, 'state'> & { error?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`cs-field ${className}`}>
      <label className="cs-field__label" htmlFor={name}>
        {label}
      </label>
      {children}
      {error ? (
        <span className="cs-field__error" id={`${name}-error`}>
          <TriangleAlert className="cs-icon" aria-hidden />
          {error}
        </span>
      ) : (
        hint && (
          <span className="cs-field__hint" id={`${name}-hint`}>
            {hint}
          </span>
        )
      )}
    </div>
  );
}

function describe({ name, hint, state }: Pick<CommonProps, 'name' | 'hint' | 'state'>) {
  const error = state?.errors?.[name];
  return {
    error,
    aria: {
      id: name,
      name,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': error ? `${name}-error` : hint ? `${name}-hint` : undefined,
    },
  };
}

export function TextField({
  name,
  label,
  hint,
  state,
  defaultValue,
  ...input
}: CommonProps & Omit<ComponentProps<'input'>, 'name'>) {
  const { error, aria } = describe({ name, hint, state });
  return (
    <Field name={name} label={label} hint={hint} error={error}>
      <input
        className="cs-input"
        {...input}
        {...aria}
        defaultValue={state?.values?.[name] ?? defaultValue}
      />
    </Field>
  );
}

export function SelectField({
  name,
  label,
  hint,
  state,
  defaultValue,
  options,
  disabled,
}: CommonProps & {
  defaultValue?: string;
  options: readonly { value: string; label: string }[];
  disabled?: boolean;
}) {
  const { error, aria } = describe({ name, hint, state });
  const value = state?.values?.[name] ?? defaultValue;
  return (
    <Field name={name} label={label} hint={hint} error={error}>
      <span className="cs-select">
        {/* Der Schlüssel baut die Auswahl neu auf: React setzt sie nach dem Absenden sonst zurück. */}
        <select key={value} className="cs-input" {...aria} defaultValue={value} disabled={disabled}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown className="cs-icon" aria-hidden />
      </span>
    </Field>
  );
}

/** Datumsfeld nach dem Baustein „DatumUndUhrzeit“: am Handy so groß wie jedes andere Feld. */
export function DateField({
  name,
  label,
  ...input
}: Pick<CommonProps, 'name' | 'label'> &
  Pick<ComponentProps<'input'>, 'defaultValue' | 'min' | 'max'>) {
  return (
    <Field name={name} label={label} className="cs-field--date">
      <span className="cs-datetime">
        <input className="cs-input" type="date" required id={name} name={name} {...input} />
        <CalendarDays className="cs-icon" aria-hidden />
      </span>
    </Field>
  );
}

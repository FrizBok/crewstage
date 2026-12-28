import { CalendarDays, ChevronDown, Clock, TriangleAlert } from 'lucide-react';
import type { ChangeEventHandler, ComponentProps, ReactNode, Ref } from 'react';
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
        {...(input.value === undefined && {
          defaultValue: state?.values?.[name] ?? defaultValue,
        })}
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
  ...select
}: CommonProps & {
  defaultValue?: string;
  options: readonly { value: string; label: string }[];
} & Pick<ComponentProps<'select'>, 'disabled' | 'onChange'>) {
  const { error, aria } = describe({ name, hint, state });
  const value = state?.values?.[name] ?? defaultValue;
  return (
    <Field name={name} label={label} hint={hint} error={error}>
      <span className="cs-select">
        {/* Der Schlüssel baut die Auswahl neu auf: React setzt sie nach dem Absenden sonst zurück. */}
        <select key={value} className="cs-input" {...select} {...aria} defaultValue={value}>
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

export function TextAreaField({
  name,
  label,
  hint,
  state,
  defaultValue,
  ...input
}: CommonProps & Omit<ComponentProps<'textarea'>, 'name'>) {
  const { error, aria } = describe({ name, hint, state });
  return (
    <Field name={name} label={label} hint={hint} error={error}>
      <textarea
        className="cs-input app-textarea"
        rows={3}
        {...input}
        {...aria}
        defaultValue={state?.values?.[name] ?? defaultValue}
      />
    </Field>
  );
}

/** Datumsfeld nach dem Baustein „DatumUndUhrzeit“: am Handy so groß wie jedes andere Feld. */
export function DateField({
  name,
  label,
  hint,
  state,
  defaultValue,
  ...input
}: CommonProps &
  Pick<ComponentProps<'input'>, 'defaultValue' | 'min' | 'max' | 'required' | 'onChange'>) {
  const { error, aria } = describe({ name, hint, state });
  return (
    <Field name={name} label={label} hint={hint} error={error} className="cs-field--date">
      <span className="cs-datetime">
        <input
          className="cs-input"
          type="date"
          {...input}
          {...aria}
          defaultValue={state?.values?.[name] ?? defaultValue}
        />
        <CalendarDays className="cs-icon" aria-hidden />
      </span>
    </Field>
  );
}

/** Uhrzeit allein, zum Beispiel Beginn und Ende am selben Tag. */
export function TimeField({
  name,
  label,
  hint,
  state,
  defaultValue,
}: CommonProps & { defaultValue?: string }) {
  const { error, aria } = describe({ name, hint, state });
  return (
    <Field name={name} label={label} hint={hint} error={error} className="cs-field--time">
      <span className="cs-datetime">
        <input
          className="cs-input"
          type="time"
          {...aria}
          defaultValue={state?.values?.[name] ?? defaultValue}
        />
        <Clock className="cs-icon" aria-hidden />
      </span>
    </Field>
  );
}

/** Zeitpunkt aus Datum und Uhrzeit nebeneinander, auch am schmalen Handy. */
export function WhenField({
  dateName,
  timeName,
  label,
  state,
  defaultDate,
  defaultTime,
  dateRef,
  onDateChange,
}: {
  dateName: string;
  timeName: string;
  label: string;
  state?: FormState;
  defaultDate: string;
  defaultTime: string;
  dateRef?: Ref<HTMLInputElement>;
  onDateChange?: ChangeEventHandler<HTMLInputElement>;
}) {
  const date = describe({ name: dateName, state });
  const time = describe({ name: timeName, state });
  const [error, errorId] = date.error
    ? [date.error, `${dateName}-error`]
    : [time.error, `${timeName}-error`];
  return (
    <div className="cs-field" role="group" aria-labelledby={`${dateName}-label`}>
      <span className="cs-field__label" id={`${dateName}-label`}>
        {label}
      </span>
      <div className="cs-when">
        <span className="cs-datetime">
          <input
            className="cs-input"
            type="date"
            aria-label={`${label}, Datum`}
            ref={dateRef}
            onChange={onDateChange}
            {...date.aria}
            defaultValue={state?.values?.[dateName] ?? defaultDate}
          />
          <CalendarDays className="cs-icon" aria-hidden />
        </span>
        <span className="cs-datetime">
          <input
            className="cs-input"
            type="time"
            aria-label={`${label}, Uhrzeit`}
            {...time.aria}
            defaultValue={state?.values?.[timeName] ?? defaultTime}
          />
          <Clock className="cs-icon" aria-hidden />
        </span>
      </div>
      {error && (
        <span className="cs-field__error" id={errorId}>
          <TriangleAlert className="cs-icon" aria-hidden />
          {error}
        </span>
      )}
    </div>
  );
}

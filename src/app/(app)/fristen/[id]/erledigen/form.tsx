'use client';

import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useRef, useState } from 'react';
import { DocumentField } from '../../../../../components/document-field.tsx';
import { DateField, TextAreaField, TextField } from '../../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../../components/form.tsx';
import { addMonths, endOfMonth, formatDay } from '../../../../../server/dates.ts';
import type { FormState } from '../../../../../server/form.ts';

interface Choice {
  key: string;
  label: string;
  due: string;
  isChosen: boolean;
}

export function CheckForm({
  action: save,
  choices,
  isInspection,
  isQuantity,
  isCertificate,
  endsWithMonth,
  intervalMonths,
  today,
  cancelHref,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  choices: Choice[];
  isInspection: boolean;
  /** Eine Menge, keine einzelnen Geräte. */
  isQuantity: boolean;
  /** Eine Qualifikation wird verlängert, das neue Datum gehört immer dazu. */
  isCertificate: boolean;
  endsWithMonth: boolean;
  intervalMonths: number | null;
  today: string;
  cancelHref: string;
}) {
  const [state, action] = useActionState(save, {});
  const [chosen, setChosen] = useState(
    () => new Set(choices.filter((one) => one.isChosen).map((one) => one.key)),
  );
  const [doneOn, setDoneOn] = useState(today);
  const [result, setResult] = useState('');
  // Neben dem Formular aufgehoben: React leert Dateifelder nach jedem Absenden, auch bei einem Fehler.
  const report = useRef<File | null>(null);
  const isGroup = choices.length > 1;
  const isAll = chosen.size === choices.length;
  const failed = result === 'failed';
  const next =
    doneOn && intervalMonths
      ? [addMonths(doneOn, intervalMonths)].map((day) => (endsWithMonth ? endOfMonth(day) : day))[0]
      : null;
  return (
    <form
      className={isGroup ? 'app-split app-split--lead' : 'app-form'}
      noValidate
      action={(data) => {
        for (const key of chosen) data.append('seen', key);
        if (report.current) data.set('file', report.current);
        action(data);
      }}
    >
      <div className={isGroup ? 'app-form' : 'app-contents'}>
        <FormError state={state} />
        <DateField
          name="doneOn"
          label={isInspection ? 'Geprüft am' : isCertificate ? 'Verlängert am' : 'Erledigt am'}
          max={today}
          defaultValue={today}
          onChange={(event) => setDoneOn(event.target.value)}
          state={state}
        />
        {isInspection && (
          <fieldset className="app-choice app-choice--pairs">
            <legend className="cs-field__label">Ergebnis</legend>
            {[
              { value: 'passed', label: 'Bestanden' },
              { value: 'failed', label: 'Nicht bestanden' },
            ].map((option) => (
              <label key={option.value}>
                <input
                  type="radio"
                  name="result"
                  value={option.value}
                  // Mit „checked“ spränge die Auswahl zurück, wenn React das Formular nach dem Absenden leert.
                  defaultChecked={result === option.value}
                  onChange={() => setResult(option.value)}
                />
                <span className="cs-strong">{option.label}</span>
              </label>
            ))}
            {state.errors?.result && (
              <span className="cs-field__error" role="alert">
                <TriangleAlert className="cs-icon" aria-hidden />
                {state.errors.result}
              </span>
            )}
          </fieldset>
        )}
        {failed ? (
          <div className="cs-notice cs-notice--warning">
            <TriangleAlert className="cs-icon" aria-hidden />
            <p className="cs-notice__text">
              {isQuantity
                ? 'Danach fragt CrewStage, wie viele Stück in die Werkstatt müssen.'
                : isGroup
                  ? 'Die ausgewählten Geräte gelten danach als defekt und bekommen je einen Werkstattauftrag.'
                  : 'Danach gilt es als defekt und bekommt einen Werkstattauftrag.'}{' '}
              Die Frist bleibt offen, bis die Prüfung bestanden ist.
            </p>
          </div>
        ) : (
          <DateField
            name="nextDueOn"
            label={isCertificate ? 'Gültig bis' : 'Nächster Termin (freiwillig)'}
            min={doneOn}
            hint={
              isCertificate
                ? undefined
                : next
                  ? `Ohne Angabe ist es der ${formatDay(next, today)}.`
                  : 'Ohne Angabe ist die Frist damit abgeschlossen.'
            }
            state={state}
          />
        )}
        <TextField
          name="inspector"
          label={
            isInspection ? 'Wer hat geprüft? (freiwillig)' : 'Wer hat es gemacht? (freiwillig)'
          }
          autoComplete="off"
          state={state}
        />
        <TextAreaField name="note" label="Notiz (freiwillig)" state={state} />
        <DocumentField
          label={isInspection ? 'Prüfbericht hinzufügen' : 'Nachweis hinzufügen'}
          error={state.errors?.file}
          onFile={(file) => {
            report.current = file;
          }}
        />
        <div className="app-actions">
          <SubmitButton>
            {isGroup
              ? chosen.size === 1
                ? '1 Gerät abhaken'
                : `${chosen.size} Geräte abhaken`
              : isCertificate
                ? 'Verlängern'
                : 'Abhaken'}
          </SubmitButton>
          <Link className="cs-button cs-button--secondary" href={cancelHref}>
            Abbrechen
          </Link>
        </div>
      </div>
      {isGroup && (
        <fieldset className="app-split__column app-devices">
          <legend className="cs-title-2">Welche Geräte?</legend>
          <div className="cs-bar">
            <p className="cs-muted">
              {chosen.size} von {choices.length} ausgewählt
            </p>
            <button
              type="button"
              className="cs-button cs-button--secondary"
              onClick={() => setChosen(new Set(isAll ? [] : choices.map((one) => one.key)))}
            >
              {isAll ? 'Keins auswählen' : 'Alle auswählen'}
            </button>
          </div>
          {state.errors?.seen && (
            <span className="cs-field__error" role="alert">
              <TriangleAlert className="cs-icon" aria-hidden />
              {state.errors.seen}
            </span>
          )}
          <div className="app-choice">
            {choices.map((one) => (
              <label key={one.key}>
                <input
                  type="checkbox"
                  checked={chosen.has(one.key)}
                  onChange={() => {
                    const after = new Set(chosen);
                    if (!after.delete(one.key)) after.add(one.key);
                    setChosen(after);
                  }}
                />
                <span>
                  <span className="cs-strong">{one.label}</span>
                  <span className="cs-small cs-muted">Fällig am {one.due}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </form>
  );
}

'use client';

import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useRef, useState } from 'react';
import { DocumentField } from '../../../../../components/document-field.tsx';
import { DateField, TextAreaField, TextField } from '../../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../../components/form.tsx';
import { addMonths, endOfMonth, formatDay } from '../../../../../server/dates.ts';
import { findNumber } from '../../../../../server/deadlines/find-number.ts';
import type { FormState } from '../../../../../server/form.ts';

interface Choice {
  key: string;
  label: string;
  text: string;
  /** Schon geprüft oder erledigt und noch nicht wieder fällig. */
  isDone: boolean;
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
  const open = choices.filter((one) => !one.isDone);
  const done = choices.filter((one) => one.isDone);
  const wanted = open.length > 0 ? open : choices;
  const isAll = wanted.every((one) => chosen.has(one.key));
  const toggle = (key: string) => {
    const after = new Set(chosen);
    if (!after.delete(key)) after.add(key);
    setChosen(after);
  };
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
              onClick={() => setChosen(new Set(isAll ? [] : wanted.map((one) => one.key)))}
            >
              {isAll
                ? 'Keins auswählen'
                : done.length > 0 && open.length > 0
                  ? 'Alle offenen auswählen'
                  : 'Alle auswählen'}
            </button>
          </div>
          <NumberField
            choices={choices}
            chosen={chosen}
            onFound={(key) => setChosen(new Set(chosen).add(key))}
          />
          {state.errors?.seen && (
            <span className="cs-field__error" role="alert">
              <TriangleAlert className="cs-icon" aria-hidden />
              {state.errors.seen}
            </span>
          )}
          {done.length > 0 && open.length > 0 && (
            <h3 className="cs-strong">Noch offen ({open.length})</h3>
          )}
          <Choices choices={wanted} chosen={chosen} onToggle={toggle} />
          {done.length > 0 && open.length > 0 && (
            <>
              <h3 className="cs-strong">
                Schon {isInspection ? 'geprüft' : 'erledigt'} ({done.length})
              </h3>
              <Choices choices={done} chosen={chosen} onToggle={toggle} />
            </>
          )}
        </fieldset>
      )}
    </form>
  );
}

function Choices({
  choices,
  chosen,
  onToggle,
}: {
  choices: Choice[];
  chosen: ReadonlySet<string>;
  onToggle: (key: string) => void;
}) {
  return (
    <div className="app-choice">
      {choices.map((one) => (
        <label key={one.key}>
          <input type="checkbox" checked={chosen.has(one.key)} onChange={() => onToggle(one.key)} />
          <span>
            <span className="cs-strong">{one.label}</span>
            <span className="cs-small cs-muted">{one.text}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

const problems = {
  empty: 'Tipp eine Nummer ein.',
  unknown: 'Diese Nummer gibt es hier nicht.',
  ambiguous: 'Diese Zahl passt zu mehreren Geräten. Tipp die ganze Nummer ein.',
};

/** Hakt Geräte über ihre Nummer an, eins nach dem anderen und ohne in der Liste zu suchen. */
function NumberField({
  choices,
  chosen,
  onFound,
}: {
  choices: Choice[];
  chosen: ReadonlySet<string>;
  onFound: (key: string) => void;
}) {
  const [text, setText] = useState('');
  const [answer, setAnswer] = useState<{ text: string; isError: boolean } | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const labels = choices.map((one) => one.label);
  function find() {
    const found = findNumber(text, labels);
    field.current?.focus();
    if ('problem' in found) {
      setAnswer({ text: problems[found.problem], isError: true });
      field.current?.select();
      return;
    }
    const { key, label, isDone, text: stand } = choices[found.index]!;
    setText('');
    if (chosen.has(key)) return setAnswer({ text: `${label} ist schon angehakt.`, isError: false });
    // Eher ein Tippfehler als eine zweite Prüfung.
    if (isDone) {
      return setAnswer({
        text: `${label}: ${stand}. Soll es trotzdem noch mal mit, hak es unten an.`,
        isError: true,
      });
    }
    onFound(key);
    setAnswer({ text: `${label} angehakt.`, isError: false });
  }
  return (
    <div className="app-form app-form--inline">
      <div className="cs-field">
        <label className="cs-field__label" htmlFor="number">
          Nummer eintippen
        </label>
        <input
          ref={field}
          className="cs-input"
          id="number"
          // Reichen Ziffern, kommt am Handy gleich der Ziffernblock.
          inputMode={labels.every((one) => /\d$/.test(one)) ? 'numeric' : 'text'}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-describedby="number-answer"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            // Sonst schickt die Eingabetaste das ganze Formular ab.
            event.preventDefault();
            find();
          }}
        />
        <span
          className={answer?.isError ? 'cs-field__error' : 'cs-field__hint'}
          id="number-answer"
          role="status"
        >
          {answer?.text ?? 'Die Zahl am Ende reicht, zum Beispiel 12.'}
        </span>
      </div>
      <button type="button" className="cs-button cs-button--secondary" onClick={find}>
        Anhaken
      </button>
    </div>
  );
}

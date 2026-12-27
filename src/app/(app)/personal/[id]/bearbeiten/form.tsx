'use client';

import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import {
  DateField,
  SelectField,
  TextAreaField,
  TextField,
} from '../../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../../components/form.tsx';
import { employmentLabels, rateUnitLabels } from '../../../../../server/audit-texts.ts';
import type { StaffMember } from '../../../../../server/staff/people.ts';
import { euroInput } from '../../../../../server/stock/amounts.ts';
import { updatePerson } from '../../actions.ts';

const optionsOf = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

export function PersonForm({ person, classes }: { person: StaffMember; classes: string[] }) {
  const [state, action] = useActionState(updatePerson.bind(null, person.id), {});
  const [chosen, setChosen] = useState<string[]>(person.licenseClasses);
  const error = state.errors?.licenseClasses;
  return (
    <form className="app-form app-form--wide" action={action} noValidate>
      <FormError state={state} />
      <SelectField
        name="employment"
        label="Beschäftigung"
        defaultValue={person.employment}
        options={optionsOf(employmentLabels)}
        state={state}
      />
      <TextField
        name="phone"
        label="Telefon"
        type="tel"
        autoComplete="off"
        defaultValue={person.phone}
        state={state}
      />
      <TextField
        name="street"
        label="Straße und Hausnummer"
        autoComplete="off"
        defaultValue={person.street}
        state={state}
      />
      <div className="app-pair">
        <TextField
          name="postalCode"
          label="PLZ"
          inputMode="numeric"
          autoComplete="off"
          defaultValue={person.postalCode}
          state={state}
        />
        <TextField
          name="city"
          label="Ort"
          autoComplete="off"
          defaultValue={person.city}
          state={state}
        />
      </div>
      <TextField
        name="emergencyContact"
        label="Im Notfall anrufen"
        placeholder="Name und Telefon"
        autoComplete="off"
        defaultValue={person.emergencyContact}
        state={state}
      />
      <div className="app-pair app-pair--even">
        <TextField
          name="rate"
          label="Satz in Euro"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={euroInput(person.rateCents)}
          state={state}
        />
        <SelectField
          name="rateUnit"
          label="Je"
          defaultValue={person.rateUnit}
          options={optionsOf(rateUnitLabels)}
          state={state}
        />
      </div>
      <div className="app-pair app-pair--even">
        <DateField
          name="startedOn"
          label="Dabei seit"
          defaultValue={person.startedOn ?? ''}
          state={state}
        />
        <DateField
          name="endedOn"
          label="Dabei bis"
          defaultValue={person.endedOn ?? ''}
          state={state}
        />
      </div>
      <fieldset className="app-choice app-classes" aria-describedby="classes-hint">
        <legend className="cs-field__label">Führerscheinklassen</legend>
        {classes.map((value) => (
          <label key={value}>
            <input
              type="checkbox"
              name="licenseClasses"
              value={value}
              // Mit „checked“ spränge die Auswahl zurück, wenn React das Formular nach dem Absenden leert.
              defaultChecked={chosen.includes(value)}
              onChange={(event) =>
                setChosen(
                  event.target.checked ? [...chosen, value] : chosen.filter((one) => one !== value),
                )
              }
            />
            <span className="cs-strong">{value}</span>
          </label>
        ))}
        {error ? (
          <span className="cs-field__error" id="classes-hint">
            <TriangleAlert className="cs-icon" aria-hidden />
            {error}
          </span>
        ) : (
          <span className="cs-field__hint" id="classes-hint">
            Damit warnt CrewStage, wenn jemand ein Fahrzeug fahren soll, für das die Klasse fehlt.
          </span>
        )}
      </fieldset>
      <TextAreaField name="note" label="Notiz" defaultValue={person.note} state={state} />
      <div className="app-actions">
        <SubmitButton>Speichern</SubmitButton>
        <Link className="cs-button cs-button--secondary" href={`/personal/${person.id}`}>
          Abbrechen
        </Link>
      </div>
    </form>
  );
}

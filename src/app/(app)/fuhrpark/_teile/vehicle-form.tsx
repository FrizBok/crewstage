'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { SelectField, TextAreaField, TextField } from '../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import { ownershipLabels, vehicleKindLabels } from '../../../../server/audit-texts.ts';
import type { FormState } from '../../../../server/form.ts';

export type VehicleValues = Record<
  | 'name'
  | 'licensePlate'
  | 'kind'
  | 'ownership'
  | 'payload'
  | 'loadLength'
  | 'loadWidth'
  | 'loadHeight'
  | 'licenseClass'
  | 'note',
  string
>;

const optionsFrom = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

export function VehicleForm({
  action: save,
  vehicle,
  licenseClasses,
  submit,
  cancelHref,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  vehicle?: VehicleValues;
  licenseClasses: string[];
  submit: string;
  cancelHref: string;
}) {
  const [state, action] = useActionState(save, {});
  return (
    <form className="app-form app-form--wide" action={action} noValidate>
      <FormError state={state} />
      <TextField
        name="name"
        label="Name"
        placeholder="Sprinter 1"
        autoComplete="off"
        hint="So heißt es im Alltag und auf der Packliste."
        defaultValue={vehicle?.name}
        state={state}
      />
      <TextField
        name="licensePlate"
        label="Kennzeichen (freiwillig)"
        placeholder="AB-C 123"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        defaultValue={vehicle?.licensePlate}
        state={state}
      />
      <SelectField
        name="kind"
        label="Fahrzeugart"
        defaultValue={vehicle?.kind ?? 'van'}
        options={optionsFrom(vehicleKindLabels)}
        state={state}
      />
      <SelectField
        name="ownership"
        label="Wem gehört es?"
        defaultValue={vehicle?.ownership ?? 'own'}
        options={optionsFrom(ownershipLabels)}
        state={state}
      />
      <TextField
        name="payload"
        label="Nutzlast in kg (freiwillig)"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={vehicle?.payload}
        state={state}
      />
      <SelectField
        name="licenseClass"
        label="Führerschein (freiwillig)"
        defaultValue={vehicle?.licenseClass}
        options={[
          { value: '', label: 'Keine Angabe' },
          ...licenseClasses.map((one) => ({ value: one, label: `Klasse ${one}` })),
        ]}
        state={state}
      />
      <fieldset className="app-measures">
        <legend className="cs-field__label">Laderaum in cm (freiwillig)</legend>
        {(
          [
            ['loadLength', 'Länge'],
            ['loadWidth', 'Breite'],
            ['loadHeight', 'Höhe'],
          ] as const
        ).map(([name, label]) => (
          <TextField
            key={name}
            name={name}
            label={label}
            inputMode="numeric"
            autoComplete="off"
            defaultValue={vehicle?.[name]}
            state={state}
          />
        ))}
      </fieldset>
      <TextAreaField
        name="note"
        label="Notiz (freiwillig)"
        placeholder="Tankkarte, Stellplatz, Besonderheiten"
        defaultValue={vehicle?.note}
        state={state}
      />
      <div className="app-actions app-thumb-zone">
        <SubmitButton>{submit}</SubmitButton>
        <Link className="cs-button cs-button--secondary" href={cancelHref}>
          Abbrechen
        </Link>
      </div>
    </form>
  );
}

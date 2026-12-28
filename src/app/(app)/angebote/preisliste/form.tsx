'use client';

import { useActionState } from 'react';
import { SelectField, TextAreaField, TextField } from '../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import { type ServiceUnit, serviceUnits, units } from '../../../../server/documents/model.ts';
import type { Taxation } from '../../../../server/taxation.ts';
import { saveService } from '../actions.ts';

/** Ohne id entsteht eine neue Leistung. */
export function ServiceForm({
  id = null,
  service,
  taxation,
}: {
  id?: string | null;
  service?: { name: string; description: string; unit: ServiceUnit; price: string };
  taxation: Taxation;
}) {
  const [state, action] = useActionState(saveService.bind(null, id), {});
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <TextField
        name="name"
        label="Name"
        placeholder="Techniker"
        autoComplete="off"
        defaultValue={service?.name}
        state={state}
      />
      <div className="app-pair app-pair--even">
        <SelectField
          name="unit"
          label="Einheit"
          defaultValue={service?.unit ?? 'hour'}
          options={serviceUnits.map((value) => ({ value, label: units[value].choice }))}
          state={state}
        />
        <TextField
          name="price"
          label="Preis in Euro"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={service?.price}
          hint={taxation === 'standard' ? 'Ohne Umsatzsteuer' : 'Endpreis'}
          state={state}
        />
      </div>
      <TextAreaField
        name="description"
        label="Beschreibung"
        defaultValue={service?.description}
        hint="Steht auf dem Beleg unter dem Namen."
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>{id ? 'Speichern' : 'Leistung anlegen'}</SubmitButton>
      </div>
    </form>
  );
}

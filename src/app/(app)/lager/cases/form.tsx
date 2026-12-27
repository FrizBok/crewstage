'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { TextAreaField, TextField } from '../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import { LocationField, type Option } from '../_teile/location-field.tsx';
import { createCase, updateCase } from '../actions.ts';

/** Ohne id wird ein neues Case angelegt. */
export function CaseForm({
  id,
  values,
  locations,
}: {
  id?: string;
  values?: Record<'name' | 'note' | 'locationId', string>;
  locations: Option[];
}) {
  const [state, action] = useActionState(id ? updateCase.bind(null, id) : createCase, {});
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <TextField
        name="name"
        label="Name"
        placeholder="Funkcase 1"
        autoComplete="off"
        defaultValue={values?.name}
        state={state}
      />
      <LocationField defaultValue={values?.locationId} locations={locations} state={state} />
      <TextAreaField
        name="note"
        label="Notiz (freiwillig)"
        defaultValue={values?.note}
        state={state}
      />
      <div className="app-actions">
        <SubmitButton variant={id ? 'secondary' : 'primary'}>
          {id ? 'Speichern' : 'Case anlegen'}
        </SubmitButton>
        {!id && (
          <Link className="cs-button cs-button--secondary" href="/lager/cases">
            Abbrechen
          </Link>
        )}
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

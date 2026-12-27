'use client';

import { useActionState } from 'react';
import { SelectField, TextField } from '../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import type { FormState } from '../../../../server/form.ts';
import type { Option } from '../_teile/location-field.tsx';

export function LocationForm({
  action,
  submit,
  values,
  parents,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  submit: string;
  values?: { name: string; parentId: string };
  parents: Option[];
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form className="app-form" action={formAction} noValidate>
      <FormError state={state} />
      <TextField
        name="name"
        label="Name"
        placeholder="Halle 1"
        autoComplete="off"
        defaultValue={values?.name}
        state={state}
      />
      <SelectField
        name="parentId"
        label="Liegt in"
        defaultValue={values?.parentId ?? ''}
        options={[{ value: '', label: 'Nirgends, ist selbst ein Hauptort' }, ...parents]}
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>{submit}</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

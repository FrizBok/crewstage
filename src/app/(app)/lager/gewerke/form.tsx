'use client';

import { useActionState } from 'react';
import { TextField } from '../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import type { FormState } from '../../../../server/form.ts';

export function CategoryForm({
  action,
  submit,
  name,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  submit: string;
  name?: string;
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form className="app-form" action={formAction} noValidate>
      <FormError state={state} />
      <TextField
        name="name"
        label="Name"
        placeholder="Rigging"
        autoComplete="off"
        defaultValue={name}
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>{submit}</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

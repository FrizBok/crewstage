'use client';

import { useActionState } from 'react';
import { TextField } from '../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import type { FormState } from '../../../../server/form.ts';

export function CategoryForm({
  action,
  submit,
  category,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  submit: string;
  category?: { name: string; shortCode: string };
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
        defaultValue={category?.name}
        state={state}
      />
      <TextField
        name="shortCode"
        label="Kürzel für Geräte-IDs (freiwillig)"
        placeholder="RIG"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={5}
        hint="Steht in der Mitte der ID, zum Beispiel ABC-RIG-0001."
        defaultValue={category?.shortCode}
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>{submit}</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

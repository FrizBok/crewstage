'use client';

import { useActionState } from 'react';
import { SelectField, TextField } from '../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import type { FormState } from '../../../../server/form.ts';

export function CategoryForm({
  action,
  submit,
  category,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  submit: string;
  category?: { name: string; shortCode: string; numberDigits: number };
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
      <SelectField
        name="numberDigits"
        label="Stellen der laufenden Nummer"
        hint="Gilt für neue IDs. Schon vergebene bleiben, wie sie sind."
        defaultValue={String(category?.numberDigits ?? 4)}
        options={[3, 4, 5, 6].map((digits) => ({
          value: String(digits),
          label: `${digits} Stellen, also ${'1'.padStart(digits, '0')}`,
        }))}
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>{submit}</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

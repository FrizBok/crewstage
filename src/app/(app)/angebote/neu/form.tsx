'use client';

import { useActionState } from 'react';
import { SelectField } from '../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import type { DocumentKind } from '../../../../server/documents/model.ts';
import { createForOrder } from '../actions.ts';

export function NewDocumentForm({
  kind,
  orders,
}: {
  kind: DocumentKind;
  orders: { value: string; label: string }[];
}) {
  const [state, action] = useActionState(createForOrder, {});
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <input type="hidden" name="kind" value={kind} />
      <SelectField
        name="orderId"
        label="Auftrag"
        defaultValue=""
        options={[{ value: '', label: 'Auftrag wählen' }, ...orders]}
        hint="Material, Zeitraum und Kunde kommen aus dem Auftrag."
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>Anlegen</SubmitButton>
      </div>
    </form>
  );
}

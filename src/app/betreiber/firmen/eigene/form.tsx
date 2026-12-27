'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { TextField } from '../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import { createOwnCompany } from '../actions.ts';

export function OwnCompanyForm() {
  const [state, action] = useActionState(createOwnCompany, {});
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <TextField
        name="company"
        label="Name der Firma"
        autoComplete="organization"
        hint="Adresse und Logo trägst du danach in der Firma ein."
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>Eigene Firma anlegen</SubmitButton>
        <Link className="cs-button cs-button--secondary" href="/betreiber/firmen">
          Abbrechen
        </Link>
      </div>
    </form>
  );
}

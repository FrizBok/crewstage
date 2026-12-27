'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { TextField } from '../../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../../components/form.tsx';
import { LinkPanel } from '../../../../../components/link-panel.tsx';
import { createCompany } from '../actions.ts';

export function CompanyForm() {
  const [state, action] = useActionState(createCompany, {});
  if (state.link) {
    return (
      <>
        <LinkPanel link={state.link} />
        <Link className="cs-button cs-button--primary" href="/einstellungen/firmen">
          Fertig
        </Link>
      </>
    );
  }
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <TextField name="company" label="Name der Firma" autoComplete="off" state={state} />
      <TextField
        name="name"
        label="Name des Chefs"
        autoComplete="off"
        hint="Richtet die Firma ein und lädt die eigenen Leute ein."
        state={state}
      />
      <TextField
        name="email"
        label="E-Mail des Chefs"
        type="email"
        autoComplete="off"
        hint="Dorthin geht die Einladung."
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>Firma anlegen</SubmitButton>
        <Link className="cs-button cs-button--secondary" href="/einstellungen/firmen">
          Abbrechen
        </Link>
      </div>
    </form>
  );
}

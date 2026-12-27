'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { SelectField, TextField } from '../../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../../components/form.tsx';
import { LinkPanel } from '../../../../../components/link-panel.tsx';
import { roleOptions } from '../../../../../components/roles.ts';
import { invite } from '../actions.ts';

export function InviteForm() {
  const [state, action] = useActionState(invite, {});
  if (state.link) {
    return (
      <>
        <LinkPanel link={state.link} />
        <Link className="cs-button cs-button--primary" href="/einstellungen/nutzer">
          Fertig
        </Link>
      </>
    );
  }
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <TextField name="name" label="Name" autoComplete="off" state={state} />
      <TextField
        name="email"
        label="E-Mail"
        type="email"
        autoComplete="off"
        hint="Damit meldet sich die Person an."
        state={state}
      />
      <SelectField
        name="role"
        label="Rolle"
        defaultValue="techniker"
        options={roleOptions}
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>Einladen</SubmitButton>
        <Link className="cs-button cs-button--secondary" href="/einstellungen/nutzer">
          Abbrechen
        </Link>
      </div>
    </form>
  );
}

'use client';

import { Mail } from 'lucide-react';
import Link from 'next/link';
import { useActionState } from 'react';
import { TextField } from '../../../components/fields.tsx';
import { SubmitButton } from '../../../components/form.tsx';
import { requestReset } from '../actions.ts';

export function ResetForm() {
  const [state, action] = useActionState(requestReset, {});
  if (state.done) {
    return (
      <>
        <div className="cs-notice" role="status">
          <Mail className="cs-icon" aria-hidden />
          <p className="cs-notice__text">
            Wenn es für {state.done} einen Zugang gibt, ist gleich eine E-Mail da. Kommt nichts an,
            kann dir dein Chef einen Link geben.
          </p>
        </div>
        <Link className="cs-button cs-button--secondary" href="/anmelden">
          Zur Anmeldung
        </Link>
      </>
    );
  }
  return (
    <form className="app-form" action={action} noValidate>
      <p className="cs-muted">
        Wir schicken dir einen Link, mit dem du ein neues Passwort festlegst.
      </p>
      <TextField name="email" label="E-Mail" type="email" autoComplete="username" state={state} />
      <SubmitButton>Link schicken</SubmitButton>
      <Link className="cs-button cs-button--quiet" href="/anmelden">
        Zur Anmeldung
      </Link>
    </form>
  );
}

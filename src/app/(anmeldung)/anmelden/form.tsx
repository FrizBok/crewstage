'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { TextField } from '../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../components/form.tsx';
import { login } from '../actions.ts';

export function LoginForm() {
  const [state, action] = useActionState(login, {});
  return (
    <form className="app-form" action={action}>
      <FormError state={state} />
      <TextField
        name="email"
        label="E-Mail"
        type="email"
        autoComplete="username"
        required
        state={state}
      />
      <TextField
        name="password"
        label="Passwort"
        type="password"
        autoComplete="current-password"
        required
      />
      <SubmitButton>Anmelden</SubmitButton>
      <Link className="cs-button cs-button--quiet" href="/passwort-vergessen">
        Passwort vergessen
      </Link>
    </form>
  );
}

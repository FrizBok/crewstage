'use client';

import { useActionState } from 'react';
import { TextField } from '../../../components/fields.tsx';
import { DoneMessage, SubmitButton } from '../../../components/form.tsx';
import { changePassword } from './actions.ts';

export function PasswordForm({ email }: { email: string }) {
  const [state, action] = useActionState(changePassword, {});
  return (
    <form className="app-form" action={action} noValidate>
      {/* Für den Passwortspeicher des Browsers. */}
      <input type="hidden" name="email" autoComplete="username" value={email} />
      <TextField
        name="current"
        label="Jetziges Passwort"
        type="password"
        autoComplete="current-password"
        state={state}
      />
      <TextField
        name="next"
        label="Neues Passwort"
        type="password"
        autoComplete="new-password"
        hint="Mindestens 10 Zeichen. Alle anderen Geräte werden abgemeldet."
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>Passwort ändern</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

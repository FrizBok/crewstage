'use client';

import { useActionState } from 'react';
import { TextField } from '../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import { setPassword } from '../../actions.ts';

export function PasswordForm({
  token,
  email,
  isInvitation,
}: {
  token: string;
  email: string;
  isInvitation: boolean;
}) {
  const [state, action] = useActionState(setPassword.bind(null, token), {});
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      {/* Sichtbar, damit klar ist, womit man sich künftig anmeldet, und für den Passwortspeicher. */}
      <TextField
        name="email"
        label="Deine E-Mail"
        type="email"
        autoComplete="username"
        readOnly
        defaultValue={email}
      />
      <TextField
        name="password"
        label="Neues Passwort"
        type="password"
        autoComplete="new-password"
        hint="Mindestens 10 Zeichen. Ein paar Wörter hintereinander sind gut zu merken."
        state={state}
      />
      <SubmitButton>{isInvitation ? 'Loslegen' : 'Passwort speichern'}</SubmitButton>
    </form>
  );
}

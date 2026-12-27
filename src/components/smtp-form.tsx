'use client';

import { useActionState } from 'react';
import type { FormState } from '../server/form.ts';
import type { SmtpAccess } from '../server/smtp.ts';
import { SelectField, TextField } from './fields.tsx';
import { DoneMessage, SubmitButton } from './form.tsx';

const securityOptions = [
  { value: 'starttls', label: 'STARTTLS, meist Port 587' },
  { value: 'tls', label: 'SSL/TLS, meist Port 465' },
];

/** Zugang zu einem Postfach, für CrewStage selbst und für eine Firma. */
export function SmtpForm({
  access,
  save,
  fromNameHint,
}: {
  access: SmtpAccess | null;
  save: (state: FormState, data: FormData) => Promise<FormState>;
  fromNameHint: string;
}) {
  const [state, action] = useActionState(save, {});
  return (
    <form className="app-form" action={action} noValidate autoComplete="off">
      <div className="app-pair app-pair--wide-first">
        <TextField
          name="host"
          label="Mailserver"
          placeholder="smtp.example.com"
          autoCapitalize="none"
          defaultValue={access?.host}
          state={state}
        />
        <TextField
          name="port"
          label="Port"
          inputMode="numeric"
          defaultValue={access?.port ?? 587}
          state={state}
        />
      </div>
      <SelectField
        name="security"
        label="Verschlüsselung"
        defaultValue={access?.security ?? 'starttls'}
        options={securityOptions}
        state={state}
      />
      <TextField
        name="username"
        label="Benutzername"
        autoCapitalize="none"
        defaultValue={access?.username}
        hint="Oft die ganze E-Mail-Adresse."
        state={state}
      />
      <TextField
        name="password"
        label="Passwort"
        type="password"
        autoComplete="new-password"
        hint={
          access
            ? 'Gespeichert. Nur ausfüllen, wenn es sich geändert hat.'
            : 'Wird verschlüsselt gespeichert und nie wieder angezeigt.'
        }
        state={state}
      />
      <TextField
        name="fromAddress"
        label="Absenderadresse"
        type="email"
        defaultValue={access?.fromAddress}
        state={state}
      />
      <TextField
        name="fromName"
        label="Absendername"
        defaultValue={access?.fromName}
        hint={fromNameHint}
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>Speichern</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

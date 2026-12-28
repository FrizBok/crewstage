'use client';

import { Send } from 'lucide-react';
import { useActionState } from 'react';
import { TextField } from '../../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../../components/form.tsx';
import { sendDocument } from '../../actions.ts';

export function SendForm({ id, to, greeting }: { id: string; to: string; greeting: string }) {
  const [state, action] = useActionState(sendDocument.bind(null, id), {});
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <TextField
        name="to"
        label="E-Mail des Kunden"
        type="email"
        autoComplete="off"
        autoCapitalize="none"
        defaultValue={to}
        state={state}
      />
      <TextField
        name="greeting"
        label="Anrede"
        autoComplete="off"
        defaultValue={greeting}
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>
          <Send className="cs-icon" aria-hidden />
          Senden
        </SubmitButton>
      </div>
    </form>
  );
}

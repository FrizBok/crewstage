'use client';

import { startTransition, useActionState } from 'react';
import { TextField } from '../../../components/fields.tsx';
import { SubmitButton } from '../../../components/form.tsx';
import { Scanner } from '../../../components/scanner.tsx';
import { openItem } from './actions.ts';

export function ScanForm() {
  const [state, action] = useActionState(openItem, {});
  return (
    <div className="app-split app-split--lead">
      <Scanner
        onCode={(text) => {
          const data = new FormData();
          data.set('text', text);
          startTransition(() => action(data));
        }}
      />
      <form className="app-form app-form--inline" action={action} noValidate>
        <TextField
          name="text"
          label="Oder Nummer eintippen"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          hint="Geräte-ID, Inventarnummer, Seriennummer oder die Kennung unter dem QR-Code. Ein Handscanner schreibt auch hier hinein."
          state={state}
        />
        <SubmitButton>Suchen</SubmitButton>
      </form>
    </div>
  );
}

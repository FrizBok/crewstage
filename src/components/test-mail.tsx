'use client';

import { useActionState } from 'react';
import type { FormState } from '../server/form.ts';
import { DoneMessage, FormError, SubmitButton } from './form.tsx';

export function TestMail({
  to,
  send,
}: {
  to: string;
  send: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const [state, action] = useActionState(send, {});
  return (
    <section className="app-section">
      <h2 className="cs-title-2">Ausprobieren</h2>
      <p className="app-text">Die Test-Mail geht an {to}.</p>
      <FormError state={state} />
      <form className="app-actions" action={action}>
        <SubmitButton variant="secondary">Test-Mail schicken</SubmitButton>
        <DoneMessage state={state} />
      </form>
    </section>
  );
}

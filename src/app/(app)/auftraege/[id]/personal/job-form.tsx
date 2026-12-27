'use client';

import { useActionState } from 'react';
import { DoneMessage, FormError, SubmitButton } from '../../../../../components/form.tsx';
import { setJob } from '../../actions.ts';

export function JobForm({
  orderId,
  userId,
  name,
  job,
}: {
  orderId: string;
  userId: string;
  name: string;
  job: string;
}) {
  const [state, action] = useActionState(setJob.bind(null, orderId, userId), {});
  return (
    <form className="app-driver" action={action}>
      <div className="app-job">
        <input
          // Der Schlüssel baut das Feld neu auf: React setzt es nach dem Absenden sonst zurück.
          key={job}
          className="cs-input"
          name="job"
          maxLength={80}
          autoComplete="off"
          placeholder="Aufgabe, z. B. Licht"
          aria-label={`Aufgabe von ${name}`}
          defaultValue={state.values?.job ?? job}
        />
        <SubmitButton variant="secondary">Speichern</SubmitButton>
      </div>
      {state.errors?.job && (
        <span className="cs-field__error" role="alert">
          {state.errors.job}
        </span>
      )}
      <FormError state={state} />
      <DoneMessage state={state} />
    </form>
  );
}

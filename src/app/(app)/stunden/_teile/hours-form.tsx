'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { DateField, SelectField, TextField, TimeField } from '../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import type { FormState } from '../../../../server/form.ts';
import type { PurposeOption } from './purposes.ts';

export interface HoursValues {
  day: string;
  start: string;
  end: string;
  breakMinutes: string;
  purpose: string;
  note: string;
}

export function HoursForm({
  action: save,
  values,
  purposes,
  today,
  isRunning = false,
  submit,
  cancelHref,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  values: Partial<HoursValues> & { day: string };
  purposes: PurposeOption[];
  today: string;
  /** Die Uhr läuft noch, dann darf das Ende leer bleiben. */
  isRunning?: boolean;
  submit: string;
  cancelHref?: string;
}) {
  const [state, action] = useActionState(save, {});
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <DateField name="day" label="Tag" max={today} defaultValue={values.day} state={state} />
      <div className="app-times">
        <TimeField name="start" label="Beginn" defaultValue={values.start} state={state} />
        <TimeField name="end" label="Ende" defaultValue={values.end} state={state} />
        <TextField
          name="breakMinutes"
          label="Pause (Min.)"
          inputMode="numeric"
          autoComplete="off"
          defaultValue={values.breakMinutes ?? '0'}
          state={state}
        />
      </div>
      <p className="cs-small cs-muted">
        {isRunning
          ? 'Ohne Ende läuft die Uhr weiter.'
          : 'Ein Ende vor dem Beginn zählt zum nächsten Tag.'}
      </p>
      <SelectField
        name="purpose"
        label="Wofür?"
        defaultValue={values.purpose ?? ''}
        options={purposes}
        state={state}
      />
      <TextField
        name="note"
        label="Notiz (freiwillig)"
        autoComplete="off"
        defaultValue={values.note}
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>{submit}</SubmitButton>
        {cancelHref && (
          <Link className="cs-button cs-button--secondary" href={cancelHref}>
            Abbrechen
          </Link>
        )}
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

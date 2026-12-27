'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import {
  DateField,
  SelectField,
  TextAreaField,
  TextField,
} from '../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import { intervalText } from '../../../../server/audit-texts.ts';
import {
  type DeadlineKind,
  deadlineKinds,
  usualMonths,
} from '../../../../server/deadlines/kinds.ts';
import type { FormState } from '../../../../server/form.ts';

const usualIntervals = [1, 3, 6, 12, 24, 36, 48, 60];
const usualReminders = [7, 14, 30, 60, 90];

const withCurrent = (list: number[], current: number | null | undefined) =>
  current && !list.includes(current) ? [...list, current].sort((a, b) => a - b) : list;

export function DeadlineForm({
  action: save,
  kinds,
  vehicleKind,
  title,
  deadline,
  groupSize = 1,
  submit,
  cancelHref,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  /** Zur Auswahl beim Anlegen. Beim Ändern steht die Art fest. */
  kinds: DeadlineKind[];
  vehicleKind?: string;
  /** Vorschlag, wenn dieselbe Frist noch bei einigen Geräten fehlt. */
  title?: string;
  deadline?: {
    title: string;
    dueOn: string;
    intervalMonths: number | null;
    remindDays: number;
    note: string;
  };
  /** So viele gleiche Geräte sind am selben Tag fällig. */
  groupSize?: number;
  submit: string;
  cancelHref: string;
}) {
  const [state, action] = useActionState(save, {});
  const [kind, setKind] = useState(kinds[0]!);
  const months = deadline ? deadline.intervalMonths : usualMonths(kind, vehicleKind);
  // Wie lange ein Schein gilt, steht darauf und wird beim Verlängern eingetragen.
  const isCertificate = kind === 'certificate';
  // Wer nach einem Fehler die Art wechselt, bekommt deren üblichen Abstand.
  const intervalState = state.values?.kind && state.values.kind !== kind ? undefined : state;
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      {!deadline && (
        <SelectField
          name="kind"
          label="Art"
          defaultValue={kind}
          options={kinds.map((one) => ({ value: one, label: deadlineKinds[one].label }))}
          onChange={(event) => setKind(event.target.value as DeadlineKind)}
          state={state}
        />
      )}
      {kind === 'other' && (
        <TextField
          name="title"
          label="Worum geht es?"
          placeholder="Feuerlöscher prüfen"
          autoComplete="off"
          defaultValue={deadline?.title ?? title}
          state={state}
        />
      )}
      <DateField
        name="dueOn"
        label={isCertificate ? 'Gültig bis' : 'Fällig am'}
        hint={
          deadlineKinds[kind].endsWithMonth
            ? 'Der Tag ist egal: Es gilt der letzte des Monats, wie auf der Plakette.'
            : undefined
        }
        defaultValue={deadline?.dueOn}
        state={state}
      />
      {!isCertificate && (
        <SelectField
          name="interval"
          label="Wiederholung"
          defaultValue={months?.toString() ?? ''}
          options={[
            { value: '', label: intervalText(null) },
            ...withCurrent(usualIntervals, months).map((one) => ({
              value: String(one),
              label: intervalText(one),
            })),
          ]}
          hint={
            deadlineKinds[kind].isInspection && !deadline
              ? 'Der Abstand ist ein üblicher Wert. Was bei dir gilt, sagt dir dein Prüfer.'
              : undefined
          }
          state={intervalState}
        />
      )}
      <SelectField
        name="remindDays"
        label="Erinnern"
        defaultValue={String(deadline?.remindDays ?? 30)}
        options={withCurrent(usualReminders, deadline?.remindDays).map((one) => ({
          value: String(one),
          label: `${one} Tage vorher`,
        }))}
        hint="Ab dann steht es auf „Heute“."
        state={state}
      />
      <TextAreaField
        name="note"
        label="Notiz (freiwillig)"
        defaultValue={deadline?.note}
        state={state}
      />
      {groupSize > 1 && (
        <label className="app-check">
          <input type="checkbox" name="wholeGroup" value="1" defaultChecked />
          <span>Für alle {groupSize} gleichen Geräte ändern, die am selben Tag fällig sind</span>
        </label>
      )}
      <div className="app-actions">
        <SubmitButton>{submit}</SubmitButton>
        <Link className="cs-button cs-button--secondary" href={cancelHref}>
          Abbrechen
        </Link>
      </div>
    </form>
  );
}

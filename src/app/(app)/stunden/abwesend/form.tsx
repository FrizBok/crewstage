'use client';

import { useActionState, useState } from 'react';
import { DateField, SelectField, TextField } from '../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import { absenceKindLabels } from '../../../../server/audit-texts.ts';
import { requestAbsence } from '../actions.ts';

export function AbsenceForm({
  ownId,
  people,
  initialId,
}: {
  ownId: string;
  /** Für wen man etwas eintragen darf. Leer: nur für sich selbst. */
  people: { id: string; name: string }[];
  initialId: string;
}) {
  const [state, action] = useActionState(requestAbsence, {});
  const [kind, setKind] = useState('vacation');
  const [userId, setUserId] = useState(initialId);
  const isDirect = kind === 'sick' || people.some((one) => one.id === userId);
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      {people.length > 0 && (
        <SelectField
          name="userId"
          label="Für wen?"
          defaultValue={userId}
          options={[
            { value: ownId, label: 'Für mich' },
            ...people
              .filter((one) => one.id !== ownId)
              .map((one) => ({ value: one.id, label: one.name })),
          ]}
          onChange={(event) => setUserId(event.target.value)}
          state={state}
        />
      )}
      <SelectField
        name="kind"
        label="Was?"
        defaultValue={kind}
        options={Object.entries(absenceKindLabels).map(([value, label]) => ({ value, label }))}
        onChange={(event) => setKind(event.target.value)}
        state={state}
      />
      <div className="app-pair app-pair--even">
        <DateField name="startsOn" label="Erster Tag" state={state} />
        <DateField name="endsOn" label="Letzter Tag" state={state} />
      </div>
      <TextField
        name="note"
        label="Notiz (freiwillig)"
        hint={kind === 'sick' ? 'Den Grund der Krankheit musst du nicht angeben.' : undefined}
        autoComplete="off"
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>{isDirect ? 'Eintragen' : 'Beantragen'}</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

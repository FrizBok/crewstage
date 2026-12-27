'use client';

import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { DocumentField } from '../../../../components/document-field.tsx';
import { DateField, SelectField, TextField } from '../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import { entryKindLabels } from '../../../../server/audit-texts.ts';
import { addEntry, type EntryState, setRegistration } from '../actions.ts';

export function EntryForm({ vehicleId, today }: { vehicleId: string; today: string }) {
  const [state, action] = useActionState<EntryState, FormData>(addEntry.bind(null, vehicleId), {});
  const [kind, setKind] = useState('odometer');
  // Neben dem Formular aufgehoben: React leert Dateifelder nach jedem Absenden, auch bei einem Fehler.
  const receipt = useRef<File | null>(null);
  useEffect(() => {
    receipt.current = null;
  }, [state.savedAt]);
  const isReading = kind === 'odometer';
  return (
    <form
      className="app-form"
      noValidate
      action={(data) => {
        if (receipt.current && !isReading) data.set('file', receipt.current);
        action(data);
      }}
    >
      <FormError state={state} />
      <div className="app-pair app-pair--even">
        <SelectField
          name="kind"
          label="Was?"
          // Bleibt nach dem Eintragen stehen, meist folgt gleich der nächste Beleg.
          defaultValue={kind}
          options={Object.entries(entryKindLabels).map(([value, label]) => ({ value, label }))}
          onChange={(event) => setKind(event.target.value)}
          state={state}
        />
        <DateField name="enteredOn" label="Tag" max={today} defaultValue={today} state={state} />
      </div>
      {!isReading && (
        <div className="app-pair app-pair--even">
          <TextField
            name="amount"
            label="Betrag in €, brutto"
            inputMode="decimal"
            autoComplete="off"
            state={state}
          />
          {kind === 'fuel' && (
            <TextField
              name="liters"
              label="Liter (freiwillig)"
              inputMode="decimal"
              autoComplete="off"
              state={state}
            />
          )}
        </div>
      )}
      <TextField
        name="odometer"
        label={isReading ? 'Kilometerstand' : 'Kilometerstand (freiwillig)'}
        inputMode="numeric"
        autoComplete="off"
        state={state}
      />
      <TextField name="note" label="Notiz (freiwillig)" autoComplete="off" state={state} />
      {!isReading && (
        <DocumentField
          key={state.savedAt}
          label="Beleg hinzufügen"
          error={state.errors?.file}
          onFile={(file) => {
            receipt.current = file;
          }}
        />
      )}
      <div className="app-actions">
        <SubmitButton>Eintragen</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

/** Speichert sofort nach der Auswahl. */
export function RegistrationForm({ id, hasFile }: { id: string; hasFile: boolean }) {
  const [state, action, isPending] = useActionState(setRegistration.bind(null, id), {});
  return (
    <div aria-busy={isPending}>
      <DocumentField
        key={isPending ? 'pending' : 'idle'}
        label={isPending ? 'Wird gespeichert …' : hasFile ? 'Ersetzen' : 'Schein hinzufügen'}
        error={state.errors?.file}
        onFile={(file) => {
          const data = new FormData();
          data.set('file', file);
          startTransition(() => action(data));
        }}
      />
    </div>
  );
}

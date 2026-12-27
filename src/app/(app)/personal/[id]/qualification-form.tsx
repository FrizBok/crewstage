'use client';

import { useActionState, useRef } from 'react';
import { DocumentField } from '../../../../components/document-field.tsx';
import { DateField, TextField } from '../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import { addQualification } from '../actions.ts';

export function QualificationForm({ userId }: { userId: string }) {
  const [state, action] = useActionState(addQualification.bind(null, userId), {});
  // Neben dem Formular aufgehoben: React leert Dateifelder nach jedem Absenden, auch bei einem Fehler.
  const proof = useRef<{ file: File; after?: number } | null>(null);
  return (
    <form
      className="app-form"
      noValidate
      action={(data) => {
        // Nur die Datei, die seit dem letzten Speichern gewählt wurde
        if (proof.current && proof.current.after === state.savedAt) {
          data.set('file', proof.current.file);
        }
        action(data);
      }}
    >
      <FormError state={state} />
      <TextField
        name="name"
        label="Qualifikation"
        placeholder="Höhenarbeit, Staplerschein, Ersthelfer"
        autoComplete="off"
        state={state}
      />
      <DateField
        name="validUntil"
        label="Gültig bis (freiwillig)"
        hint="Mit Datum erinnert CrewStage 60 Tage vorher."
        state={state}
      />
      <DocumentField
        key={state.savedAt}
        label="Nachweis hinzufügen"
        error={state.errors?.file}
        onFile={(file) => {
          proof.current = { file, after: state.savedAt };
        }}
      />
      <div className="app-actions">
        <SubmitButton>Eintragen</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

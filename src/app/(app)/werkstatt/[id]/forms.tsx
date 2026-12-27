'use client';

import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { DocumentField } from '../../../../components/document-field.tsx';
import { DateField, SelectField, TextField } from '../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import { PhotoField } from '../../../../components/photo-field.tsx';
import { repairEntryKindLabels, repairStatusLabels } from '../../../../server/audit-texts.ts';
import type { OpenStatus } from '../../../../server/workshop/repairs.ts';
import type { EntryState } from '../../fuhrpark/actions.ts';
import { addRepairEntry, setRepairPhoto, setRepairStatus } from '../actions.ts';

/** Ein Tipp setzt den Stand, in jede Richtung. */
export function StatusForm({
  id,
  status,
  statuses,
}: {
  id: string;
  status: string;
  statuses: readonly OpenStatus[];
}) {
  const [state, action, isPending] = useActionState(setRepairStatus.bind(null, id), {});
  return (
    <form action={action} aria-busy={isPending}>
      <FormError state={state} />
      <div className="cs-filter app-stages" role="group" aria-label="Stand">
        {statuses.map((one) => (
          <button
            key={one}
            name="status"
            value={one}
            aria-pressed={one === status}
            disabled={isPending}
          >
            {repairStatusLabels[one]}
          </button>
        ))}
      </div>
    </form>
  );
}

export function RepairEntryForm({
  repairId,
  isExternal,
  today,
}: {
  repairId: string;
  isExternal: boolean;
  today: string;
}) {
  const [state, action] = useActionState<EntryState, FormData>(
    addRepairEntry.bind(null, repairId),
    {},
  );
  const [kind, setKind] = useState(isExternal ? 'service' : 'labor');
  // Neben dem Formular aufgehoben: React leert Dateifelder nach jedem Absenden, auch bei einem Fehler.
  const receipt = useRef<File | null>(null);
  useEffect(() => {
    receipt.current = null;
  }, [state.savedAt]);
  const isLabor = kind === 'labor';
  return (
    <form
      className="app-form"
      noValidate
      action={(data) => {
        if (receipt.current && !isLabor) data.set('file', receipt.current);
        action(data);
      }}
    >
      <FormError state={state} />
      <div className="app-pair app-pair--even">
        <SelectField
          name="kind"
          label="Was?"
          defaultValue={kind}
          options={Object.entries(repairEntryKindLabels).map(([value, label]) => ({
            value,
            label,
          }))}
          onChange={(event) => setKind(event.target.value)}
          state={state}
        />
        <DateField name="enteredOn" label="Tag" max={today} defaultValue={today} state={state} />
      </div>
      {isLabor ? (
        <TextField
          name="duration"
          label="Stunden"
          placeholder="1,5 oder 1:30"
          autoComplete="off"
          state={state}
        />
      ) : (
        <TextField
          name="amount"
          label="Betrag in €, brutto"
          inputMode="decimal"
          autoComplete="off"
          state={state}
        />
      )}
      <TextField
        name="note"
        label={kind === 'part' ? 'Welches Teil?' : 'Notiz (freiwillig)'}
        autoComplete="off"
        state={state}
      />
      {!isLabor && (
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
export function RepairPhotoForm({ id, hasPhoto }: { id: string; hasPhoto: boolean }) {
  const [state, action, isPending] = useActionState(setRepairPhoto.bind(null, id), {});
  return (
    <div aria-busy={isPending}>
      <PhotoField
        key={isPending ? 'pending' : 'idle'}
        label={isPending ? 'Wird gespeichert …' : hasPhoto ? 'Anderes Foto' : 'Foto hinzufügen'}
        error={state.errors?.photo}
        onPhoto={(photo) => {
          const data = new FormData();
          data.set('photo', photo);
          startTransition(() => action(data));
        }}
      />
    </div>
  );
}

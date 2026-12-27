'use client';

import { useState } from 'react';
import { SelectField, TextField } from '../../../../components/fields.tsx';
import type { FormState } from '../../../../server/form.ts';

export interface Option {
  value: string;
  label: string;
}

// Gleicher Wert wie newLocationValue in src/server/stock/places.ts, das nur auf dem Server läuft.
const newLocation = 'neu';

/** Lagerort wählen oder gleich einen neuen anlegen, ohne das Formular zu verlassen. */
export function LocationField({
  label = 'Lagerort',
  emptyLabel = 'Noch keiner',
  defaultValue = '',
  locations,
  state,
}: {
  label?: string;
  emptyLabel?: string;
  defaultValue?: string;
  locations: Option[];
  state: FormState;
}) {
  const initial = state.values?.locationId ?? defaultValue;
  // Nach dem Speichern bringt der Server einen neuen Stand mit; bis dahin zählt die eigene Wahl.
  const [choice, setChoice] = useState({ from: initial, value: initial });
  const value = choice.from === initial ? choice.value : initial;
  return (
    <>
      <SelectField
        name="locationId"
        label={label}
        defaultValue={initial}
        options={[
          { value: '', label: emptyLabel },
          ...locations,
          { value: newLocation, label: 'Neuer Lagerort …' },
        ]}
        onChange={(event) => setChoice({ from: initial, value: event.target.value })}
        state={state}
      />
      {value === newLocation && (
        <div className="app-group">
          <TextField
            name="newLocation"
            label="Name des neuen Orts"
            placeholder="Regal A3"
            autoComplete="off"
            state={state}
          />
          <SelectField
            name="newLocationParent"
            label="Liegt in"
            options={[{ value: '', label: 'Nirgends, ist selbst ein Hauptort' }, ...locations]}
            state={state}
          />
        </div>
      )}
    </>
  );
}

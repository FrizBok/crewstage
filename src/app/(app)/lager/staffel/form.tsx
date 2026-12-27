'use client';

import { Minus, Plus } from 'lucide-react';
import { useActionState, useState } from 'react';
import { TextField } from '../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import { saveScale } from '../actions.ts';

const maxDays = 60;

export function ScaleForm({
  factors,
  extraDayFactor,
}: {
  factors: string[];
  extraDayFactor: string;
}) {
  const [state, action] = useActionState(saveScale, {});
  const [days, setDays] = useState(factors.length);
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <div className="app-scale">
        {Array.from({ length: days }, (_, i) => (
          <TextField
            key={i}
            name={`factor-${i + 1}`}
            label={i === 0 ? '1 Tag' : `${i + 1} Tage`}
            inputMode="decimal"
            autoComplete="off"
            defaultValue={factors[i]}
            state={state}
          />
        ))}
      </div>
      <div className="app-actions">
        <button
          type="button"
          className="cs-button cs-button--secondary"
          disabled={days >= maxDays}
          onClick={() => setDays(days + 1)}
        >
          <Plus className="cs-icon" aria-hidden />
          Tag anfügen
        </button>
        <button
          type="button"
          className="cs-button cs-button--secondary"
          disabled={days <= 1}
          onClick={() => setDays(days - 1)}
        >
          <Minus className="cs-icon" aria-hidden />
          Letzten Tag entfernen
        </button>
      </div>
      <TextField
        name="extraDayFactor"
        label="Jeder weitere Tag"
        inputMode="decimal"
        autoComplete="off"
        hint="Kommt für jeden Tag dazu, der oben nicht mehr steht."
        defaultValue={extraDayFactor}
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>Staffel speichern</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

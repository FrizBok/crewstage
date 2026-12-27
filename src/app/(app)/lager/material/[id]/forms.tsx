'use client';

import { Minus, Plus } from 'lucide-react';
import { startTransition, useActionState } from 'react';
import { TextField } from '../../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../../components/form.tsx';
import { PhotoField } from '../../../../../components/photo-field.tsx';
import type { Taxation } from '../../../../../server/taxation.ts';
import { PriceFields } from '../../_teile/article-fields.tsx';
import { changeStock, setPhoto, setPrice } from '../../actions.ts';

export function StockForm({ id }: { id: string }) {
  const [state, action] = useActionState(changeStock.bind(null, id), {});
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <TextField
        name="amount"
        label="Stück"
        inputMode="numeric"
        autoComplete="off"
        hint="Zugang und Entnahme rechnen mit dem Bestand, die Zählung ersetzt ihn. Zähl auch mit, was gerade unterwegs ist."
        state={state}
      />
      <div className="app-actions">
        <button className="cs-button cs-button--primary" name="mode" value="add">
          <Plus className="cs-icon" aria-hidden />
          Zugang
        </button>
        <button className="cs-button cs-button--secondary" name="mode" value="take">
          <Minus className="cs-icon" aria-hidden />
          Entnahme
        </button>
        <button className="cs-button cs-button--secondary" name="mode" value="count">
          Gezählt
        </button>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

export function PriceForm({
  id,
  ...price
}: {
  id: string;
  taxation: Taxation;
  dailyPrice: string;
  pricing: string;
}) {
  const [state, action] = useActionState(setPrice.bind(null, id), {});
  return (
    <form className="app-form" action={action} noValidate>
      <PriceFields {...price} state={state} />
      <div className="app-actions">
        <SubmitButton variant="secondary">Preis speichern</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

/** Speichert sofort nach der Auswahl. */
export function ArticlePhotoForm({ id, hasPhoto }: { id: string; hasPhoto: boolean }) {
  const [state, action, isPending] = useActionState(setPhoto.bind(null, id), {});
  return (
    <div aria-busy={isPending}>
      <PhotoField
        // Nach dem Speichern zeigt die Seite das Foto selbst, die Vorschau wäre doppelt.
        key={isPending ? 'pending' : 'idle'}
        label={isPending ? 'Wird gespeichert …' : hasPhoto ? 'Anderes Foto' : 'Foto aufnehmen'}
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

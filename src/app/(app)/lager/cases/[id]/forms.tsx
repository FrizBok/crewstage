'use client';

import { Camera, X } from 'lucide-react';
import { startTransition, useActionState, useState } from 'react';
import { SelectField, TextField } from '../../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../../components/form.tsx';
import { Scanner } from '../../../../../components/scanner.tsx';
import type { Option } from '../../_teile/location-field.tsx';
import { packDevice, packQuantity } from '../../actions.ts';

export function PackForms({ id, articles }: { id: string; articles: Option[] }) {
  return (
    <>
      <section className="app-section">
        <h2 className="cs-title-2">Geräte einpacken</h2>
        <PackDevice id={id} />
      </section>
      {articles.length > 0 && (
        <section className="app-section">
          <h2 className="cs-title-2">Menge einpacken</h2>
          <PackQuantity id={id} articles={articles} />
        </section>
      )}
    </>
  );
}

/** Die Kamera bleibt an, damit sich ein Case in einem Zug füllen lässt. */
function PackDevice({ id }: { id: string }) {
  const [state, action] = useActionState(packDevice.bind(null, id), {});
  const [isScanning, setIsScanning] = useState(false);
  return (
    <>
      {isScanning && (
        <Scanner
          onCode={(text) => {
            const data = new FormData();
            data.set('text', text);
            startTransition(() => action(data));
          }}
        />
      )}
      <button
        type="button"
        className="cs-button cs-button--secondary"
        onClick={() => setIsScanning(!isScanning)}
      >
        {isScanning ? (
          <X className="cs-icon" aria-hidden />
        ) : (
          <Camera className="cs-icon" aria-hidden />
        )}
        {isScanning ? 'Kamera aus' : 'Mit der Kamera scannen'}
      </button>
      <form className="app-form" action={action} noValidate>
        <FormError state={state} />
        <TextField
          name="text"
          label="Geräte-ID, Inventarnummer oder Seriennummer"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          state={state}
        />
        <div className="app-actions">
          <SubmitButton>Einpacken</SubmitButton>
          <DoneMessage state={state} />
        </div>
      </form>
    </>
  );
}

function PackQuantity({ id, articles }: { id: string; articles: Option[] }) {
  const [state, action] = useActionState(packQuantity.bind(null, id), {});
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <SelectField name="articleId" label="Material" options={articles} state={state} />
      <TextField
        name="quantity"
        label="Stück im Case"
        inputMode="numeric"
        autoComplete="off"
        hint="Die Zahl gilt für dieses Case insgesamt und ersetzt eine frühere."
        state={state}
      />
      <div className="app-actions">
        <SubmitButton variant="secondary">Menge eintragen</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

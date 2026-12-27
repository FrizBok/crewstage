'use client';

import { ImageUp, TriangleAlert } from 'lucide-react';
import { useActionState, useState } from 'react';
import { SelectField, TextField } from '../../../../components/fields.tsx';
import { DoneMessage, SubmitButton } from '../../../../components/form.tsx';
import type { FormState } from '../../../../server/form.ts';
import { taxationLabels } from '../../../../server/taxation.ts';
import { removeLogo, saveCompany, saveLogo } from './actions.ts';

export function CompanyForm({
  company,
}: {
  company: Record<
    'name' | 'street' | 'postalCode' | 'city' | 'email' | 'phone' | 'shortCode' | 'taxation',
    string
  >;
}) {
  const [state, action] = useActionState(saveCompany, {});
  return (
    <form className="app-form" action={action} noValidate>
      <TextField
        name="name"
        label="Name der Firma"
        autoComplete="organization"
        defaultValue={company.name}
        state={state}
      />
      <TextField
        name="street"
        label="Straße und Hausnummer"
        autoComplete="street-address"
        defaultValue={company.street}
        state={state}
      />
      <div className="app-pair">
        <TextField
          name="postalCode"
          label="PLZ"
          autoComplete="postal-code"
          inputMode="numeric"
          defaultValue={company.postalCode}
          state={state}
        />
        <TextField
          name="city"
          label="Ort"
          autoComplete="address-level2"
          defaultValue={company.city}
          state={state}
        />
      </div>
      <TextField
        name="email"
        label="E-Mail"
        type="email"
        autoComplete="off"
        defaultValue={company.email}
        hint="Hierhin antworten Kunden, wenn CrewStage für euch etwas verschickt."
        state={state}
      />
      <TextField
        name="phone"
        label="Telefon"
        type="tel"
        autoComplete="off"
        defaultValue={company.phone}
        hint="Steht auf euren Etiketten, falls jemand etwas findet."
        state={state}
      />
      <TextField
        name="shortCode"
        label="Kürzel für Geräte-IDs"
        placeholder="ABC"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={5}
        defaultValue={company.shortCode}
        hint="Damit beginnen eure Geräte-IDs, zum Beispiel ABC-TON-0001."
        state={state}
      />
      <SelectField
        name="taxation"
        label="Besteuerung"
        defaultValue={company.taxation}
        options={Object.entries(taxationLabels).map(([value, label]) => ({ value, label }))}
        hint="Mit 19 % sind eure Mietpreise netto, und die Umsatzsteuer kommt dazu. Mit 0 % sind sie Endpreise. Eingetragene Beträge ändern sich beim Umstellen nicht."
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>Speichern</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

const maxMegabytes = 5;

export function LogoForm({ logoUrl }: { logoUrl: string | null }) {
  // Zu große Bilder gar nicht erst hochladen: Der Server würde die Anfrage ohne Meldung abweisen.
  const [tooLarge, setTooLarge] = useState(false);
  const [state, action] = useActionState(saveLogo, {} as FormState);
  const error = tooLarge
    ? `Das Bild ist zu groß. Nimm eins mit höchstens ${maxMegabytes} MB.`
    : state.errors?.logo;
  return (
    <>
      {logoUrl && (
        <div className="app-logo-preview">
          {/* eslint-disable-next-line @next/next/no-img-element -- hinter der Anmeldung, nicht optimierbar */}
          <img src={logoUrl} alt="Aktuelles Logo" />
        </div>
      )}
      <form className="app-form" action={action}>
        <div className="cs-field">
          <label className="cs-button cs-button--secondary app-file">
            <ImageUp className="cs-icon" aria-hidden />
            {logoUrl ? 'Anderes Logo wählen' : 'Logo wählen'}
            <input
              className="app-visually-hidden"
              name="logo"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'logo-error' : 'logo-hint'}
              onChange={(event) => {
                const file = event.target.files?.[0];
                const isTooLarge = (file?.size ?? 0) > maxMegabytes * 1024 * 1024;
                setTooLarge(isTooLarge);
                if (file && !isTooLarge) event.target.form?.requestSubmit();
              }}
            />
          </label>
          {error ? (
            <span className="cs-field__error" id="logo-error">
              <TriangleAlert className="cs-icon" aria-hidden />
              {error}
            </span>
          ) : (
            <span className="cs-field__hint" id="logo-hint">
              PNG, JPG oder WebP, höchstens {maxMegabytes} MB. Wird sofort gespeichert.
            </span>
          )}
        </div>
        <DoneMessage state={state} />
      </form>
      {logoUrl && (
        <form action={removeLogo}>
          <SubmitButton variant="quiet">Logo entfernen</SubmitButton>
        </form>
      )}
    </>
  );
}

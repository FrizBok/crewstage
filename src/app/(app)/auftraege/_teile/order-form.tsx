'use client';

import Link from 'next/link';
import { useActionState, useRef, useState } from 'react';
import {
  SelectField,
  TextAreaField,
  TextField,
  WhenField,
} from '../../../../components/fields.tsx';
import { FormError, SubmitButton } from '../../../../components/form.tsx';
import type { FormState } from '../../../../server/form.ts';
import type { Option } from '../../lager/_teile/location-field.tsx';

// Gleicher Wert wie newCustomerValue in src/server/orders/customers.ts, das nur auf dem Server läuft.
const newCustomer = 'neu';

const kinds = {
  event: {
    label: 'Veranstaltung',
    text: 'Wir fahren hin und bauen auf',
    start: 'Abfahrt',
    end: 'Rückkehr',
  },
  rental: {
    label: 'Verleih',
    text: 'Der Kunde holt ab und bringt zurück',
    start: 'Abholung',
    end: 'Rückgabe',
  },
};
type Kind = keyof typeof kinds;

export interface OrderValues {
  kind: Kind;
  name: string;
  customerId: string;
  place: string;
  note: string;
  startsOn: string;
  startsAt: string;
  endsOn: string;
  endsAt: string;
}

export function OrderForm({
  action: save,
  order,
  customers,
  submit,
  cancelHref,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  order: OrderValues;
  customers: Option[];
  submit: string;
  cancelHref: string;
}) {
  const [state, action] = useActionState(save, {});
  const [kind, setKind] = useState<Kind>(order.kind);
  const [customer, setCustomer] = useState(order.customerId);
  const endsOn = useRef<HTMLInputElement>(null);
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <fieldset className="app-choice">
        <legend className="cs-field__label">Was ist es?</legend>
        {Object.entries(kinds).map(([value, { label, text }]) => (
          <label key={value}>
            <input
              type="radio"
              name="kind"
              value={value}
              // Mit „checked“ spränge die Auswahl zurück, wenn React das Formular nach dem Absenden leert.
              defaultChecked={kind === value}
              onChange={() => setKind(value as Kind)}
            />
            <span>
              <span className="cs-strong">{label}</span>
              <span className="cs-small cs-muted">{text}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <TextField
        name="name"
        label="Name"
        placeholder="Neujahrsempfang Stadthalle"
        autoComplete="off"
        defaultValue={order.name}
        state={state}
      />
      <WhenField
        dateName="startsOn"
        timeName="startsAt"
        label={kinds[kind].start}
        defaultDate={order.startsOn}
        defaultTime={order.startsAt}
        onDateChange={({ target: { value } }) => {
          // Das Ende zieht mit, wenn es sonst vor dem Anfang läge.
          const end = endsOn.current;
          if (end && value && end.value < value) end.value = value;
        }}
        state={state}
      />
      <WhenField
        dateName="endsOn"
        timeName="endsAt"
        label={kinds[kind].end}
        defaultDate={order.endsOn}
        defaultTime={order.endsAt}
        dateRef={endsOn}
        state={state}
      />
      <SelectField
        name="customerId"
        label="Kunde"
        defaultValue={order.customerId}
        options={[
          { value: '', label: 'Noch keiner' },
          ...customers,
          { value: newCustomer, label: 'Neuer Kunde …' },
        ]}
        onChange={(event) => setCustomer(event.target.value)}
        state={state}
      />
      {customer === newCustomer && (
        <div className="app-group">
          <TextField
            name="newCustomer"
            label="Name des neuen Kunden"
            autoComplete="off"
            hint="Ansprechpartner und Adresse trägst du später beim Kunden nach."
            state={state}
          />
        </div>
      )}
      <TextField
        name="place"
        label="Ort (freiwillig)"
        placeholder="Stadthalle, Musterstadt"
        autoComplete="off"
        defaultValue={order.place}
        state={state}
      />
      <TextAreaField
        name="note"
        label="Notiz (freiwillig)"
        hint="Sehen alle, auch Lager und Techniker."
        defaultValue={order.note}
        state={state}
      />
      <div className="app-actions">
        <SubmitButton>{submit}</SubmitButton>
        <Link className="cs-button cs-button--secondary" href={cancelHref}>
          Abbrechen
        </Link>
      </div>
    </form>
  );
}

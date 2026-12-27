'use client';

import { useActionState } from 'react';
import { TextAreaField, TextField } from '../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../components/form.tsx';
import { createCustomer, updateCustomer } from '../actions.ts';

type Values = Record<
  'name' | 'contact' | 'email' | 'phone' | 'street' | 'postalCode' | 'city' | 'note',
  string
>;

/** Ohne id entsteht ein neuer Kunde. */
export function CustomerForm({ id, customer }: { id?: string; customer?: Values }) {
  const [state, action] = useActionState(id ? updateCustomer.bind(null, id) : createCustomer, {});
  const field = (name: keyof Values, label: string) => ({
    name,
    label,
    defaultValue: customer?.[name],
    autoComplete: 'off',
    state,
  });
  return (
    <form className="app-form" action={action} noValidate>
      <FormError state={state} />
      <TextField {...field('name', 'Firma oder Name')} />
      <TextField {...field('contact', 'Ansprechpartner')} />
      <TextField {...field('email', 'E-Mail')} type="email" autoCapitalize="none" />
      <TextField {...field('phone', 'Telefon')} type="tel" />
      <TextField {...field('street', 'Straße und Hausnummer')} />
      <div className="app-pair">
        <TextField {...field('postalCode', 'PLZ')} inputMode="numeric" />
        <TextField {...field('city', 'Ort')} />
      </div>
      <TextAreaField {...field('note', 'Notiz')} />
      <div className="app-actions">
        <SubmitButton>{id ? 'Speichern' : 'Kunde anlegen'}</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

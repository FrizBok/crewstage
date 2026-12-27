'use client';

import { useActionState } from 'react';
import { TextAreaField, TextField } from '../../../../../components/fields.tsx';
import { DoneMessage, FormError, SubmitButton } from '../../../../../components/form.tsx';
import { DateAndValue } from '../../_teile/article-fields.tsx';
import { LocationField, type Option } from '../../_teile/location-field.tsx';
import { updateDevice } from '../../actions.ts';

export function DeviceForm({
  id,
  device,
  nextTag,
  locations,
  showValue,
  today,
}: {
  id: string;
  device: Record<
    'tag' | 'serialNumber' | 'locationId' | 'purchasedOn' | 'purchaseValue' | 'note',
    string
  >;
  nextTag: string | null;
  locations: Option[];
  showValue: boolean;
  today: string;
}) {
  const [state, action] = useActionState(updateDevice.bind(null, id), {});
  return (
    <form className="app-form app-form--wide" action={action} noValidate>
      <FormError state={state} />
      <TextField
        name="tag"
        label="Geräte-ID"
        autoComplete="off"
        spellCheck={false}
        defaultValue={device.tag}
        hint={!device.tag && nextTag ? `Als Nächstes wäre ${nextTag} frei.` : undefined}
        state={state}
      />
      <TextField
        name="serialNumber"
        label="Seriennummer"
        autoComplete="off"
        spellCheck={false}
        defaultValue={device.serialNumber}
        state={state}
      />
      <LocationField
        label="Eigener Lagerort"
        emptyLabel="Wie das Material"
        defaultValue={device.locationId}
        locations={locations}
        state={state}
      />
      <DateAndValue
        showValue={showValue}
        today={today}
        purchasedOn={device.purchasedOn}
        purchaseValue={device.purchaseValue}
        state={state}
      />
      <TextAreaField name="note" label="Notiz" defaultValue={device.note} state={state} />
      <div className="app-actions">
        <SubmitButton>Speichern</SubmitButton>
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

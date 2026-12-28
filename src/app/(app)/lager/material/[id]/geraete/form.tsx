'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { DoneMessage, FormError, SubmitButton } from '../../../../../../components/form.tsx';
import { CountAndTag, DeviceFields } from '../../../_teile/article-fields.tsx';
import { LocationField, type Option } from '../../../_teile/location-field.tsx';
import { addDevices } from '../../../actions.ts';

export function NewDevicesForm({
  id,
  nextTag,
  deviceCount,
  locations,
  showValue,
  today,
}: {
  id: string;
  nextTag: string | null;
  deviceCount: number;
  locations: Option[];
  showValue: boolean;
  today: string;
}) {
  const [state, action] = useActionState(addDevices.bind(null, id), {});
  return (
    <form className="app-form app-form--wide" action={action} noValidate>
      <FormError state={state} />
      {/* Der Schlüssel leert die Felder nach dem Anlegen. */}
      <CountAndTag key={deviceCount} nextTag={nextTag} state={state} />
      <DeviceFields showValue={showValue} today={today} state={state} />
      <LocationField emptyLabel="Wie das Material" locations={locations} state={state} />
      <div className="app-actions">
        <SubmitButton>Geräte anlegen</SubmitButton>
        <Link className="cs-button cs-button--secondary" href={`/lager/material/${id}`}>
          {state.done ? 'Fertig' : 'Abbrechen'}
        </Link>
        {state.done && (
          <Link className="cs-button cs-button--quiet" href="/lager/etiketten">
            Etiketten drucken
          </Link>
        )}
        <DoneMessage state={state} />
      </div>
    </form>
  );
}

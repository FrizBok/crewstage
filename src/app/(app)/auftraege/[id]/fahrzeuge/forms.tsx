'use client';

import { ChevronDown, TriangleAlert } from 'lucide-react';
import { useActionState } from 'react';
import { DoneMessage, FormError, SubmitButton } from '../../../../../components/form.tsx';
import { formatDay } from '../../../../../server/dates.ts';
import { bookItem, type BookState, setDriver } from '../../actions.ts';

/** Ist das Fahrzeug schon vergeben, kommt erst die Meldung und dann „Trotzdem buchen“. */
export function BookVehicle({
  orderId,
  id,
  name,
  isBooked,
  today,
}: {
  orderId: string;
  id: string;
  name: string;
  isBooked: boolean;
  today: string;
}) {
  const [state, action] = useActionState<BookState, FormData>(
    bookItem.bind(null, orderId, 'vehicle', id),
    {},
  );
  const short = state.short?.find((one) => one.name === name);
  return (
    <>
      <form action={action}>
        <input type="hidden" name="quantity" value={isBooked ? 0 : 1} />
        <SubmitButton variant={isBooked ? 'quiet' : 'secondary'}>
          {isBooked ? 'Herunternehmen' : 'Buchen'}
        </SubmitButton>
      </form>
      <FormError state={state} />
      <div role="alert" className="app-book__alert">
        {short && !isBooked && (
          <form className="cs-notice cs-notice--warning" action={action}>
            <TriangleAlert className="cs-icon" aria-hidden />
            <p className="cs-notice__text">Am {formatDay(short.day, today)} ist es nicht frei.</p>
            <input type="hidden" name="quantity" value="1" />
            <input type="hidden" name="confirmed" value="1" />
            <SubmitButton variant="secondary">Trotzdem buchen</SubmitButton>
          </form>
        )}
      </div>
    </>
  );
}

/** Speichert sofort nach der Auswahl. */
export function DriverForm({
  orderId,
  vehicleId,
  vehicle,
  driverId,
  drivers,
}: {
  orderId: string;
  vehicleId: string;
  vehicle: string;
  driverId: string;
  drivers: { id: string; name: string }[];
}) {
  const [state, action] = useActionState(setDriver.bind(null, orderId, vehicleId), {});
  const error = state.errors?.driverId;
  return (
    <form className="app-driver" action={action}>
      <span className="cs-select">
        {/* Der Schlüssel baut die Auswahl neu auf: React setzt sie nach dem Absenden sonst zurück. */}
        <select
          key={driverId}
          className="cs-input"
          name="driverId"
          aria-label={`Fahrer für ${vehicle}`}
          defaultValue={driverId}
          onChange={(event) => event.currentTarget.form?.requestSubmit()}
        >
          <option value="">Noch kein Fahrer</option>
          {drivers.map((one) => (
            <option key={one.id} value={one.id}>
              {one.name}
            </option>
          ))}
        </select>
        <ChevronDown className="cs-icon" aria-hidden />
      </span>
      {error && (
        <span className="cs-field__error" role="alert">
          <TriangleAlert className="cs-icon" aria-hidden />
          {error}
        </span>
      )}
      <FormError state={state} />
      <DoneMessage state={state} />
    </form>
  );
}

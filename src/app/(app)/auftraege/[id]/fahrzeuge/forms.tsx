'use client';

import { ChevronDown, TriangleAlert } from 'lucide-react';
import { useActionState } from 'react';
import { DoneMessage, FormError } from '../../../../../components/form.tsx';
import { setDriver } from '../../actions.ts';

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

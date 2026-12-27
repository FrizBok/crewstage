import { TriangleAlert } from 'lucide-react';
import type { BookedVehicle } from '../../../../server/orders/vehicles.ts';
import { Expiring } from './expiring.tsx';

/** Darf die Person dieses Fahrzeug fahren? Nur für alle, die Aufträge planen. */
export function DriverChecks({
  vehicle,
  today,
}: {
  vehicle: BookedVehicle | undefined;
  today: string;
}) {
  if (!vehicle?.driver) return null;
  const { name, lacksLicense, expiring } = vehicle.driver;
  return (
    <>
      {lacksLicense && (
        <div className="cs-status cs-status--warning app-note">
          <TriangleAlert className="cs-icon" aria-hidden />
          <span>
            Bei {name} ist Klasse {vehicle.licenseClass} nicht eingetragen
          </span>
        </div>
      )}
      <Expiring
        items={expiring.map((one) => ({ ...one, label: `${one.label} von ${name}` }))}
        today={today}
      />
    </>
  );
}

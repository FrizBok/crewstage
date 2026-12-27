import type { Metadata } from 'next';
import { licenseClasses } from '../../../../server/fleet/vehicles.ts';
import { requirePermission } from '../../../../server/session.ts';
import { BackLink } from '../../lager/_teile/details.tsx';
import { VehicleForm } from '../_teile/vehicle-form.tsx';
import { createVehicle } from '../actions.ts';

export const metadata: Metadata = { title: 'Fahrzeug anlegen' };

export default async function NewVehiclePage() {
  await requirePermission('fleet:manage');
  return (
    <>
      <div className="app-head">
        <BackLink href="/fuhrpark">Fuhrpark</BackLink>
        <h1 className="cs-title-1">Fahrzeug anlegen</h1>
      </div>
      <VehicleForm
        action={createVehicle}
        licenseClasses={licenseClasses}
        submit="Fahrzeug anlegen"
        cancelHref="/fuhrpark"
      />
    </>
  );
}

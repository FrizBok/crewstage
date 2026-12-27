import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { licenseClasses } from '../../../../../server/fleet/vehicles.ts';
import { vehicles } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { VehicleForm } from '../../_teile/vehicle-form.tsx';
import { updateVehicle } from '../../actions.ts';

export const metadata: Metadata = { title: 'Fahrzeug bearbeiten' };

const text = (value: number | null) => value?.toString() ?? '';

export default async function EditVehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('fleet:manage');
  const { id } = await params;
  const vehicle = await vehicles.get(user, id);
  if (!vehicle) notFound();
  const { name, licensePlate, kind, ownership, licenseClass, note } = vehicle;
  return (
    <>
      <div className="app-head">
        <BackLink href={`/fuhrpark/${id}`}>{name}</BackLink>
        <h1 className="cs-title-1">Fahrzeug bearbeiten</h1>
      </div>
      <VehicleForm
        action={updateVehicle.bind(null, id)}
        vehicle={{
          name,
          licensePlate,
          kind,
          ownership,
          licenseClass,
          note,
          payload: text(vehicle.payloadKg),
          loadLength: text(vehicle.loadLengthCm),
          loadWidth: text(vehicle.loadWidthCm),
          loadHeight: text(vehicle.loadHeightCm),
        }}
        licenseClasses={licenseClasses}
        submit="Speichern"
        cancelHref={`/fuhrpark/${id}`}
      />
    </>
  );
}

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ConfirmButton } from '../../../../../components/confirm.tsx';
import { locations } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { BackLink, locationOptions } from '../../_teile/details.tsx';
import { removeLocation, updateLocation } from '../../actions.ts';
import { LocationForm } from '../form.tsx';

export const metadata: Metadata = { title: 'Lagerort bearbeiten' };

export default async function LocationPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('stock:manage');
  const { id } = await params;
  const list = await locations.list(user);
  const one = list.find((candidate) => candidate.id === id);
  if (!one) notFound();
  return (
    <>
      <div className="app-head">
        <BackLink href="/lager/orte">Lagerorte</BackLink>
        <h1 className="cs-title-1">{one.path}</h1>
      </div>
      <LocationForm
        action={updateLocation.bind(null, id)}
        submit="Speichern"
        values={{ name: one.name, parentId: one.parentId ?? '' }}
        parents={locationOptions(list.filter((other) => other.id !== id))}
      />
      <section className="app-section">
        <ConfirmButton
          label="Lagerort löschen"
          question={`${one.name} löschen?`}
          confirm="Löschen"
          action={removeLocation.bind(null, id)}
        >
          Das geht nur, wenn dort nichts mehr liegt.
        </ConfirmButton>
      </section>
    </>
  );
}

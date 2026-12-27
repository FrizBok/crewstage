import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { licenseClasses } from '../../../../../server/fleet/vehicles.ts';
import { people } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { PersonForm } from './form.tsx';

export const metadata: Metadata = { title: 'Person bearbeiten' };

export default async function EditPersonPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('staff:manage');
  const { id } = await params;
  const person = await people.get(user, id);
  if (!person) notFound();
  return (
    <>
      <div className="app-head">
        <BackLink href={`/personal/${id}`}>{person.name}</BackLink>
        <h1 className="cs-title-1">Personalangaben</h1>
        <p className="cs-muted app-text">
          Adresse, Notfallkontakt, Satz, Notiz und Nachweise sieht nur der Chef. Das Büro sieht
          Beschäftigung, Telefon, Führerschein und Qualifikationen.
        </p>
      </div>
      <PersonForm person={person} classes={licenseClasses} />
    </>
  );
}

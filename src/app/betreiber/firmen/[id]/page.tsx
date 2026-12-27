import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { companies } from '../../../../server/runtime.ts';
import { requireOperator } from '../../../../server/session.ts';
import { RenewForm } from './form.tsx';

export const metadata: Metadata = { title: 'Firma' };

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const operator = await requireOperator();
  const { id } = await params;
  const company = (await companies.list(operator)).find((candidate) => candidate.id === id);
  if (!company) notFound();
  const { chef } = company;
  return (
    <section className="app-section">
      <Link className="cs-button cs-button--quiet" href="/betreiber/firmen">
        <ArrowLeft className="cs-icon" aria-hidden />
        Alle Firmen
      </Link>
      <h1 className="cs-title-1">{company.name}</h1>
      <p className="app-text app-changes">
        Chef: {chef.name}, {chef.email}
      </p>
      {company.isOwn && (
        <p className="app-text">Das ist deine Firma. Alles Weitere stellst du dort ein.</p>
      )}
      {company.isActive && !company.isOwn && (
        <p className="app-text">Ist eingerichtet und verwaltet ihre Zugänge selbst.</p>
      )}
      {!company.isActive && (
        <>
          <p className="app-text">
            {chef.name} hat die Einladung noch nicht angenommen. Ein neuer Link macht den alten
            ungültig.
          </p>
          <RenewForm id={company.id} />
        </>
      )}
    </section>
  );
}

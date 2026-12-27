import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { companies } from '../../../../server/runtime.ts';
import { requireOperator } from '../../../../server/session.ts';
import { OwnCompanyForm } from './form.tsx';

export const metadata: Metadata = { title: 'Eigene Firma anlegen' };

export default async function OwnCompanyPage() {
  const operator = await requireOperator();
  const own = (await companies.list(operator)).find((company) => company.isOwn);
  if (own) redirect(`/betreiber/firmen/${own.id}`);
  return (
    <section className="app-section">
      <h1 className="cs-title-1">Eigene Firma anlegen</h1>
      <p className="app-text cs-muted">
        Du wirst dort Chef und meldest dich mit demselben Login an. Zwischen deiner Firma und diesem
        Bereich wechselst du über das Menü.
      </p>
      <OwnCompanyForm />
    </section>
  );
}

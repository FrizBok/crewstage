import type { Metadata } from 'next';
import { requireOperator } from '../../../../../server/session.ts';
import { CompanyForm } from './form.tsx';

export const metadata: Metadata = { title: 'Firma anlegen' };

export default async function NewCompanyPage() {
  await requireOperator();
  return (
    <section className="app-section">
      <h2 className="cs-title-2">Firma anlegen</h2>
      <CompanyForm />
    </section>
  );
}

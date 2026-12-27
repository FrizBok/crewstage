import type { Metadata } from 'next';
import { requirePermission } from '../../../../../server/session.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { CustomerForm } from '../form.tsx';

export const metadata: Metadata = { title: 'Kunde anlegen' };

export default async function NewCustomerPage() {
  await requirePermission('customers:manage');
  return (
    <>
      <div className="app-head">
        <BackLink href="/auftraege/kunden">Kunden</BackLink>
        <h1 className="cs-title-1">Kunde anlegen</h1>
      </div>
      <CustomerForm />
    </>
  );
}

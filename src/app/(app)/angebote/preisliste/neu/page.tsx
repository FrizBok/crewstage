import type { Metadata } from 'next';
import { company } from '../../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../../server/session.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { ServiceForm } from '../form.tsx';

export const metadata: Metadata = { title: 'Leistung anlegen' };

export default async function NewServicePage() {
  const user = await requirePermission('prices:manage');
  const { taxation } = await company.get(tenantOf(user));
  return (
    <>
      <div className="app-head">
        <BackLink href="/angebote/preisliste">Preisliste</BackLink>
        <h1 className="cs-title-1">Leistung anlegen</h1>
      </div>
      <ServiceForm taxation={taxation} />
    </>
  );
}

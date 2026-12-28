import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ConfirmButton } from '../../../../../components/confirm.tsx';
import { company, services } from '../../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../../server/session.ts';
import { euroInput } from '../../../../../server/stock/amounts.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { removeService } from '../../actions.ts';
import { ServiceForm } from '../form.tsx';

export const metadata: Metadata = { title: 'Leistung' };

export default async function ServicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('prices:manage');
  const { id } = await params;
  const [service, { taxation }] = await Promise.all([
    services.get(user, id),
    company.get(tenantOf(user)),
  ]);
  if (!service) notFound();
  const { name, description, unit, priceCents } = service;
  return (
    <>
      <div className="app-head">
        <BackLink href="/angebote/preisliste">Preisliste</BackLink>
        <h1 className="cs-title-1">{name}</h1>
      </div>
      <ServiceForm
        id={id}
        service={{ name, description, unit, price: euroInput(priceCents) }}
        taxation={taxation}
      />
      <div className="app-actions">
        <ConfirmButton
          label="Leistung löschen"
          question={`${name} löschen?`}
          confirm="Löschen"
          action={removeService.bind(null, id)}
        >
          Sie steht dann nicht mehr zur Auswahl. Vorhandene Belege behalten sie.
        </ConfirmButton>
      </div>
    </>
  );
}

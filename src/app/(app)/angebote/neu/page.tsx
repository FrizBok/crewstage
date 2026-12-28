import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatPeriod } from '../../../../server/dates.ts';
import { mayHandle } from '../../../../server/documents/documents.ts';
import { documentKinds, kindLabels } from '../../../../server/documents/model.ts';
import { can } from '../../../../server/permissions.ts';
import { orders } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { today } from '../../../../server/today.ts';
import { BackLink } from '../../lager/_teile/details.tsx';
import { NewDocumentForm } from './form.tsx';

export const metadata: Metadata = { title: 'Beleg anlegen' };

const lists = {
  quote: '/angebote',
  confirmation: '/angebote/bestaetigungen',
  delivery: '/angebote/lieferscheine',
};

export default async function NewDocumentPage({
  searchParams,
}: {
  searchParams: Promise<{ art?: string | string[] }>;
}) {
  const user = await requirePermission('deliveries:manage');
  const { art = 'quote' } = await searchParams;
  const kind = documentKinds.find((one) => one === art);
  if (!kind || !mayHandle(user, kind)) notFound();
  const day = today();
  const { orders: current } = await orders.list(user, { limit: 500 });
  return (
    <>
      <div className="app-head">
        <BackLink href={lists[kind]}>Belege</BackLink>
        <h1 className="cs-title-1">{kindLabels[kind]} anlegen</h1>
      </div>
      {current.length > 0 ? (
        <NewDocumentForm
          kind={kind}
          orders={current.map((one) => ({
            value: one.id,
            label: [one.name, one.customer, formatPeriod(one.startsOn, one.endsOn, day)]
              .filter(Boolean)
              .join(', '),
          }))}
        />
      ) : (
        <p className="cs-muted">Dafür braucht es zuerst einen Auftrag mit Zeitraum und Material.</p>
      )}
      {can(user.roles, 'orders:manage') && (
        <div className="app-actions">
          <Link
            className={`cs-button cs-button--${current.length > 0 ? 'quiet app-back' : 'primary'}`}
            href="/auftraege/neu"
          >
            <Plus className="cs-icon" aria-hidden />
            Neuen Auftrag anlegen
          </Link>
        </div>
      )}
    </>
  );
}

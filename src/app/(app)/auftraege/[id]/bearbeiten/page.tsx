import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { customers, orders } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { OrderForm } from '../../_teile/order-form.tsx';
import { updateOrder } from '../../actions.ts';

export const metadata: Metadata = { title: 'Auftrag bearbeiten' };

export default async function EditOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('orders:manage');
  const { id } = await params;
  const [order, list] = await Promise.all([orders.get(user, id), customers.list(user)]);
  if (!order) notFound();
  const { kind, name, customerId, place, note, startsOn, startsAt, endsOn, endsAt } = order;
  return (
    <>
      <div className="app-head">
        <BackLink href={`/auftraege/${id}`}>{name}</BackLink>
        <h1 className="cs-title-1">Auftrag bearbeiten</h1>
      </div>
      <OrderForm
        action={updateOrder.bind(null, id)}
        order={{
          kind,
          name,
          customerId: customerId ?? '',
          place,
          note,
          startsOn,
          startsAt: startsAt.slice(0, 5),
          endsOn,
          endsAt: endsAt.slice(0, 5),
        }}
        customers={list.map((one) => ({ value: one.id, label: one.name }))}
        submit="Speichern"
        cancelHref={`/auftraege/${id}`}
      />
    </>
  );
}

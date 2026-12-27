import type { Metadata } from 'next';
import { addDays } from '../../../../server/dates.ts';
import { customers } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { today } from '../../../../server/today.ts';
import { BackLink } from '../../lager/_teile/details.tsx';
import { OrderForm } from '../_teile/order-form.tsx';
import { createOrder } from '../actions.ts';

export const metadata: Metadata = { title: 'Auftrag anlegen' };

export default async function NewOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ kunde?: string | string[] }>;
}) {
  const user = await requirePermission('orders:manage');
  const { kunde } = await searchParams;
  const list = await customers.list(user);
  const tomorrow = addDays(today(), 1);
  return (
    <>
      <div className="app-head">
        <BackLink href="/auftraege">Aufträge</BackLink>
        <h1 className="cs-title-1">Auftrag anlegen</h1>
      </div>
      <OrderForm
        action={createOrder}
        order={{
          kind: 'event',
          name: '',
          customerId: list.find((one) => one.id === kunde)?.id ?? '',
          place: '',
          note: '',
          startsOn: tomorrow,
          startsAt: '08:00',
          endsOn: tomorrow,
          endsAt: '18:00',
        }}
        customers={list.map(({ id, name }) => ({ value: id, label: name }))}
        submit="Auftrag anlegen"
        cancelHref="/auftraege"
      />
    </>
  );
}

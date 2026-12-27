import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConfirmButton } from '../../../../../components/confirm.tsx';
import { customers, orders } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { today } from '../../../../../server/today.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { OrderTable } from '../../_teile/order-table.tsx';
import { removeCustomer } from '../../actions.ts';
import { CustomerForm } from '../form.tsx';

export const metadata: Metadata = { title: 'Kunde' };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('customers:manage');
  const { id } = await params;
  const [customer, list] = await Promise.all([
    customers.get(user, id),
    orders.ofCustomer(user, id),
  ]);
  if (!customer) notFound();
  const { name, contact, email, phone, street, postalCode, city, note } = customer;
  return (
    <>
      <div className="app-head">
        <BackLink href="/auftraege/kunden">Kunden</BackLink>
        <h1 className="cs-title-1">{name}</h1>
      </div>
      <div className="app-split">
        <div className="app-split__column">
          <section className="app-section">
            <div className="cs-bar app-full">
              <h2 className="cs-title-2">Aufträge</h2>
              <Link className="cs-button cs-button--secondary" href={`/auftraege/neu?kunde=${id}`}>
                <Plus className="cs-icon" aria-hidden />
                Auftrag anlegen
              </Link>
            </div>
            {list.length > 0 ? (
              <OrderTable orders={list} today={today()} showCustomer={false} />
            ) : (
              <p className="cs-muted">Noch keine Aufträge.</p>
            )}
          </section>
        </div>
        <div className="app-split__column">
          <section className="app-section">
            <h2 className="cs-title-2">Angaben</h2>
            <CustomerForm
              id={id}
              customer={{ name, contact, email, phone, street, postalCode, city, note }}
            />
          </section>
          {list.length === 0 && (
            <section className="app-section">
              <ConfirmButton
                label="Kunde löschen"
                question={`${name} löschen?`}
                confirm="Löschen"
                action={removeCustomer.bind(null, id)}
              >
                Alle Angaben zu diesem Kunden verschwinden. Das lässt sich nicht rückgängig machen.
              </ConfirmButton>
            </section>
          )}
        </div>
      </div>
    </>
  );
}

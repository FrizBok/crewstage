import { Check, ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { formatDay, formatPeriod } from '../../../../server/dates.ts';
import type { Shortage } from '../../../../server/orders/demand.ts';
import { can } from '../../../../server/permissions.ts';
import { bookings } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { today } from '../../../../server/today.ts';
import { OrdersHeader } from '../_teile/header.tsx';
import { Overbooked, PhaseStatus } from '../_teile/status.tsx';

export const metadata: Metadata = { title: 'Engpässe' };

const itemHref = {
  article: '/lager/material/',
  case: '/lager/cases/',
  vehicle: '/fuhrpark/',
  person: '/personal/',
};

function reason({ type, capacity }: Shortage): string {
  if (type === 'case') return 'Dieses Case gibt es nur einmal';
  if (type === 'article') return `${capacity} einsatzbereit`;
  if (type === 'person') {
    return capacity === 0 ? 'Der Zugang ist gesperrt' : 'Doppelt eingeplant oder abwesend';
  }
  return capacity === 0
    ? 'Das Fahrzeug ist nicht einsatzbereit'
    : 'Das Fahrzeug ist doppelt gebucht';
}

export default async function ShortagesPage() {
  const user = await requirePermission('orders:read-all');
  const list = await bookings.allShortages(user);
  const day = today();
  return (
    <>
      <OrdersHeader user={user} />
      {list.length === 0 ? (
        <div className="cs-notice">
          <Check className="cs-icon" aria-hidden />
          <p className="cs-notice__text">
            Material, Fahrzeuge und Personal reichen für alles, was vorgemerkt oder fest gebucht
            ist.
          </p>
        </div>
      ) : (
        <div className="app-stack">
          {list.map((one) => (
            <section className="app-section" key={`${one.type}${one.id}`}>
              <div className="cs-bar app-full">
                <div>
                  <h2 className="cs-title-2">
                    {one.type === 'person' && !can(user.roles, 'staff:read') ? (
                      one.name
                    ) : (
                      <Link className="app-plain-link" href={itemHref[one.type] + one.id}>
                        {one.name}
                      </Link>
                    )}
                  </h2>
                  <p className="cs-small cs-muted">{reason(one)}</p>
                </div>
                <Overbooked>
                  {one.type === 'vehicle' || one.type === 'person'
                    ? `Ab ${formatDay(one.day, day)}`
                    : `Am ${formatDay(one.day, day)} ${one.missing === 1 ? 'fehlt' : 'fehlen'} ${one.missing}`}
                </Overbooked>
              </div>
              <ul className="app-full">
                {one.orders.map((order) => (
                  <li key={order.orderId}>
                    <Link className="cs-row app-row-link" href={`/auftraege/${order.orderId}`}>
                      <div className="cs-row__text">
                        <div className="cs-strong">{order.name}</div>
                        <div className="cs-small cs-muted">
                          {formatPeriod(order.startsOn, order.endsOn, day)}
                        </div>
                        <PhaseStatus phase={order.isOverdue ? 'overdue' : order.status} />
                      </div>
                      {(one.type === 'article' || one.type === 'case') && (
                        <span className="cs-row__value">{order.amount} Stück</span>
                      )}
                      <ChevronRight className="cs-icon" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

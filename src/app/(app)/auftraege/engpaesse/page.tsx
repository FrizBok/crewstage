import { Check, ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { formatDay, formatPeriod } from '../../../../server/dates.ts';
import { bookings } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { today } from '../../../../server/today.ts';
import { OrdersHeader } from '../_teile/header.tsx';
import { Overbooked, PhaseStatus } from '../_teile/status.tsx';

export const metadata: Metadata = { title: 'Engpässe' };

const itemHref = { article: '/lager/material/', case: '/lager/cases/', vehicle: '/fuhrpark/' };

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
            Material und Fahrzeuge reichen für alles, was vorgemerkt oder fest gebucht ist.
          </p>
        </div>
      ) : (
        <div className="app-stack">
          {list.map((one) => (
            <section className="app-section" key={`${one.type}${one.id}`}>
              <div className="cs-bar app-full">
                <div>
                  <h2 className="cs-title-2">
                    <Link className="app-plain-link" href={itemHref[one.type] + one.id}>
                      {one.name}
                    </Link>
                  </h2>
                  <p className="cs-small cs-muted">
                    {one.type === 'case'
                      ? 'Dieses Case gibt es nur einmal'
                      : one.type === 'article'
                        ? `${one.capacity} einsatzbereit`
                        : one.capacity === 0
                          ? 'Das Fahrzeug ist nicht einsatzbereit'
                          : 'Das Fahrzeug ist doppelt gebucht'}
                  </p>
                </div>
                <Overbooked>
                  {one.type === 'vehicle'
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
                      {one.type !== 'vehicle' && (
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

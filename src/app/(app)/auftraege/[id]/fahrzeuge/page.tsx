import { Check, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { vehicleKindLabels } from '../../../../../server/audit-texts.ts';
import { formatPeriod } from '../../../../../server/dates.ts';
import type { VehicleChoice } from '../../../../../server/orders/vehicles.ts';
import { can } from '../../../../../server/permissions.ts';
import { orders, orderVehicles } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { today } from '../../../../../server/today.ts';
import { BackLink, Condition } from '../../../lager/_teile/details.tsx';
import { BookOne } from '../../_teile/book-one.tsx';
import { DriverChecks } from '../../_teile/driver-checks.tsx';
import { Expiring } from '../../_teile/expiring.tsx';
import { DriverForm } from './forms.tsx';

export const metadata: Metadata = { title: 'Fahrzeug buchen' };

export default async function BookVehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('orders:manage');
  const { id } = await params;
  const [order, choices, drivers] = await Promise.all([
    orders.get(user, id),
    orderVehicles.choices(user, id),
    orderVehicles.drivers(user),
  ]);
  if (!order) notFound();
  const day = today();
  const isCancelled = order.status === 'cancelled';
  return (
    <>
      <div className="app-head">
        <BackLink href={`/auftraege/${id}`}>{order.name}</BackLink>
        <div className="cs-bar">
          <h1 className="cs-title-1">Fahrzeug buchen</h1>
          <Link className="cs-button cs-button--primary" href={`/auftraege/${id}`}>
            Fertig
          </Link>
        </div>
        <p className="cs-muted">
          Gebucht wird {order.startsOn === order.endsOn ? 'für den' : 'vom'}{' '}
          {formatPeriod(order.startsOn, order.endsOn, day)}, immer in ganzen Tagen.
        </p>
      </div>
      {isCancelled && (
        <div className="cs-notice">
          <p className="cs-notice__text">
            Der Auftrag ist abgesagt. Nimm ihn wieder auf, bevor du etwas buchst.
          </p>
        </div>
      )}
      {choices.length === 0 ? (
        <div className="cs-empty">
          <h2 className="cs-title-2">Noch keine Fahrzeuge</h2>
          <p className="cs-muted">Leg sie zuerst im Fuhrpark an, auch gemietete.</p>
          {can(user.roles, 'fleet:manage') && (
            <Link className="cs-button cs-button--secondary" href="/fuhrpark/neu">
              Fahrzeug anlegen
            </Link>
          )}
        </div>
      ) : (
        <ul className="app-book app-book--vehicles">
          {choices.map((one) => (
            <li className="cs-row" key={one.id}>
              <div className="cs-row__text app-changes">
                <div className="cs-strong">{one.name}</div>
                <div className="cs-small cs-muted">
                  {[
                    one.licensePlate,
                    vehicleKindLabels[one.kind],
                    one.payloadKg && `${one.payloadKg.toLocaleString('de-DE')} kg Nutzlast`,
                    one.licenseClass && `Klasse ${one.licenseClass}`,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </div>
                <Availability choice={one} today={day} />
                <Expiring items={one.expiring} today={day} />
                <DriverChecks
                  vehicle={order.vehicles.find((booked) => booked.id === one.id)}
                  today={day}
                />
              </div>
              <div className="app-book__side">
                <BookOne
                  orderId={id}
                  type="vehicle"
                  id={one.id}
                  name={one.name}
                  isBooked={one.isBooked}
                  today={day}
                />
                {one.isBooked && (
                  <DriverForm
                    orderId={id}
                    vehicleId={one.id}
                    vehicle={one.name}
                    driverId={one.driverId ?? ''}
                    drivers={drivers}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Availability({ choice, today: day }: { choice: VehicleChoice; today: string }) {
  const { conflicts, condition, isBooked } = choice;
  return (
    <>
      {condition !== 'ok' && <Condition value={condition} />}
      {conflicts.map((one) => (
        <div className="cs-status cs-status--warning app-note" key={one.orderId}>
          <TriangleAlert className="cs-icon" aria-hidden />
          <span>
            {one.status === 'tentative' ? 'Vorgemerkt' : 'Gebucht'} für {one.name},{' '}
            {formatPeriod(one.startsOn, one.endsOn, day)}
          </span>
        </div>
      ))}
      {!isBooked && condition === 'ok' && conflicts.length === 0 && (
        <span className="cs-status cs-status--done">
          <Check className="cs-icon" aria-hidden />
          Frei
        </span>
      )}
    </>
  );
}

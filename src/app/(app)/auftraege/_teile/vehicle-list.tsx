import { Wrench } from 'lucide-react';
import Link from 'next/link';
import type { Shortage } from '../../../../server/orders/demand.ts';
import type { BookedVehicle } from '../../../../server/orders/vehicles.ts';
import { reportHref } from '../../werkstatt/_teile/links.ts';
import { DriverChecks } from './driver-checks.tsx';
import { Expiring } from './expiring.tsx';
import { Overbooked } from './status.tsx';

/** Womit gefahren wird und wer fährt. */
export function VehicleList({
  vehicles,
  shortages,
  today,
  orderId,
  canOpen,
  canPlan,
}: {
  vehicles: BookedVehicle[];
  shortages: Shortage[];
  today: string;
  orderId: string;
  /** Techniker sehen das Fahrzeug, aber nicht seine Seite im Fuhrpark. */
  canOpen: boolean;
  /** Hinweise zum Fahrer sieht nur, wer den Auftrag plant. */
  canPlan: boolean;
}) {
  return (
    <ul className="app-pack app-full">
      {vehicles.map((one) => {
        const short = shortages.find((item) => item.type === 'vehicle' && item.id === one.id);
        return (
          <li className="cs-row" key={one.id}>
            <div className="cs-row__text app-changes">
              <div className="cs-strong">
                {canOpen ? (
                  <Link className="app-plain-link" href={`/fuhrpark/${one.id}`}>
                    {one.name}
                  </Link>
                ) : (
                  one.name
                )}
              </div>
              {one.licensePlate && <div className="cs-small cs-muted">{one.licensePlate}</div>}
              {short && (
                <div>
                  <Overbooked>
                    {short.capacity === 0 ? 'Nicht einsatzbereit' : 'Doppelt gebucht'}
                  </Overbooked>
                </div>
              )}
              <Expiring items={one.expiring} today={today} />
              {canPlan && <DriverChecks vehicle={one} today={today} />}
            </div>
            <span className={one.driver ? 'cs-row__value' : 'cs-small cs-muted'}>
              {one.driver?.name ?? 'Noch kein Fahrer'}
            </span>
            <Link
              className="cs-button cs-button--quiet"
              href={reportHref({ type: 'vehicle', id: one.id }, { auftrag: orderId })}
              aria-label={`Schaden melden: ${one.name}`}
            >
              <Wrench className="cs-icon" aria-hidden />
              <span className="app-wide-text">Schaden melden</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

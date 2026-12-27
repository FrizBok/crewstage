import Link from 'next/link';
import type { Shortage } from '../../../../server/orders/demand.ts';
import type { BookedVehicle } from '../../../../server/orders/vehicles.ts';
import { Expiring } from './expiring.tsx';
import { Overbooked } from './status.tsx';

/** Womit gefahren wird und wer fährt. */
export function VehicleList({
  vehicles,
  shortages,
  today,
  canOpen,
}: {
  vehicles: BookedVehicle[];
  shortages: Shortage[];
  today: string;
  /** Techniker sehen das Fahrzeug, aber nicht seine Seite im Fuhrpark. */
  canOpen: boolean;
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
            </div>
            <span className={one.driver ? 'cs-row__value' : 'cs-small cs-muted'}>
              {one.driver?.name ?? 'Noch kein Fahrer'}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

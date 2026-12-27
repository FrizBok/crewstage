import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoOutline } from '../../../components/logo.tsx';
import { vehicleKindLabels } from '../../../server/audit-texts.ts';
import { formatPeriod } from '../../../server/dates.ts';
import { can } from '../../../server/permissions.ts';
import { deadlines, vehicles } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import { today } from '../../../server/today.ts';
import { DueDate } from '../fristen/_teile/due-date.tsx';
import { BackLink, Condition } from '../lager/_teile/details.tsx';

export const metadata: Metadata = { title: 'Fuhrpark' };

export default async function FleetPage({
  searchParams,
}: {
  searchParams: Promise<{ zeigen?: string | string[] }>;
}) {
  const user = await requirePermission('fleet:read');
  const retired = (await searchParams).zeigen === 'ausgemustert';
  const [list, counts, next] = await Promise.all([
    vehicles.list(user, { retired }),
    vehicles.counts(user),
    can(user.roles, 'deadlines:read') ? deadlines.nextPerVehicle(user) : null,
  ]);
  const day = today();
  const add = can(user.roles, 'fleet:manage') && (
    <Link className="cs-button cs-button--primary" href="/fuhrpark/neu">
      <Plus className="cs-icon" aria-hidden />
      Fahrzeug anlegen
    </Link>
  );
  return (
    <>
      <div className="app-head">
        {retired && <BackLink href="/fuhrpark">Fuhrpark</BackLink>}
        <div className="cs-bar">
          <h1 className="cs-title-1">{retired ? 'Ausgemusterte Fahrzeuge' : 'Fuhrpark'}</h1>
          {!retired && list.length > 0 && add}
        </div>
      </div>
      {list.length === 0 ? (
        <div className="cs-empty">
          <LogoOutline />
          <h2 className="cs-title-2">{retired ? 'Nichts ausgemustert' : 'Noch keine Fahrzeuge'}</h2>
          {!retired && (
            <p className="cs-muted">
              Leg Transporter, Lkw und Anhänger an, auch gemietete. Danach buchst du sie auf
              Aufträge und siehst, wann die nächste Prüfung ansteht.
            </p>
          )}
          {!retired && add}
        </div>
      ) : (
        <table className="cs-table app-orders">
          <thead>
            <tr>
              <th scope="col">Fahrzeug</th>
              <th scope="col" className="app-desktop">
                Zustand
              </th>
              {next && !retired && (
                <th scope="col" className="app-desktop">
                  Nächste Frist
                </th>
              )}
              {!retired && (
                <th scope="col" className="app-desktop">
                  Einsatz
                </th>
              )}
              <th scope="col" className="cs-num app-desktop">
                Kilometer
              </th>
            </tr>
          </thead>
          <tbody>
            {list.map((vehicle) => {
              const { id, trip, condition } = vehicle;
              const due = next?.get(id);
              return (
                <tr key={id}>
                  <th scope="row">
                    <Link className="app-cell-link" href={`/fuhrpark/${id}`}>
                      <span className="cs-strong">{vehicle.name}</span>
                      <span className="cs-small cs-muted">
                        {[vehicle.licensePlate, vehicleKindLabels[vehicle.kind]]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    </Link>
                    <div className="app-phone-block">
                      {condition === 'defective' && <Condition value={condition} />}
                      {due && (
                        <div className="cs-small">
                          {due.label}: <DueDate deadline={due} today={day} />
                        </div>
                      )}
                      {trip && !retired && (
                        <div className="cs-small cs-muted">
                          {trip.name}, {formatPeriod(trip.startsOn, trip.endsOn, day)}
                        </div>
                      )}
                    </div>
                  </th>
                  <td className="app-desktop">
                    <Condition value={condition} />
                  </td>
                  {next && !retired && (
                    <td className="app-desktop">
                      {due ? (
                        <>
                          {due.label}
                          <div className="cs-small">
                            <DueDate deadline={due} today={day} />
                          </div>
                        </>
                      ) : (
                        '–'
                      )}
                    </td>
                  )}
                  {!retired && (
                    <td className="app-desktop">
                      {trip ? (
                        <>
                          <Link className="app-plain-link" href={`/auftraege/${trip.orderId}`}>
                            {trip.name}
                          </Link>
                          <div className="cs-small cs-muted">
                            {formatPeriod(trip.startsOn, trip.endsOn, day)}
                          </div>
                        </>
                      ) : (
                        '–'
                      )}
                    </td>
                  )}
                  <td className="cs-num app-desktop">
                    {vehicle.odometerKm?.toLocaleString('de-DE') ?? '–'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {!retired && counts.retired > 0 && (
        <nav className="app-more-views" aria-label="Weitere Listen">
          <Link href="/fuhrpark?zeigen=ausgemustert">
            Ausgemusterte Fahrzeuge ({counts.retired})
          </Link>
        </nav>
      )}
    </>
  );
}

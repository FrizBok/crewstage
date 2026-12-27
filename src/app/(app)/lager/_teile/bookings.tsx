import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { formatPeriod } from '../../../../server/dates.ts';
import type { ItemBooking } from '../../../../server/orders/bookings.ts';
import { PhaseStatus } from '../../auftraege/_teile/status.tsx';

/** Aufträge, die etwas ab heute brauchen. */
export function Bookings({
  bookings,
  today,
  showAmount = true,
}: {
  bookings: ItemBooking[];
  today: string;
  /** Ein Fahrzeug gibt es nur einmal, da sagt die Stückzahl nichts. */
  showAmount?: boolean;
}) {
  if (bookings.length === 0) {
    return <p className="cs-muted">Für keinen Auftrag gebucht.</p>;
  }
  return (
    <ul className="app-full">
      {bookings.map((one) => (
        <li key={one.orderId}>
          <Link className="cs-row app-row-link" href={`/auftraege/${one.orderId}`}>
            <div className="cs-row__text app-changes">
              <div className="cs-strong">{one.name}</div>
              <div className="cs-small cs-muted">
                {formatPeriod(one.startsOn, one.endsOn, today)}
              </div>
              <PhaseStatus phase={one.isOverdue ? 'overdue' : one.status} />
            </div>
            {showAmount && (
              <span className="cs-row__value">{one.amount.toLocaleString('de-DE')} Stück</span>
            )}
            <ChevronRight className="cs-icon" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

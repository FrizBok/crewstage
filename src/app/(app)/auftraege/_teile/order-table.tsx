import Link from 'next/link';
import { orderKindLabels } from '../../../../server/audit-texts.ts';
import { formatPeriod, formatTime } from '../../../../server/dates.ts';
import { type OrderSummary, phaseOf } from '../../../../server/orders/orders.ts';
import { Overbooked, PhaseStatus } from './status.tsx';

/** Aufträge als Tabelle, am Handy als Liste mit dem Zeitraum unter dem Namen. */
export function OrderTable({
  orders,
  today,
  overbooked,
  showCustomer = true,
}: {
  orders: OrderSummary[];
  today: string;
  /** Kennungen der Aufträge, für die etwas fehlt. */
  overbooked?: Set<string>;
  showCustomer?: boolean;
}) {
  return (
    <table className="cs-table app-orders">
      <thead>
        <tr>
          <th scope="col">Auftrag</th>
          <th scope="col" className="app-desktop">
            Zeitraum
          </th>
          {showCustomer && (
            <th scope="col" className="app-desktop">
              Kunde
            </th>
          )}
          <th scope="col" className="app-desktop">
            Ort
          </th>
          <th scope="col">Stand</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order) => {
          const period = formatPeriod(order.startsOn, order.endsOn, today);
          return (
            <tr key={order.id}>
              <th scope="row">
                <Link className="app-cell-link" href={`/auftraege/${order.id}`}>
                  <span className="cs-strong">{order.name}</span>
                  <span className="cs-small cs-muted app-phone">
                    {[period, order.place || order.customer].filter(Boolean).join(', ')}
                  </span>
                  <span className="cs-small cs-muted app-desktop">
                    Nr. {order.number}, {orderKindLabels[order.kind]}
                  </span>
                </Link>
              </th>
              <td className="app-desktop">
                {period}
                <div className="cs-small cs-muted">ab {formatTime(order.startsAt)}</div>
              </td>
              {showCustomer && <td className="app-desktop">{order.customer ?? '–'}</td>}
              <td className="app-desktop">{order.place || '–'}</td>
              <td>
                <PhaseStatus phase={phaseOf(order, today)} />
                {overbooked?.has(order.id) && (
                  <div>
                    <Overbooked />
                  </div>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

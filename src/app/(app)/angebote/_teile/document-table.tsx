import Link from 'next/link';
import { formatDay } from '../../../../server/dates.ts';
import type { DocumentSummary } from '../../../../server/documents/documents.ts';
import { formatEuro } from '../../../../server/stock/amounts.ts';
import { DocumentStatusText } from './status.tsx';

/** Belege als Tabelle, am Handy mit dem Betrag unter dem Auftrag. */
export function DocumentTable({
  documents,
  today,
  hasPrices,
}: {
  documents: DocumentSummary[];
  today: string;
  hasPrices: boolean;
}) {
  const showValidity = documents.some((one) => one.kind === 'quote');
  const amount = (one: DocumentSummary) =>
    one.totalCents === null ? '–' : formatEuro(one.totalCents);
  return (
    <table className="cs-table app-orders">
      <thead>
        <tr>
          <th scope="col">Beleg</th>
          <th scope="col" className="app-desktop">
            Kunde
          </th>
          <th scope="col" className="app-desktop">
            Datum
          </th>
          {showValidity && (
            <th scope="col" className="app-desktop">
              Gültig bis
            </th>
          )}
          <th scope="col">Stand</th>
          {hasPrices && (
            <th scope="col" className="cs-num app-desktop">
              Betrag
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {documents.map((one) => (
          <tr key={one.id}>
            <th scope="row">
              <Link className="app-cell-link" href={`/angebote/${one.id}`}>
                <span className="cs-strong">{one.order.name}</span>
                <span className="cs-small cs-muted">{one.title}</span>
                <span className="cs-small cs-muted app-phone">
                  {[one.customer, one.totalCents !== null && amount(one)]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </Link>
            </th>
            <td className="app-desktop">{one.customer ?? '–'}</td>
            <td className="app-desktop">{one.issuedOn ? formatDay(one.issuedOn, today) : '–'}</td>
            {showValidity && (
              <td className="app-desktop">
                {one.validUntil ? formatDay(one.validUntil, today) : '–'}
              </td>
            )}
            <td>
              <DocumentStatusText {...one} />
            </td>
            {hasPrices && <td className="cs-num app-desktop">{amount(one)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

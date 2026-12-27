import Link from 'next/link';
import { formatDay } from '../../../../server/dates.ts';
import type { RepairRow } from '../../../../server/workshop/repairs.ts';
import { effortOf } from './amounts.ts';
import { Blocked, RepairState } from './status.tsx';

/** Werkstattaufträge als Tabelle, am Handy als Liste. */
export function RepairTable({ repairs, today }: { repairs: RepairRow[]; today: string }) {
  return (
    <table className="cs-table app-orders app-repairs">
      <thead>
        <tr>
          <th scope="col">Auftrag</th>
          <th scope="col" className="app-desktop">
            Wofür
          </th>
          <th scope="col" className="app-desktop">
            {repairs[0]?.closedOn ? 'Abgeschlossen' : 'Gemeldet'}
          </th>
          <th scope="col" className="app-roomy">
            Werkstatt
          </th>
          <th scope="col" className="app-roomy">
            Kosten und Zeit
          </th>
          <th scope="col">Stand</th>
        </tr>
      </thead>
      <tbody>
        {repairs.map((one) => {
          const day = formatDay(one.closedOn ?? one.reportedOn, today);
          return (
            <tr key={one.id}>
              <th scope="row">
                <Link className="app-cell-link" href={`/werkstatt/${one.id}`}>
                  <span className="cs-strong">{one.title}</span>
                  <span className="cs-small cs-muted app-phone">
                    {[one.name, one.detail].filter(Boolean).join(', ')}
                  </span>
                  <span className="cs-small cs-muted app-desktop">Nr. {one.number}</span>
                </Link>
              </th>
              <td className="app-desktop">
                {one.name}
                {one.detail && <div className="cs-small cs-muted">{one.detail}</div>}
              </td>
              <td className="app-desktop app-nowrap">{day}</td>
              <td className="app-roomy">{one.workshop || 'Im eigenen Haus'}</td>
              <td className="app-roomy app-nowrap">{effortOf(one) || '–'}</td>
              <td>
                <RepairState status={one.status} />
                <div className="cs-small">
                  <Blocked repair={one} />
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

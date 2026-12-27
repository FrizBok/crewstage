import { FileText, Trash2 } from 'lucide-react';
import { ConfirmButton } from '../../../../components/confirm.tsx';
import { repairEntryKindLabels } from '../../../../server/audit-texts.ts';
import { formatDay } from '../../../../server/dates.ts';
import { formatEuro } from '../../../../server/stock/amounts.ts';
import type { RepairEntry, WorkedHour } from '../../../../server/workshop/entries.ts';
import { formatMinutes } from '../_teile/amounts.ts';
import { removeRepairEntry } from '../actions.ts';

/** Arbeitszeit, Teile und Rechnungen, das Neueste zuerst. */
export function RepairEntries({ entries, today }: { entries: RepairEntry[]; today: string }) {
  if (entries.length === 0) return <p className="cs-muted">Noch nichts eingetragen.</p>;
  return (
    <table className="cs-table app-orders app-entries">
      <thead>
        <tr>
          <th scope="col">Eintrag</th>
          <th scope="col" className="app-desktop">
            Von
          </th>
          <th scope="col" className="cs-num">
            Zeit oder Betrag
          </th>
          <th scope="col">
            <span className="app-visually-hidden">Beleg und Löschen</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => {
          const label = repairEntryKindLabels[entry.kind];
          const day = formatDay(entry.enteredOn, today);
          return (
            <tr key={entry.id}>
              <th scope="row">
                <div className="cs-strong">{label}</div>
                <div className="cs-small cs-muted">
                  {[day, entry.note].filter(Boolean).join(', ')}
                </div>
                <div className="cs-small cs-muted app-phone-block">{entry.user}</div>
              </th>
              <td className="app-desktop">{entry.user}</td>
              <td className="cs-num cs-strong app-nowrap">
                {entry.minutes === null
                  ? formatEuro(entry.amountCents!)
                  : formatMinutes(entry.minutes)}
              </td>
              <td>
                <div className="app-row-actions">
                  {entry.receiptFileId && (
                    <a
                      className="cs-button cs-button--quiet"
                      href={`/api/datei/werkstattbeleg/${entry.id}`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Beleg ansehen: ${label}, ${day}`}
                    >
                      <FileText className="cs-icon" aria-hidden />
                      <span className="app-wide-text">Beleg</span>
                    </a>
                  )}
                  <ConfirmButton
                    label="Löschen"
                    icon={<Trash2 className="cs-icon" aria-hidden />}
                    question={`${label} vom ${day} löschen?`}
                    confirm="Löschen"
                    action={removeRepairEntry.bind(null, entry.id)}
                  >
                    {entry.receiptFileId ? 'Der Beleg wird mit gelöscht. ' : ''}Das lässt sich nicht
                    rückgängig machen.
                  </ConfirmButton>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Was jemand unter „Stunden“ für diesen Auftrag eingetragen hat. Geändert wird es dort. */
export function WorkedHours({ hours, today }: { hours: WorkedHour[]; today: string }) {
  if (hours.length === 0) return null;
  return (
    <div className="app-full">
      <h3 className="cs-strong">Aus der Stundenerfassung</h3>
      <ul>
        {hours.map((one) => (
          <li className="cs-row" key={one.id}>
            <div className="cs-row__text app-changes">
              <div>{one.user}</div>
              <div className="cs-small cs-muted">
                {[formatDay(one.day, today), one.note].filter(Boolean).join(', ')}
              </div>
            </div>
            <span className="cs-row__value app-nowrap">{formatMinutes(one.minutes)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

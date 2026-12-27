import { FileText, Trash2 } from 'lucide-react';
import { ConfirmButton } from '../../../../components/confirm.tsx';
import { entryKindLabels } from '../../../../server/audit-texts.ts';
import { formatDay } from '../../../../server/dates.ts';
import type { EntryKind, VehicleEntry } from '../../../../server/fleet/entries.ts';
import { formatEuro } from '../../../../server/stock/amounts.ts';
import { removeEntry } from '../actions.ts';

const kilometers = (km: number | null) => km !== null && `${km.toLocaleString('de-DE')} km`;

/** Kilometerstände und Belege, das Neueste zuerst. */
export function Entries({ entries, today }: { entries: VehicleEntry[]; today: string }) {
  if (entries.length === 0) return <p className="cs-muted">Noch nichts eingetragen.</p>;
  return (
    <table className="cs-table app-orders app-entries">
      <thead>
        <tr>
          <th scope="col">Eintrag</th>
          <th scope="col" className="cs-num app-desktop">
            Kilometerstand
          </th>
          <th scope="col" className="cs-num">
            Betrag
          </th>
          <th scope="col">
            <span className="app-visually-hidden">Beleg und Löschen</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => {
          const label = entryKindLabels[entry.kind];
          const day = formatDay(entry.enteredOn, today);
          const liters = entry.liters !== null && `${entry.liters.toLocaleString('de-DE')} l`;
          return (
            <tr key={entry.id}>
              <th scope="row">
                <div className="cs-strong">{label}</div>
                <div className="cs-small cs-muted">
                  {[day, liters, entry.note].filter(Boolean).join(', ')}
                </div>
                {entry.odometerKm !== null && (
                  <div className="cs-small cs-muted app-phone-block">
                    {kilometers(entry.odometerKm)}
                  </div>
                )}
              </th>
              <td className="cs-num app-desktop">{kilometers(entry.odometerKm) || '–'}</td>
              <td className="cs-num cs-strong">
                {entry.amountCents === null ? '–' : formatEuro(entry.amountCents)}
              </td>
              <td>
                <div className="app-row-actions">
                  {entry.receiptFileId && (
                    <a
                      className="cs-button cs-button--quiet"
                      href={`/api/datei/beleg/${entry.id}`}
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
                    action={removeEntry.bind(null, entry.id)}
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

export function YearCosts({
  year,
  costs,
}: {
  year: string;
  costs: { kind: EntryKind; amountCents: number }[];
}) {
  const total = costs.reduce((sum, one) => sum + one.amountCents, 0);
  return (
    <section className="app-section">
      <h2 className="cs-title-2">Kosten {year}</h2>
      <p>
        <span className="cs-figure">{formatEuro(total)}</span>
      </p>
      {costs.length > 1 && (
        <ul className="app-full">
          {costs.map((one) => (
            <li className="cs-bar app-sum" key={one.kind}>
              <span>{entryKindLabels[one.kind]}</span>
              <span className="cs-strong">{formatEuro(one.amountCents)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

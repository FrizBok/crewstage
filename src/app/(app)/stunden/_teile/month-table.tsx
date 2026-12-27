import Link from 'next/link';
import { Fragment } from 'react';
import { absenceKindLabels } from '../../../../server/audit-texts.ts';
import { formatPeriod, formatShortDay } from '../../../../server/dates.ts';
import type { HoursMonth } from '../../../../server/staff/hours.ts';
import { formatMinutes } from '../../werkstatt/_teile/amounts.ts';
import { Approval, breakOf, Hints, spanOf } from './entry-text.tsx';

const daysText = (count: number) => (count === 1 ? '1 Tag' : `${count} Tage`);

/** Summen, Abwesenheiten und alle Einträge eines Monats, auch zum Ausdrucken. */
export function MonthTable({ month, today }: { month: HoursMonth; today: string }) {
  const { days, minutes, openCount, approvedMinutes, absences, absent } = month;
  const kinds = (['vacation', 'sick', 'other'] as const).filter((kind) => absent[kind] > 0);
  const summary = [
    minutes > 0 &&
      (openCount === 0
        ? 'Alles freigegeben'
        : `Davon ${formatMinutes(approvedMinutes)} freigegeben`),
    ...kinds.map((kind) => `${absenceKindLabels[kind]}: ${daysText(absent[kind])}`),
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <>
      <div>
        <p className="cs-figure">{formatMinutes(minutes)}</p>
        <p className="cs-muted">{summary}</p>
      </div>
      {absences.length > 0 && (
        <ul className="app-full">
          {absences.map((one) => (
            <li key={one.id}>
              <span className="cs-strong">{absenceKindLabels[one.kind]}</span>{' '}
              <span className="cs-muted">{formatPeriod(one.startsOn, one.endsOn, today)}</span>
            </li>
          ))}
        </ul>
      )}
      {days.length === 0 ? (
        <p className="cs-muted">In diesem Monat ist nichts eingetragen.</p>
      ) : (
        <table className="cs-table app-hours">
          <thead>
            <tr>
              <th scope="col">Tag</th>
              <th scope="col" className="app-desktop">
                Zeit
              </th>
              <th scope="col" className="app-desktop">
                Wofür
              </th>
              <th scope="col" className="app-desktop">
                Stand
              </th>
              <th scope="col" className="cs-num">
                Stunden
              </th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <Fragment key={day.day}>
                {day.entries.map((entry, index) => {
                  const purpose = [entry.purpose?.name, entry.note].filter(Boolean).join(', ');
                  return (
                    <tr key={entry.id}>
                      <th scope="row">
                        <Link className="app-cell-link" href={`/stunden/eintrag/${entry.id}`}>
                          <span className="cs-strong">{formatShortDay(day.day, today)}</span>
                          <span className="cs-small app-phone-block">
                            {spanOf(entry)}
                            <span className="cs-muted">, {breakOf(entry)}</span>
                            {purpose && <span className="cs-muted app-phone-block">{purpose}</span>}
                          </span>
                        </Link>
                        {index === day.entries.length - 1 && <Hints hints={day.hints} />}
                      </th>
                      <td className="app-desktop">
                        {spanOf(entry)}
                        <div className="cs-small cs-muted">{breakOf(entry)}</div>
                      </td>
                      <td className="app-desktop app-changes">{purpose || '–'}</td>
                      <td className="app-desktop">
                        <Approval entry={entry} />
                      </td>
                      <td className="cs-num app-nowrap">
                        <span className="cs-strong">{formatMinutes(entry.minutes)}</span>
                        <div className="app-phone-block cs-small">
                          <Approval entry={entry} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

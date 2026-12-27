import { TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { formatMonth } from '../../../../server/dates.ts';
import { hours } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { today } from '../../../../server/today.ts';
import { PrintButton } from '../../auftraege/_teile/print-button.tsx';
import { formatMinutes } from '../../werkstatt/_teile/amounts.ts';
import { HoursHeader } from '../_teile/header.tsx';
import { monthFrom, MonthNav } from '../_teile/month-nav.tsx';

export const metadata: Metadata = { title: 'Stundenübersicht' };

const openText = (count: number) => (count === 1 ? '1 Eintrag offen' : `${count} Einträge offen`);

export default async function HoursOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ monat?: string | string[] }>;
}) {
  const user = await requirePermission('hours:approve');
  const day = today();
  const month = monthFrom((await searchParams).monat, day);
  const rows = await hours.overview(user, month);
  return (
    <>
      <HoursHeader user={user}>
        <PrintButton />
      </HoursHeader>
      <h1 className="cs-title-1 app-print">Stunden {formatMonth(month)}</h1>
      <div className="app-noprint">
        <MonthNav month={month} today={day} />
      </div>
      <table className="cs-table app-overview-table">
        <thead>
          <tr>
            <th scope="col">Person</th>
            <th scope="col" className="app-desktop">
              Freigabe
            </th>
            <th scope="col" className="cs-num app-desktop">
              Urlaub
            </th>
            <th scope="col" className="cs-num app-desktop">
              Krank
            </th>
            <th scope="col" className="cs-num app-desktop">
              Anderes
            </th>
            <th scope="col" className="cs-num">
              Stunden
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ id, name, minutes, openCount, hintCount, absent }) => (
            <tr key={id}>
              <th scope="row">
                <Link className="app-cell-link" href={`/stunden/person/${id}?monat=${month}`}>
                  <span className="cs-strong">{name}</span>
                  <span className="cs-small cs-muted app-phone-block">
                    {[
                      openCount > 0 && openText(openCount),
                      absent.vacation > 0 && `${absent.vacation} Urlaub`,
                      absent.sick > 0 && `${absent.sick} krank`,
                      absent.other > 0 && `${absent.other} anderes`,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </Link>
                {hintCount > 0 && (
                  <span className="cs-status cs-status--warning">
                    <TriangleAlert className="cs-icon" aria-hidden />
                    {hintCount === 1 ? '1 Tag mit Hinweis' : `${hintCount} Tage mit Hinweis`}
                  </span>
                )}
              </th>
              <td className="app-desktop">
                {openCount > 0 ? openText(openCount) : minutes > 0 ? 'Freigegeben' : '–'}
              </td>
              <td className="cs-num app-desktop">{absent.vacation || '–'}</td>
              <td className="cs-num app-desktop">{absent.sick || '–'}</td>
              <td className="cs-num app-desktop">{absent.other || '–'}</td>
              <td className="cs-num cs-strong app-nowrap">{formatMinutes(minutes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="cs-small cs-muted app-text">
        Urlaub, Krank und Anderes in Tagen von Montag bis Freitag. Feiertage sind nicht abgezogen.
      </p>
    </>
  );
}

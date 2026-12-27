import { CalendarOff, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { roleNames } from '../../../components/roles.ts';
import { absenceKindLabels, employmentLabels } from '../../../server/audit-texts.ts';
import { can } from '../../../server/permissions.ts';
import { absences, people } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import { PhoneLink } from './_teile/phone-link.tsx';

export const metadata: Metadata = { title: 'Personal' };

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ zeigen?: string | string[] }>;
}) {
  const user = await requirePermission('staff:read');
  const showsBlocked = (await searchParams).zeigen === 'gesperrt';
  const [everyone, absent] = await Promise.all([people.list(user), absences.today(user)]);
  const blocked = everyone.filter((one) => !one.active);
  const rows = showsBlocked ? blocked : everyone.filter((one) => one.active);
  return (
    <>
      <div className="cs-bar">
        <h1 className="cs-title-1">{showsBlocked ? 'Gesperrtes Personal' : 'Personal'}</h1>
        {can(user.roles, 'users:manage') && !showsBlocked && (
          <Link className="cs-button cs-button--primary" href="/einstellungen/nutzer/neu">
            <Plus className="cs-icon" aria-hidden />
            Person einladen
          </Link>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="cs-muted">Niemand ist gesperrt.</p>
      ) : (
        <table className="cs-table app-staff">
          <thead>
            <tr>
              <th scope="col">Person</th>
              <th scope="col" className="app-desktop">
                Beschäftigung
              </th>
              <th scope="col">Telefon</th>
              <th scope="col" className="app-desktop">
                Führerschein
              </th>
              <th scope="col" className="app-desktop">
                Qualifikationen
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((one) => {
              const away = absent.find(({ userId }) => userId === one.id);
              return (
                <tr key={one.id}>
                  <th scope="row">
                    <Link className="app-cell-link" href={`/personal/${one.id}`}>
                      <span className="cs-strong">{one.name}</span>
                      <span className="cs-small cs-muted">{roleNames(one.roles)}</span>
                      {away && (
                        <span className="cs-status cs-status--warning">
                          <CalendarOff className="cs-icon" aria-hidden />
                          Heute abwesend, {absenceKindLabels[away.kind]}
                        </span>
                      )}
                    </Link>
                  </th>
                  <td className="app-desktop">{employmentLabels[one.employment]}</td>
                  <td className="app-changes">
                    {one.phone ? <PhoneLink phone={one.phone} /> : '–'}
                  </td>
                  <td className="app-desktop">{one.licenseClasses.join(', ') || '–'}</td>
                  <td className="app-desktop app-changes">
                    {one.qualifications.map(({ name }) => name).join(', ') || '–'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {(showsBlocked || blocked.length > 0) && (
        <div className="app-more-views">
          {showsBlocked ? (
            <Link href="/personal">Zum Personal</Link>
          ) : (
            <Link href="/personal?zeigen=gesperrt">Gesperrte ({blocked.length})</Link>
          )}
        </div>
      )}
    </>
  );
}

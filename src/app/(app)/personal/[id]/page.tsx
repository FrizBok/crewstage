import { ChevronRight, Clock, Pencil } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { roleNames } from '../../../../components/roles.ts';
import { employmentLabels, rateUnitLabels } from '../../../../server/audit-texts.ts';
import { formatDay, formatPeriod } from '../../../../server/dates.ts';
import { can } from '../../../../server/permissions.ts';
import { absences, crew, people } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { formatEuro } from '../../../../server/stock/amounts.ts';
import { today } from '../../../../server/today.ts';
import { PhaseStatus } from '../../auftraege/_teile/status.tsx';
import { DeadlineSection } from '../../fristen/_teile/deadline-section.tsx';
import { BackLink, Facts } from '../../lager/_teile/details.tsx';
import { AbsenceList } from '../../stunden/_teile/absence-list.tsx';
import { PhoneLink } from '../_teile/phone-link.tsx';
import { Qualifications } from '../_teile/qualifications.tsx';
import { QualificationForm } from './qualification-form.tsx';

export const metadata: Metadata = { title: 'Person' };

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('staff:read');
  const { id } = await params;
  const person = await people.get(user, id);
  if (!person) notFound();
  const [jobs, away] = await Promise.all([crew.assignments(user, id), absences.of(user, id)]);
  const day = today();
  const canManage = can(user.roles, 'staff:manage');
  const { name, roles, rateCents } = person;
  return (
    <>
      <div className="app-head">
        <BackLink href="/personal">Personal</BackLink>
        <div className="cs-bar">
          <div className="app-title">
            <h1 className="cs-title-1">{name}</h1>
            <span className="cs-muted">
              {roleNames(roles)}
              {!person.active && ', Zugang gesperrt'}
            </span>
          </div>
          <div className="cs-bar__group">
            <Link className="cs-button cs-button--secondary" href={`/stunden/person/${id}`}>
              <Clock className="cs-icon" aria-hidden />
              Stunden
            </Link>
            {canManage && (
              <Link className="cs-button cs-button--secondary" href={`/personal/${id}/bearbeiten`}>
                <Pencil className="cs-icon" aria-hidden />
                Bearbeiten
              </Link>
            )}
          </div>
        </div>
      </div>
      <div className="app-split">
        <div className="app-split__column">
          <section className="app-section">
            <h2 className="cs-title-2">Angaben</h2>
            <Facts
              items={[
                ['Beschäftigung', employmentLabels[person.employment]],
                ['Telefon', person.phone && <PhoneLink phone={person.phone} />],
                ['Führerschein', person.licenseClasses.join(', ')],
                [
                  'Adresse',
                  [person.street, [person.postalCode, person.city].filter(Boolean).join(' ')]
                    .filter(Boolean)
                    .join('\n'),
                ],
                ['Im Notfall', person.emergencyContact],
                ['Dabei seit', person.startedOn && formatDay(person.startedOn, day)],
                ['Dabei bis', person.endedOn && formatDay(person.endedOn, day)],
                [
                  'Satz',
                  rateCents !== null &&
                    `${formatEuro(rateCents)} je ${rateUnitLabels[person.rateUnit]}`,
                ],
                ['Notiz', person.note],
              ]}
            />
          </section>
          <section className="app-section">
            <h2 className="cs-title-2">Einsätze</h2>
            {jobs.length === 0 ? (
              <p className="cs-muted">Ab heute für nichts eingeplant.</p>
            ) : (
              <ul className="app-full">
                {jobs.map((one) => (
                  <li key={one.orderId}>
                    <Link className="cs-row app-row-link" href={`/auftraege/${one.orderId}`}>
                      <div className="cs-row__text app-changes">
                        <div className="cs-strong">{one.name}</div>
                        <div className="cs-small cs-muted">
                          {[
                            formatPeriod(one.startsOn, one.endsOn, day),
                            one.job,
                            one.isDriver && 'fährt',
                          ]
                            .filter(Boolean)
                            .join(', ')}
                        </div>
                      </div>
                      <PhaseStatus phase={one.status} />
                      <ChevronRight className="cs-icon" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="app-section">
            <h2 className="cs-title-2">Qualifikationen</h2>
            <Qualifications items={person.qualifications} today={day} canManage={canManage} />
          </section>
          <DeadlineSection user={user} target={{ type: 'person', id }} today={day} />
        </div>
        <div className="app-split__column">
          {canManage && (
            <section className="app-section">
              <h2 className="cs-title-2">Qualifikation eintragen</h2>
              <QualificationForm userId={id} />
            </section>
          )}
          <section className="app-section">
            <h2 className="cs-title-2">Abwesenheiten</h2>
            <AbsenceList absences={away} today={day} empty="Noch keine eingetragen." />
            <Link
              className="cs-button cs-button--secondary"
              href={`/stunden/abwesend?fuer=${id}#eintragen`}
            >
              Abwesenheit eintragen
            </Link>
          </section>
          {can(user.roles, 'users:manage') && (
            <section className="app-section">
              <Link className="cs-button cs-button--quiet" href={`/einstellungen/nutzer/${id}`}>
                Zugang und Rollen
              </Link>
            </section>
          )}
        </div>
      </div>
    </>
  );
}

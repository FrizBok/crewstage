import { TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoOutline } from '../../../../components/logo.tsx';
import { formatPeriod, formatShortDay } from '../../../../server/dates.ts';
import { absences, hours } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';
import { today } from '../../../../server/today.ts';
import { formatMinutes } from '../../werkstatt/_teile/amounts.ts';
import { absenceText } from '../_teile/absence-text.ts';
import { breakOf, Hints, spanOf } from '../_teile/entry-text.tsx';
import { HoursHeader } from '../_teile/header.tsx';
import { ApproveForm, DecideAbsence } from './forms.tsx';

export const metadata: Metadata = { title: 'Freigeben' };

export default async function ApprovePage() {
  const user = await requirePermission('hours:approve');
  const day = today();
  const [requests, people] = await Promise.all([absences.requests(user), hours.pending(user)]);
  return (
    <>
      <HoursHeader user={user} />
      {requests.length + people.length === 0 && (
        <div className="cs-empty">
          <LogoOutline />
          <h2 className="cs-title-2">Alles freigegeben</h2>
          <p className="cs-muted">
            Sobald jemand Stunden einträgt oder Urlaub beantragt, steht es hier.
          </p>
        </div>
      )}
      {requests.length > 0 && (
        <section className="app-section">
          <h2 className="cs-title-2">Anträge</h2>
          <ul className="app-pack app-full">
            {requests.map((one) => (
              <li className="cs-row" key={one.id}>
                <div className="cs-row__text app-changes">
                  <div className="cs-strong">{one.name}</div>
                  <div>{absenceText(one, day)}</div>
                  {one.note && <div className="cs-small cs-muted">{one.note}</div>}
                  {one.orders.map((order) => (
                    <div className="cs-status cs-status--warning app-note" key={order.id}>
                      <TriangleAlert className="cs-icon" aria-hidden />
                      <span>
                        Eingeplant für{' '}
                        <Link className="app-link" href={`/auftraege/${order.id}`}>
                          {order.name}
                        </Link>
                        , {formatPeriod(order.startsOn, order.endsOn, day)}
                      </span>
                    </div>
                  ))}
                </div>
                <DecideAbsence id={one.id} title={`Antrag von ${one.name}`} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {people.length > 0 && (
        <div className="app-stack">
          {people.map((person) => (
            <section className="app-section" key={person.userId}>
              <div className="cs-bar app-full">
                <h2 className="cs-title-2">{person.name}</h2>
                <span className="cs-muted">{formatMinutes(person.minutes)}</span>
              </div>
              <ApproveForm
                name={person.name}
                entries={person.days.flatMap(({ entries, hints }) =>
                  entries.map((entry, index) => ({
                    id: entry.id,
                    key: entry.key,
                    title: `${formatShortDay(entry.day, day)}, ${spanOf(entry)}`,
                    detail: [breakOf(entry), entry.purpose?.name, entry.note]
                      .filter(Boolean)
                      .join(', '),
                    minutes: formatMinutes(entry.minutes),
                    hints: index === entries.length - 1 && <Hints hints={hints} />,
                  })),
                )}
              />
            </section>
          ))}
        </div>
      )}
    </>
  );
}

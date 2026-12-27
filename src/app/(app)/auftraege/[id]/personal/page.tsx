import { CalendarOff, Check, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { absenceKindLabels } from '../../../../../server/audit-texts.ts';
import { formatPeriod } from '../../../../../server/dates.ts';
import type { CrewChoice } from '../../../../../server/orders/crew.ts';
import { crew, orders } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import { today } from '../../../../../server/today.ts';
import { BackLink } from '../../../lager/_teile/details.tsx';
import { BookOne } from '../../_teile/book-one.tsx';
import { JobForm } from './job-form.tsx';

export const metadata: Metadata = { title: 'Personal einplanen' };

export default async function PlanCrewPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission('orders:manage');
  const { id } = await params;
  const [order, choices] = await Promise.all([orders.get(user, id), crew.choices(user, id)]);
  if (!order) notFound();
  const day = today();
  return (
    <>
      <div className="app-head">
        <BackLink href={`/auftraege/${id}`}>{order.name}</BackLink>
        <div className="cs-bar">
          <h1 className="cs-title-1">Personal einplanen</h1>
          <Link className="cs-button cs-button--primary" href={`/auftraege/${id}`}>
            Fertig
          </Link>
        </div>
        <p className="cs-muted app-text">
          {formatPeriod(order.startsOn, order.endsOn, day)}. Techniker sehen den Auftrag, sobald sie
          eingeplant sind und er fest gebucht ist.
        </p>
      </div>
      {order.status === 'cancelled' && (
        <div className="cs-notice">
          <p className="cs-notice__text">
            Der Auftrag ist abgesagt. Nimm ihn wieder auf, bevor du jemanden einplanst.
          </p>
        </div>
      )}
      <ul className="app-book app-book--vehicles">
        {choices.map((one) => (
          <li className="cs-row" key={one.id}>
            <div className="cs-row__text app-changes">
              <div className="cs-strong">{one.name}</div>
              {one.qualifications.length > 0 && (
                <div className="cs-small cs-muted">{one.qualifications.join(', ')}</div>
              )}
              <Availability choice={one} today={day} />
            </div>
            <div className="app-book__side">
              <BookOne
                orderId={id}
                type="person"
                id={one.id}
                name={one.name}
                isBooked={one.isBooked}
                today={day}
              />
              {one.isBooked && (
                <JobForm orderId={id} userId={one.id} name={one.name} job={one.job} />
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function Availability({ choice, today: day }: { choice: CrewChoice; today: string }) {
  const { conflicts, absent, isBooked, isActive } = choice;
  return (
    <>
      {!isActive && <div className="cs-small app-warning">Zugang gesperrt</div>}
      {absent.map((kind) => (
        <div className="cs-status cs-status--warning app-note" key={kind}>
          <CalendarOff className="cs-icon" aria-hidden />
          <span>Abwesend, {absenceKindLabels[kind]}</span>
        </div>
      ))}
      {conflicts.map((one) => (
        <div className="cs-status cs-status--warning app-note" key={one.orderId}>
          <TriangleAlert className="cs-icon" aria-hidden />
          <span>
            {one.status === 'tentative' ? 'Vorgemerkt' : 'Eingeplant'} für {one.name},{' '}
            {formatPeriod(one.startsOn, one.endsOn, day)}
          </span>
        </div>
      ))}
      {!isBooked && isActive && absent.length + conflicts.length === 0 && (
        <span className="cs-status cs-status--done">
          <Check className="cs-icon" aria-hidden />
          Frei
        </span>
      )}
    </>
  );
}

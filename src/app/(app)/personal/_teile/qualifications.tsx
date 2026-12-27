import { FileText, RefreshCw, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { ConfirmButton } from '../../../../components/confirm.tsx';
import { formatDay } from '../../../../server/dates.ts';
import type { Qualification } from '../../../../server/staff/people.ts';
import { DueDate } from '../../fristen/_teile/due-date.tsx';
import { removeQualification } from '../actions.ts';

/** Was jemand darf und bis wann. Nachweise sieht nur, wer Personal verwaltet. */
export function Qualifications({
  items,
  today,
  canManage,
}: {
  items: Qualification[];
  today: string;
  canManage: boolean;
}) {
  if (items.length === 0) return <p className="cs-muted">Noch keine eingetragen.</p>;
  return (
    <ul className="app-pack app-full">
      {items.map((one) => (
        <li className="cs-row" key={one.id}>
          <div className="cs-row__text app-changes">
            <div className="cs-strong">{one.name}</div>
            {one.validUntil && one.state === 'overdue' ? (
              <span className="cs-status cs-status--danger">
                <TriangleAlert className="cs-icon" aria-hidden />
                Abgelaufen am {formatDay(one.validUntil, today)}
              </span>
            ) : one.validUntil ? (
              <div className="app-valid">
                <span className="cs-small cs-muted">Gültig bis</span>
                <DueDate deadline={{ dueOn: one.validUntil, state: one.state }} today={today} />
              </div>
            ) : (
              <div className="cs-small cs-muted">Läuft nicht ab</div>
            )}
          </div>
          {canManage && (
            <div className="app-row-actions">
              {one.hasProof && (
                <a
                  className="cs-button cs-button--quiet"
                  href={`/api/datei/qualifikation/${one.id}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Nachweis ansehen: ${one.name}`}
                >
                  <FileText className="cs-icon" aria-hidden />
                  <span className="app-desktop">Nachweis</span>
                </a>
              )}
              <ConfirmButton
                label="Löschen"
                question={`${one.name} löschen?`}
                confirm="Löschen"
                action={removeQualification.bind(null, one.id)}
              >
                Der Nachweis und alle früheren Verlängerungen werden mit gelöscht. Das lässt sich
                nicht rückgängig machen.
              </ConfirmButton>
              {one.deadlineId && (
                <Link
                  className="cs-button cs-button--secondary"
                  href={`/fristen/${one.deadlineId}/erledigen`}
                  aria-label={`${one.name} verlängern`}
                >
                  <RefreshCw className="cs-icon" aria-hidden />
                  <span className="app-desktop">Verlängern</span>
                </Link>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

import { Check, Hourglass, X } from 'lucide-react';
import { ConfirmButton } from '../../../../components/confirm.tsx';
import { absenceStatusLabels } from '../../../../server/audit-texts.ts';
import type { Absence, AbsenceStatus } from '../../../../server/staff/absences.ts';
import { removeAbsence } from '../actions.ts';
import { absenceText } from './absence-text.ts';

const looks: Record<AbsenceStatus, { look: string; Icon: typeof Check }> = {
  requested: { look: '', Icon: Hourglass },
  approved: { look: 'cs-status--done', Icon: Check },
  rejected: { look: 'cs-status--danger', Icon: X },
};

export function AbsenceList({
  absences,
  today,
  showName = false,
  empty,
}: {
  absences: Absence[];
  today: string;
  showName?: boolean;
  empty: string;
}) {
  if (absences.length === 0) return <p className="cs-muted">{empty}</p>;
  return (
    <ul className="app-pack app-full">
      {absences.map((one) => {
        const { look, Icon } = looks[one.status];
        const text = absenceText(one, today);
        const isRequest = one.status === 'requested';
        return (
          <li className="cs-row" key={one.id}>
            <div className="cs-row__text app-changes">
              <div className="cs-strong">{showName ? one.name : text}</div>
              {showName && <div>{text}</div>}
              {/* Krankmeldungen gelten von selbst, da gibt es keinen Stand. */}
              {one.kind !== 'sick' && (
                <span className={`cs-status ${look}`}>
                  <Icon className="cs-icon" aria-hidden />
                  {absenceStatusLabels[one.status]}
                  {one.decidedBy && ` von ${one.decidedBy}`}
                </span>
              )}
              {[one.note, one.answer].filter(Boolean).map((note) => (
                <div className="cs-small cs-muted" key={note}>
                  {note}
                </div>
              ))}
            </div>
            {(one.canDecide || isRequest) && (
              <ConfirmButton
                label={isRequest && !one.canDecide ? 'Zurückziehen' : 'Löschen'}
                question={
                  isRequest && !one.canDecide ? 'Antrag zurückziehen?' : 'Abwesenheit löschen?'
                }
                confirm={isRequest && !one.canDecide ? 'Zurückziehen' : 'Löschen'}
                action={removeAbsence.bind(null, one.id)}
              >
                {showName && `${one.name}: `}
                {text}. Das lässt sich nicht rückgängig machen.
              </ConfirmButton>
            )}
          </li>
        );
      })}
    </ul>
  );
}

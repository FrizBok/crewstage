import { CalendarClock, TriangleAlert } from 'lucide-react';
import { formatDay } from '../../../../server/dates.ts';
import type { DeadlineRow } from '../../../../server/deadlines/rows.ts';

/** Bis wann etwas erledigt sein muss. Farbe trägt nur, was jetzt dran ist. */
export function DueDate({
  deadline: { dueOn, state },
  today,
}: {
  deadline: Pick<DeadlineRow, 'dueOn' | 'state'>;
  today: string;
}) {
  const day = formatDay(dueOn, today);
  if (state === 'overdue') {
    return (
      <span className="cs-status cs-status--danger">
        <TriangleAlert className="cs-icon" aria-hidden />
        {day}, überfällig
      </span>
    );
  }
  if (state === 'due') {
    return (
      <span className="cs-status cs-status--warning">
        <CalendarClock className="cs-icon" aria-hidden />
        {dueOn === today ? 'Heute' : day}
      </span>
    );
  }
  return <span className="cs-status">{day}</span>;
}

import { CalendarClock } from 'lucide-react';
import type { Expiring as ExpiringDeadline } from '../../../../server/deadlines/rows.ts';
import { formatDay } from '../../../../server/dates.ts';

/** Fristen, die vor dem Ende eines Auftrags ablaufen. */
export function Expiring({ items, today }: { items: ExpiringDeadline[]; today: string }) {
  return items.map((one) => (
    <div className="cs-status cs-status--warning app-note" key={`${one.label}${one.dueOn}`}>
      <CalendarClock className="cs-icon" aria-hidden />
      <span>
        {one.label} {one.dueOn < today ? 'war' : 'ist'} am {formatDay(one.dueOn, today)} fällig
      </span>
    </div>
  ));
}

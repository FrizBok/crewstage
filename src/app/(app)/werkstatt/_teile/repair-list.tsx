import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { formatDay } from '../../../../server/dates.ts';
import type { RepairRow } from '../../../../server/workshop/repairs.ts';
import { effortOf } from './amounts.ts';
import { Blocked, RepairState } from './status.tsx';

/** Werkstattaufträge in einer Seitenspalte oder auf der Seite eines Teils. */
export function RepairList({
  repairs,
  today,
  canOpen,
  showTarget = false,
}: {
  repairs: RepairRow[];
  today: string;
  /** Techniker sehen, was gemeldet ist, aber nicht den Auftrag dazu. */
  canOpen: boolean;
  showTarget?: boolean;
}) {
  return (
    <ul className="app-full">
      {repairs.map((one) => {
        const content = (
          <>
            <div className="cs-row__text app-changes">
              <div className="cs-strong">{one.title}</div>
              <div className="cs-small cs-muted">
                {[
                  showTarget && one.name,
                  (showTarget || one.target.type === 'article') && one.detail,
                  one.closedOn
                    ? `abgeschlossen am ${formatDay(one.closedOn, today)}`
                    : `gemeldet am ${formatDay(one.reportedOn, today)}`,
                  effortOf(one),
                ]
                  .filter(Boolean)
                  .join(', ')}
              </div>
              <Blocked repair={one} />
            </div>
            <RepairState status={one.status} />
          </>
        );
        return (
          <li key={one.id}>
            {canOpen ? (
              <Link className="cs-row app-row-link" href={`/werkstatt/${one.id}`}>
                {content}
                <ChevronRight className="cs-icon app-desktop" aria-hidden />
              </Link>
            ) : (
              <div className="cs-row">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

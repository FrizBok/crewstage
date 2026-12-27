import { Check, TriangleAlert } from 'lucide-react';
import type { HoursEntry } from '../../../../server/staff/hours.ts';
import type { Hint } from '../../../../server/staff/worktime.ts';

const short = (time: string) => `${Number(time.slice(0, 2))}:${time.slice(3)}`;

/** „8:00 bis 16:30“ */
export const spanOf = ({ start, end, endsNextDay }: HoursEntry) =>
  end
    ? `${short(start)} bis ${short(end)}${endsNextDay ? ' am Tag danach' : ''}`
    : `ab ${short(start)}`;

export const breakOf = ({ breakMinutes }: HoursEntry) =>
  breakMinutes > 0 ? `${breakMinutes} Min. Pause` : 'ohne Pause';

const hintLabels: Record<Hint, string> = {
  break: 'Pause zu kurz',
  long: 'Mehr als 10 Stunden',
};

export function Hints({ hints }: { hints: Hint[] }) {
  return hints.map((hint) => (
    <span className="cs-status cs-status--warning app-note" key={hint}>
      <TriangleAlert className="cs-icon" aria-hidden />
      {hintLabels[hint]}
    </span>
  ));
}

export function Approval({ entry }: { entry: HoursEntry }) {
  if (entry.isRunning) return <span className="cs-status">Läuft</span>;
  if (!entry.approvedBy) return <span className="cs-status cs-muted">Offen</span>;
  return (
    <span className="cs-status cs-status--done">
      <Check className="cs-icon" aria-hidden />
      Freigegeben
    </span>
  );
}

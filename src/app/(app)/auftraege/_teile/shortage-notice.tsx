import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { formatDay } from '../../../../server/dates.ts';
import type { Shortage } from '../../../../server/orders/demand.ts';

/** „Robe Spiider: Am 7. Januar fehlen 4“ */
export const shortageText = (
  { name, day, missing }: Pick<Shortage, 'name' | 'day' | 'missing'>,
  today: string,
) => `${name}: Am ${formatDay(day, today)} ${missing === 1 ? 'fehlt 1' : `fehlen ${missing}`}`;

export function ShortageNotice({ shortages, today }: { shortages: Shortage[]; today: string }) {
  if (shortages.length === 0) return null;
  return (
    <div className="cs-notice cs-notice--danger">
      <TriangleAlert className="cs-icon" aria-hidden />
      <div className="cs-notice__text">
        <p className="cs-strong">Der Bestand ist überzogen</p>
        <ul>
          {shortages.map((one) => (
            <li key={`${one.type}${one.id}`}>{shortageText(one, today)}</li>
          ))}
        </ul>
      </div>
      <Link className="cs-button cs-button--secondary" href="/auftraege/engpaesse">
        Buchungen ansehen
      </Link>
    </div>
  );
}

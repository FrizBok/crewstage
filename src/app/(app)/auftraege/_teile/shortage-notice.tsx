import { TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { formatDay } from '../../../../server/dates.ts';
import type { Shortage } from '../../../../server/orders/demand.ts';

/** „Robe Spiider: Am 7. Januar fehlen 4“ */
export function shortageText(
  { type, name, day, missing, capacity }: Omit<Shortage, 'id'>,
  today: string,
): string {
  const on = `${name}: Am ${formatDay(day, today)}`;
  if (type === 'person') return `${on} nicht frei`;
  if (type !== 'vehicle') return `${on} ${missing === 1 ? 'fehlt 1' : `fehlen ${missing}`}`;
  return `${on} ${capacity === 0 ? 'nicht einsatzbereit' : 'doppelt gebucht'}`;
}

export function ShortageNotice({ shortages, today }: { shortages: Shortage[]; today: string }) {
  if (shortages.length === 0) return null;
  const has = (...types: Shortage['type'][]) => shortages.some((one) => types.includes(one.type));
  return (
    <div className="cs-notice cs-notice--danger">
      <TriangleAlert className="cs-icon" aria-hidden />
      <div className="cs-notice__text">
        <p className="cs-strong">
          {has('article', 'case')
            ? 'Der Bestand ist überzogen'
            : !has('person')
              ? 'Ein Fahrzeug ist nicht frei'
              : has('vehicle')
                ? 'Personal und Fahrzeuge sind nicht frei'
                : 'Jemand vom Personal ist nicht frei'}
        </p>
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

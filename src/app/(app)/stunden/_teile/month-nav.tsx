import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { addMonths, formatMonth } from '../../../../server/dates.ts';
import { isMonth } from '../../../../server/staff/hours.ts';

/** Der Monat aus der Adresse, sonst der aktuelle. */
export const monthFrom = (value: string | string[] | undefined, today: string) =>
  typeof value === 'string' && isMonth(value) ? value : today.slice(0, 7);

/** Blättert monatsweise, höchstens bis zum aktuellen. */
export function MonthNav({ month, today }: { month: string; today: string }) {
  const step = (count: number) => addMonths(`${month}-01`, count).slice(0, 7);
  const isLatest = month >= today.slice(0, 7);
  return (
    <nav className="app-month" aria-label="Monat">
      <Link
        className="cs-button cs-button--secondary cs-button--icon"
        href={{ query: { monat: step(-1) } }}
        aria-label={formatMonth(step(-1))}
        scroll={false}
      >
        <ChevronLeft className="cs-icon" aria-hidden />
      </Link>
      <h2 className="cs-title-2">{formatMonth(month)}</h2>
      {!isLatest && (
        <Link
          className="cs-button cs-button--secondary cs-button--icon"
          href={{ query: { monat: step(1) } }}
          aria-label={formatMonth(step(1))}
          scroll={false}
        >
          <ChevronRight className="cs-icon" aria-hidden />
        </Link>
      )}
    </nav>
  );
}

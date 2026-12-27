import type { CSSProperties } from 'react';
import { addDays, dayOfMonth, formatDay, shortWeekday } from '../../../../server/dates.ts';

/** So viele Tage passen am großen Bildschirm nebeneinander. */
export const dayCount = 14;

export const daysFrom = (from: string) =>
  Array.from({ length: dayCount }, (_, index) => addDays(from, index));

/** Freie Stückzahl an einem Tag. Unter null fehlt etwas. */
export function Free({ count, capacity }: { count: number; capacity: number }) {
  const look = count < 0 ? 'cs-free--over' : count === 0 ? 'cs-free--none' : '';
  const share = capacity > 0 ? Math.max(0, count / capacity) * 100 : 0;
  return (
    <span className={`cs-free ${look}`} style={{ '--free': `${share}%` } as CSSProperties}>
      {count < 0 ? `−${-count}` : count.toLocaleString('de-DE')}
      <i />
    </span>
  );
}

export function DayHead({ day }: { day: string }) {
  return (
    <th scope="col" className="cs-day" aria-label={formatDay(day, day)}>
      {shortWeekday(day)}
      <br />
      {dayOfMonth(day)}
    </th>
  );
}

/** Die nächsten Tage für ein einzelnes Material. */
export function FreeStrip({
  from,
  capacity,
  free,
}: {
  from: string;
  capacity: number;
  free: number[];
}) {
  return (
    <div className="cs-scroll app-full">
      <table className="cs-table app-free app-free--single">
        <thead>
          <tr>
            {daysFrom(from).map((day) => (
              <DayHead key={day} day={day} />
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {free.map((count, index) => (
              <td className="cs-day" key={index}>
                <Free count={count} capacity={capacity} />
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

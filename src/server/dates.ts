import { InputError, optionalText } from './input.ts';

/*
 * Kalendertage als JJJJ-MM-TT und Uhrzeiten als HH:MM, so wie Datumsfelder sie liefern. Tage sind als
 * Text vergleichbar. Gerechnet wird in UTC, damit die Sommerzeit keinen Tag verschluckt.
 */

const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);

export function addDays(day: string, count: number): string {
  const date = utc(day);
  date.setUTCDate(date.getUTCDate() + count);
  return iso(date);
}

/** Derselbe Tag so viele Monate später. Gibt es ihn dort nicht, gilt der letzte des Monats. */
export function addMonths(day: string, count: number): string {
  const date = utc(day);
  const wanted = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + count, 1);
  return iso(new Date(Math.min(date.getTime() + (wanted - 1) * 86_400_000, lastOf(date))));
}

export const endOfMonth = (day: string) => iso(new Date(lastOf(utc(day))));

const lastOf = (date: Date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0);

/** Zahl der Kalendertage, erster und letzter eingeschlossen. */
export const daysIn = (from: string, to: string) =>
  Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000) + 1;

export const laterDay = (a: string, b: string) => (a > b ? a : b);

/** Leere Eingabe ergibt null. */
export function calendarDay(field: string, value: unknown): string | null {
  const text = optionalText(field, value);
  if (!text) return null;
  const date = utc(text);
  const isReal = !Number.isNaN(date.getTime()) && iso(date) === text;
  if (!isReal || date.getUTCFullYear() < 1950 || date.getUTCFullYear() > 2200) {
    throw new InputError(field, 'Wähl ein gültiges Datum.');
  }
  return text;
}

export function clockTime(field: string, value: unknown): string {
  const text = optionalText(field, value);
  // Manche Browser schicken Sekunden mit.
  const time = /^([01]\d|2[0-3]):[0-5]\d(?=$|:\d\d$)/.exec(text)?.[0];
  if (!time) throw new InputError(field, 'Trag eine Uhrzeit ein, zum Beispiel 08:00.');
  return time;
}

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', ...options });
  return (day: string) => formatter.format(utc(day));
};
const dayAndMonth = format({ day: 'numeric', month: 'long' });
const withYear = format({ day: 'numeric', month: 'long', year: 'numeric' });
const weekday = format({ weekday: 'long' });
export const shortWeekday = format({ weekday: 'short' });
export const dayOfMonth = (day: string) => `${Number(day.slice(8))}.`;

/** „7. Januar“, mit Jahr nur, wenn es nicht das des Bezugstags ist. */
export const formatDay = (day: string, reference: string) =>
  day.slice(0, 4) === reference.slice(0, 4) ? dayAndMonth(day) : withYear(day);

/** „Do, 7. Januar“ */
export const formatShortDay = (day: string, reference: string) =>
  `${shortWeekday(day)}, ${formatDay(day, reference)}`;

const monthAndYear = format({ month: 'long', year: 'numeric' });
/** „Januar 2027“ für JJJJ-MM */
export const formatMonth = (month: string) => monthAndYear(`${month}-01`);

/** „Donnerstag, 7. Januar, 6:30 Uhr“ */
export const formatMoment = (day: string, time: string, reference: string) =>
  `${weekday(day)}, ${formatDay(day, reference)}, ${formatTime(time)}`;

export const formatTime = (time: string) => `${Number(time.slice(0, 2))}:${time.slice(3, 5)} Uhr`;

/** „7. bis 10. Januar“, „30. Januar bis 2. Februar“ oder nur „7. Januar“ */
export function formatPeriod(from: string, to: string, reference: string): string {
  if (from === to) return formatDay(from, reference);
  const first =
    from.slice(0, 7) === to.slice(0, 7)
      ? dayOfMonth(from)
      : from.slice(0, 4) === to.slice(0, 4)
        ? dayAndMonth(from)
        : withYear(from);
  return `${first} bis ${formatDay(to, reference)}`;
}

import { timeZone } from '../audit.ts';
import { addDays, daysIn, endOfMonth } from '../dates.ts';

/*
 * Reine Rechnung mit Arbeitszeiten und Abwesenheiten. Regeln: docs/plaene/phase-6-personal.md
 */

export interface Period {
  startedAt: Date;
  endedAt: Date;
}
export interface Work extends Period {
  breakMinutes: number;
}

const minute = 60_000;
const local = new Intl.DateTimeFormat('sv-SE', {
  timeZone,
  dateStyle: 'short',
  timeStyle: 'short',
});

/** Tag und Uhrzeit in Deutschland als „2027-01-04 08:00“. */
const localTime = (date: Date) => local.format(date);
export const dayOf = (date: Date) => localTime(date).slice(0, 10);
export const timeOf = (date: Date) => localTime(date).slice(11);

/** Sekunden zählen nirgends, sonst stünde neben „8:00 bis 12:00“ eine Dauer von 3:59. */
export const wholeMinute = (date: Date) => new Date(Math.floor(date.getTime() / minute) * minute);

/**
 * Der Zeitpunkt, an dem in Deutschland diese Uhrzeit ist. Gibt es sie zweimal, gilt die erste; fällt
 * sie bei der Umstellung auf die Sommerzeit aus, gilt die Uhrzeit eine Stunde später.
 */
export function instantAt(day: string, time: string): Date {
  const asUtc = Date.parse(`${day}T${time}:00Z`);
  const [summer, winter] = [2, 1].map((hours) => new Date(asUtc - hours * 60 * minute));
  return localTime(summer!) === `${day} ${time}` ? summer! : winter!;
}

/** Liegt das Ende nicht nach dem Beginn, ist der nächste Tag gemeint. */
export const entryPeriod = (day: string, start: string, end: string): Period => ({
  startedAt: instantAt(day, start),
  endedAt: instantAt(end > start ? day : addDays(day, 1), end),
});

export const minutesBetween = (from: Date, to: Date) =>
  Math.floor((to.getTime() - from.getTime()) / minute);

export const workedMinutes = ({ startedAt, endedAt, breakMinutes }: Work) =>
  minutesBetween(startedAt, endedAt) - breakMinutes;

/** break: Pause fehlt oder ist zu kurz. long: mehr als 10 Stunden gearbeitet. */
export type Hint = 'break' | 'long';

/** Prüft die Einträge eines Tages, Pausen nach § 4 und Höchstdauer nach § 3 ArbZG. */
export function dayHints(entries: Work[]): Hint[] {
  const sorted = entries.toSorted((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  const worked = sorted.reduce((sum, entry) => sum + workedMinutes(entry), 0);
  const pause = sorted.reduce((sum, entry, index) => {
    const next = sorted[index + 1];
    const gap = next ? minutesBetween(entry.endedAt, next.startedAt) : 0;
    return sum + entry.breakMinutes + (gap >= 15 ? gap : 0);
  }, 0);
  const needed = worked > 9 * 60 ? 45 : worked > 6 * 60 ? 30 : 0;
  return [
    ...(pause < needed ? (['break'] as const) : []),
    ...(worked > 10 * 60 ? (['long'] as const) : []),
  ];
}

export interface Absent {
  kind: 'vacation' | 'sick' | 'other';
  startsOn: string;
  endsOn: string;
}

const isWeekday = (day: string) => ![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

/** Zahl der Tage von Montag bis Freitag, beide Enden eingeschlossen. */
export const weekdaysIn = (from: string, to: string) =>
  Array.from({ length: daysIn(from, to) }, (_, i) => addDays(from, i)).filter(isWeekday).length;

/** Abwesende Arbeitstage eines Monats (JJJJ-MM), Montag bis Freitag. Jeder Tag zählt einmal. */
export function absenceDays(absences: Absent[], month: string): Record<Absent['kind'], number> {
  const days = { vacation: 0, sick: 0, other: 0 };
  const last = endOfMonth(`${month}-01`);
  for (let day = `${month}-01`; day <= last; day = addDays(day, 1)) {
    if (!isWeekday(day)) continue;
    const kinds = absences
      .filter((one) => one.startsOn <= day && day <= one.endsOn)
      .map((one) => one.kind);
    const kind = (['sick', 'vacation', 'other'] as const).find((one) => kinds.includes(one));
    if (kind) days[kind] += 1;
  }
  return days;
}

/** Was eine Klasse einschließt, nach § 6 FeV. */
const included: Record<string, string[]> = {
  B: ['B'],
  B96: ['B', 'B96'],
  BE: ['B', 'B96', 'BE'],
  C1: ['B', 'C1'],
  C1E: ['B', 'B96', 'BE', 'C1', 'C1E'],
  C: ['B', 'C1', 'C'],
  CE: ['B', 'B96', 'BE', 'C1', 'C1E', 'C', 'CE'],
};

/** Darf jemand mit diesen Klassen ein Fahrzeug fahren, das needed verlangt? */
export const coversLicense = (classes: string[], needed: string) =>
  !needed || classes.some((one) => included[one]?.includes(needed));

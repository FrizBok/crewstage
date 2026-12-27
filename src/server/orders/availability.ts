import { addDays, laterDay } from '../dates.ts';

/*
 * Reine Rechnung: Was wird an welchem Tag gebraucht? Eine Sache ist ein Material oder etwas, das selbst als
 * ein Stück zählt: ein Case, ein Fahrzeug oder eine Person. Regeln: docs/plaene/phase-3-auftraege.md
 */

export type ItemType = 'article' | 'case' | 'vehicle' | 'person';
export const itemKey = (type: ItemType, id: string) => `${type}:${id}`;

/** Ein Auftrag braucht so viel von einer Sache, beide Tage eingeschlossen. */
export interface Demand {
  /** null: kein Auftrag, sondern eine Abwesenheit. */
  orderId: string | null;
  item: string;
  amount: number;
  from: string;
  /** null: auf unbestimmte Zeit, weil es überfällig ist. */
  to: string | null;
}

/** Was von einer Sache an einem Auftrag hängt. */
export interface OrderItem {
  orderId: string;
  item: string;
  startsOn: string;
  endsOn: string;
  booked: number;
  /** Unterwegs und einsatzbereit. */
  out: number;
  /** Unterwegs, aber inzwischen defekt oder ausgemustert, also nicht mehr im Bestand. */
  brokenOut: number;
  /** Davon ist schon etwas zurück oder verloren. */
  isSettling: boolean;
}

export function demandsOf(row: OrderItem, today: string): Demand[] {
  const { orderId, item, startsOn, endsOn, booked, out, brokenOut, isSettling } = row;
  const part = (amount: number, from: string, to: string | null): Demand[] =>
    amount > 0 ? [{ orderId, item, amount, from, to }] : [];
  if (endsOn < today) return part(out, today, null);
  return [
    // Schon vor dem ersten Tag geladen.
    ...(startsOn > today ? part(out, today, addDays(startsOn, -1)) : []),
    // Mit der ersten Rückgabe steht fest, dass nichts mehr dazukommt.
    ...part(isSettling ? out : Math.max(booked - brokenOut, out), startsOn, endsOn),
  ];
}

const covers = (demand: Demand, day: string) =>
  demand.from <= day && (demand.to === null || day <= demand.to);

export const demandOn = (demands: Demand[], day: string) =>
  demands.reduce((sum, demand) => sum + (covers(demand, day) ? demand.amount : 0), 0);

/** Der erste Tag mit dem größten Bedarf. Ein Höchststand beginnt immer dort, wo ein Bedarf beginnt. */
export function peak(
  demands: Demand[],
  from: string,
  to: string | null,
): { day: string; amount: number } {
  const isWithin = (day: string) => day >= from && (to === null || day <= to);
  const days = isWithin(from)
    ? [...new Set([from, ...demands.map((demand) => laterDay(demand.from, from))])]
        .filter(isWithin)
        .sort()
    : [];
  return days.reduce(
    (highest, day) => {
      const amount = demandOn(demands, day);
      return amount > highest.amount ? { day, amount } : highest;
    },
    { day: from, amount: 0 },
  );
}

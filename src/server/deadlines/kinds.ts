import type { deadlineKind } from '../../db/schema.ts';

/*
 * Arten von Fristen. Die Abstände sind Vorschläge für das Formular; was wirklich gilt, hängt von
 * Fahrzeug, Einsatz und Gefährdungsbeurteilung ab. Quellen: docs/plaene/phase-4-fuhrpark.md und
 * phase-6-personal.md
 */

export type DeadlineKind = (typeof deadlineKind.enumValues)[number];
export type DeadlineTarget = 'vehicle' | 'device' | 'article' | 'person';

export interface KindInfo {
  label: string;
  /** Woran die Frist hängen kann. */
  on: 'vehicle' | 'stock' | 'both' | 'person';
  /** Üblicher Abstand in Monaten. null: einmalig. */
  months: number | null;
  /** Hat ein Ergebnis und einen Prüfer. Abgelaufen heißt dann: nicht mehr benutzen. */
  isInspection: boolean;
  /** Gilt bis zum letzten Tag des Monats, wie auf der Plakette. */
  endsWithMonth?: boolean;
  /** Ein Vertrag, für den in der Werkstatt nichts zu tun ist. */
  isContract?: boolean;
}

export const deadlineKinds: Record<DeadlineKind, KindInfo> = {
  hu: {
    label: 'Hauptuntersuchung',
    on: 'vehicle',
    months: 24,
    isInspection: true,
    endsWithMonth: true,
  },
  sp: {
    label: 'Sicherheitsprüfung',
    on: 'vehicle',
    months: 6,
    isInspection: true,
    endsWithMonth: true,
  },
  uvv: { label: 'UVV-Prüfung', on: 'vehicle', months: 12, isInspection: true },
  service: { label: 'Inspektion', on: 'vehicle', months: 12, isInspection: false },
  tires: { label: 'Reifenwechsel', on: 'vehicle', months: 6, isInspection: false },
  insurance: {
    label: 'Versicherung',
    on: 'vehicle',
    months: 12,
    isInspection: false,
    isContract: true,
  },
  leasing_end: {
    label: 'Leasingende',
    on: 'vehicle',
    months: null,
    isInspection: false,
    isContract: true,
  },
  rental_end: {
    label: 'Mietende',
    on: 'vehicle',
    months: null,
    isInspection: false,
    isContract: true,
  },
  electrical: { label: 'Elektrische Prüfung', on: 'stock', months: 12, isInspection: true },
  rigging: {
    label: 'Prüfung von Anschlagmitteln und Hebezeugen',
    on: 'stock',
    months: 12,
    isInspection: true,
  },
  maintenance: { label: 'Wartung', on: 'stock', months: 12, isInspection: false },
  other: { label: 'Etwas anderes', on: 'both', months: 12, isInspection: true },
  license_check: {
    label: 'Führerscheinkontrolle',
    on: 'person',
    months: 6,
    isInspection: false,
  },
  briefing: { label: 'Unterweisung', on: 'person', months: 12, isInspection: false },
  // Heißt wie die Qualifikation und entsteht nur mit ihr.
  certificate: { label: 'Qualifikation', on: 'person', months: null, isInspection: false },
};

export const kindsFor = (target: DeadlineTarget): DeadlineKind[] =>
  (Object.keys(deadlineKinds) as DeadlineKind[]).filter((kind) => {
    const { on } = deadlineKinds[kind];
    if (target === 'person') return on === 'person' && kind !== 'certificate';
    return on === 'both' || on === (target === 'vehicle' ? 'vehicle' : 'stock');
  });

/** So heißt eine Frist überall. */
export const deadlineLabel = ({ kind, title }: { kind: DeadlineKind; title: string }) =>
  title || deadlineKinds[kind].label;

/** Lkw müssen jedes Jahr zur Hauptuntersuchung, alles andere meist alle zwei. */
export const usualMonths = (kind: DeadlineKind, vehicleKind?: string) =>
  kind === 'hu' && vehicleKind === 'truck' ? 12 : deadlineKinds[kind].months;

export type DeadlineState = 'overdue' | 'due' | 'ok';

/** Am Fälligkeitstag selbst ist noch nichts versäumt. */
export function stateOf(
  { dueOn, remindFrom }: { dueOn: string; remindFrom: string },
  today: string,
): DeadlineState {
  if (dueOn < today) return 'overdue';
  return remindFrom <= today ? 'due' : 'ok';
}

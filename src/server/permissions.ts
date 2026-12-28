import type { userRole } from '../db/schema.ts';

export type Role = (typeof userRole.enumValues)[number];

/** Jedes Modul ergänzt hier seine eigenen Rechte. */
const permissions = {
  'company:update': ['chef'],
  'mail:manage': ['chef'],
  'users:read': ['chef', 'buero'],
  'users:manage': ['chef'],
  'audit:read': ['chef'],
  'stock:read': ['chef', 'buero', 'lager', 'techniker'],
  'stock:manage': ['chef', 'lager'],
  /** Mietpreise sehen und ändern. */
  'prices:manage': ['chef', 'buero'],
  /** Anschaffungswerte sehen und ändern. */
  'purchase:manage': ['chef'],
  /** Eigene Einsätze und ihre Packlisten sehen, also fest gebuchte Aufträge, für die man eingeplant ist. */
  'orders:read': ['chef', 'buero', 'lager', 'techniker'],
  /** Dazu alle anderen Aufträge, auch Vorgemerktes und Abgesagtes, und Engpässe. */
  'orders:read-all': ['chef', 'buero', 'lager'],
  'orders:manage': ['chef', 'buero'],
  /** Laden, zurücknehmen und als verloren ausbuchen. */
  'orders:load': ['chef', 'lager'],
  'customers:manage': ['chef', 'buero'],
  /** Fahrzeuge mit ihren Papieren sehen. */
  'fleet:read': ['chef', 'buero', 'lager'],
  'fleet:manage': ['chef', 'lager'],
  /** Kilometer, Tankbelege und laufende Kosten sehen und eintragen. */
  'fleet:costs': ['chef', 'buero', 'lager'],
  /** Die Fristenliste und Prüfberichte sehen. */
  'deadlines:read': ['chef', 'buero', 'lager'],
  'deadlines:manage': ['chef', 'lager'],
  /** Einen Defekt oder Schaden melden. */
  'repairs:report': ['chef', 'buero', 'lager', 'techniker'],
  /** Werkstattaufträge mit Fotos, Zeiten und Kosten sehen. */
  'repairs:read': ['chef', 'buero', 'lager'],
  /** Zeiten, Ersatzteile und Rechnungen eintragen. */
  'repairs:costs': ['chef', 'buero', 'lager'],
  'repairs:manage': ['chef', 'lager'],
  /** Eigene Stunden eintragen, Urlaub beantragen, krankmelden. */
  'hours:own': ['chef', 'buero', 'lager', 'techniker'],
  /** Stunden und Abwesenheiten aller sehen. Für wen man entscheidet: src/server/staff/shared.ts */
  'hours:approve': ['chef', 'buero'],
  /** Personal mit Telefon, Qualifikationen und Fristen sehen. */
  'staff:read': ['chef', 'buero'],
  /** Personalangaben ändern, dazu Anschrift, Notfallkontakt, Satz und Nachweise sehen. */
  'staff:manage': ['chef'],
  /** Angebote und Auftragsbestätigungen. */
  'quotes:manage': ['chef', 'buero'],
  /** Lieferscheine, ohne Preise, aber mit der Anschrift des Kunden. */
  'deliveries:manage': ['chef', 'buero', 'lager'],
  /** Vorlagen und Nummernkreise der Belege. */
  'templates:manage': ['chef'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof permissions;

/** Wer mehrere Rollen hat, darf alles, was eine davon darf. */
export function can(roles: readonly Role[], permission: Permission): boolean {
  return roles.some((role) => (permissions[permission] as readonly Role[]).includes(role));
}

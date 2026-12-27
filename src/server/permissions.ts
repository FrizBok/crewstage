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
  /** Fest gebuchte Aufträge und ihre Packlisten sehen. */
  'orders:read': ['chef', 'buero', 'lager', 'techniker'],
  /** Dazu Vorgemerktes, Abgesagtes und Engpässe. */
  'orders:read-all': ['chef', 'buero', 'lager'],
  'orders:manage': ['chef', 'buero'],
  /** Laden, zurücknehmen und als verloren ausbuchen. */
  'orders:load': ['chef', 'lager'],
  'customers:manage': ['chef', 'buero'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof permissions;

/** Wer mehrere Rollen hat, darf alles, was eine davon darf. */
export function can(roles: readonly Role[], permission: Permission): boolean {
  return roles.some((role) => (permissions[permission] as readonly Role[]).includes(role));
}

import type { userRole } from '../db/schema.ts';

export type Role = (typeof userRole.enumValues)[number];

/** Rechte von Phase 1. Jedes Modul ergänzt hier seine eigenen. */
const permissions = {
  'company:update': ['chef'],
  'mail:manage': ['chef'],
  'users:read': ['chef', 'buero'],
  'users:manage': ['chef'],
  'audit:read': ['chef'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof permissions;

export function can(role: Role, permission: Permission): boolean {
  return (permissions[permission] as readonly Role[]).includes(role);
}

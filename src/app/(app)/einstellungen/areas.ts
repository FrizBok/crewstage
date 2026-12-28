import type { Permission } from '../../../server/permissions.ts';

export const settingsAreas: { href: string; label: string; permission: Permission }[] = [
  { href: '/einstellungen/nutzer', label: 'Nutzer', permission: 'users:read' },
  { href: '/einstellungen/firma', label: 'Firma', permission: 'company:update' },
  { href: '/einstellungen/belege', label: 'Belege', permission: 'company:update' },
  { href: '/einstellungen/e-mail', label: 'E-Mail', permission: 'mail:manage' },
  { href: '/einstellungen/protokoll', label: 'Protokoll', permission: 'audit:read' },
];

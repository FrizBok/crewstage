import { expect, it } from 'vitest';
import { userRole } from '../src/db/schema.ts';
import { can, type Permission } from '../src/server/permissions.ts';

it.each<[Permission, string[]]>([
  ['company:update', ['chef']],
  ['mail:manage', ['chef']],
  ['users:read', ['chef', 'buero']],
  ['users:manage', ['chef']],
  ['audit:read', ['chef']],
  ['stock:read', ['chef', 'buero', 'lager', 'techniker']],
  ['stock:manage', ['chef', 'lager']],
  ['prices:manage', ['chef', 'buero']],
  ['purchase:manage', ['chef']],
  ['fleet:read', ['chef', 'buero', 'lager']],
  ['fleet:manage', ['chef', 'lager']],
  ['fleet:costs', ['chef', 'buero', 'lager']],
  ['deadlines:read', ['chef', 'buero', 'lager']],
  ['deadlines:manage', ['chef', 'lager']],
  ['repairs:report', ['chef', 'buero', 'lager', 'techniker']],
  ['repairs:read', ['chef', 'buero', 'lager']],
  ['repairs:costs', ['chef', 'buero', 'lager']],
  ['repairs:manage', ['chef', 'lager']],
  ['hours:own', ['chef', 'buero', 'lager', 'techniker']],
  ['hours:approve', ['chef', 'buero']],
  ['staff:read', ['chef', 'buero']],
  ['staff:manage', ['chef']],
  ['quotes:manage', ['chef', 'buero']],
  ['deliveries:manage', ['chef', 'buero', 'lager']],
  ['templates:manage', ['chef']],
])('%s dürfen nur %j', (permission, allowed) => {
  expect(userRole.enumValues.filter((role) => can([role], permission))).toEqual(allowed);
});

it('zählt die Rechte mehrerer Rollen zusammen', () => {
  expect(can(['buero'], 'stock:manage')).toBe(false);
  expect(can(['buero', 'lager'], 'stock:manage')).toBe(true);
  expect(can(['buero', 'lager'], 'prices:manage')).toBe(true);
  expect(can(['buero', 'lager'], 'users:manage')).toBe(false);
  expect(can([], 'stock:read')).toBe(false);
});

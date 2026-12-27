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
])('%s dürfen nur %j', (permission, allowed) => {
  expect(userRole.enumValues.filter((role) => can(role, permission))).toEqual(allowed);
});

import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { createCompany } from '../../src/db/company.ts';
import { connectionConfig } from '../../src/db/config.ts';

export const ownerPool = () => new Pool({ ...connectionConfig('owner'), max: 2 });
export const appPool = (max = 5) => new Pool({ ...connectionConfig('app'), max });
export const authPool = () => new Pool({ ...connectionConfig('auth'), max: 5 });

export function newCompany(owner: Pool, name = 'Testfirma') {
  return createCompany(owner, {
    name,
    chefName: `Chef von ${name}`,
    chefEmail: `${randomUUID()}@example.com`,
  });
}

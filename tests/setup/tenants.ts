import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { connectionConfig } from '../../src/db/config.ts';
import { companies, users } from '../../src/db/schema.ts';
import { createWithTenant } from '../../src/db/tenant.ts';
import type { Auth } from '../../src/server/auth.ts';
import type { Role } from '../../src/server/permissions.ts';
import type { Actor } from '../../src/server/stock/shared.ts';

export const ownerPool = () => new Pool({ ...connectionConfig('owner'), max: 2 });
export const appPool = (max = 5) => new Pool({ ...connectionConfig('app'), max });
export const authPool = () => new Pool({ ...connectionConfig('auth'), max: 5 });

/** Firma mit Chef, direkt in der Datenbank. In CrewStage geht das nur über den Betreiber. */
export async function newCompany(
  owner: Pool,
  name = 'Testfirma',
  chefEmail = `${randomUUID()}@example.com`,
): Promise<{ companyId: string; userId: string }> {
  const companyId = randomUUID();
  const userId = randomUUID();
  await createWithTenant(owner)({ companyId, userId: null }, async (tx) => {
    await tx.insert(companies).values({ id: companyId, name });
    await tx.insert(users).values({
      id: userId,
      companyId,
      name: `Chef von ${name}`,
      email: chefEmail,
      roles: ['chef'],
    });
  });
  return { companyId, userId };
}

/** Noch jemand in der Firma, mit eigener Kennung. */
export async function newMember(
  owner: Pool,
  companyId: string,
  name: string,
  roles: Role[],
): Promise<Actor & { name: string }> {
  const id = randomUUID();
  await createWithTenant(owner)({ companyId, userId: null }, (tx) =>
    tx.insert(users).values({ id, companyId, name, email: `${id}@example.com`, roles }),
  );
  return { id, companyId, roles, name };
}

export const testPassword = 'Traverse und Käse 42';

/** Nimmt einen Passwort-Link an und liefert die Sitzung dazu. */
export async function acceptLink(auth: Auth, link: string) {
  const token = (await auth.redeemPasswordLink(link, testPassword))!;
  return { token, session: (await auth.session(token))! };
}

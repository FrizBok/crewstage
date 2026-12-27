import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { companies, users } from './schema.ts';
import { createWithTenant } from './tenant.ts';

export interface NewCompany {
  name: string;
  chefName: string;
  chefEmail: string;
}

/** Legt eine Firma mit ihrem ersten Chef an. Braucht den Login "owner"; die Anwendung darf das nicht. */
export async function createCompany(
  ownerPool: Pool,
  input: NewCompany,
): Promise<{ companyId: string; userId: string }> {
  const companyId = randomUUID();
  const userId = randomUUID();
  await createWithTenant(ownerPool)({ companyId, userId: null }, async (tx) => {
    await tx.insert(companies).values({ id: companyId, name: input.name });
    await tx.insert(users).values({
      id: userId,
      companyId,
      name: input.chefName,
      email: input.chefEmail.trim().toLowerCase(),
      role: 'chef',
    });
  });
  return { companyId, userId };
}

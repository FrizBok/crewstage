import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWithTenant } from '../src/db/tenant.ts';
import { createAuditService } from '../src/server/audit.ts';
import { auditTitle } from '../src/server/audit-texts.ts';
import { type Auth, createAuth, type CurrentUser } from '../src/server/auth.ts';
import { createCompaniesService } from '../src/server/companies.ts';
import { createUserService } from '../src/server/users.ts';
import { appPool, authPool, newCompany, ownerPool } from './setup/tenants.ts';

const password = 'Traverse und Käse 42';
let owner: Pool;
let app: Pool;
let authDb: Pool;
let auth: Auth;
let companies: ReturnType<typeof createCompaniesService>;
let operator: CurrentUser;
let otherChef: CurrentUser;

beforeAll(async () => {
  owner = ownerPool();
  app = appPool();
  authDb = authPool();
  auth = createAuth(() => authDb);
  companies = createCompaniesService({ getPool: () => authDb, auth });
  const { userId } = await newCompany(owner, 'Betreiberfirma');
  await auth.makeOperator(userId);
  operator = await signIn((await auth.createPasswordLink(userId)).token);
  const other = await newCompany(owner, 'Andere Firma');
  otherChef = await signIn((await auth.createPasswordLink(other.userId)).token);
});
afterAll(() => Promise.all([owner.end(), app.end(), authDb.end()]));

async function signIn(link: string): Promise<CurrentUser> {
  const token = await auth.redeemPasswordLink(link, password);
  return (await auth.currentUser(token!))!;
}

const newInput = (company = 'Neue Firma') => ({
  company,
  name: 'Robin Neu',
  email: `${crypto.randomUUID()}@Example.com`,
});
const find = async (name: string) =>
  (await companies.list(operator)).find((company) => company.name === name);

describe('Der Betreiber', () => {
  it('legt eine Firma an, deren Chef nur die eigene Firma sieht', async () => {
    const input = newInput('Klangwerk');
    const { token } = await companies.create(operator, input);
    expect(await find('Klangwerk')).toMatchObject({
      chef: { name: 'Robin Neu', email: input.email.toLowerCase() },
      isActive: false,
    });

    const chef = await signIn(token);
    expect(chef).toMatchObject({ role: 'chef', isOperator: false });
    expect(chef.companyId).not.toBe(operator.companyId);
    expect(await find('Klangwerk')).toMatchObject({ isActive: true });

    const withTenant = createWithTenant(app);
    expect(await createUserService({ withTenant, auth }).list(chef)).toHaveLength(1);
    const { entries } = await createAuditService({ withTenant }).list(
      { companyId: chef.companyId, userId: chef.id },
      {},
    );
    expect(entries.map(auditTitle).sort()).toEqual([
      'Der Betreiber von CrewStage hat den Nutzer Robin Neu angelegt',
      'Der Betreiber von CrewStage hat die Firmendaten angelegt',
    ]);
  });

  it('erneuert die Einladung nur, bis sie angenommen ist', async () => {
    const { token: first } = await companies.create(operator, newInput('Lichtblick'));
    const { id } = (await find('Lichtblick'))!;
    const { token: second } = await companies.renewInvitation(operator, id);
    expect(await auth.findPasswordLink(first)).toBeNull();
    await signIn(second);
    await expect(companies.renewInvitation(operator, id)).rejects.toThrow('schon angenommen');
  });

  it('bekommt bei vergebener E-Mail eine Meldung, und es bleibt keine halbe Firma zurück', async () => {
    await expect(
      companies.create(operator, { ...newInput('Doppelt'), email: otherChef.email }),
    ).rejects.toMatchObject({ field: 'email' });
    expect(await find('Doppelt')).toBeUndefined();
  });

  it.each([
    ['company', { company: ' ' }],
    ['name', { name: '' }],
    ['email', { email: 'keine Adresse' }],
  ])('bekommt bei fehlender Angabe eine Meldung am Feld %s', async (field, wrong) => {
    await expect(companies.create(operator, { ...newInput(), ...wrong })).rejects.toMatchObject({
      field,
    });
  });
});

describe('Alle anderen', () => {
  it('sehen keine Firmen und legen keine an', async () => {
    await expect(companies.list(otherChef)).rejects.toThrow('nur der Betreiber');
    await expect(companies.create(otherChef, newInput())).rejects.toThrow('nur der Betreiber');
    await expect(companies.renewInvitation(otherChef, operator.companyId)).rejects.toThrow(
      'nur der Betreiber',
    );
  });

  it('scheitern auch an der Datenbank', async () => {
    const statement = "select app.create_company($1, 'X', 'Y', 'z@example.com')";
    await expect(authDb.query(statement, [otherChef.id])).rejects.toThrow('Nur ein Betreiber');
    await expect(app.query(statement, [operator.id])).rejects.toThrow('permission denied');
  });
});

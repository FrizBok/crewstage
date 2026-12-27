import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWithTenant } from '../src/db/tenant.ts';
import { createAuditService } from '../src/server/audit.ts';
import { auditTitle } from '../src/server/audit-texts.ts';
import { type Auth, createAuth, type Operator } from '../src/server/auth.ts';
import { createCompaniesService } from '../src/server/companies.ts';
import { createUserService } from '../src/server/users.ts';
import {
  acceptLink,
  appPool,
  authPool,
  newCompany,
  ownerPool,
  testPassword,
} from './setup/tenants.ts';

let owner: Pool;
let app: Pool;
let authDb: Pool;
let auth: Auth;
let team: ReturnType<typeof createUserService>;
let companies: ReturnType<typeof createCompaniesService>;
let operator: Operator;

beforeAll(async () => {
  owner = ownerPool();
  app = appPool();
  authDb = authPool();
  auth = createAuth(() => authDb);
  team = createUserService({ withTenant: createWithTenant(app), auth });
  companies = createCompaniesService({ getPool: () => authDb, auth });
  operator = (await newOperator()).session.operator!;
});
afterAll(() => Promise.all([owner.end(), app.end(), authDb.end()]));

const newEmail = () => `${crypto.randomUUID()}@example.com`;
const newInput = (company = 'Neue Firma') => ({ company, name: 'Robin Neu', email: newEmail() });

async function newOperator(email = newEmail()) {
  const { token } = await auth.inviteOperator({ name: 'Bo Betreiber', email });
  return acceptLink(auth, token);
}
const find = async (name: string) =>
  (await companies.list(operator)).find((company) => company.name === name);

describe('Der Betreiber', () => {
  it('gehört zu keiner Firma', async () => {
    const { session } = await newOperator();
    expect(session.user).toBeNull();
    expect(session.operator).toMatchObject({ name: 'Bo Betreiber' });
  });

  it('bekommt vom Befehl auf dem Server bei Bedarf einen neuen Link statt eines zweiten Zugangs', async () => {
    const { session } = await newOperator();
    const again = await newOperator(session.operator!.email.toUpperCase());
    expect(again.session.accountId).toBe(session.accountId);
  });

  it('kann keine E-Mail haben, die schon zu einer Firma gehört', async () => {
    const email = newEmail();
    await newCompany(owner, 'Vergeben', email);
    await expect(newOperator(email)).rejects.toMatchObject({ field: 'email' });
  });

  it('legt eine Firma an, deren Chef nur die eigene Firma sieht', async () => {
    const input = { ...newInput('Klangwerk'), email: ` ${newEmail().toUpperCase()} ` };
    const { token } = await companies.create(operator, input);
    expect(await find('Klangwerk')).toMatchObject({
      chef: { name: 'Robin Neu', email: input.email.trim().toLowerCase() },
      isActive: false,
      isOwn: false,
    });

    const { session } = await acceptLink(auth, token);
    const chef = session.user!;
    expect(session.operator).toBeNull();
    expect(chef.roles).toEqual(['chef']);
    expect(await find('Klangwerk')).toMatchObject({ isActive: true });
    expect(await team.list(chef)).toHaveLength(1);

    const { entries } = await createAuditService({ withTenant: createWithTenant(app) }).list(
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
    await acceptLink(auth, second);
    await expect(companies.renewInvitation(operator, id)).rejects.toThrow('schon angenommen');
  });

  it('bekommt bei vergebener E-Mail eine Meldung, und es bleibt keine halbe Firma zurück', async () => {
    const taken = newInput('Zuerst da');
    await companies.create(operator, taken);
    const { session: other } = await newOperator();
    for (const email of [taken.email, operator.email, other.operator!.email]) {
      await expect(
        companies.create(operator, { ...newInput('Doppelt'), email }),
      ).rejects.toMatchObject({ field: 'email' });
    }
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

describe('Die eigene Firma des Betreibers', () => {
  async function operatorWithCompany(company: string) {
    const { token, session } = await newOperator();
    const self = session.operator!;
    await companies.createOwn(self, { company });
    return { token, self, chef: (await auth.session(token))!.user! };
  }

  it('nutzt denselben Login, und es gibt sie nur einmal', async () => {
    const { self, chef } = await operatorWithCompany('Eigene');
    expect(chef).toMatchObject({ name: self.name, email: self.email, roles: ['chef'] });
    expect((await companies.list(self)).find((c) => c.isOwn)).toMatchObject({
      name: 'Eigene',
      isActive: true,
    });
    expect(
      await auth.login({ email: self.email, password: testPassword, address: '203.0.113.1' }),
    ).toMatchObject({ ok: true });

    await expect(companies.createOwn(self, { company: 'Noch eine' })).rejects.toThrow(
      'gibt es schon',
    );
    await expect(
      authDb.query('select app.create_company($1, $2, null, null)', [self.accountId, 'Noch eine']),
    ).rejects.toThrow('gibt es schon');
  });

  it('gibt anderen Chefs der Firma keinen Weg in den Bereich des Betreibers', async () => {
    const { token, self, chef } = await operatorWithCompany('Mit zweitem Chef');
    const invited = await team.invite(chef, { name: 'Zwei', email: newEmail(), roles: ['chef'] });
    const second = (await acceptLink(auth, invited.token)).session.user!;

    await expect(team.createPasswordLink(second, chef.id)).rejects.toThrow('selbst zurück');
    await expect(auth.createPasswordLink(chef.id)).rejects.toThrow('nicht über eine Firma');
    await team.update(second, chef.id, { name: 'Bo', email: newEmail(), roles: ['chef'] });
    expect((await team.list(second)).find((m) => m.id === chef.id)?.email).toBe(self.email);

    // Aus der Firma lässt er sich aussperren, aus seinem eigenen Bereich nicht.
    await team.setActive(second, chef.id, false);
    expect(await auth.session(token)).toMatchObject({ operator: self, user: null });
  });
});

describe('Alle anderen', () => {
  it('können die E-Mail eines Betreibers in ihrer Firma nicht vergeben', async () => {
    const { userId } = await newCompany(owner);
    const { token } = await auth.createPasswordLink(userId);
    const chef = (await acceptLink(auth, token)).session.user!;
    const input = { name: 'X', email: operator.email, roles: ['lager'] };
    await expect(team.invite(chef, input)).rejects.toMatchObject({ field: 'email' });
    await expect(team.update(chef, chef.id, input)).rejects.toMatchObject({ field: 'email' });
  });

  it('scheitern beim Anlegen von Firmen auch an der Datenbank', async () => {
    const { userId } = await newCompany(owner);
    await auth.createPasswordLink(userId);
    const { rows } = await authDb.query('select id from auth.accounts where user_id = $1', [
      userId,
    ]);
    const statement = "select app.create_company($1, 'X', 'Y', 'z@example.com')";
    await expect(authDb.query(statement, [rows[0].id])).rejects.toThrow('Nur ein Betreiber');
    await expect(app.query(statement, [operator.accountId])).rejects.toThrow('permission denied');
  });
});

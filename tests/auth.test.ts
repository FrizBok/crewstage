import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWithTenant } from '../src/db/tenant.ts';
import { createAuth, type Auth, type CurrentUser } from '../src/server/auth.ts';
import { createUserService } from '../src/server/users.ts';
import { appPool, authPool, newCompany, ownerPool } from './setup/tenants.ts';

const password = 'Traverse und Käse 42';
let owner: Pool;
let app: Pool;
let authDb: Pool;
let auth: Auth;
let team: ReturnType<typeof createUserService>;
let addressCount = 0;
/** Jeder Test nutzt eigene Adressen, damit sich die Versuchszähler nicht beeinflussen. */
const newAddress = () => `198.51.100.${++addressCount}`;

beforeAll(() => {
  owner = ownerPool();
  app = appPool();
  authDb = authPool();
  auth = createAuth(() => authDb);
  team = createUserService({ withTenant: createWithTenant(app), auth });
});
afterAll(() => Promise.all([owner.end(), app.end(), authDb.end()]));

const currentUser = async (token: string) => (await auth.session(token))?.user ?? null;

async function signedInChef(): Promise<{ chef: CurrentUser; token: string }> {
  const { userId } = await newCompany(owner);
  const { token: link } = await auth.createPasswordLink(userId);
  const token = await auth.redeemPasswordLink(link, password);
  const chef = await currentUser(token!);
  return { chef: chef!, token: token! };
}

async function addMember(chef: CurrentUser, roles = ['techniker']) {
  const email = `${crypto.randomUUID()}@example.com`;
  const invited = await team.invite(chef, { name: 'Neue Person', email, roles });
  const token = await auth.redeemPasswordLink(invited.token, password);
  return { user: (await currentUser(token!))!, token: token! };
}

describe('Einladung', () => {
  it('führt vom Link über das Passwort zur Anmeldung in der richtigen Firma', async () => {
    const { chef } = await signedInChef();
    const email = `${crypto.randomUUID()}@example.com`;
    const invited = await team.invite(chef, {
      name: ' Kim ',
      email: email.toUpperCase(),
      roles: ['lager'],
    });

    expect(await auth.findPasswordLink(invited.token)).toEqual({
      name: 'Kim',
      email,
      company: 'Testfirma',
      isInvitation: true,
    });
    expect((await team.list(chef)).map((u) => [u.name, u.status])).toContainEqual([
      'Kim',
      'invited',
    ]);

    const token = await auth.redeemPasswordLink(invited.token, password);
    expect(await currentUser(token!)).toEqual({
      id: invited.id,
      companyId: chef.companyId,
      name: 'Kim',
      email,
      roles: ['lager'],
    });
    expect((await team.list(chef)).map((u) => [u.name, u.status])).toContainEqual([
      'Kim',
      'active',
    ]);
    expect(await auth.login({ email, password, address: newAddress() })).toMatchObject({
      ok: true,
    });
  });

  it('gilt nur einmal, auch bei gleichzeitigem Absenden', async () => {
    const { chef } = await signedInChef();
    const { token } = await auth.createPasswordLink(chef.id);
    const results = await Promise.all(
      [1, 2, 3].map(() => auth.redeemPasswordLink(token, password)),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await auth.findPasswordLink(token)).toBeNull();
  });

  it('gilt nicht mehr nach Ablauf, nach einem neueren Link und für erfundene Links', async () => {
    const { chef } = await signedInChef();
    const first = await auth.createPasswordLink(chef.id);
    const second = await auth.createPasswordLink(chef.id);
    expect(await auth.redeemPasswordLink(first.token, password)).toBeNull();

    await authDb.query(
      `update auth.password_links set expires_at = now() - interval '1 second'
        where account_id = (select id from auth.accounts where user_id = $1)`,
      [chef.id],
    );
    expect(await auth.findPasswordLink(second.token)).toBeNull();
    expect(await auth.redeemPasswordLink(second.token, password)).toBeNull();
    expect(await auth.redeemPasswordLink('erfunden', password)).toBeNull();
  });
});

describe('Anmeldung', () => {
  it('unterscheidet nach außen nicht zwischen falschem Passwort, unbekannter und gesperrter Person', async () => {
    const { chef } = await signedInChef();
    const { user } = await addMember(chef);
    await team.setActive(chef, user.id, false);
    const attempts = [
      { email: chef.email, password: 'falsches Passwort' },
      { email: 'niemand@example.com', password },
      { email: user.email, password },
    ];
    for (const attempt of attempts) {
      expect(await auth.login({ ...attempt, address: newAddress() })).toEqual({
        ok: false,
        reason: 'wrong',
      });
    }
  });

  it('nimmt die E-Mail in jeder Schreibweise und das Passwort in jeder Unicode-Form', async () => {
    const { chef } = await signedInChef();
    const result = await auth.login({
      email: ` ${chef.email.toUpperCase()} `,
      password: password.normalize('NFD'),
      address: newAddress(),
    });
    expect(result.ok).toBe(true);
  });

  it('bremst nach zehn Fehlversuchen, aber nur für diese Adresse', async () => {
    const { chef } = await signedInChef();
    const address = newAddress();
    const wrong = () => auth.login({ email: chef.email, password: 'falsch', address });
    const results = await Promise.all(Array.from({ length: 12 }, wrong));
    expect(results.filter((r) => !r.ok && r.reason === 'throttled')).toHaveLength(2);
    expect(await auth.login({ email: chef.email, password, address })).toEqual({
      ok: false,
      reason: 'throttled',
    });
    expect((await auth.login({ email: chef.email, password, address: newAddress() })).ok).toBe(
      true,
    );

    await authDb.query(
      `update auth.login_attempts set window_start = now() - interval '16 minutes'`,
    );
    expect((await auth.login({ email: chef.email, password, address })).ok).toBe(true);
  });

  it('speichert weder Passwort noch Token im Klartext', async () => {
    const { chef, token } = await signedInChef();
    const link = await auth.createPasswordLink(chef.id);
    const { rows } = await authDb.query(
      `select row_to_json(c)::text || row_to_json(s)::text || row_to_json(l)::text as dump
       from auth.accounts c join auth.sessions s on s.account_id = c.id
       join auth.password_links l on l.account_id = c.id where user_id = $1`,
      [chef.id],
    );
    expect(rows[0].dump).toContain('scrypt$');
    for (const secret of [password, token, link.token]) expect(rows[0].dump).not.toContain(secret);
  });
});

describe('Sitzung', () => {
  it('endet bei Abmeldung und nach Ablauf', async () => {
    const { chef, token } = await signedInChef();
    const second = await auth.login({ email: chef.email, password, address: newAddress() });
    if (!second.ok) throw new Error('Anmeldung fehlgeschlagen');

    await auth.logout(token);
    expect(await currentUser(token)).toBeNull();
    expect(await currentUser(second.token)).not.toBeNull();

    await authDb.query(
      `update auth.sessions set expires_at = now()
        where account_id = (select id from auth.accounts where user_id = $1)`,
      [chef.id],
    );
    expect(await currentUser(second.token)).toBeNull();
  });

  it('endet sofort beim Sperren und lebt nach dem Entsperren nicht wieder auf', async () => {
    const { chef } = await signedInChef();
    const { user, token } = await addMember(chef);
    const link = await auth.createPasswordLink(user.id);
    await team.setActive(chef, user.id, false);
    expect(await currentUser(token)).toBeNull();
    await team.setActive(chef, user.id, true);
    expect(await currentUser(token)).toBeNull();
    expect(await auth.findPasswordLink(link.token)).toBeNull();
  });

  it('übernimmt eine geänderte Rolle sofort', async () => {
    const { chef } = await signedInChef();
    const { user, token } = await addMember(chef, ['chef']);
    await team.update(chef, user.id, { ...user, roles: ['techniker'] });
    const demoted = await currentUser(token);
    expect(demoted?.roles).toEqual(['techniker']);
    await expect(team.setActive(user, chef.id, false)).rejects.toThrow('Das darf nur ein Chef.');
  });

  it('bleibt beim Ändern des Passworts nur auf diesem Gerät bestehen', async () => {
    const { chef, token } = await signedInChef();
    const other = await auth.login({ email: chef.email, password, address: newAddress() });
    if (!other.ok) throw new Error('Anmeldung fehlgeschlagen');
    const { accountId } = (await auth.session(token))!;
    const change = { accountId, next: 'ein neues Passwort', token };
    await expect(auth.changePassword({ ...change, current: 'falsch' })).rejects.toMatchObject({
      field: 'current',
    });
    await auth.changePassword({ ...change, current: password });
    expect(await currentUser(token)).not.toBeNull();
    expect(await currentUser(other.token)).toBeNull();
  });
});

describe('Nutzer verwalten', () => {
  it('lässt immer mindestens einen Chef übrig', async () => {
    const { chef } = await signedInChef();
    const { user: second } = await addMember(chef, ['chef']);

    await team.update(chef, chef.id, { ...chef, roles: ['techniker'] });
    await expect(team.setActive(chef, chef.id, false)).rejects.toMatchObject({ field: 'form' });
    expect((await team.list(chef)).filter((u) => u.roles.includes('chef'))).toHaveLength(2);

    // Beide stufen sich gleichzeitig gegenseitig herab: Nur einer kommt durch.
    const results = await Promise.allSettled([
      team.update(chef, second.id, { ...second, roles: ['techniker'] }),
      team.update(second, chef.id, { ...chef, roles: ['techniker'] }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((await team.list(chef)).filter((u) => u.roles.includes('chef'))).toHaveLength(1);
  });

  it('gibt einer Person mehrere Rollen, und nur ein Chef darunter zählt als Chef', async () => {
    const { chef } = await signedInChef();
    const { user } = await addMember(chef, ['techniker', 'lager', 'lager']);
    expect(user.roles).toEqual(['lager', 'techniker']);
    await expect(team.setActive(user, chef.id, false)).rejects.toThrow('Das darf nur ein Chef.');
    await team.update(chef, user.id, { ...user, roles: ['buero', 'chef'] });
    const promoted = (await team.list(chef)).find(({ id }) => id === user.id)!;
    expect(promoted.roles).toEqual(['chef', 'buero']);
    await team.update({ ...user, ...promoted }, chef.id, { ...chef, roles: ['lager'] });
  });

  it('erreicht niemanden in einer fremden Firma', async () => {
    const { chef } = await signedInChef();
    const { chef: stranger } = await signedInChef();
    await expect(team.update(chef, stranger.id, { ...stranger })).rejects.toThrow('nicht mehr');
    await expect(team.setActive(chef, stranger.id, false)).rejects.toThrow('nicht mehr');
    await expect(team.createPasswordLink(chef, stranger.id)).rejects.toThrow('nicht mehr');
    expect((await team.list(chef)).map((u) => u.id)).toEqual([chef.id]);
  });

  it.each([
    [{ name: ' ' }, 'name'],
    [{ email: 'keine-adresse' }, 'email'],
    [{ roles: ['admin'] }, 'roles'],
    [{ roles: [] }, 'roles'],
  ])('weist %j mit Hinweis am Feld ab', async (wrong, field) => {
    const { chef } = await signedInChef();
    const input = {
      name: 'X',
      email: `${crypto.randomUUID()}@example.com`,
      roles: ['lager'],
      ...wrong,
    };
    await expect(team.invite(chef, input)).rejects.toMatchObject({ field });
  });

  it('weist eine schon vergebene E-Mail ab', async () => {
    const { chef } = await signedInChef();
    const input = { name: 'X', email: chef.email.toUpperCase(), roles: ['lager'] };
    await expect(team.invite(chef, input)).rejects.toMatchObject({ field: 'email' });
  });
});

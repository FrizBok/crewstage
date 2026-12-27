import { count, eq, sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCompany } from '../src/db/company.ts';
import { companies, users } from '../src/db/schema.ts';
import { createWithTenant } from '../src/db/tenant.ts';
import { appPool, newCompany, ownerPool } from './setup/tenants.ts';

const RLS_VIOLATION = { cause: { code: '42501' } };
const UNIQUE_VIOLATION = { cause: { code: '23505' } };

let owner: Pool;
let app: Pool;
let withTenant: ReturnType<typeof createWithTenant>;
let a: { companyId: string; userId: string };
let b: { companyId: string; userId: string };

beforeAll(async () => {
  owner = ownerPool();
  app = appPool();
  withTenant = createWithTenant(app);
  // Eine Tabelle, wie sie spätere Module anlegen, mit allen Rechten für die Anwendung.
  await owner.query(`
    create table probe (
      id uuid primary key default uuidv7(),
      company_id uuid not null references companies (id),
      label text not null
    );
    select app.protect_table('probe');
    grant select, insert, update, delete on probe to crewstage_app;`);
  a = await newCompany(owner, 'A');
  b = await newCompany(owner, 'B');
  for (const tenant of [a, b]) {
    await withTenant(tenant, (tx) =>
      tx.execute(
        sql`insert into probe (company_id, label) values (${tenant.companyId}, 'original')`,
      ),
    );
  }
});

afterAll(async () => {
  await owner.query('drop table if exists probe');
  await Promise.all([owner.end(), app.end()]);
});

describe('Firmentrennung', () => {
  it('zeigt nur die eigene Firma und ihre Nutzer', async () => {
    const seen = await withTenant(a, async (tx) => ({
      companies: await tx.select({ id: companies.id }).from(companies),
      users: await tx.select({ id: users.id }).from(users),
    }));
    expect(seen).toEqual({ companies: [{ id: a.companyId }], users: [{ id: a.userId }] });
  });

  it('findet fremde Zeilen auch bei gezielter Suche nicht', async () => {
    const rows = await withTenant(a, (tx) => tx.select().from(users).where(eq(users.id, b.userId)));
    expect(rows).toEqual([]);
  });

  it('ändert und löscht keine fremden Zeilen', async () => {
    await withTenant(a, async (tx) => {
      const update = await tx.execute(
        sql`update probe set label = 'geändert' where company_id = ${b.companyId}`,
      );
      const remove = await tx.execute(sql`delete from probe where company_id = ${b.companyId}`);
      expect([update.rowCount, remove.rowCount]).toEqual([0, 0]);
    });
    const { rows } = await withTenant(b, (tx) => tx.execute(sql`select label from probe`));
    expect(rows).toEqual([{ label: 'original' }]);
  });

  it('verhindert das Anlegen und Verschieben von Zeilen in eine fremde Firma', async () => {
    await expect(
      withTenant(a, (tx) =>
        tx.execute(sql`insert into probe (company_id, label) values (${b.companyId}, 'x')`),
      ),
    ).rejects.toMatchObject(RLS_VIOLATION);
    await expect(
      withTenant(a, (tx) => tx.execute(sql`update probe set company_id = ${b.companyId}`)),
    ).rejects.toMatchObject(RLS_VIOLATION);
  });

  it('liefert ohne gesetzte Firma nichts, auch nicht für den Besitzer der Tabellen', async () => {
    for (const pool of [app, owner]) {
      const { rows } = await pool.query(
        'select (select count(*)::int from companies) + (select count(*)::int from users) as n',
      );
      expect(rows).toEqual([{ n: 0 }]);
    }
  });

  it('vergisst die Firma nach Erfolg und nach Abbruch, auf derselben Verbindung', async () => {
    const single = appPool(1);
    const onSingle = createWithTenant(single);
    const visible = async () =>
      (await single.query('select count(*)::int as n from companies')).rows[0].n;
    try {
      await onSingle(a, async (tx) => {
        await tx.select().from(companies);
      });
      expect(await visible()).toBe(0);
      await expect(
        onSingle(a, async (tx) => {
          await tx.select().from(companies);
          throw new Error('Abbruch');
        }),
      ).rejects.toThrow('Abbruch');
      expect(await visible()).toBe(0);
    } finally {
      await single.end();
    }
  });

  it('vermischt gleichzeitige Zugriffe zweier Firmen nicht', async () => {
    const seen = await Promise.all(
      Array.from({ length: 60 }, (_, i) => {
        const tenant = i % 2 ? a : b;
        return withTenant(tenant, async (tx) => {
          await tx.execute(sql`select pg_sleep(0.005)`);
          const rows = await tx.select({ id: companies.id }).from(companies);
          return rows.length === 1 && rows[0]?.id === tenant.companyId;
        });
      }),
    );
    expect(seen.every(Boolean)).toBe(true);
  });

  it('lehnt eine ungültige Firmenkennung ab', async () => {
    await expect(
      withTenant({ companyId: 'keine-uuid', userId: null }, (tx) => tx.select().from(companies)),
    ).rejects.toMatchObject({ cause: { code: '22P02' } });
  });
});

describe('Firma anlegen', () => {
  it('ist der Anwendung nicht erlaubt', async () => {
    await expect(newCompany(app)).rejects.toMatchObject(RLS_VIOLATION);
  });

  it('lässt dieselbe E-Mail in anderer Schreibweise nicht zweimal zu', async () => {
    const email = `doppelt-${Date.now()}@example.com`;
    await createCompany(owner, { name: 'Erste', chefName: 'E', chefEmail: email });
    await expect(
      createCompany(owner, {
        name: 'Zweite',
        chefName: 'Z',
        chefEmail: ` ${email.toUpperCase()} `,
      }),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);
  });

  it('speichert E-Mails nur klein geschrieben', async () => {
    await expect(
      withTenant(a, (tx) =>
        tx.insert(users).values({
          companyId: a.companyId,
          name: 'X',
          email: 'Gross@example.com',
          role: 'lager',
        }),
      ),
    ).rejects.toMatchObject({ cause: { constraint: 'users_email_lowercase' } });
  });
});

describe('Zugriffsrechte der Anwendung', () => {
  it('kann Nutzer nicht löschen und keine Tabellen ändern', async () => {
    await expect(withTenant(a, (tx) => tx.delete(users))).rejects.toMatchObject(RLS_VIOLATION);
    await expect(app.query('alter table users disable row level security')).rejects.toMatchObject({
      code: '42501',
    });
    await expect(app.query('create table public.fremd (id int)')).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('darf Nutzer der eigenen Firma anlegen', async () => {
    const c = await newCompany(owner, 'C');
    const n = await withTenant(c, async (tx) => {
      await tx.insert(users).values({
        companyId: c.companyId,
        name: 'Neu',
        email: `neu-${c.companyId}@example.com`,
        role: 'techniker',
      });
      const [row] = await tx.select({ n: count() }).from(users);
      return row?.n;
    });
    expect(n).toBe(2);
  });
});

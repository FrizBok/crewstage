import { desc, eq, sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditLog, companies, users } from '../src/db/schema.ts';
import { createWithTenant } from '../src/db/tenant.ts';
import { appPool, newCompany, ownerPool } from './setup/tenants.ts';

let owner: Pool;
let app: Pool;
let withTenant: ReturnType<typeof createWithTenant>;

beforeAll(() => {
  owner = ownerPool();
  app = appPool();
  withTenant = createWithTenant(app);
});
afterAll(() => Promise.all([owner.end(), app.end()]));

describe('Änderungsprotokoll', () => {
  it('hält fest, wer was von welchem auf welchen Wert geändert hat', async () => {
    const tenant = await newCompany(owner, 'Alt');
    await withTenant(tenant, (tx) => tx.update(companies).set({ name: 'Neu' }));

    const entries = await withTenant(tenant, (tx) =>
      tx.select().from(auditLog).orderBy(desc(auditLog.id)),
    );
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({
      companyId: tenant.companyId,
      actorUserId: tenant.userId,
      tableName: 'companies',
      rowId: tenant.companyId,
      action: 'update',
      oldValues: { name: 'Alt' },
      newValues: { name: 'Neu' },
    });
    // Das Anlegen der Firma war ein Verwaltungsbefehl ohne Nutzer.
    expect(entries.slice(1).map((e) => [e.tableName, e.action, e.actorUserId])).toEqual([
      ['users', 'insert', null],
      ['companies', 'insert', null],
    ]);
  });

  it('schreibt nichts, wenn sich nichts geändert hat', async () => {
    const tenant = await newCompany(owner, 'Gleich');
    await withTenant(tenant, (tx) => tx.update(companies).set({ name: 'Gleich' }));
    const updates = await withTenant(tenant, (tx) =>
      tx.select().from(auditLog).where(eq(auditLog.action, 'update')),
    );
    expect(updates).toEqual([]);
  });

  it('ist für andere Firmen unsichtbar', async () => {
    const a = await newCompany(owner);
    const b = await newCompany(owner);
    const seen = await withTenant(a, (tx) =>
      tx.selectDistinct({ companyId: auditLog.companyId }).from(auditLog),
    );
    expect(seen).toEqual([{ companyId: a.companyId }]);
    expect(seen).not.toContainEqual({ companyId: b.companyId });
  });

  it.each([
    ['ändern', sql`update audit_log set action = 'insert'`],
    ['löschen', sql`delete from audit_log`],
    ['leeren', sql`truncate audit_log`],
    [
      'fälschen',
      sql`insert into audit_log (company_id, table_name, row_id, action)
          values (app.current_company_id(), 'users', uuidv7(), 'insert')`,
    ],
  ])('lässt sich von der Anwendung nicht %s', async (_, statement) => {
    const tenant = await newCompany(owner);
    await expect(withTenant(tenant, (tx) => tx.execute(statement))).rejects.toMatchObject({
      cause: { code: '42501' },
    });
  });

  it('verschwindet mit der Änderung, wenn der Vorgang abbricht', async () => {
    const tenant = await newCompany(owner);
    await expect(
      withTenant(tenant, async (tx) => {
        await tx.update(users).set({ name: 'Verworfen' });
        throw new Error('Abbruch');
      }),
    ).rejects.toThrow('Abbruch');
    const updates = await withTenant(tenant, (tx) =>
      tx.select().from(auditLog).where(eq(auditLog.action, 'update')),
    );
    expect(updates).toEqual([]);
  });
});

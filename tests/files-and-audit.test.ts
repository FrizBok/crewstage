import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWithTenant } from '../src/db/tenant.ts';
import { auditPageSize, createAuditService } from '../src/server/audit.ts';
import { createCompanyService } from '../src/server/company.ts';
import { createFileService, maxImageBytes } from '../src/server/files.ts';
import { appPool, newCompany, ownerPool } from './setup/tenants.ts';

const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('Bild')]);
let owner: Pool;
let app: Pool;
let directory: string;
let files: ReturnType<typeof createFileService>;
let company: ReturnType<typeof createCompanyService>;
let audit: ReturnType<typeof createAuditService>;

beforeAll(async () => {
  owner = ownerPool();
  app = appPool();
  directory = await mkdtemp(path.join(tmpdir(), 'crewstage-files-'));
  const withTenant = createWithTenant(app);
  files = createFileService({ withTenant, directory });
  company = createCompanyService({ withTenant });
  audit = createAuditService({ withTenant });
});
afterAll(() => Promise.all([owner.end(), app.end()]));

const stored = (companyId: string) => readdir(path.join(directory, companyId)).catch(() => []);

describe('Firmenlogo', () => {
  it('lässt sich speichern, ersetzen und entfernen, ohne Reste zu hinterlassen', async () => {
    const tenant = await newCompany(owner);
    await files.setLogo(tenant, { name: '../../logo.png', content: png });
    const first = (await company.get(tenant)).logoFileId!;
    expect(await files.open(tenant, first)).toEqual({ mimeType: 'image/png', content: png });

    await files.setLogo(tenant, { name: 'neu.jpg', content: Buffer.from('ffd8ffe0', 'hex') });
    const second = (await company.get(tenant)).logoFileId!;
    expect(await files.open(tenant, first)).toBeNull();
    expect(await stored(tenant.companyId)).toEqual([second]);

    await files.setLogo(tenant, null);
    expect((await company.get(tenant)).logoFileId).toBeNull();
    expect(await stored(tenant.companyId)).toEqual([]);
  });

  it('bleibt für andere Firmen unsichtbar', async () => {
    const [a, b] = [await newCompany(owner), await newCompany(owner)];
    await files.setLogo(a, { name: 'logo.png', content: png });
    expect(await files.open(b, (await company.get(a)).logoFileId!)).toBeNull();
  });

  it.each([
    ['ein SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')],
    ['eine leere Datei', Buffer.alloc(0)],
    ['ein zu großes Bild', Buffer.concat([png, Buffer.alloc(maxImageBytes)])],
  ])('weist %s ab und speichert nichts', async (_, content) => {
    const tenant = await newCompany(owner);
    await expect(files.setLogo(tenant, { name: 'x.png', content })).rejects.toMatchObject({
      field: 'logo',
    });
    expect(await stored(tenant.companyId)).toEqual([]);
  });
});

describe('Protokoll ansehen', () => {
  it('nennt Personen beim Namen und blättert lückenlos', async () => {
    const tenant = await newCompany(owner, 'Start');
    for (let i = 0; i < auditPageSize; i++) {
      await company.update(tenant, {
        name: `Name ${i}`,
        street: '',
        postalCode: '',
        city: '',
        email: '',
        phone: '',
        shortCode: '',
      });
    }
    const first = await audit.list(tenant, {});
    expect(first).toMatchObject({ hasMore: true });
    expect(first.entries).toHaveLength(auditPageSize);
    expect(first.entries[0]).toMatchObject({ actor: 'Chef von Start', table: 'companies' });

    const second = await audit.list(tenant, { before: first.entries.at(-1)!.id });
    expect(second.hasMore).toBe(false);
    expect(second.entries.map((e) => [e.table, e.actor, e.subject])).toEqual([
      ['users', null, 'Chef von Start'],
      ['companies', null, null],
    ]);
  });

  it('filtert nach Tagen in deutscher Zeit, Anfang und Ende eingeschlossen', async () => {
    const tenant = await newCompany(owner);
    // 23:30 Uhr UTC am 30. Juni ist in Deutschland schon der 1. Juli.
    const client = await owner.connect();
    try {
      await client.query('begin');
      await client.query(`select set_config('app.company_id', $1, true)`, [tenant.companyId]);
      await client.query(`update audit_log set at = '2026-06-30T23:30:00Z'`);
      await client.query('commit');
    } finally {
      client.release();
    }
    const found = async (from: string, to: string) =>
      (await audit.list(tenant, { from, to })).entries.length;
    expect(await found('2026-07-01', '2026-07-01')).toBe(2);
    expect(await found('2026-06-29', '2026-06-30')).toBe(0);
    expect(await found('2026-07-02', '2026-07-03')).toBe(0);
  });
});

import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Operator } from '../src/server/auth.ts';
import { createBackupService } from '../src/server/backup.ts';
import { authPool, newCompany, ownerPool } from './setup/tenants.ts';

let owner: Pool;
let auth: Pool;
let operator: Operator;

beforeAll(async () => {
  owner = ownerPool();
  auth = authPool();
  const email = `${randomUUID()}@example.com`;
  const { rows } = await owner.query<{ id: string }>(
    `insert into auth.accounts (operator_name, operator_email) values ('Betreiberin', $1) returning id`,
    [email],
  );
  operator = { accountId: rows[0]!.id, name: 'Betreiberin', email };
});
afterAll(() => Promise.all([owner.end(), auth.end()]));

describe('Leserolle der Sicherung', () => {
  it('liest alle Firmen, aber nur wenn sie ausdrücklich angenommen wird', async () => {
    const first = await newCompany(owner, 'Eins');
    const second = await newCompany(owner, 'Zwei');
    await expect(auth.query('select from audit_log')).rejects.toThrow('permission denied');

    const client = await auth.connect();
    try {
      await client.query('begin');
      await client.query('set local role crewstage_backup');
      const { rows } = await client.query<{ company_id: string }>(
        'select distinct company_id from audit_log where company_id = any($1)',
        [[first.companyId, second.companyId]],
      );
      expect(rows).toHaveLength(2);
      await expect(client.query('delete from audit_log')).rejects.toThrow('permission denied');
    } finally {
      await client.query('rollback');
      client.release();
    }
  });

  it('steht der Anwendungsrolle nicht offen', async () => {
    const { rows } = await owner.query<{ allowed: boolean }>(
      `select pg_has_role('crewstage_app', 'crewstage_backup', 'member') as allowed`,
    );
    expect(rows[0]!.allowed).toBe(false);
  });
});

describe('Sicherung von Hand', () => {
  const password = 'Sicherung für später 7';
  const input = { password, repeat: password };
  const service = (pack: (password: string, target: string) => Promise<void>) =>
    createBackupService({ getPool: () => auth, pack });

  beforeEach(() => {
    delete (globalThis as { crewstageBackup?: unknown }).crewstageBackup;
  });

  it('verlangt ein ordentliches Passwort, zweimal gleich', () => {
    const { start, state } = service(async () => {});
    expect(() => start({ password: 'kurz', repeat: 'kurz' })).toThrow('mindestens 10 Zeichen');
    expect(() => start({ ...input, repeat: 'anders' })).toThrow('verschieden');
    expect(state().status).toBe('none');
  });

  it('läuft nur einmal gleichzeitig und liegt danach zum Herunterladen bereit', async () => {
    let finish = () => {};
    const packed = new Promise<void>((resolve) => (finish = resolve));
    const backup = service(async (secret, target) => {
      await packed;
      await writeFile(target, secret);
    });
    const running = backup.start(input);
    expect(backup.state().status).toBe('running');
    expect(backup.open(operator)).toBeNull();
    expect(() => backup.start(input)).toThrow('schon eine Sicherung');
    finish();
    await running;

    const file = backup.open(operator)!;
    expect(file.name).toMatch(/^crewstage-\d{4}-\d\d-\d\d_\d{4}\.tar$/);
    expect((await buffer(file.content)).toString()).toBe(password);
    await vi.waitFor(async () =>
      expect(await backup.downloads()).toMatchObject([{ by: 'Betreiberin', size: file.size }]),
    );
  });

  it('löscht die vorige Datei, sobald eine neue entsteht', async () => {
    const targets: string[] = [];
    const backup = service(async (_, target) => {
      targets.push(target);
      await writeFile(target, 'x');
    });
    await backup.start(input);
    await backup.start(input);
    await expect(readFile(targets[0]!)).rejects.toThrow('ENOENT');
    expect(await readFile(targets[1]!, 'utf8')).toBe('x');
  });

  it('meldet einen Fehlschlag und lässt einen neuen Versuch zu', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await service(() => Promise.reject(new Error('Platte voll'))).start(input);
    const backup = service((_, target) => writeFile(target, 'x'));
    expect(backup.state().status).toBe('failed');
    await backup.start(input);
    expect(backup.state().status).toBe('ready');
    log.mockRestore();
  });
});

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { SMTPServer } from 'smtp-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWithTenant } from '../src/db/tenant.ts';
import { createAuditService } from '../src/server/audit.ts';
import { createMailService, isPrivateAddress, type MailService } from '../src/server/mail.ts';
import { decryptSecret, encryptSecret } from '../src/server/secrets.ts';
import { appPool, newCompany, ownerPool } from './setup/tenants.ts';

const mailbox = { username: 'postfach', password: 'geheimes Postfach' };
const input = {
  host: 'localhost',
  port: '2525',
  security: 'starttls',
  username: mailbox.username,
  password: mailbox.password,
  fromName: 'Testfirma',
  fromAddress: 'buero@example.com',
};
const mail = { to: 'kim@example.com', subject: 'Grüße', text: 'Schöne Grüße aus dem Lager' };

let owner: Pool;
let app: Pool;
let service: MailService;
let server: SMTPServer;
const received: string[] = [];

beforeAll(async () => {
  owner = ownerPool();
  app = appPool();
  service = createMailService({ withTenant: createWithTenant(app), allowPrivateHosts: true });

  const directory = mkdtempSync(path.join(tmpdir(), 'crewstage-smtp-'));
  const [keyFile, certFile] = ['key.pem', 'cert.pem'].map((name) => path.join(directory, name));
  execFileSync(
    'openssl',
    ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes']
      .concat(['-keyout', keyFile!, '-out', certFile!, '-days', '2', '-subj', '/CN=localhost'])
      .concat(['-addext', 'subjectAltName=DNS:localhost']),
    { stdio: 'ignore' },
  );
  const cert = readFileSync(certFile!, 'utf8');
  tls.setDefaultCACertificates([...tls.getCACertificates('default'), cert]);

  server = new SMTPServer({
    key: readFileSync(keyFile!),
    cert,
    onAuth: (auth, _session, done) =>
      auth.username === mailbox.username && auth.password === mailbox.password
        ? done(null, { user: auth.username })
        : done(new Error('Falsche Zugangsdaten')),
    onData: (stream, _session, done) => {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('end', () => {
        received.push(Buffer.concat(chunks).toString());
        done();
      });
    },
  });
  await new Promise<void>((resolve) => server.listen(2525, '127.0.0.1', resolve));
  expect((server.server.address() as AddressInfo).port).toBe(2525);
});
afterAll(async () => {
  await new Promise<void>((resolve) => server.close(resolve));
  await Promise.all([owner.end(), app.end()]);
});

describe('E-Mail-Versand', () => {
  it('verschickt verschlüsselt über das Postfach der Firma', async () => {
    const tenant = await newCompany(owner);
    expect(await service.send(tenant, mail)).toBe(false);
    await service.save(tenant, input);
    expect(await service.send(tenant, mail)).toBe(true);
    expect(received.at(-1)).toContain('From: Testfirma <buero@example.com>');
    expect(received.at(-1)).toContain('To: kim@example.com');
  });

  it('erklärt ein falsches Passwort', async () => {
    const tenant = await newCompany(owner);
    await service.save(tenant, { ...input, password: 'falsch' });
    await expect(service.send(tenant, mail)).rejects.toThrow('Benutzername oder Passwort');
  });

  it('gibt das Passwort nie wieder heraus, auch nicht über Datenbank oder Protokoll', async () => {
    const tenant = await newCompany(owner);
    await service.save(tenant, input);
    expect(JSON.stringify(await service.settings(tenant))).not.toContain('assword');

    const { rows } = await createWithTenant(app)(tenant, (tx) =>
      tx.execute(sql`select password_encrypted from mail_settings`),
    );
    const encrypted = String(rows[0]!.password_encrypted);
    expect(encrypted).not.toContain(mailbox.password);

    const { entries } = await createAuditService({ withTenant: createWithTenant(app) }).list(
      tenant,
      {},
    );
    expect(entries[0]).toMatchObject({ table: 'mail_settings', action: 'insert' });
    expect(JSON.stringify(entries)).not.toContain(encrypted);
  });

  it('behält das Passwort nur, solange Server und Benutzername gleich bleiben', async () => {
    const tenant = await newCompany(owner);
    await service.save(tenant, input);
    await service.save(tenant, { ...input, password: '', fromName: 'Neuer Name' });
    expect(await service.settings(tenant)).toMatchObject({ fromName: 'Neuer Name' });
    expect(await service.send(tenant, mail)).toBe(true);

    for (const change of [{ host: 'mail.example.com' }, { username: 'anderer' }]) {
      await expect(
        service.save(tenant, { ...input, password: '', ...change }),
      ).rejects.toMatchObject({ field: 'password' });
    }
  });

  it('gehört nur der eigenen Firma', async () => {
    const [a, b] = [await newCompany(owner), await newCompany(owner)];
    await service.save(a, input);
    expect(await service.settings(b)).toBeNull();
    await service.remove(b);
    expect(await service.settings(a)).not.toBeNull();
  });

  it('erreicht keine Dienste im internen Netz', async () => {
    const strict = createMailService({ withTenant: createWithTenant(app) });
    const tenant = await newCompany(owner);
    await strict.save(tenant, input);
    await expect(strict.send(tenant, mail)).rejects.toThrow('internen Netz');
    for (const address of ['10.1.2.3', '172.18.0.2', '::1', '::ffff:127.0.0.1', 'fd00::1']) {
      expect([address, isPrivateAddress(address)]).toEqual([address, true]);
    }
    expect(isPrivateAddress('93.184.216.34')).toBe(false);
    expect(isPrivateAddress('2606:2800:220:1::1')).toBe(false);
  });

  it.each([
    [{ host: 'https://smtp.example.com' }, 'host'],
    [{ port: '5432' }, 'port'],
    [{ security: 'none' }, 'security'],
    [{ fromAddress: 'buero' }, 'fromAddress'],
  ])('weist %j mit Hinweis am Feld ab', async (wrong, field) => {
    const tenant = await newCompany(owner);
    await expect(service.save(tenant, { ...input, ...wrong })).rejects.toMatchObject({ field });
  });
});

it('Verschlüsselte Zugangsdaten gelten nur für ihre Firma', () => {
  const encrypted = encryptSecret('geheim', 'firma-a');
  expect(decryptSecret(encrypted, 'firma-a')).toBe('geheim');
  expect(() => decryptSecret(encrypted, 'firma-b')).toThrow();
});

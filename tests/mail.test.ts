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
import { createCompanyService } from '../src/server/company.ts';
import { createMailService, type MailService } from '../src/server/mail.ts';
import { formatDateTime, renderMail } from '../src/server/mail-templates.ts';
import { isPrivateAddress } from '../src/server/smtp.ts';
import { decryptSecret, encryptSecret } from '../src/server/secrets.ts';
import { createDocumentMailService } from '../src/server/documents/mail.ts';
import { companyInput, stockCompany, stockServices } from './setup/stock.ts';
import { appPool, authPool, newCompany, ownerPool } from './setup/tenants.ts';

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
let systemDb: Pool;
let service: MailService;
let server: SMTPServer;
const received: string[] = [];

beforeAll(async () => {
  owner = ownerPool();
  app = appPool();
  systemDb = authPool();
  service = createMailService({
    withTenant: createWithTenant(app),
    getSystemPool: () => systemDb,
    allowPrivateHosts: true,
  });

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
  await Promise.all([owner.end(), app.end(), systemDb.end()]);
});

describe('E-Mail-Versand', () => {
  it('geht ohne eigenes Postfach über CrewStage, mit Name und Antwortadresse der Firma', async () => {
    const tenant = await newCompany(owner, 'Bühne & Ton');
    expect(await service.company.send(tenant, mail)).toBe(false);
    expect(await service.system.send(mail)).toBe(false);

    await service.system.save({
      ...input,
      fromName: 'CrewStage',
      fromAddress: 'post@example.org',
      imprint: 'Betreiber, Ort',
    });
    expect(await service.system.send(mail)).toBe(true);
    expect(received.at(-1)).toContain('From: CrewStage <post@example.org>');
    expect(JSON.stringify(await service.system.settings())).not.toContain('assword');

    await createCompanyService({ withTenant: createWithTenant(app) }).update(
      tenant,
      companyInput({ name: 'Buehne und Ton', email: 'Info@example.com' }),
    );
    expect(await service.company.send(tenant, mail)).toBe(true);
    expect(received.at(-1)).toContain('From: Buehne und Ton <post@example.org>');
    expect(received.at(-1)).toContain('Reply-To: info@example.com');
  });

  it('geht über das eigene Postfach, bis die Firma zurückstellt', async () => {
    const tenant = await newCompany(owner);
    await service.company.useOwn(tenant, input);
    expect(await service.company.send(tenant, mail)).toBe(true);
    expect(received.at(-1)).toContain('From: Testfirma <buero@example.com>');
    expect(received.at(-1)).toContain('To: kim@example.com');

    await service.company.useCrewStage(tenant);
    expect(await service.company.settings(tenant)).toEqual({ sender: 'crewstage', own: null });
  });

  it('erklärt ein falsches Passwort', async () => {
    const tenant = await newCompany(owner);
    await service.company.useOwn(tenant, { ...input, password: 'falsch' });
    await expect(service.company.send(tenant, mail)).rejects.toThrow('Benutzername oder Passwort');
  });

  it('gibt das Passwort nie wieder heraus, auch nicht über Datenbank oder Protokoll', async () => {
    const tenant = await newCompany(owner);
    await service.company.useOwn(tenant, input);
    expect(JSON.stringify(await service.company.settings(tenant))).not.toContain('assword');

    const { rows } = await createWithTenant(app)(tenant, (tx) =>
      tx.execute(sql`select password_encrypted from mail_settings`),
    );
    const encrypted = String(rows[0]!.password_encrypted);
    expect(encrypted).not.toContain(mailbox.password);

    const { entries } = await createAuditService({ withTenant: createWithTenant(app) }).list(
      tenant,
      {},
    );
    expect(entries.map((e) => [e.table, e.action])).toContainEqual(['mail_settings', 'insert']);
    expect(JSON.stringify(entries)).not.toContain(encrypted);
  });

  it('behält das Passwort nur, solange Server und Benutzername gleich bleiben', async () => {
    const tenant = await newCompany(owner);
    await service.company.useOwn(tenant, input);
    await service.company.useOwn(tenant, { ...input, password: '', fromName: 'Neuer Name' });
    expect(await service.company.settings(tenant)).toMatchObject({
      own: { fromName: 'Neuer Name' },
    });
    expect(await service.company.send(tenant, mail)).toBe(true);

    for (const change of [{ host: 'mail.example.com' }, { username: 'anderer' }]) {
      await expect(
        service.company.useOwn(tenant, { ...input, password: '', ...change }),
      ).rejects.toMatchObject({ field: 'password' });
    }
  });

  it('gehört nur der eigenen Firma', async () => {
    const [a, b] = [await newCompany(owner), await newCompany(owner)];
    await service.company.useOwn(a, input);
    expect(await service.company.settings(b)).toEqual({ sender: 'crewstage', own: null });
    await service.company.useCrewStage(b);
    expect(await service.company.settings(a)).toMatchObject({ sender: 'own', own: { port: 2525 } });
  });

  it('erreicht keine Dienste im internen Netz', async () => {
    const strict = createMailService({
      withTenant: createWithTenant(app),
      getSystemPool: () => systemDb,
    });
    const tenant = await newCompany(owner);
    await strict.company.useOwn(tenant, input);
    await expect(strict.company.send(tenant, mail)).rejects.toThrow('internen Netz');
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
    await expect(service.company.useOwn(tenant, { ...input, ...wrong })).rejects.toMatchObject({
      field,
    });
  });
});

describe('Vorlagen', () => {
  const values = {
    firma_name: 'Licht & <b>Ton</b>',
    empfaenger_name: 'Kim',
    eingeladen_von: 'Mara\r\nBcc: alle@example.com',
    rolle: 'Lager',
    link: 'https://crewstage.example.com/passwort/abc',
    gueltig_bis: formatDateTime(new Date('2027-01-03T16:30:00Z')),
    betreiber_angaben: 'Betreiber',
  };

  it('füllt HTML, Text und Betreff und maskiert nur das HTML', async () => {
    const mail = await renderMail('einladung', values);
    expect(mail.subject).toBe('Licht & <b>Ton</b> lädt dich zu CrewStage ein');
    expect(mail.html).toContain('Licht &amp; &lt;b&gt;Ton&lt;/b&gt;');
    expect(mail.html).not.toContain('<b>Ton');
    expect(mail.text).toContain('Licht & <b>Ton</b>');
    expect(mail.text).toContain('Der Link gilt bis 3. Januar 2027 um 17:30 Uhr');
    for (const part of [mail.html, mail.text, mail.subject]) expect(part).not.toContain('{{');
  });

  it('nennt dem ersten Chef einer neuen Firma, wer sie angelegt hat', async () => {
    const mail = await renderMail('firma', values);
    expect(mail.subject).toBe('Licht & <b>Ton</b> startet mit CrewStage');
    expect(mail.text).toContain('hat für Licht & <b>Ton</b> einen Zugang');
    for (const part of [mail.html, mail.text]) expect(part).not.toContain('{{');
  });

  it('lässt keine Zeilenumbrüche in den Betreff', async () => {
    const { subject } = await renderMail('einladung', {
      ...values,
      firma_name: 'A\r\nBcc: x@y.de',
    });
    expect(subject).not.toMatch(/[\r\n]/);
  });

  it('kommt mit Text, HTML und eingebettetem Logo an', async () => {
    const tenant = await newCompany(owner);
    await service.company.useOwn(tenant, input);
    await service.company.send(tenant, {
      to: mail.to,
      ...(await renderMail('passwort', values)),
    });
    const message = received.at(-1)!;
    expect(message).toContain('multipart/alternative');
    expect(message).toContain('Content-ID: <crewstage-logo>');
  });
});

it('Verschlüsselte Zugangsdaten gelten nur für ihre Firma', () => {
  const encrypted = encryptSecret('geheim', 'firma-a');
  expect(decryptSecret(encrypted, 'firma-a')).toBe('geheim');
  expect(() => decryptSecret(encrypted, 'firma-b')).toThrow();
});

describe('Belege an Kunden', () => {
  /** Dekodiert die Textteile einer Mail, das PDF bleibt Base64. */
  const partsOf = (raw: string) =>
    raw
      .split(/\r\n--[^\r\n]+(?:--)?\r\n/)
      .map((part) => {
        const [head, ...rest] = part.split('\r\n\r\n');
        const body = rest.join('\r\n\r\n');
        if (/quoted-printable/i.test(head!)) {
          const bytes = body
            .replace(/=\r\n/g, '')
            .replace(/=([0-9A-F]{2})/g, (_, hex: string) =>
              String.fromCharCode(Number.parseInt(hex, 16)),
            );
          return `${head}\n${Buffer.from(bytes, 'latin1').toString('utf8')}`;
        }
        if (/base64/i.test(head!) && /text\//i.test(head!)) {
          return `${head}\n${Buffer.from(body, 'base64').toString('utf8')}`;
        }
        return part;
      })
      .join('\n');

  async function quoteFor(taxation: string) {
    const stock = await stockServices(app);
    const { chef, tenant, quantityOf } = await stockCompany(owner, stock);
    await stock.company.update(
      tenant,
      companyInput({ name: 'Licht <&> Ton', email: 'post@example.com', taxation }),
    );
    const customerId = await stock.customers.create(chef, { name: 'Stadtwerke' });
    const orderId = await stock.orders.create(chef, {
      name: 'Sommerfest',
      kind: 'event',
      customerId,
      startsOn: '2027-01-07',
      startsAt: '08:00',
      endsOn: '2027-01-07',
      endsAt: '18:00',
    });
    const articleId = await quantityOf('Lampe', 5, { dailyPrice: '100', pricing: 'daily' });
    await stock.bookings.set(chef, orderId, { type: 'article', id: articleId }, { quantity: '1' });
    const id = await stock.documents.create(chef, orderId, 'quote');
    const mails = createDocumentMailService({ ...stock, mail: service });
    return { stock, chef, tenant, id, mails };
  }
  const to = { to: 'alex@example.com', greeting: 'Hallo Alex,' };

  it('gehen erst fertig raus, mit PDF, Anrede und Betrag', async () => {
    const { stock, chef, tenant, id, mails } = await quoteFor('standard');
    await expect(mails.send(chef, id, to)).rejects.toMatchObject({ field: 'form' });
    await stock.documents.issue(chef, id);
    await service.company.useOwn(tenant, input);
    await mails.send(chef, id, to);
    const mailText = partsOf(received.at(-1)!);
    expect(mailText).toContain('Hallo Alex,');
    expect(mailText).toContain('Gesamtbetrag inkl. MwSt.: 119,00');
    expect(mailText).toContain('Licht &lt;&amp;&gt; Ton');
    expect(mailText).toMatch(/application\/pdf/);
    expect(mailText).toContain('AN-2027-0001.pdf');
    expect(mailText).not.toMatch(/\{\{|crewstage-logo|Gesendet mit CrewStage|Ort:/);
    expect(await stock.documents.get(chef, id)).toMatchObject({ sentTo: 'alex@example.com' });
  });

  it('nennen bei Kleinunternehmern keine Mehrwertsteuer', async () => {
    const { stock, chef, tenant, id, mails } = await quoteFor('small_business');
    await stock.documents.issue(chef, id);
    await service.company.useOwn(tenant, input);
    await mails.send(chef, id, to);
    const mailText = partsOf(received.at(-1)!);
    expect(mailText).toContain('Gesamtbetrag: 100,00');
    expect(mailText).not.toContain('MwSt');
  });

  it('bleiben fertig und ungesendet, wenn der Versand scheitert', async () => {
    const { stock, chef, tenant, id, mails } = await quoteFor('standard');
    await stock.documents.issue(chef, id);
    await service.company.useOwn(tenant, { ...input, password: 'falsch' });
    await expect(mails.send(chef, id, to)).rejects.toMatchObject({
      field: 'form',
      message: expect.stringContaining('Passwort'),
    });
    expect(await stock.documents.get(chef, id)).toMatchObject({ status: 'issued', sentAt: null });
  });

  it('füllen Abschnitte nur mit Wert', async () => {
    const content = await renderMail('lieferschein', {
      auftrag_name: 'Fest',
      anrede: 'Guten Tag,',
      beleg_nummer: 'LS-1',
      ort: 'Park {{firma_name}}',
      absender_name: 'Kim',
      firma_name: 'Ton GmbH',
      firma_farbe: '#00707a',
      firma_angaben: 'Weg 1\nOrt',
      firma_angaben_text: 'Weg 1\nOrt',
      firma_logo: '',
      firma_logo_breite: '',
      firma_logo_hoehe: '',
      ueber_crewstage: 'ja',
      firma_antwort_adresse: 'post@example.com',
      uebergabe: 'morgen',
      rueckgabe: 'übermorgen',
    });
    expect(content.subject).toBe('Lieferschein LS-1: Fest');
    // Was ein Nutzer einträgt, wird nie selbst zur Vorlage.
    expect(content.text).toContain('Ort: Park {{firma_name}}\n');
    expect(content.text).toContain('Ihre Antwort geht direkt an post@example.com.');
    expect(content.html).toContain('Weg 1<br>Ort');
    expect(content.html).toMatch(/>\s*Ton GmbH\s*<\/p>/);
    expect(content.html).not.toContain('cid:');
    expect(content.attachments).toEqual([]);
  });
});

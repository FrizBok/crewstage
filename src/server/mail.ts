import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { createTransport } from 'nodemailer';
import { mailSecurity, mailSettings } from '../db/schema.ts';
import type { createWithTenant, TenantContext } from '../db/tenant.ts';
import { emailAddress, InputError, optionalText, requiredText } from './input.ts';
import { decryptSecret, encryptSecret } from './secrets.ts';

/** Was die Einstellungen anzeigen. Das Passwort verlässt den Server nie wieder. */
export type MailSettings = Omit<StoredSettings, 'passwordEncrypted'>;
type StoredSettings = Pick<
  typeof mailSettings.$inferSelect,
  'host' | 'port' | 'security' | 'username' | 'fromName' | 'fromAddress' | 'passwordEncrypted'
>;
export type MailSettingsInput = Record<keyof MailSettings | 'password', unknown>;

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Der Versand hat nicht geklappt; die Meldung sagt dem Chef, woran es liegt. */
export class MailError extends Error {}

interface Options {
  withTenant: ReturnType<typeof createWithTenant>;
  /** Mailserver im eigenen Netz zulassen, für Tests und Betrieb im Haus. */
  allowPrivateHosts?: boolean;
}

const allowedPorts = [25, 465, 587, 2525];

export function createMailService({ withTenant, allowPrivateHosts = false }: Options) {
  async function load(tenant: TenantContext): Promise<StoredSettings | null> {
    const [row] = await withTenant(tenant, (tx) => tx.select().from(mailSettings));
    return row ?? null;
  }

  async function settings(tenant: TenantContext): Promise<MailSettings | null> {
    const row = await load(tenant);
    if (!row) return null;
    const { host, port, security, username, fromName, fromAddress } = row;
    return { host, port, security, username, fromName, fromAddress };
  }

  async function save(tenant: TenantContext, input: MailSettingsInput): Promise<void> {
    const values = checkInput(input);
    const password = typeof input.password === 'string' ? input.password : '';
    const existing = await load(tenant);
    // Das gespeicherte Passwort geht nie an einen anderen Server als den, für den es eingetragen wurde.
    const canKeep = existing?.host === values.host && existing.username === values.username;
    if (!password && !canKeep) {
      throw new InputError('password', 'Trag das Passwort des Postfachs ein.');
    }
    const row = {
      ...values,
      passwordEncrypted: password
        ? encryptSecret(password, tenant.companyId)
        : existing!.passwordEncrypted,
    };
    await withTenant(tenant, (tx) =>
      tx
        .insert(mailSettings)
        .values({ companyId: tenant.companyId, ...row })
        .onConflictDoUpdate({ target: mailSettings.companyId, set: row }),
    );
  }

  async function remove(tenant: TenantContext): Promise<void> {
    await withTenant(tenant, (tx) => tx.delete(mailSettings));
  }

  /** Liefert false, wenn die Firma keinen Versand eingerichtet hat. */
  async function send(tenant: TenantContext, mail: Mail): Promise<boolean> {
    const stored = await load(tenant);
    if (!stored) return false;

    const address = await resolveHost(stored.host, allowPrivateHosts);
    const transport = createTransport({
      host: address,
      port: stored.port,
      secure: stored.security === 'tls',
      requireTLS: true,
      tls: isIP(stored.host) ? {} : { servername: stored.host },
      auth: {
        user: stored.username,
        pass: decryptSecret(stored.passwordEncrypted, tenant.companyId),
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    try {
      await transport.sendMail({
        from: { name: stored.fromName, address: stored.fromAddress },
        ...mail,
      });
      return true;
    } catch (error) {
      throw new MailError(explain(error), { cause: error });
    } finally {
      transport.close();
    }
  }

  return { settings, save, remove, send };
}

export type MailService = ReturnType<typeof createMailService>;

function checkInput(input: MailSettingsInput): MailSettings {
  const host = requiredText(
    'host',
    input.host,
    'Trag den Mailserver ein, zum Beispiel smtp.firma.de.',
  );
  if (!/^[a-z0-9.:-]+$/i.test(host)) {
    throw new InputError(
      'host',
      'Trag nur den Namen des Servers ein, ohne https:// und Leerzeichen.',
    );
  }
  const port = Number(input.port);
  if (!allowedPorts.includes(port)) {
    throw new InputError(
      'port',
      `Möglich sind ${allowedPorts.join(', ')}. Üblich ist 587 oder 465.`,
    );
  }
  const security = mailSecurity.enumValues.find((value) => value === input.security);
  if (!security) throw new InputError('security', 'Wähl die Verschlüsselung.');
  return {
    host: host.toLowerCase(),
    port,
    security,
    username: requiredText('username', input.username, 'Trag den Benutzernamen des Postfachs ein.'),
    fromAddress: emailAddress('fromAddress', input.fromAddress),
    fromName: optionalText('fromName', input.fromName, 100),
  };
}

const privateNetworks = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['224.0.0.0', 3],
] as const) {
  privateNetworks.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 127],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  privateNetworks.addSubnet(network, prefix, 'ipv6');
}

export const isPrivateAddress = (address: string) =>
  privateNetworks.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');

/**
 * Löst den Namen selbst auf und verbindet dann mit genau dieser Adresse. Sonst könnte eine Firma
 * über den "Mailserver" Dienste im internen Netz des Servers abtasten.
 */
async function resolveHost(host: string, allowPrivateHosts: boolean): Promise<string> {
  const addresses = await lookup(host, { all: true }).catch(() => []);
  const [first] = addresses;
  if (!first) throw new MailError(`Den Mailserver „${host}“ gibt es nicht. Prüf die Schreibweise.`);
  if (!allowPrivateHosts && addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new MailError(`„${host}“ liegt in einem internen Netz und ist nicht erlaubt.`);
  }
  return first.address;
}

function explain(error: unknown): string {
  const { code, responseCode } = error as { code?: string; responseCode?: number };
  switch (code) {
    case 'EAUTH':
      return 'Der Mailserver nimmt Benutzername oder Passwort nicht an.';
    case 'ETLS':
      return 'Die Verschlüsselung passt nicht zum Mailserver. Probier die andere Einstellung mit dem passenden Port.';
    case 'EENVELOPE':
      return 'Der Mailserver lehnt Absender oder Empfänger ab. Meist muss der Absender zum Postfach gehören.';
    case 'ECONNECTION':
    case 'ESOCKET':
    case 'ETIMEDOUT':
    case 'EDNS':
      return 'Der Mailserver ist so nicht erreichbar. Prüf Server, Port und Verschlüsselung.';
    default:
      return responseCode
        ? `Der Mailserver hat die Nachricht abgelehnt (Fehler ${responseCode}).`
        : 'Die Nachricht ließ sich nicht verschicken.';
  }
}

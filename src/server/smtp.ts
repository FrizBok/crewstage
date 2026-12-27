import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { createTransport } from 'nodemailer';
import { mailSecurity, type mailSettings } from '../db/schema.ts';
import { emailAddress, InputError, optionalText, requiredText } from './input.ts';
import { decryptSecret, encryptSecret } from './secrets.ts';

export type StoredAccess = Pick<
  typeof mailSettings.$inferSelect,
  'host' | 'port' | 'security' | 'username' | 'fromName' | 'fromAddress' | 'passwordEncrypted'
>;
/** Was die Einstellungen anzeigen. Das Passwort verlässt den Server nie wieder. */
export type SmtpAccess = Omit<StoredAccess, 'passwordEncrypted'>;
export type SmtpInput = Record<keyof SmtpAccess | 'password', unknown>;

export interface MailContent {
  subject: string;
  text: string;
  html?: string;
  /** Mit cid: ein Bild, auf das das HTML verweist. Ohne: ein gewöhnlicher Anhang. */
  attachments?: { filename: string; content: Buffer; cid?: string; contentType?: string }[];
}

export interface Mail extends MailContent {
  to: string;
}

/** Der Versand hat nicht geklappt; die Meldung sagt, woran es liegt. */
export class MailError extends Error {}

const allowedPorts = [25, 465, 587, 2525];

export const withoutPassword = ({
  host,
  port,
  security,
  username,
  fromName,
  fromAddress,
}: StoredAccess): SmtpAccess => ({ host, port, security, username, fromName, fromAddress });

/** Prüft die Eingabe und verschlüsselt das Passwort. Der Kontext bindet es an seinen Besitzer. */
export function sealAccess(
  input: SmtpInput,
  existing: StoredAccess | null,
  context: string,
): StoredAccess {
  const access = checkInput(input);
  if (typeof input.password === 'string' && input.password) {
    return { ...access, passwordEncrypted: encryptSecret(input.password, context) };
  }
  // Das gespeicherte Passwort geht nie an einen anderen Server als den, für den es eingetragen wurde.
  if (existing?.host !== access.host || existing.username !== access.username) {
    throw new InputError('password', 'Trag das Passwort des Postfachs ein.');
  }
  return { ...access, passwordEncrypted: existing.passwordEncrypted };
}

export async function deliver(
  access: StoredAccess,
  context: string,
  mail: Mail & { fromName?: string; replyTo?: string },
  options: { allowPrivateHosts: boolean },
): Promise<void> {
  const { fromName, ...message } = mail;
  const address = await resolveHost(access.host, options.allowPrivateHosts);
  const transport = createTransport({
    host: address,
    port: access.port,
    secure: access.security === 'tls',
    requireTLS: true,
    tls: isIP(access.host) ? {} : { servername: access.host },
    auth: {
      user: access.username,
      pass: decryptSecret(access.passwordEncrypted, context),
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  try {
    await transport.sendMail({
      from: { name: fromName ?? access.fromName, address: access.fromAddress },
      ...message,
    });
  } catch (error) {
    throw new MailError(explain(error), { cause: error });
  } finally {
    transport.close();
  }
}

function checkInput(input: SmtpInput): SmtpAccess {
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
  // Docker-Netze haben ab Werk kein IPv6, dort käme die Verbindung zu so einer Adresse nie zustande.
  const addresses = await lookup(host, { all: true, order: 'ipv4first' }).catch(() => []);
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

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { requiredEnv } from '../db/config.ts';

const algorithm = 'aes-256-gcm';

function key(): Buffer {
  const value = Buffer.from(requiredEnv('SECRET_KEY'), 'hex');
  if (value.length !== 32) throw new Error('SECRET_KEY muss aus 64 Hexadezimalzeichen bestehen');
  return value;
}

/** Verschlüsselt Zugangsdaten für die Datenbank. Der Geheimtext gilt nur zusammen mit dem Kontext. */
export function encryptSecret(secret: string, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(algorithm, key(), iv).setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data]
    .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
    .join('.');
}

export function decryptSecret(encrypted: string, context: string): string {
  const [version, iv, tag, data] = encrypted.split('.');
  if (version !== 'v1' || !iv || !tag || data === undefined) {
    throw new Error('Unbekanntes Format verschlüsselter Zugangsdaten');
  }
  const decipher = createDecipheriv(algorithm, key(), Buffer.from(iv, 'base64url'))
    .setAAD(Buffer.from(context))
    .setAuthTag(Buffer.from(tag, 'base64url'));
  return (
    decipher.update(Buffer.from(data, 'base64url'), undefined, 'utf8') + decipher.final('utf8')
  );
}

import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { InputError } from './input.ts';

// OWASP-Empfehlung für scrypt mit 32 MB Speicher je Berechnung.
const cost = { N: 2 ** 15, r: 8, p: 3 };
const keyLength = 32;

export const minPasswordLength = 10;
const maxPasswordLength = 200;

export function checkNewPassword(field: string, password: unknown): string {
  if (typeof password !== 'string' || password.length < minPasswordLength) {
    throw new InputError(field, `Nimm mindestens ${minPasswordLength} Zeichen.`);
  }
  if (password.length > maxPasswordLength) {
    throw new InputError(field, `Nimm höchstens ${maxPasswordLength} Zeichen.`);
  }
  return password;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, cost);
  return ['scrypt', cost.N, cost.r, cost.p, salt.toString('base64'), key.toString('base64')].join(
    '$',
  );
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, N, r, p, salt, key] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !key) throw new Error('Unbekanntes Passwortformat');
  const expected = Buffer.from(key, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'), {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function derive(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // Umlaute kommen je nach Gerät zusammengesetzt oder zerlegt an.
    scrypt(
      password.normalize('NFKC'),
      salt,
      keyLength,
      { ...options, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

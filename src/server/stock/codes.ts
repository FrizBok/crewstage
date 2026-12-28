import { randomBytes } from 'node:crypto';

// Ohne i, l, o und u: Die Kennung steht auch lesbar auf dem Etikett und wird zur Not abgetippt.
const alphabet = '0123456789abcdefghjkmnpqrstvwxyz';
const length = 10;
const pattern = new RegExp(`^[${alphabet}]{${length}}$`);

export const newCode = () =>
  Array.from(randomBytes(length), (byte) => alphabet[byte % alphabet.length]).join('');

/**
 * Findet die Kennung in dem, was Kamera, Handscanner oder Tastatur liefern. Bei einer Adresse zählt nur
 * der Pfad, damit alte Etiketten auch nach einem Umzug auf eine andere Adresse gelten.
 */
export function codeIn(text: string): string | null {
  const candidate = (/\/e\/([^/?#]+)\/?$/i.exec(text.trim())?.[1] ?? text.trim()).toLowerCase();
  return pattern.test(candidate) ? candidate : null;
}

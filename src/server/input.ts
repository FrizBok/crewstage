/** Eingabe, die der Nutzer selbst beheben kann. Die Meldung steht so am Feld. */
export class InputError extends Error {
  readonly field: string;

  constructor(field: string, message: string) {
    super(message);
    this.field = field;
  }
}

export function requiredText(field: string, value: unknown, message: string, max = 200): string {
  const text = optionalText(field, value, max);
  if (!text) throw new InputError(field, message);
  return text;
}

export function optionalText(field: string, value: unknown, max = 200): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length > max) throw new InputError(field, `Kürz den Text auf höchstens ${max} Zeichen.`);
  return text;
}

export function emailAddress(field: string, value: unknown): string {
  const email = optionalText(field, value).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new InputError(field, 'Trag eine E-Mail-Adresse ein, zum Beispiel name@firma.de.');
  }
  return email;
}

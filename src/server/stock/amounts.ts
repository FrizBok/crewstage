import { InputError, optionalText } from '../input.ts';

/* Zahlen und Geldbeträge aus deutscher Eingabe. Geld ist überall eine ganze Zahl in Cent. */

const maxEuros = 1_000_000;

/** „1.290,00“, „75“ und „75.50“ gelten. Mehrdeutiges wie „1.29,0“ wird abgelehnt statt geraten. */
export function decimal(text: string): number | null {
  const isGrouped = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text);
  if (!isGrouped && !/^\d+([.,]\d{1,2})?$/.test(text)) return null;
  return Number((isGrouped ? text.replaceAll('.', '') : text).replace(',', '.'));
}

/** Leere Eingabe ergibt null, also „kein Betrag“. */
export function euroCents(field: string, value: unknown): number | null {
  const text = optionalText(field, value).replace(/\s*€$/, '');
  if (!text) return null;
  const euros = decimal(text);
  if (euros === null) {
    throw new InputError(field, 'Trag den Betrag als Zahl ein, zum Beispiel 75,00.');
  }
  if (euros > maxEuros) throw new InputError(field, 'Der Betrag ist zu groß.');
  return Math.round(euros * 100);
}

export function wholeNumber(
  field: string,
  value: unknown,
  { min, max = 1_000_000 }: { min: number; max?: number },
): number {
  const text = optionalText(field, value);
  const number = /^\d{1,3}(\.\d{3})+$/.test(text) ? text.replaceAll('.', '') : text;
  if (!/^\d{1,9}$/.test(number) || Number(number) < min || Number(number) > max) {
    throw new InputError(
      field,
      `Trag eine ganze Zahl von ${min} bis ${max.toLocaleString('de-DE')} ein.`,
    );
  }
  return Number(number);
}

/** Faktor der Mietstaffel, zum Beispiel „1,5“. */
export function factor(field: string, value: unknown): number {
  const number = decimal(optionalText(field, value));
  if (number === null || number > 1000) {
    throw new InputError(field, 'Trag den Faktor als Zahl ein, zum Beispiel 1,5.');
  }
  return number;
}

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const plain = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, useGrouping: false });

export const formatEuro = (cents: number) => euro.format(cents / 100);
/** Für Eingabefelder, ohne Währung. */
export const euroInput = (cents: number | null) =>
  cents === null ? '' : plain.format(cents / 100);

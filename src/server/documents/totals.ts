import { type Taxation, withVat } from '../taxation.ts';
import type { DocumentContent, Item } from './model.ts';

/*
 * Rechnet Belege. Faktoren, Mengen und Prozent haben zwei Nachkommastellen; in Hundertsteln gerechnet
 * entsteht kein Rundungsfehler. Gerundet wird bei jedem Schritt, der auf dem Beleg steht. So lässt sich
 * alles mit dem Taschenrechner nachrechnen.
 */

const hundredths = (value: number) => Math.round(value * 100);
/** Kaufmännisch gerundet, auch bei Abzügen mit Minus davor. */
const rounded = (value: number) => Math.sign(value) * Math.round(Math.abs(value));
const share = (cents: number, percent: number) => rounded((cents * hundredths(percent)) / 10_000);

/** Einzelpreis für den ganzen Zeitraum. */
export const unitCents = ({ priceCents, factor }: Pick<Item, 'priceCents' | 'factor'>) =>
  rounded(((priceCents ?? 0) * hundredths(factor)) / 100);

export function itemCents(item: Item): number {
  const full = rounded((unitCents(item) * hundredths(item.quantity)) / 100);
  return full - share(full, item.discount);
}

const sumOf = (items: Item[]) =>
  items.reduce((all, item) => all + (item.isOptional ? 0 : itemCents(item)), 0);

export interface Totals {
  /** Je Gruppe, in derselben Reihenfolge. */
  groups: number[];
  /** Alle Positionen vor dem Rabatt auf alles. */
  sumCents: number;
  discountCents: number;
  /** Nach Rabatt, ohne Umsatzsteuer. */
  netCents: number;
  vatCents: number;
  totalCents: number;
}

export function totalsOf(
  { groups, discount }: Pick<DocumentContent, 'groups' | 'discount'>,
  taxation: Taxation,
): Totals {
  const sums = groups.map(({ items }) => sumOf(items));
  const sumCents = sums.reduce((all, one) => all + one, 0);
  const discountCents = share(sumCents, discount);
  const netCents = sumCents - discountCents;
  return { groups: sums, sumCents, discountCents, netCents, ...withVat(netCents, taxation) };
}

/** Positionen, die ohne Preis auf dem Beleg stünden. */
export const unpriced = ({ groups }: Pick<DocumentContent, 'groups'>) =>
  groups.flatMap(({ items }) => items).filter((item) => item.priceCents === null);

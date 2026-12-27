import type { pricing } from '../../db/schema.ts';

export type Pricing = (typeof pricing.enumValues)[number];

export interface PriceScale {
  /** Stelle 1: Faktor für einen Miettag, Stelle 2: für zwei und so weiter. */
  factors: number[];
  /** Kommt für jeden Tag hinzu, der über die Liste hinausgeht. */
  extraDayFactor: number;
}

/** Vorschlag, bis die Firma ihre eigene Staffel einträgt. */
export const suggestedScale: PriceScale = {
  factors: [1, 1.5, 2, 2.5, 3, 3.5, 4],
  extraDayFactor: 0.25,
};

export function rentalFactor(pricing: Pricing, days: number, scale: PriceScale): number {
  if (pricing === 'daily') return days;
  const { factors, extraDayFactor } = scale;
  const listed = factors[Math.min(days, factors.length) - 1]!;
  return listed + Math.max(0, days - factors.length) * extraDayFactor;
}

/** Mietpreis eines Stücks ohne Umsatzsteuer für eine Zahl von Kalendertagen, Abhol- und Rückgabetag zählen mit. */
export function rentalPriceCents(
  dailyPriceCents: number,
  pricing: Pricing,
  days: number,
  scale: PriceScale,
): number {
  // Faktoren haben zwei Nachkommastellen. In Hundertsteln gerechnet entsteht kein Rundungsfehler.
  const hundredths = Math.round(rentalFactor(pricing, days, scale) * 100);
  return Math.round((dailyPriceCents * hundredths) / 100);
}

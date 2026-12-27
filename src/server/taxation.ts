import type { taxation } from '../db/schema.ts';

export type Taxation = (typeof taxation.enumValues)[number];

/** Umsatzsteuer in Prozent, die auf die Mietpreise der Firma kommt. */
export const vatPercent: Record<Taxation, number> = { standard: 19, small_business: 0 };

export const taxationLabels: Record<Taxation, string> = {
  standard: 'Normale Besteuerung (19 %)',
  small_business: 'Kleinunternehmerregelung (0 %)',
};

/** Mietpreise sind netto. Ohne Umsatzsteuer zahlt der Kunde genau den eingetragenen Preis. */
export const dailyRentLabel = (taxation: Taxation) =>
  `Miete pro Tag, ${taxation === 'standard' ? 'netto' : 'Endpreis'}`;

/** Steuer und Gesamtbetrag zu einer Summe aus Mietpreisen. Gerundet wird einmal, auf die Summe. */
export function withVat(sumCents: number, taxation: Taxation) {
  const vatCents = Math.round((sumCents * vatPercent[taxation]) / 100);
  return { vatCents, totalCents: sumCents + vatCents };
}

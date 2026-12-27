import { priceScales } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { InputError } from '../input.ts';
import { factor } from './amounts.ts';
import { type PriceScale, suggestedScale } from './pricing.ts';
import { type Actor, type StockOptions, tenantOf } from './shared.ts';

const maxDays = 60;

/** Die eigene Staffel der Firma oder der Vorschlag. */
export async function loadScale(tx: TenantTransaction): Promise<PriceScale> {
  const [row] = await tx.select().from(priceScales);
  return row ?? suggestedScale;
}

/** Die Mietstaffel der Firma. Jede Firma hat höchstens eine. */
export function createScaleService({ withTenant }: StockOptions) {
  async function get(actor: Actor): Promise<PriceScale & { isSuggestion: boolean }> {
    const [row] = await withTenant(tenantOf(actor), (tx) => tx.select().from(priceScales));
    return row
      ? { factors: row.factors, extraDayFactor: row.extraDayFactor, isSuggestion: false }
      : { ...suggestedScale, isSuggestion: true };
  }

  /** factors: Eingaben der Reihe nach ab einem Miettag. Die Felder heißen factor-1, factor-2 und so weiter. */
  async function save(
    actor: Actor,
    input: { factors: unknown[]; extraDayFactor: unknown },
  ): Promise<void> {
    if (input.factors.length === 0 || input.factors.length > maxDays) {
      throw new InputError('form', `Die Staffel hat 1 bis ${maxDays} Tage.`);
    }
    const factors = input.factors.map((value, i) => factor(`factor-${i + 1}`, value));
    factors.forEach((value, i) => {
      if (value === 0)
        throw new InputError(`factor-${i + 1}`, 'Der Faktor muss größer als 0 sein.');
      if (i > 0 && value < factors[i - 1]!) {
        throw new InputError(
          `factor-${i + 1}`,
          'Mehr Tage dürfen nicht billiger sein als weniger Tage.',
        );
      }
    });
    const values = { factors, extraDayFactor: factor('extraDayFactor', input.extraDayFactor) };
    await withTenant(tenantOf(actor), (tx) =>
      tx
        .insert(priceScales)
        .values({ companyId: actor.companyId, ...values })
        .onConflictDoUpdate({ target: priceScales.companyId, set: values }),
    );
  }

  return { get, save };
}

import { and, eq, max, sql } from 'drizzle-orm';
import { documents, numberRanges } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { InputError, requiredText } from '../input.ts';
import type { OrderOptions } from '../orders/shared.ts';
import { wholeNumber } from '../stock/amounts.ts';
import { type Actor, tenantOf } from '../stock/shared.ts';
import { type DocumentKind, documentKinds } from './model.ts';

/* Belegnummern aus einem Muster wie „AN-{jahr}-{nr}“. */

const startPatterns: Record<DocumentKind, string> = {
  quote: 'AN-{jahr}-{nr}',
  confirmation: 'AB-{jahr}-{nr}',
  delivery: 'LS-{jahr}-{nr}',
};

export interface NumberRange {
  pattern: string;
  /** Die nächste Nummer ist mindestens diese. */
  startNumber: number;
  startYear: number;
}

const hasYear = (pattern: string) => pattern.includes('{jahr}');

export const formatNumber = (pattern: string, sequence: number, year: number) =>
  pattern.replaceAll('{jahr}', String(year)).replaceAll('{nr}', String(sequence).padStart(4, '0'));

async function loadRange(tx: TenantTransaction, kind: DocumentKind): Promise<NumberRange> {
  const [own] = await tx.select().from(numberRanges).where(eq(numberRanges.kind, kind));
  return own ?? { pattern: startPatterns[kind], startNumber: 1, startYear: 0 };
}

export interface TakenNumber {
  number: string;
  sequence: number;
  sequenceYear: number;
}

/** Die nächste freie Nummer. Zum Vergeben vorher lockNumbers aufrufen. */
async function nextNumber(
  tx: TenantTransaction,
  kind: DocumentKind,
  year: number,
): Promise<TakenNumber> {
  const { pattern, startNumber, startYear } = await loadRange(tx, kind);
  const isYearly = hasYear(pattern);
  const [last] = await tx
    .select({ sequence: max(documents.sequence) })
    .from(documents)
    .where(and(eq(documents.kind, kind), isYearly ? eq(documents.sequenceYear, year) : undefined));
  const start = !isYearly || startYear === year ? startNumber : 1;
  let sequence = Math.max((last?.sequence ?? 0) + 1, start);
  // Nach einem Wechsel des Musters kann eine Nummer schon aus dem alten stammen.
  for (;;) {
    const number = formatNumber(pattern, sequence, year);
    const [taken] = await tx
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.kind, kind), eq(documents.number, number)))
      .limit(1);
    if (!taken) return { number, sequence, sequenceYear: year };
    sequence += 1;
  }
}

/** Vergibt eine Nummer. Nur einer je Firma tut das gerade, sonst bekämen zwei Belege dieselbe. */
export async function takeNumber(
  tx: TenantTransaction,
  companyId: string,
  kind: DocumentKind,
  today: string,
): Promise<TakenNumber> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`document:${companyId}`}, 0))`,
  );
  return nextNumber(tx, kind, Number(today.slice(0, 4)));
}

export type RangesInput = Record<DocumentKind, { pattern: unknown; startNumber: unknown }>;

export function createNumberService({ withTenant, today }: OrderOptions) {
  const year = () => Number(today().slice(0, 4));

  /** Muster und die Nummer, die der nächste Beleg bekommt. */
  async function get(actor: Actor) {
    return withTenant(tenantOf(actor), async (tx) => {
      const one = async (kind: DocumentKind) => {
        const { pattern } = await loadRange(tx, kind);
        return { pattern, ...(await nextNumber(tx, kind, year())) };
      };
      return {
        quote: await one('quote'),
        confirmation: await one('confirmation'),
        delivery: await one('delivery'),
      } satisfies Record<DocumentKind, unknown>;
    });
  }

  /** Die Felder heißen quotePattern, quoteStart und so weiter. */
  async function save(actor: Actor, input: RangesInput): Promise<void> {
    const values = documentKinds.map((kind) => ({
      kind,
      pattern: checkedPattern(`${kind}Pattern`, input[kind].pattern),
      startNumber: wholeNumber(`${kind}Start`, input[kind].startNumber, { min: 1 }),
      startYear: year(),
    }));
    await withTenant(tenantOf(actor), async (tx) => {
      for (const one of values) {
        const current = await loadRange(tx, one.kind);
        const next = await nextNumber(tx, one.kind, year());
        // Unverändertes bleibt beim mitgelieferten Muster und steht nicht im Protokoll.
        if (one.pattern === current.pattern && one.startNumber === next.sequence) continue;
        await tx
          .insert(numberRanges)
          .values({ companyId: actor.companyId, ...one })
          .onConflictDoUpdate({
            target: [numberRanges.companyId, numberRanges.kind],
            set: { pattern: one.pattern, startNumber: one.startNumber, startYear: one.startYear },
          });
      }
    });
  }

  return { get, save };
}

function checkedPattern(field: string, value: unknown): string {
  const pattern = requiredText(
    field,
    value,
    'Trag ein Muster ein, zum Beispiel AN-{jahr}-{nr}.',
    40,
  );
  if (pattern.split('{nr}').length !== 2) {
    throw new InputError(field, 'Im Muster muss einmal {nr} für die laufende Nummer stehen.');
  }
  if (!/^[\p{L}\d ./_-]*$/u.test(pattern.replaceAll('{nr}', '').replaceAll('{jahr}', ''))) {
    throw new InputError(field, 'Nimm nur Buchstaben, Ziffern, Leerzeichen, Punkt und - / _');
  }
  return pattern;
}

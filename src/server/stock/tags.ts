import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { articles, categories, companies, devices } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { InputError, optionalText } from '../input.ts';

/*
 * Geräte-IDs nach dem Muster Firma, Gewerk, laufende Nummer: ABC-TON-0001. Vorhandene IDs lassen sich
 * übernehmen, sie dürfen auch anders aussehen. Ohne ID gilt die Inventarnummer.
 */

/** Länger passt nicht lesbar auf das kleinste Etikett. */
export const maxTagLength = 20;

/** So heißt ein einzelnes Gerät überall, wo neben dem Material seine Nummer steht. */
export const deviceNumber = (device: { tag: string; inventoryNumber: number }) =>
  device.tag || `Nr. ${device.inventoryNumber}`;

/** Dasselbe für Abfragen, in denen die Tabelle devices „d“ heißt. */
export const deviceNumberSql = sql`coalesce(nullif(d.tag, ''), 'Nr. ' || d.inventory_number)`;

export const tagOf = (field: string, value: unknown) => optionalText(field, value, maxTagLength);

/** Kürzel für Firma oder Gewerk. */
export function shortCodeOf(field: string, value: unknown): string {
  const code = optionalText(field, value).toUpperCase();
  if (!/^[A-ZÄÖÜ0-9]{0,5}$/.test(code)) {
    throw new InputError(field, 'Nimm höchstens 5 Buchstaben oder Ziffern.');
  }
  return code;
}

/** Nur einer je Firma vergibt gerade Nummern, sonst bekämen zwei Leute dieselben. */
export async function lockNumbers(tx: TenantTransaction, companyId: string): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`inventory:${companyId}`}, 0))`,
  );
}

/**
 * Vergibt der Reihe nach freie IDs für Geräte eines Materials. taken: IDs, die im selben Schritt
 * von Hand dazukommen. null, solange der Firma oder dem Gewerk das Kürzel fehlt.
 */
export async function tagSequence(
  tx: TenantTransaction,
  articleId: string,
  taken: string[] = [],
): Promise<(() => string) | null> {
  const [codes] = await tx
    .select({ company: companies.shortCode, category: categories.shortCode })
    .from(articles)
    .innerJoin(categories, eq(categories.id, articles.categoryId))
    .innerJoin(companies, eq(companies.id, articles.companyId))
    .where(eq(articles.id, articleId));
  if (!codes?.company || !codes.category) return null;
  const prefix = `${codes.company}-${codes.category}-`;
  // Die Kürzel bestehen nur aus Buchstaben und Ziffern, im Muster haben sie also keine Sonderrolle.
  const pattern = `^${prefix}([0-9]{1,9})$`;
  const [row] = await tx
    .select({
      last: sql<number>`coalesce(max(substring(upper(${devices.tag}) from ${pattern}::text)::int), 0)`,
    })
    .from(devices);
  const numbers = taken.map((tag) => Number(new RegExp(pattern).exec(tag.toUpperCase())?.[1] ?? 0));
  let last = Math.max(row!.last, ...numbers);
  return () => `${prefix}${String(++last).padStart(4, '0')}`;
}

/** Geräte, die noch keine ID haben, die ältesten zuerst. isReady: Firma und Gewerk haben ein Kürzel. */
export const withoutTag = (tx: TenantTransaction) =>
  tx
    .select({
      id: devices.id,
      articleId: devices.articleId,
      isReady: sql<boolean>`(${companies.shortCode} <> '' and ${categories.shortCode} <> '')`,
    })
    .from(devices)
    .innerJoin(articles, eq(articles.id, devices.articleId))
    .innerJoin(categories, eq(categories.id, articles.categoryId))
    .innerJoin(companies, eq(companies.id, devices.companyId))
    .where(and(eq(devices.tag, ''), ne(devices.condition, 'retired')))
    .orderBy(asc(devices.inventoryNumber));

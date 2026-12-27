import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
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

/** Womit die IDs eines Materials beginnen und wie ihre Nummer aussieht. null: Es fehlen Kürzel. */
async function tagFormat(tx: TenantTransaction, articleId: string) {
  const [row] = await tx
    .select({
      company: companies.shortCode,
      category: categories.shortCode,
      digits: categories.numberDigits,
    })
    .from(articles)
    .innerJoin(categories, eq(categories.id, articles.categoryId))
    .innerJoin(companies, eq(companies.id, articles.companyId))
    .where(eq(articles.id, articleId));
  if (!row?.company || !row.category) return null;
  const prefix = `${row.company}-${row.category}-`;
  return {
    prefix,
    withNumber: (number: number | string) => prefix + String(number).padStart(row.digits, '0'),
  };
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
  const format = await tagFormat(tx, articleId);
  if (!format) return null;
  // Die Kürzel bestehen nur aus Buchstaben und Ziffern, im Muster haben sie also keine Sonderrolle.
  const pattern = `^${format.prefix}([0-9]{1,9})$`;
  const [row] = await tx
    .select({
      last: sql<number>`coalesce(max(substring(upper(${devices.tag}) from ${pattern}::text)::int), 0)`,
    })
    .from(devices);
  const numbers = taken.map((tag) => Number(new RegExp(pattern).exec(tag.toUpperCase())?.[1] ?? 0));
  let last = Math.max(row!.last, ...numbers);
  return () => format.withNumber(++last);
}

/**
 * Fortlaufende IDs ab einer ersten: Aus ABC-K-00098 werden ABC-K-00099, ABC-K-00100 und so weiter.
 * Eine bloße Nummer gilt als Nummer im Gewerk, sobald Firma und Gewerk ein Kürzel haben.
 */
export async function tagSeries(
  tx: TenantTransaction,
  articleId: string,
  firstTag: string,
  count: number,
): Promise<string[]> {
  const field = 'firstTag';
  const isNumber = /^\d+$/.test(firstTag);
  const first = (isNumber && (await tagFormat(tx, articleId))?.withNumber(firstTag)) || firstTag;
  const [, start, number] = /^(.*?)(\d+)$/.exec(first) ?? [];
  if (start === undefined || !number) {
    throw new InputError(field, 'Die erste ID muss mit einer Nummer enden, zum Beispiel K-00001.');
  }
  const tags = Array.from(
    { length: count },
    (_, i) => start + String(BigInt(number) + BigInt(i)).padStart(number.length, '0'),
  );
  tagOf(field, tags.at(-1));
  const lower = sql<string>`lower(${devices.tag})`;
  const used = await tx
    .select({ tag: lower })
    .from(devices)
    .where(
      inArray(
        lower,
        tags.map((tag) => tag.toLowerCase()),
      ),
    );
  const taken = tags.find((tag) => used.some((one) => one.tag === tag.toLowerCase()));
  if (taken) {
    throw new InputError(
      field,
      used.length === 1
        ? `${taken} gibt es schon.`
        : `${used.length} dieser IDs gibt es schon, die erste ist ${taken}.`,
    );
  }
  return tags;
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

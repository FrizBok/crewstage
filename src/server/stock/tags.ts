import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { articles, categories, companies, devices } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { InputError, optionalText } from '../input.ts';
import { maxTagLength, paddedNumber, tagPrefix } from './tag-pattern.ts';

/*
 * Geräte-IDs nach dem Muster der Firma, in der Vorgabe ABC-TON-0001. Vorhandene IDs lassen sich
 * übernehmen, sie dürfen auch anders aussehen. Ohne ID gilt die Inventarnummer.
 */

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

interface TagFormat {
  prefix: string;
  digits: number;
}

/** Womit neue IDs je Gewerk beginnen und wie lang ihre Nummer ist. null: Es fehlt ein Kürzel. */
async function tagFormats(tx: TenantTransaction): Promise<Map<string, TagFormat | null>> {
  const rows = await tx
    .select({
      id: categories.id,
      digits: categories.numberDigits,
      category: categories.shortCode,
      company: companies.shortCode,
      pattern: companies.tagPattern,
    })
    .from(categories)
    .innerJoin(companies, eq(companies.id, categories.companyId));
  return new Map(
    rows.map(({ id, digits, pattern, ...codes }) => {
      const prefix = tagPrefix(pattern, codes);
      return [id, prefix === null ? null : { prefix, digits }];
    }),
  );
}

async function tagFormat(tx: TenantTransaction, articleId: string): Promise<TagFormat | null> {
  const [article] = await tx
    .select({ categoryId: articles.categoryId })
    .from(articles)
    .where(eq(articles.id, articleId));
  return (article && (await tagFormats(tx)).get(article.categoryId)) ?? null;
}

/** Die Nummer einer ID, die so beginnt, sonst null. */
function numberAfter(prefix: string, tag: string): string | null {
  if (!tag.toUpperCase().startsWith(prefix.toUpperCase())) return null;
  return /^\d+$/.exec(tag.slice(prefix.length))?.[0] ?? null;
}

/** Die höchste vergebene Nummer hinter einem Anfang, auch von ausgemusterten Geräten. */
async function lastNumber(tx: TenantTransaction, prefix: string): Promise<number> {
  const rest = sql`substr(${devices.tag}, ${prefix.length + 1}::int)`;
  const [row] = await tx
    .select({
      last: sql<number>`coalesce(max(case when ${rest} ~ '^[0-9]{1,9}$' then ${rest}::int end), 0)`,
    })
    .from(devices)
    .where(sql`starts_with(upper(${devices.tag}), upper(${prefix}::text))`);
  return row!.last;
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
  const { prefix, digits } = format;
  const numbers = taken.map((tag) => Number(numberAfter(prefix, tag) ?? 0));
  let last = Math.max(await lastNumber(tx, prefix), ...numbers);
  return () => prefix + paddedNumber(++last, digits);
}

/** Welche ID das nächste Gerät je Gewerk bekäme. null: Es fehlt ein Kürzel. */
export async function nextTagPerCategory(
  tx: TenantTransaction,
): Promise<Record<string, string | null>> {
  const next: Record<string, string | null> = {};
  for (const [id, format] of await tagFormats(tx)) {
    next[id] =
      format &&
      format.prefix + paddedNumber((await lastNumber(tx, format.prefix)) + 1, format.digits);
  }
  return next;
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
  const format = await tagFormat(tx, articleId);
  const isNumber = /^\d+$/.test(firstTag);
  const first =
    isNumber && format ? format.prefix + paddedNumber(firstTag, format.digits) : firstTag;
  // Endet der Anfang selbst auf eine Ziffer, gehört sie nicht zur Nummer.
  const ownNumber = format && numberAfter(format.prefix, first);
  const [, start, number] = ownNumber
    ? [first, first.slice(0, -ownNumber.length), ownNumber]
    : (/^(.*?)(\d+)$/.exec(first) ?? []);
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

/** Geräte, die noch keine ID haben, die ältesten zuerst. isReady: CrewStage kann ihnen eine geben. */
export async function withoutTag(tx: TenantTransaction) {
  const rows = await tx
    .select({
      id: devices.id,
      articleId: devices.articleId,
      categoryId: articles.categoryId,
    })
    .from(devices)
    .innerJoin(articles, eq(articles.id, devices.articleId))
    .where(and(eq(devices.tag, ''), ne(devices.condition, 'retired')))
    .orderBy(asc(devices.inventoryNumber));
  const formats = rows.length ? await tagFormats(tx) : null;
  return rows.map(({ categoryId, ...row }) => ({
    ...row,
    isReady: Boolean(formats?.get(categoryId)),
  }));
}

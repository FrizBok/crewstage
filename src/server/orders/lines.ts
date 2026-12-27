import { asc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { articles, bookings, cases, devices, issuedItems, orders } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import type { ArticleKind } from '../stock/articles.ts';
import type { DeviceCondition } from '../stock/devices.ts';
import { pathsById } from '../stock/places.ts';
import { type PriceScale, rentalPriceCents } from '../stock/pricing.ts';
import { byName } from '../stock/shared.ts';
import { deviceNumber, deviceNumberSql } from '../stock/tags.ts';

/** Etwas, das geladen wurde: ein Gerät, eine Menge oder ein Case. */
export interface Piece {
  /** Kennung der Ausgabe. */
  id: string;
  articleId: string | null;
  deviceId: string | null;
  /** „Nr. 12“ oder bei Mengen leer. */
  detail: string;
  name: string;
  quantity: number;
  returned: number;
  lost: number;
  condition: DeviceCondition | null;
}

/** Inhalt eines Case, solange es noch im Lager steht. */
export interface Content {
  articleId: string;
  name: string;
  detail: string;
  quantity: number;
  /** Warum das Teil nicht mitgeht. */
  staysBecause: 'defective' | 'elsewhere' | null;
}

interface CommonLine {
  id: string;
  name: string;
  location: string | null;
  /** Bei etwas, das nicht gebucht war, aber mitgenommen wurde, 0. */
  booked: number;
  loaded: number;
  returned: number;
  lost: number;
  /** Miete für den ganzen Zeitraum, ohne Umsatzsteuer. null: kein Preis eingetragen. */
  priceCents: number | null;
}
export interface ArticleLine extends CommonLine {
  type: 'article';
  kind: ArticleKind;
  /** Einzelgeräte, von denen im Verleih nur die Anzahl zählt. */
  countedOnly: boolean;
  pieces: Piece[];
}
export interface CaseLine extends CommonLine {
  type: 'case';
  /** Kennung vom Etikett, zum Laden ohne Scan. */
  code: string;
  /** Die Ausgabe des Case selbst, sobald es geladen ist. */
  pieceId: string | null;
  /** Vor dem Laden: was drin ist. */
  contents: Content[];
  /** Nach dem Laden: was mitgegangen ist. */
  pieces: Piece[];
}
export type Line = ArticleLine | CaseLine;

/** Ob im Verleih nur die Stückzahl zählt: bei Mengen immer, bei Einzelgeräten auf Wunsch. */
export const isCounted = ({ kind, countedOnly }: { kind: ArticleKind; countedOnly: boolean }) =>
  kind === 'quantity' || countedOnly;

export const openOf = (
  one: { returned: number; lost: number } & ({ quantity: number } | { loaded: number }),
) => ('quantity' in one ? one.quantity : one.loaded) - one.returned - one.lost;

/** Was aus einem schon zurückgegebenen Case noch fehlt. Solange das Case weg ist, zählt es als Ganzes. */
export const missingFrom = (line: CaseLine) =>
  openOf(line) > 0 ? [] : line.pieces.filter((piece) => openOf(piece) > 0);

export interface Progress {
  total: number;
  loaded: number;
  /** Unterwegs, ein Case als ein Teil. */
  open: number;
}

export function progressOf(lines: Line[]): Progress {
  const sum = (count: (line: Line) => number) => lines.reduce((all, line) => all + count(line), 0);
  return {
    total: sum((line) => Math.max(line.booked, line.loaded)),
    loaded: sum((line) => line.loaded),
    open: sum(
      (line) =>
        openOf(line) +
        (line.type === 'case' ? missingFrom(line).reduce((all, one) => all + openOf(one), 0) : 0),
    ),
  };
}

/** Alles, was an einem Auftrag hängt: gebucht, geladen und zurück. Sortiert nach Lagerort. */
export async function loadLines(
  tx: TenantTransaction,
  orderId: string,
  rent: { days: number; scale: PriceScale },
): Promise<Line[]> {
  const booked = await tx.select().from(bookings).where(eq(bookings.orderId, orderId));
  const issued = await tx
    .select({
      item: issuedItems,
      number: { tag: devices.tag, inventoryNumber: devices.inventoryNumber },
      condition: devices.condition,
    })
    .from(issuedItems)
    .leftJoin(devices, eq(devices.id, issuedItems.deviceId))
    .where(eq(issuedItems.orderId, orderId))
    .orderBy(asc(devices.inventoryNumber), asc(issuedItems.id));

  const caseIds = [...booked, ...issued.map((one) => one.item)].flatMap((one) => one.caseId ?? []);
  const contents = caseIds.length ? await caseContents(tx, caseIds, orderId) : [];
  const caseRows = caseIds.length
    ? await tx.select().from(cases).where(inArray(cases.id, caseIds))
    : [];
  const articleIds = [
    ...booked.map((one) => one.articleId),
    ...issued.map((one) => one.item.articleId),
    ...contents.map((one) => one.articleId),
  ].filter((id) => id !== null);
  const articleRows = articleIds.length
    ? await tx.select().from(articles).where(inArray(articles.id, articleIds))
    : [];
  const articleById = new Map(articleRows.map((one) => [one.id, one]));
  const paths = await pathsById(tx);
  const placeOf = (id: string | null) => (id && paths.get(id)) ?? null;

  const priceOf = (articleId: string, quantity: number): number | null => {
    const article = articleById.get(articleId)!;
    return article.dailyPriceCents === null
      ? null
      : quantity *
          rentalPriceCents(article.dailyPriceCents, article.pricing, rent.days, rent.scale);
  };
  const pieces = issued.map(({ item, number, condition }) => ({
    ...item,
    name: item.articleId ? articleById.get(item.articleId)!.name : '',
    detail: number ? deviceNumber(number) : '',
    condition,
  }));
  const sum = (list: typeof pieces, key: 'quantity' | 'returned' | 'lost') =>
    list.reduce((all, one) => all + one[key], 0);

  const lines: Line[] = [];
  const loose = pieces.filter((one) => one.articleId && !one.inCaseId);
  for (const id of new Set([...booked, ...loose].flatMap((one) => one.articleId ?? []))) {
    const article = articleById.get(id)!;
    const own = loose.filter((one) => one.articleId === id);
    const bookedQuantity = booked.find((one) => one.articleId === id)?.quantity ?? 0;
    const loaded = sum(own, 'quantity');
    lines.push({
      type: 'article',
      id,
      kind: article.kind,
      countedOnly: article.countedOnly,
      name: article.name,
      location: placeOf(article.locationId),
      booked: bookedQuantity,
      loaded,
      returned: sum(own, 'returned'),
      lost: sum(own, 'lost'),
      priceCents: priceOf(id, bookedQuantity),
      pieces: own,
    });
  }
  for (const one of caseRows) {
    const self = pieces.find((piece) => piece.caseId === one.id);
    const isBooked = booked.some((booking) => booking.caseId === one.id);
    const inside = contents.filter((content) => content.caseId === one.id);
    const prices = inside
      .filter((content) => content.staysBecause !== 'defective')
      .map((content) => priceOf(content.articleId, content.quantity));
    lines.push({
      type: 'case',
      id: one.id,
      code: one.code,
      name: one.name,
      location: placeOf(one.locationId),
      booked: isBooked ? 1 : 0,
      loaded: self ? 1 : 0,
      returned: self?.returned ?? 0,
      lost: self?.lost ?? 0,
      priceCents:
        !isBooked || prices.length === 0 || prices.includes(null)
          ? null
          : prices.reduce<number>((all, price) => all + price!, 0),
      pieceId: self?.id ?? null,
      contents: self ? [] : inside,
      pieces: pieces.filter((piece) => piece.inCaseId === one.id),
    });
  }
  return lines.sort(
    (a, b) =>
      // Ohne Lagerort zuletzt.
      Number(a.location === null) - Number(b.location === null) ||
      byName(a.location ?? '', b.location ?? '') ||
      byName(a.name, b.name),
  );
}

/** Der jetzige Inhalt von Cases, ohne Ausgemustertes. */
export async function caseContents(tx: TenantTransaction, caseIds: string[], orderId: string) {
  const otherOrder = alias(orders, 'other_order');
  const { rows } = await tx.execute<
    Content & { caseId: string; deviceId: string | null } & Record<string, unknown>
  >(sql`
    select d.case_id as "caseId", d.id as "deviceId", a.id as "articleId", a.name,
           ${deviceNumberSql} as detail, 1 as quantity,
           case when d.condition <> 'ok' then 'defective'
                when exists (select from issued_items i
                  join ${orders} ${sql.identifier('other_order')} on ${otherOrder.id} = i.order_id
                 where i.device_id = d.id and i.returned + i.lost < i.quantity
                   and i.order_id <> ${orderId}) then 'elsewhere' end as "staysBecause",
           d.inventory_number as position
      from devices d join articles a on a.id = d.article_id
     where d.case_id in ${caseIds}
    union all
    select i.case_id, null, a.id, a.name, '', i.quantity, null, null
      from case_items i join articles a on a.id = i.article_id
     where i.case_id in ${caseIds}
     order by name, position`);
  return rows;
}

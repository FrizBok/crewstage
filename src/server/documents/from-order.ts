import { eq, inArray } from 'drizzle-orm';
import { articles, bookings, categories } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { daysIn } from '../dates.ts';
import { type CaseLine, caseContents, type Line, loadLines } from '../orders/lines.ts';
import type { Order } from '../orders/shared.ts';
import { type PriceScale, rentalFactor } from '../stock/pricing.ts';
import { loadScale } from '../stock/scale.ts';
import { byName } from '../stock/shared.ts';
import type { DocumentContent, DocumentKind, Group, Item } from './model.ts';

/** Etwas aus dem Auftrag, so wie es auf dem Beleg stehen soll. */
export interface Booked {
  group: string;
  item: Omit<Item, 'id' | 'source'> & { source: NonNullable<Item['source']> };
}

/** Gruppe für Cases, deren Inhalt zu verschiedenen Gewerken gehört. */
const casesGroup = 'Cases';

export const factorFor = (days: number, usesScale: boolean, scale: PriceScale) =>
  rentalFactor(usesScale ? 'scale' : 'daily', days, scale);

const blank = {
  description: '',
  unit: 'piece',
  priceCents: null,
  days: null,
  factor: 1,
  usesScale: false,
  discount: 0,
  isOptional: false,
} as const;

/** Material und Cases eines Auftrags, sortiert nach Gewerk und Name. */
export async function bookedItems(
  tx: TenantTransaction,
  order: Order,
  kind: DocumentKind,
): Promise<Booked[]> {
  const found = kind === 'delivery' ? await handedOver(tx, order) : await priced(tx, order);
  const positions = new Map(
    (
      await tx.select({ name: categories.name, position: categories.position }).from(categories)
    ).map((one) => [one.name, one.position]),
  );
  const positionOf = ({ group }: Booked) => positions.get(group) ?? Number.MAX_SAFE_INTEGER;
  return found.sort(
    (a, b) =>
      positionOf(a) - positionOf(b) || byName(a.group, b.group) || byName(a.item.name, b.item.name),
  );
}

async function articlesById(tx: TenantTransaction, ids: string[]) {
  const rows = ids.length
    ? await tx
        .select({ article: articles, category: categories.name })
        .from(articles)
        .innerJoin(categories, eq(categories.id, articles.categoryId))
        .where(inArray(articles.id, ids))
    : [];
  return new Map(rows.map(({ article, category }) => [article.id, { ...article, category }]));
}

const commonGroup = (names: string[]) => {
  const [first, ...others] = new Set(names);
  return first && others.length === 0 ? first : casesGroup;
};

/** Mit Mietpreisen, für Angebot und Auftragsbestätigung. */
async function priced(tx: TenantTransaction, order: Order): Promise<Booked[]> {
  const days = daysIn(order.startsOn, order.endsOn);
  const scale = await loadScale(tx);
  const lines = (await loadLines(tx, order.id, { days, scale })).filter((line) => line.booked > 0);
  // Ein geladenes Case kennt seinen Inhalt nur noch als Ausgabe. Der Preis kommt aus dem, was drin ist.
  const caseIds = lines.flatMap((line) => (line.type === 'case' ? [line.id] : []));
  const contents = (caseIds.length ? await caseContents(tx, caseIds, order.id) : []).filter(
    (one) => one.staysBecause !== 'defective',
  );
  const byId = await articlesById(tx, [
    ...lines.flatMap((line) => (line.type === 'article' ? [line.id] : [])),
    ...contents.map((one) => one.articleId),
  ]);
  return lines.map((line): Booked => {
    if (line.type === 'article') {
      const article = byId.get(line.id)!;
      const usesScale = article.pricing === 'scale';
      return {
        group: article.category,
        item: {
          ...blank,
          source: { type: 'article', id: line.id },
          name: line.name,
          description: article.description,
          quantity: line.booked,
          priceCents: article.dailyPriceCents,
          days,
          factor: factorFor(days, usesScale, scale),
          usesScale,
        },
      };
    }
    const inside = contents
      .filter((one) => one.caseId === line.id)
      .map((one) => ({ ...one, article: byId.get(one.articleId)! }));
    const pricings = new Set(inside.map((one) => one.article.pricing));
    const hasPrices =
      inside.length > 0 && inside.every((one) => one.article.dailyPriceCents !== null);
    const item = {
      ...blank,
      source: { type: 'case', id: line.id } as const,
      name: line.name,
      description: listed(inside),
      quantity: 1,
    };
    const group = commonGroup(inside.map((one) => one.article.category));
    // Rechnet der Inhalt teils nach Tagen und teils nach Staffel, bleibt nur der Preis für alles.
    if (pricings.size > 1) return { group, item: { ...item, priceCents: line.priceCents } };
    const usesScale = pricings.has('scale');
    return {
      group,
      item: {
        ...item,
        priceCents: hasPrices
          ? inside.reduce((all, one) => all + one.article.dailyPriceCents! * one.quantity, 0)
          : null,
        days,
        factor: factorFor(days, usesScale, scale),
        usesScale,
      },
    };
  });
}

/** „3 × Shure ULXD, 5 × XLR 5 m“, dahinter die Geräte-IDs, wenn es welche gibt. */
function listed(parts: { name: string; quantity: number; detail?: string }[], withDetails = false) {
  const all = new Map<string, { quantity: number; details: string[] }>();
  for (const { name, quantity, detail } of parts) {
    const one = all.get(name) ?? { quantity: 0, details: [] };
    one.quantity += quantity;
    if (detail) one.details.push(detail);
    all.set(name, one);
  }
  return [...all]
    .map(([name, { quantity, details }]) => {
      const ids = withDetails && details.length ? ` (${details.join(', ')})` : '';
      return `${quantity} × ${name}${ids}`;
    })
    .join(withDetails ? '\n' : ', ');
}

/** Ohne Preise: was geladen ist, oder was gebucht ist, solange noch nichts geladen wurde. */
async function handedOver(tx: TenantTransaction, order: Order): Promise<Booked[]> {
  const scale = await loadScale(tx);
  const lines = await loadLines(tx, order.id, { days: 1, scale });
  const hasLoaded = lines.some((line) => line.loaded > 0);
  const quantityOf = (line: Line) => (hasLoaded ? line.loaded : line.booked);
  const partsOf = (line: CaseLine) =>
    line.pieces.length ? line.pieces : line.contents.filter((one) => one.staysBecause === null);
  const byId = await articlesById(
    tx,
    lines.flatMap((line) =>
      line.type === 'article' ? [line.id] : partsOf(line).flatMap((one) => one.articleId ?? []),
    ),
  );
  return lines
    .filter((line) => quantityOf(line) > 0)
    .map((line) => ({
      group:
        line.type === 'article'
          ? byId.get(line.id)!.category
          : commonGroup(
              partsOf(line).flatMap((one) => byId.get(one.articleId ?? '')?.category ?? []),
            ),
      item: {
        ...blank,
        source: { type: line.type, id: line.id },
        name: line.name,
        description:
          line.type === 'article'
            ? line.pieces.flatMap((one) => one.detail || []).join(', ')
            : listed(partsOf(line), true),
        quantity: quantityOf(line),
      },
    }));
}

/** Positionen für einen neuen Beleg. newId vergibt Kennungen, die im Beleg eindeutig sind. */
export function groupsFrom(booked: Booked[], newId: () => string): Group[] {
  const groups: Group[] = [];
  for (const { group, item } of booked) {
    let target = groups.find((one) => one.name === group);
    if (!target) groups.push((target = { id: newId(), name: group, items: [] }));
    target.items.push({ ...item, id: newId() });
  }
  return groups;
}

export interface OrderChange {
  type: 'added' | 'changed' | 'removed';
  name: string;
  /** Bei changed: was jetzt gilt, zum Beispiel „4 statt 3“. */
  text: string;
}

const plain = (value: number) => value.toLocaleString('de-DE');
const inDays = (count: number) => (count === 1 ? '1 Tag' : `${count} Tage`);

/**
 * Vergleicht einen Beleg mit dem Auftrag und liefert den angeglichenen Inhalt. Preise, Rabatte, Texte
 * und eigene Positionen bleiben stehen. Selbst geänderte Miettage auch, nur die des Auftrags ziehen mit.
 */
export function compareWithOrder(
  content: DocumentContent,
  booked: Booked[],
  { days, scale }: { days: number; scale: PriceScale },
  newId: () => string,
): { content: DocumentContent; changes: OrderChange[] } {
  const changes: OrderChange[] = [];
  const keyOf = (source: Item['source']) =>
    source && source.type !== 'service' ? `${source.type}:${source.id}` : null;
  const wanted = new Map(booked.map((one) => [keyOf(one.item.source)!, one]));
  const seen = new Set<string>();
  const hasNewDays = content.orderDays !== days;
  if (hasNewDays) {
    changes.push({
      type: 'changed',
      name: 'Zeitraum',
      text: `${inDays(days)} statt ${inDays(content.orderDays)}`,
    });
  }

  const withDays = (item: Item): Item =>
    hasNewDays && item.days === content.orderDays
      ? { ...item, days, factor: factorFor(days, item.usesScale, scale) }
      : item;
  const groups = content.groups.map((group) => ({
    ...group,
    items: group.items.flatMap((item): Item[] => {
      const key = keyOf(item.source);
      if (!key) return [withDays(item)];
      const now = wanted.get(key);
      if (!now) {
        changes.push({ type: 'removed', name: item.name, text: '' });
        return [];
      }
      // Wer eine Position auf zwei Zeilen verteilt hat, verteilt auch die Menge selbst.
      if (seen.has(key)) return [withDays(item)];
      seen.add(key);
      if (countOf(content, key, keyOf) === now.item.quantity) return [withDays(item)];
      changes.push({
        type: 'changed',
        name: item.name,
        text: `${plain(now.item.quantity)} statt ${plain(countOf(content, key, keyOf))}`,
      });
      const others = countOf(content, key, keyOf) - item.quantity;
      return [withDays({ ...item, quantity: Math.max(0, now.item.quantity - others) })];
    }),
  }));

  for (const [key, { group, item }] of wanted) {
    if (seen.has(key)) continue;
    changes.push({ type: 'added', name: item.name, text: '' });
    let target = groups.find((one) => one.name === group);
    if (!target) groups.push((target = { id: newId(), name: group, items: [] }));
    target.items.push({ ...item, id: newId() });
  }
  return {
    content: {
      ...content,
      orderDays: days,
      // Gruppen, die erst durch den Abgleich leer geworden sind, verschwinden.
      groups: groups.filter(
        (group, i) => group.items.length > 0 || content.groups[i]?.items.length === 0,
      ),
    },
    changes,
  };
}

function countOf(
  { groups }: DocumentContent,
  key: string,
  keyOf: (source: Item['source']) => string | null,
): number {
  return groups
    .flatMap(({ items }) => items)
    .reduce((all, item) => all + (keyOf(item.source) === key ? item.quantity : 0), 0);
}

/** Wer und was sonst noch eingeplant ist. Dafür gibt es keinen Mietpreis, nur Leistungen. */
export async function bookedServices(tx: TenantTransaction, orderId: string) {
  const rows = await tx
    .select({ vehicleId: bookings.vehicleId, userId: bookings.userId })
    .from(bookings)
    .where(eq(bookings.orderId, orderId));
  return {
    vehicles: rows.filter((one) => one.vehicleId).length,
    people: rows.filter((one) => one.userId).length,
  };
}

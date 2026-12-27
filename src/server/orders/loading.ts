import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { explainViolations } from '../../db/errors.ts';
import {
  articles,
  bookings,
  caseItems,
  cases,
  devices,
  issuedItems,
  orders,
} from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { InputError } from '../input.ts';
import { wholeNumber } from '../stock/amounts.ts';
import { lockArticle, packedQuantity } from '../stock/articles.ts';
import { dissolveCase } from '../stock/cases.ts';
import { type Found, lookUp } from '../stock/lookup.ts';
import { laterDay, formatDay } from '../dates.ts';
import { expiringBefore } from '../deadlines/rows.ts';
import { type Actor, gone, isId, tenantOf } from '../stock/shared.ts';
import { deviceNumber } from '../stock/tags.ts';
import { closeForGood, type RepairTarget } from '../workshop/blocking.ts';
import { caseContents, isCounted } from './lines.ts';
import { lockOrder, type OrderOptions } from './shared.ts';

type IssuedItem = typeof issuedItems.$inferSelect;

/** Antwort auf einen Scan. Bei question und amount ist noch nichts gespeichert. */
export interface ScanResult {
  done?: string;
  /** Es steht nicht auf der Liste, oder seine Prüfung läuft ab. Geht nach Bestätigung trotzdem mit. */
  question?: string;
  /** Mengen haben ein Etikett am Regal, die Stückzahl muss man eintippen. */
  amount?: { articleId: string; name: string; suggested: number };
  /** Zuletzt zurückgenommenes Gerät, damit man es gleich als defekt markieren kann. */
  returned?: RepairTarget & { name: string };
}

type Article = typeof articles.$inferSelect;

const violations = {
  issued_items_device_out: ['form', 'Das Gerät ist gerade auf einem anderen Auftrag unterwegs.'],
  issued_items_case_out: ['form', 'Das Case ist gerade auf einem anderen Auftrag unterwegs.'],
} as const;

const isOpen = sql`${issuedItems.returned} + ${issuedItems.lost} < ${issuedItems.quantity}`;
const openOf = (item: IssuedItem) => item.quantity - item.returned - item.lost;
const pieces = (count: number) => (count === 1 ? '1 Teil' : `${count} Teilen`);

export function createLoadingService({ withTenant, today }: OrderOptions) {
  /** Eine Frage für alles, was gegen das Laden spricht. Prüfungen müssen bis zur Rückkehr gelten. */
  const question = async (
    tx: TenantTransaction,
    order: typeof orders.$inferSelect,
    reason: string | null,
    items: { id: string; name: string }[],
  ): Promise<ScanResult | null> => {
    const expiring = await expiringBefore(
      tx,
      items.map((one) => one.id),
      laterDay(today(), order.endsOn),
      { onlyInspections: true },
    );
    const texts = expiring.map(({ targetId, label, dueOn }) => {
      const { name } = items.find((one) => one.id === targetId)!;
      const day = formatDay(dueOn, today());
      return dueOn < today()
        ? `${name}: ${label} war am ${day} fällig.`
        : `${name}: ${label} läuft am ${day} ab, also vor der Rückkehr.`;
    });
    // Bei einem vollen Case reichen ein paar Namen, die Liste steht unter „Fristen“.
    const more = texts.length > 3 ? [`Dazu ${texts.length - 3} weitere.`] : [];
    const all = [...(reason ? [reason] : []), ...texts.slice(0, 3), ...more];
    return all.length ? { question: all.join(' ') } : null;
  };

  /** Bei nur gezählten Geräten greift jemand irgendeins. Deshalb stehen hier die, die bleiben sollen. */
  const expiringNumbers = async (
    tx: TenantTransaction,
    order: typeof orders.$inferSelect,
    { id, name }: Article,
  ): Promise<string | null> => {
    const own = await tx
      .select({ id: devices.id, tag: devices.tag, inventoryNumber: devices.inventoryNumber })
      .from(devices)
      .where(and(eq(devices.articleId, id), eq(devices.condition, 'ok')))
      .orderBy(asc(devices.inventoryNumber));
    const expiring = await expiringBefore(
      tx,
      own.map((one) => one.id),
      laterDay(today(), order.endsOn),
      { onlyInspections: true },
    );
    const isExpiring = new Set(expiring.map((one) => one.targetId));
    const numbers = own.filter((one) => isExpiring.has(one.id)).map(deviceNumber);
    if (numbers.length === 0) return null;
    const more = numbers.length > 10 ? ` und ${numbers.length - 10} weitere` : '';
    return (
      `${name}: Bei ${numbers.length} Stück ist die Prüfung fällig oder läuft vor der Rückkehr ab. ` +
      `Lass diese hier: ${numbers.slice(0, 10).join(', ')}${more}.`
    );
  };

  /** Jede Änderung sperrt zuerst den Auftrag. So rechnen zwei Leute am selben Auftrag nacheinander. */
  const change = <T>(
    actor: Actor,
    orderId: string,
    run: (tx: TenantTransaction, order: typeof orders.$inferSelect) => Promise<T>,
  ): Promise<T> =>
    explainViolations(violations, () =>
      withTenant(tenantOf(actor), async (tx) => run(tx, await lockOrder(tx, orderId))),
    );

  /** Lädt, was gescannt oder eingetippt wurde. */
  async function load(
    actor: Actor,
    orderId: string,
    text: string,
    isConfirmed = false,
  ): Promise<ScanResult> {
    return change(actor, orderId, async (tx, order) => {
      checkLoadable(order);
      const found = await find(tx, text);
      if (found.type === 'case') return loadCase(tx, actor, order, found.id, isConfirmed);
      if (found.type === 'device') {
        const counted = await countedArticleOf(tx, found.id);
        if (!counted) return loadDevice(tx, actor, order, found.id, isConfirmed);
        await checkUsable(tx, found.id);
        return askToLoad(tx, orderId, counted);
      }
      const article = await lockArticle(tx, found.id);
      if (!isCounted(article)) throw new InputError('text', 'Scan das Etikett am Gerät.');
      return askToLoad(tx, orderId, article);
    });
  }

  async function loadQuantity(
    actor: Actor,
    orderId: string,
    articleId: string,
    input: { amount: unknown; isConfirmed?: boolean },
  ): Promise<ScanResult> {
    const amount = wholeNumber('amount', input.amount, { min: 1 });
    return change(actor, orderId, async (tx, order) => {
      checkLoadable(order);
      const article = await lockArticle(tx, articleId);
      if (!isCounted(article)) throw gone();
      const { booked, loaded } = await looseCount(tx, orderId, articleId);
      if (!input.isConfirmed) {
        const tooMany = booked
          ? `Gebucht sind ${booked} Stück ${article.name}. Mit diesen wären es ${loaded + amount}.`
          : `${article.name} ist nicht gebucht.`;
        const reasons = [
          loaded + amount > booked && tooMany,
          article.kind === 'device' && (await expiringNumbers(tx, order, article)),
        ].filter(Boolean);
        const asked = await question(tx, order, reasons.join(' ') || null, [article]);
        if (asked) return asked;
      }
      await putQuantity(tx, actor, orderId, articleId, amount, null);
      return { done: `${amount} Stück ${article.name} geladen` };
    });
  }

  /** Macht das Laden rückgängig. Bei Mengen auch nur für einen Teil. */
  async function unload(
    actor: Actor,
    orderId: string,
    pieceId: string,
    amount?: unknown,
  ): Promise<void> {
    await change(actor, orderId, async (tx) => {
      const item = await pieceOf(tx, orderId, pieceId);
      const count =
        amount === undefined ? item.quantity : wholeNumber('amount', amount, { min: 1 });
      if (count > openOf(item)) {
        throw new InputError('amount', `Davon sind nur ${openOf(item)} Stück geladen.`);
      }
      const here = eq(issuedItems.id, pieceId);
      if (count < item.quantity) {
        await tx
          .update(issuedItems)
          .set({ quantity: item.quantity - count })
          .where(here);
        return;
      }
      if (item.caseId) {
        await tx.delete(issuedItems).where(insideOf(orderId, item.caseId));
      }
      await tx.delete(issuedItems).where(here);
    });
  }

  /** Nimmt zurück, was gescannt oder eingetippt wurde. Ein Case bringt seinen Inhalt mit. */
  async function takeBack(actor: Actor, orderId: string, text: string): Promise<ScanResult> {
    return change(actor, orderId, async (tx) => {
      const found = await find(tx, text);
      if (found.type === 'article') {
        const article = await lockArticle(tx, found.id);
        const asked = await askToTakeBack(tx, orderId, article);
        if (asked) return asked;
        throw new InputError(
          'text',
          isCounted(article)
            ? `Von ${article.name} ist nichts mehr unterwegs.`
            : 'Scan das Etikett am Gerät.',
        );
      }
      const target =
        found.type === 'device'
          ? eq(issuedItems.deviceId, found.id)
          : eq(issuedItems.caseId, found.id);
      const name = await nameOf(tx, found);
      const [item] = await tx
        .select()
        .from(issuedItems)
        .where(and(eq(issuedItems.orderId, orderId), target));
      if (!item || openOf(item) === 0) {
        const counted = found.type === 'device' && (await countedArticleOf(tx, found.id));
        const asked = counted && (await askToTakeBack(tx, orderId, counted));
        if (asked) return asked;
        const elsewhere = await openElsewhere(tx, orderId, target);
        throw new InputError(
          'text',
          elsewhere
            ? `${name} gehört zum Auftrag ${elsewhere}. Nimm es dort zurück.`
            : item
              ? `${name} ist schon zurück.`
              : `${name} war auf diesem Auftrag nicht geladen.`,
        );
      }
      const inside = await settle(tx, today(), item, 'back');
      return found.type === 'device'
        ? { done: `${name} zurück`, returned: { type: 'device', id: found.id, name } }
        : { done: inside ? `${name} mit ${pieces(inside)} zurück` : `${name} zurück` };
    });
  }

  async function takeBackQuantity(
    actor: Actor,
    orderId: string,
    articleId: string,
    input: unknown,
  ): Promise<ScanResult> {
    return change(actor, orderId, async (tx) => {
      const article = await lockArticle(tx, articleId);
      const item = await looseQuantity(tx, orderId, articleId);
      const amount = checkAmount(item, input);
      await settle(tx, today(), item!, 'back', amount);
      const { id, name } = article;
      return { done: `${amount} Stück ${name} zurück`, returned: { type: 'article', id, name } };
    });
  }

  /**
   * Hakt ein einzelnes Teil von Hand ab. back: ist zurück, open: doch nicht zurück, lost: verloren,
   * dann verlässt es den Bestand.
   */
  async function settlePiece(
    actor: Actor,
    orderId: string,
    pieceId: string,
    as: 'back' | 'open' | 'lost',
  ): Promise<void> {
    await change(actor, orderId, async (tx) => {
      const item = await pieceOf(tx, orderId, pieceId);
      if (as !== 'open') return settle(tx, today(), item, as);
      await tx.update(issuedItems).set({ returned: 0 }).where(eq(issuedItems.id, pieceId));
      if (item.caseId) {
        await tx.update(issuedItems).set({ returned: 0 }).where(insideOf(orderId, item.caseId));
      }
    });
  }

  /** Für alle, die nicht jedes Teil scannen: Der Rest ist auch zurück. */
  async function takeBackAll(actor: Actor, orderId: string): Promise<void> {
    await change(actor, orderId, (tx) =>
      tx
        .update(issuedItems)
        .set({ returned: sql`${issuedItems.quantity} - ${issuedItems.lost}` })
        .where(and(eq(issuedItems.orderId, orderId), isOpen)),
    );
  }

  async function loadDevice(
    tx: TenantTransaction,
    { companyId }: Actor,
    order: typeof orders.$inferSelect,
    deviceId: string,
    isConfirmed: boolean,
  ): Promise<ScanResult> {
    const orderId = order.id;
    const [device] = await tx.select().from(devices).where(eq(devices.id, deviceId)).for('update');
    const name = await nameOf(tx, { type: 'device', id: deviceId });
    const target = eq(issuedItems.deviceId, deviceId);
    const [existing] = await tx
      .select()
      .from(issuedItems)
      .where(and(target, eq(issuedItems.orderId, orderId)));
    if (existing && openOf(existing) > 0)
      throw new InputError('text', `${name} ist schon geladen.`);
    await checkUsable(tx, deviceId);
    const elsewhere = await openElsewhere(tx, orderId, target);
    if (elsewhere) {
      throw new InputError(
        'text',
        `${name} ist noch auf dem Auftrag ${elsewhere} unterwegs. Nimm es dort zuerst zurück.`,
      );
    }
    const { booked, loaded } = await looseCount(tx, orderId, device!.articleId);
    if (!isConfirmed) {
      const isExtra = loaded >= booked;
      if (isExtra && device!.caseId && (await isCaseBooked(tx, orderId, device!.caseId))) {
        const caseName = await nameOf(tx, { type: 'case', id: device!.caseId });
        throw new InputError(
          'text',
          `${name} steckt in ${caseName}. Scan das Case, dann ist sein Inhalt mit dabei.`,
        );
      }
      const reason = booked
        ? `Davon sind schon alle ${booked} geladen. ${name} wäre eins zu viel.`
        : `${name} ist nicht gebucht.`;
      const asked = await question(tx, order, isExtra ? reason : null, [{ id: deviceId, name }]);
      if (asked) return asked;
    }
    await putDevice(tx, companyId, orderId, {
      articleId: device!.articleId,
      deviceId,
      inCaseId: null,
    });
    return { done: `${name} geladen` };
  }

  async function loadCase(
    tx: TenantTransaction,
    actor: Actor,
    order: typeof orders.$inferSelect,
    caseId: string,
    isConfirmed: boolean,
  ): Promise<ScanResult> {
    const { companyId } = actor;
    const orderId = order.id;
    const name = await nameOf(tx, { type: 'case', id: caseId });
    const target = eq(issuedItems.caseId, caseId);
    const [existing] = await tx
      .select()
      .from(issuedItems)
      .where(and(target, eq(issuedItems.orderId, orderId)));
    if (existing && openOf(existing) > 0)
      throw new InputError('text', `${name} ist schon geladen.`);
    const elsewhere = await openElsewhere(tx, orderId, target);
    if (elsewhere) {
      throw new InputError(
        'text',
        `${name} ist noch auf dem Auftrag ${elsewhere} unterwegs. Nimm es dort zuerst zurück.`,
      );
    }
    const contents = await caseContents(tx, [caseId], orderId);
    if (!isConfirmed) {
      const isBooked = await isCaseBooked(tx, orderId, caseId);
      const going = contents
        .filter((one) => !one.staysBecause)
        .map((one) => ({
          id: one.deviceId ?? one.articleId,
          name: [one.name, one.detail].filter(Boolean).join(', '),
        }));
      const asked = await question(
        tx,
        order,
        isBooked ? null : `${name} ist nicht gebucht.`,
        going,
      );
      if (asked) return asked;
    }
    await tx
      .insert(issuedItems)
      .values({ companyId, orderId, caseId })
      .onConflictDoUpdate({
        target: [issuedItems.companyId, issuedItems.orderId, issuedItems.caseId],
        set: { returned: 0, lost: 0 },
      });

    const loose = new Set(
      (
        await tx
          .select({ deviceId: issuedItems.deviceId })
          .from(issuedItems)
          .where(and(eq(issuedItems.orderId, orderId), isOpen))
      ).map((item) => item.deviceId),
    );
    let count = 0;
    for (const { articleId, deviceId, quantity, staysBecause } of contents) {
      // Ein Teil, das schon einzeln geladen ist, zählt nicht noch einmal.
      if (staysBecause || (deviceId && loose.has(deviceId))) continue;
      if (deviceId)
        await putDevice(tx, companyId, orderId, { articleId, deviceId, inCaseId: caseId });
      else await putQuantity(tx, actor, orderId, articleId, quantity, caseId);
      count += quantity;
    }
    const staying = contents.filter((one) => one.staysBecause).length;
    return {
      done: [
        count ? `${name} mit ${pieces(count)} geladen` : `${name} geladen`,
        staying && (staying === 1 ? '1 Gerät daraus fehlt' : `${staying} Geräte daraus fehlen`),
      ]
        .filter(Boolean)
        .join(', '),
    };
  }

  return { load, loadQuantity, unload, takeBack, takeBackQuantity, settlePiece, takeBackAll };
}

function checkLoadable({ status }: typeof orders.$inferSelect): void {
  if (status === 'cancelled') throw new InputError('form', 'Der Auftrag ist abgesagt.');
  if (status === 'tentative') {
    throw new InputError(
      'form',
      'Der Auftrag ist erst vorgemerkt. Das Büro muss ihn fest buchen, bevor etwas rausgeht.',
    );
  }
}

async function find(tx: TenantTransaction, text: string): Promise<Found> {
  const found = await lookUp(tx, text);
  if (!found) {
    throw new InputError(
      'text',
      'Dazu gibt es in eurem Lager nichts. Prüf die Nummer auf dem Etikett.',
    );
  }
  return found;
}

const insideOf = (orderId: string, caseId: string) =>
  and(eq(issuedItems.orderId, orderId), eq(issuedItems.inCaseId, caseId));

const looseItems = (tx: TenantTransaction, orderId: string, articleId: string) =>
  tx
    .select()
    .from(issuedItems)
    .where(
      and(
        eq(issuedItems.orderId, orderId),
        eq(issuedItems.articleId, articleId),
        sql`${issuedItems.inCaseId} is null`,
      ),
    );

/** Was davon nach Anzahl geladen ist, ohne einzeln gescannte Geräte. */
const looseQuantity = async (tx: TenantTransaction, orderId: string, articleId: string) =>
  (await looseItems(tx, orderId, articleId)).find((item) => !item.deviceId);

/** Das Material eines Geräts, wenn davon im Verleih nur die Anzahl zählt. */
async function countedArticleOf(tx: TenantTransaction, deviceId: string): Promise<Article | null> {
  const [row] = await tx
    .select({ article: articles })
    .from(devices)
    .innerJoin(articles, eq(articles.id, devices.articleId))
    .where(and(eq(devices.id, deviceId), articles.countedOnly));
  return row?.article ?? null;
}

async function askToLoad(
  tx: TenantTransaction,
  orderId: string,
  { id, name }: Article,
): Promise<ScanResult> {
  const { booked, loaded } = await looseCount(tx, orderId, id);
  return { amount: { articleId: id, name, suggested: Math.max(booked - loaded, 0) } };
}

async function askToTakeBack(
  tx: TenantTransaction,
  orderId: string,
  { id, name }: Article,
): Promise<ScanResult | null> {
  const item = await looseQuantity(tx, orderId, id);
  return item && openOf(item) > 0
    ? { amount: { articleId: id, name, suggested: openOf(item) } }
    : null;
}

async function checkUsable(tx: TenantTransaction, deviceId: string): Promise<void> {
  const [device] = await tx
    .select({ condition: devices.condition })
    .from(devices)
    .where(eq(devices.id, deviceId));
  if (device!.condition === 'ok') return;
  const name = await nameOf(tx, { type: 'device', id: deviceId });
  throw new InputError(
    'text',
    device!.condition === 'defective'
      ? `${name} ist als defekt markiert. Nimm ein anderes.`
      : `${name} ist ausgemustert.`,
  );
}

async function looseCount(tx: TenantTransaction, orderId: string, articleId: string) {
  const [booking] = await tx
    .select({ quantity: bookings.quantity })
    .from(bookings)
    .where(and(eq(bookings.orderId, orderId), eq(bookings.articleId, articleId)));
  const items = await looseItems(tx, orderId, articleId);
  return {
    booked: booking?.quantity ?? 0,
    // Was schon wieder zurück ist, darf ersetzt werden, zum Beispiel ein defektes Gerät.
    loaded: items.reduce((sum, item) => sum + openOf(item), 0),
  };
}

async function pieceOf(tx: TenantTransaction, orderId: string, id: string): Promise<IssuedItem> {
  const [item] = isId(id)
    ? await tx
        .select()
        .from(issuedItems)
        .where(and(eq(issuedItems.id, id), eq(issuedItems.orderId, orderId)))
    : [];
  if (!item) throw gone();
  return item;
}

/** Name des anderen Auftrags, auf dem ein Gerät oder Case gerade unterwegs ist. */
async function openElsewhere(
  tx: TenantTransaction,
  orderId: string,
  target: ReturnType<typeof eq>,
): Promise<string | null> {
  const [row] = await tx
    .select({ name: orders.name })
    .from(issuedItems)
    .innerJoin(orders, eq(orders.id, issuedItems.orderId))
    .where(and(target, isOpen, ne(issuedItems.orderId, orderId)));
  return row?.name ?? null;
}

async function nameOf(tx: TenantTransaction, { type, id }: Found): Promise<string> {
  if (type === 'case') {
    const [row] = await tx.select({ name: cases.name }).from(cases).where(eq(cases.id, id));
    return row!.name;
  }
  const [row] = await tx
    .select({
      article: articles.name,
      tag: devices.tag,
      inventoryNumber: devices.inventoryNumber,
    })
    .from(devices)
    .innerJoin(articles, eq(articles.id, devices.articleId))
    .where(eq(devices.id, id));
  return `${row!.article}, ${deviceNumber(row!)}`;
}

async function isCaseBooked(tx: TenantTransaction, orderId: string, caseId: string) {
  const [row] = await tx
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.orderId, orderId), eq(bookings.caseId, caseId)));
  return Boolean(row);
}

const putDevice = (
  tx: TenantTransaction,
  companyId: string,
  orderId: string,
  item: { articleId: string; deviceId: string; inCaseId: string | null },
) =>
  tx
    .insert(issuedItems)
    .values({ companyId, orderId, ...item })
    // War das Gerät auf diesem Auftrag schon einmal zurück, geht es jetzt wieder mit.
    .onConflictDoUpdate({
      target: [issuedItems.companyId, issuedItems.orderId, issuedItems.deviceId],
      set: { returned: 0, lost: 0, inCaseId: item.inCaseId },
    });

async function putQuantity(
  tx: TenantTransaction,
  { companyId }: Actor,
  orderId: string,
  articleId: string,
  amount: number,
  inCaseId: string | null,
): Promise<void> {
  const [item] = inCaseId
    ? await tx
        .select()
        .from(issuedItems)
        .where(and(insideOf(orderId, inCaseId), eq(issuedItems.articleId, articleId)))
    : [await looseQuantity(tx, orderId, articleId)];
  if (!item) {
    await tx
      .insert(issuedItems)
      .values({ companyId, orderId, articleId, inCaseId, quantity: amount });
    return;
  }
  // Zuerst geht wieder mit, was schon zurück war.
  const again = Math.min(item.returned, amount);
  await tx
    .update(issuedItems)
    .set({ returned: item.returned - again, quantity: item.quantity + amount - again })
    .where(eq(issuedItems.id, item.id));
}

function checkAmount(item: IssuedItem | undefined, input: unknown): number {
  const amount = wholeNumber('amount', input, { min: 1 });
  const open = item ? openOf(item) : 0;
  if (amount > open) throw new InputError('amount', `Davon sind nur ${open} Stück unterwegs.`);
  return amount;
}

/** Hakt den offenen Rest ab, bei einem Case samt Inhalt. Gibt zurück, wie viele Teile drin waren. */
async function settle(
  tx: TenantTransaction,
  today: string,
  item: IssuedItem,
  as: 'back' | 'lost',
  amount = openOf(item),
): Promise<number> {
  if (amount === 0) return 0;
  await tx
    .update(issuedItems)
    .set(as === 'back' ? { returned: item.returned + amount } : { lost: item.lost + amount })
    .where(eq(issuedItems.id, item.id));
  if (as === 'lost' && !item.caseId) await writeOff(tx, today, item, amount);
  if (!item.caseId) return amount;

  const inside = await tx
    .select()
    .from(issuedItems)
    .where(and(insideOf(item.orderId, item.caseId), isOpen));
  let count = 0;
  for (const one of inside) count += await settle(tx, today, one, as);
  if (as === 'lost') await dissolveCase(tx, item.caseId);
  return count;
}

/**
 * Nimmt Verlorenes aus dem Bestand: ein Gerät wird ausgemustert, eine Menge abgezogen. Bei nur
 * gezählten Geräten steht die Nummer noch nicht fest, sie gelten bis dahin als vermisst.
 */
async function writeOff(
  tx: TenantTransaction,
  today: string,
  item: IssuedItem,
  amount: number,
): Promise<void> {
  if (item.deviceId) {
    await tx
      .update(devices)
      .set({ condition: 'retired', caseId: null })
      .where(eq(devices.id, item.deviceId));
    await closeForGood(tx, 'device', item.deviceId, today);
    return;
  }
  const articleId = item.articleId!;
  const article = await lockArticle(tx, articleId);
  if (item.inCaseId) {
    const packed = and(eq(caseItems.caseId, item.inCaseId), eq(caseItems.articleId, articleId));
    const [content] = await tx.select().from(caseItems).where(packed);
    if (content && content.quantity > amount) {
      await tx
        .update(caseItems)
        .set({ quantity: content.quantity - amount })
        .where(packed);
    } else await tx.delete(caseItems).where(packed);
  }
  if (article.kind === 'device') {
    await tx
      .update(articles)
      .set({ missing: article.missing + amount })
      .where(eq(articles.id, articleId));
    return;
  }
  const quantity = article.quantity - amount;
  if (quantity < (await packedQuantity(tx, articleId))) {
    throw new InputError(
      'form',
      `${article.name}: Laut Liste steckt mehr in Cases, als dann noch da wäre. Prüf zuerst die Cases.`,
    );
  }
  await tx.update(articles).set({ quantity }).where(eq(articles.id, articleId));
}

import { and, asc, eq, ne, sql } from 'drizzle-orm';
import {
  articles,
  bookings,
  cases,
  issuedItems,
  orders,
  users,
  vehicles,
} from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { InputError } from '../input.ts';
import { wholeNumber } from '../stock/amounts.ts';
import { type Actor, gone, isId, tenantOf } from '../stock/shared.ts';
import { addDays } from '../dates.ts';
import { type Demand, demandOn, itemKey, type ItemType } from './availability.ts';
import { freeIn, loadSupply, type Shortage, shortages } from './demand.ts';
import { findOrder, lockOrder, type OrderOptions, type OrderStatus, visibleTo } from './shared.ts';

export interface BookingInput {
  quantity: unknown;
  /** Der Nutzer hat die Meldung über zu wenig Bestand gesehen und bucht trotzdem. */
  isConfirmed?: boolean;
}

export interface ItemBooking {
  orderId: string;
  number: number;
  name: string;
  status: OrderStatus;
  startsOn: string;
  endsOn: string;
  amount: number;
  isOverdue: boolean;
}

export function createBookingService({ withTenant, today }: OrderOptions) {
  /**
   * Legt fest, wie viel ein Auftrag von etwas braucht. 0 nimmt es herunter. Reicht der Bestand nicht,
   * wird erst nach Rückfrage gebucht: Dann kommt zurück, was fehlt, und gespeichert ist noch nichts.
   */
  async function set(
    actor: Actor,
    orderId: string,
    item: { type: ItemType; id: string },
    input: BookingInput,
  ): Promise<Shortage[]> {
    const { type, id } = item;
    if (!isId(id)) throw gone();
    const quantity = wholeNumber('quantity', input.quantity, {
      min: 0,
      max: type === 'article' ? 100_000 : 1,
    });
    let short: Shortage[] = [];
    await withTenant(tenantOf(actor), async (tx) => {
      const order = await lockOrder(tx, orderId);
      if (order.status === 'cancelled') {
        throw new InputError('form', 'Der Auftrag ist abgesagt. Nimm ihn zuerst wieder auf.');
      }
      const { column, table } = targets[type];
      const here = and(eq(bookings.orderId, orderId), eq(bookings[column], id));
      const [current] = await tx.select().from(bookings).where(here);
      if (quantity === 0) {
        await tx.delete(bookings).where(here);
        return;
      }
      if (quantity === current?.quantity) return;
      if (!current) {
        const [found] = await tx
          .select({ id: table.id })
          .from(table)
          .where(and(eq(table.id, id), bookable[type]));
        if (!found) throw gone();
      }

      const isMore = quantity > (current?.quantity ?? 0);
      const missingBefore = isMore && !input.isConfirmed ? await missing(tx, order) : null;
      if (current) await tx.update(bookings).set({ quantity }).where(here);
      else {
        await tx
          .insert(bookings)
          .values({ companyId: actor.companyId, orderId, [column]: id, quantity });
      }
      if (missingBefore) {
        const after = shortages(await loadSupply(tx, today()), order);
        // Was vorher schon so knapp war, liegt nicht an dieser Buchung.
        short = after.filter(
          (one) => one.missing > (missingBefore.get(itemKey(one.type, one.id)) ?? 0),
        );
        if (short.length) throw new NotEnough();
      }
    }).catch((error: unknown) => {
      if (!(error instanceof NotEnough)) throw error;
    });
    return short;
  }

  const missing = async (tx: TenantTransaction, order: Parameters<typeof shortages>[1]) =>
    new Map(
      shortages(await loadSupply(tx, today()), order).map((one) => [
        itemKey(one.type, one.id),
        one.missing,
      ]),
    );

  /** Für die Auswahl: wie viel im Zeitraum des Auftrags frei ist, seine eigenen Buchungen nicht mitgerechnet. */
  async function choices(actor: Actor, orderId: string) {
    return withTenant(tenantOf(actor), async (tx) => {
      const order = await findOrder(tx, actor, orderId);
      if (!order) return null;
      const supply = await loadSupply(tx, today());
      const booked = await tx.select().from(bookings).where(eq(bookings.orderId, orderId));
      return {
        order,
        free: new Map(
          [...supply.items.keys()].map((key) => [key, freeIn(supply, key, order, orderId)]),
        ),
        booked: new Map(
          booked.map((one) => {
            const type = itemTypes.find((candidate) => one[targets[candidate].column])!;
            return [itemKey(type, one[targets[type].column]!), one.quantity];
          }),
        ),
      };
    });
  }

  /** Freie Stückzahl je Material und Tag. */
  async function perDay(actor: Actor, articleIds: string[], from: string, count: number) {
    return withTenant(tenantOf(actor), async (tx) => {
      const supply = await loadSupply(tx, today());
      const days = Array.from({ length: count }, (_, i) => addDays(from, i));
      return new Map(
        articleIds.map((id) => {
          const key = itemKey('article', id);
          const capacity = supply.items.get(key)?.capacity ?? 0;
          const demands: Demand[] = supply.demands.get(key) ?? [];
          return [id, { capacity, free: days.map((day) => capacity - demandOn(demands, day)) }];
        }),
      );
    });
  }

  /** Wofür etwas ab heute gebraucht wird, nach Datum. */
  async function ofItem(actor: Actor, type: ItemType, id: string): Promise<ItemBooking[]> {
    return withTenant(tenantOf(actor), async (tx) => {
      const day = today();
      const supply = await loadSupply(tx, day);
      const demands = supply.demands.get(itemKey(type, id)) ?? [];
      const amounts = new Map<string, number>();
      for (const { orderId, amount } of demands) {
        if (orderId) amounts.set(orderId, Math.max(amount, amounts.get(orderId) ?? 0));
      }
      if (amounts.size === 0) return [];
      const rows = await tx
        .select({
          orderId: orders.id,
          number: orders.number,
          name: orders.name,
          status: orders.status,
          startsOn: orders.startsOn,
          endsOn: orders.endsOn,
        })
        .from(orders)
        .where(
          and(
            visibleTo(actor),
            sql`${orders.id} in ${[...amounts.keys()]}`,
            ne(orders.status, 'cancelled'),
          ),
        )
        .orderBy(asc(orders.startsOn), asc(orders.number));
      return rows.map((row) => ({
        ...row,
        amount: amounts.get(row.orderId)!,
        isOverdue: row.endsOn < day,
      }));
    });
  }

  /** Der Auftrag, auf dem ein Gerät oder Case gerade unterwegs ist. Öffnen darf ihn nicht jeder. */
  async function whereabouts(actor: Actor, type: 'device' | 'case', id: string) {
    const [row] = await withTenant(tenantOf(actor), (tx) =>
      tx
        .select({
          id: orders.id,
          name: orders.name,
          endsOn: orders.endsOn,
          canOpen: sql<boolean>`${visibleTo(actor) ?? sql`true`}`,
        })
        .from(issuedItems)
        .innerJoin(orders, eq(orders.id, issuedItems.orderId))
        .where(
          and(
            eq(type === 'device' ? issuedItems.deviceId : issuedItems.caseId, id),
            sql`${issuedItems.returned} + ${issuedItems.lost} < ${issuedItems.quantity}`,
          ),
        ),
    );
    return row ?? null;
  }

  /** Alles, was ab heute überzogen ist. */
  async function allShortages(actor: Actor): Promise<(Shortage & { orders: ItemBooking[] })[]> {
    const { supply, short } = await withTenant(tenantOf(actor), async (tx) => {
      const loaded = await loadSupply(tx, today());
      return { supply: loaded, short: shortages(loaded) };
    });
    return Promise.all(
      short.map(async (one) => {
        const key = itemKey(one.type, one.id);
        const involved = new Set(
          supply.demands
            .get(key)!
            .filter((demand) => demandOn([demand], one.day) > 0)
            .map((demand) => demand.orderId),
        );
        const all = await ofItem(actor, one.type, one.id);
        return { ...one, orders: all.filter((order) => involved.has(order.orderId)) };
      }),
    );
  }

  return { set, choices, perDay, ofItem, whereabouts, allShortages };
}

/** Bricht die Transaktion ab, damit bis zur Bestätigung nichts gespeichert ist. */
class NotEnough extends Error {}

const targets = {
  article: { column: 'articleId', table: articles },
  case: { column: 'caseId', table: cases },
  vehicle: { column: 'vehicleId', table: vehicles },
  person: { column: 'userId', table: users },
} as const;
const itemTypes = Object.keys(targets) as ItemType[];

/** Ausgelistetes, Aufgelöstes, Ausgemustertes und Gesperrte kommen auf keinen neuen Auftrag. */
const bookable = {
  article: eq(articles.active, true),
  case: eq(cases.active, true),
  vehicle: ne(vehicles.condition, 'retired'),
  person: eq(users.active, true),
};

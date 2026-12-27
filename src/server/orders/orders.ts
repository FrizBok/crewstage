import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  ilike,
  lt,
  max,
  ne,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { explainViolations } from '../../db/errors.ts';
import { customers, issuedItems, orderKind, orders } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { calendarDay, clockTime, daysIn } from '../dates.ts';
import { InputError, optionalText, requiredText } from '../input.ts';
import { can } from '../permissions.ts';
import { loadScale } from '../stock/scale.ts';
import { type Actor, isId, tenantOf } from '../stock/shared.ts';
import { chosenCustomer, containing, customerViolations } from './customers.ts';
import { loadSupply, shortages } from './demand.ts';
import { loadLines, progressOf } from './lines.ts';
import { loadCrew } from './crew.ts';
import { loadVehicles } from './vehicles.ts';
import {
  findOrder,
  lockOrder,
  type OrderKind,
  type OrderOptions,
  type OrderStatus,
  visibleTo,
} from './shared.ts';

export const orderPageSize = 50;

export type OrderView = 'current' | 'past' | 'cancelled';

export type OrderInput = Partial<
  Record<
    | 'name'
    | 'kind'
    | 'customerId'
    | 'newCustomer'
    | 'place'
    | 'note'
    | 'startsOn'
    | 'startsAt'
    | 'endsOn'
    | 'endsAt',
    unknown
  >
>;

export interface OrderSummary {
  id: string;
  number: number;
  name: string;
  kind: OrderKind;
  status: OrderStatus;
  customer: string | null;
  place: string;
  startsOn: string;
  startsAt: string;
  endsOn: string;
  endsAt: string;
  /** Es wurde schon etwas geladen. */
  hasLoaded: boolean;
  /** Davon ist noch etwas unterwegs. */
  hasOpen: boolean;
}

export type OrderPhase = OrderStatus | 'loaded' | 'out' | 'overdue' | 'back';

/** Was man auf einen Blick wissen will: der Stand oder, sobald gescannt wird, wo das Material ist. */
export function phaseOf(
  order: Pick<OrderSummary, 'status' | 'startsOn' | 'endsOn' | 'hasLoaded' | 'hasOpen'>,
  today: string,
): OrderPhase {
  if (order.status === 'cancelled' || !order.hasLoaded) return order.status;
  if (!order.hasOpen) return 'back';
  if (order.endsOn < today) return 'overdue';
  return order.startsOn > today ? 'loaded' : 'out';
}

const violations = {
  orders_customer_fk: ['customerId', 'Diesen Kunden gibt es nicht mehr.'],
  customers_name_unique: ['newCustomer', customerViolations.customers_name_unique[1]],
} as const;

export function createOrderService({ withTenant, today }: OrderOptions) {
  const summaries = (tx: TenantTransaction, actor: Actor, where: SQL | undefined) => {
    const issued = (condition?: SQL) =>
      sql<boolean>`${exists(
        tx
          .select({ id: issuedItems.id })
          .from(issuedItems)
          .where(and(eq(issuedItems.orderId, orders.id), condition)),
      )}`;
    return tx
      .select({
        id: orders.id,
        number: orders.number,
        name: orders.name,
        kind: orders.kind,
        status: orders.status,
        customer: customers.name,
        place: orders.place,
        startsOn: orders.startsOn,
        startsAt: orders.startsAt,
        endsOn: orders.endsOn,
        endsAt: orders.endsAt,
        hasLoaded: issued(),
        hasOpen: issued(isOpen),
      })
      .from(orders)
      .leftJoin(customers, eq(customers.id, orders.customerId))
      .where(and(visibleTo(actor), where))
      .$dynamic();
  };
  const isOpen = sql`${issuedItems.returned} + ${issuedItems.lost} < ${issuedItems.quantity}`;
  const hasOpenItems = (tx: TenantTransaction) =>
    exists(
      tx
        .select({ id: issuedItems.id })
        .from(issuedItems)
        .where(and(eq(issuedItems.orderId, orders.id), isOpen)),
    );

  async function list(
    actor: Actor,
    filter: { view?: OrderView; search?: string; customerId?: string; limit?: number } = {},
  ): Promise<{ orders: OrderSummary[]; hasMore: boolean }> {
    const { view = 'current', search = '', limit = orderPageSize } = filter;
    return withTenant(tenantOf(actor), async (tx) => {
      // Was noch nicht zurück ist, bleibt bei den aktuellen, auch wenn der Zeitraum vorbei ist.
      const isCurrent = or(gte(orders.endsOn, today()), hasOpenItems(tx))!;
      const words = search.trim().split(/\s+/).filter(Boolean).slice(0, 8);
      const rows = await summaries(
        tx,
        actor,
        and(
          view === 'cancelled' ? eq(orders.status, 'cancelled') : ne(orders.status, 'cancelled'),
          view === 'current' ? isCurrent : undefined,
          view === 'past' ? sql`not (${isCurrent})` : undefined,
          filter.customerId ? eq(orders.customerId, filter.customerId) : undefined,
          ...words.map((word) =>
            or(
              ilike(orders.name, containing(word)),
              ilike(orders.place, containing(word)),
              ilike(customers.name, containing(word)),
              /^\d{1,9}$/.test(word) ? eq(orders.number, Number(word)) : undefined,
            ),
          ),
        ),
      )
        .orderBy(
          ...(view === 'current'
            ? [asc(orders.startsOn), asc(orders.startsAt)]
            : [desc(orders.startsOn), desc(orders.startsAt)]),
          asc(orders.number),
        )
        .limit(limit + 1);
      return { orders: rows.slice(0, limit), hasMore: rows.length > limit };
    });
  }

  /** Alle Aufträge eines Kunden, das Neueste zuerst. */
  async function ofCustomer(actor: Actor, customerId: string): Promise<OrderSummary[]> {
    if (!isId(customerId)) return [];
    return withTenant(tenantOf(actor), (tx) =>
      summaries(tx, actor, eq(orders.customerId, customerId))
        .orderBy(desc(orders.startsOn))
        .limit(orderPageSize),
    );
  }

  /** Für die Startseite: überfällig, heute raus, heute zurück und was als Nächstes kommt. */
  async function agenda(actor: Actor) {
    const day = today();
    return withTenant(tenantOf(actor), async (tx) => {
      const active = ne(orders.status, 'cancelled');
      const find = (where: SQL | undefined, first: typeof orders.startsAt | typeof orders.endsAt) =>
        summaries(tx, actor, and(active, where)).orderBy(asc(first), asc(orders.number));
      return {
        overdue: await find(and(lt(orders.endsOn, day), hasOpenItems(tx)), orders.endsAt),
        leaving: await find(eq(orders.startsOn, day), orders.startsAt),
        returning: await find(eq(orders.endsOn, day), orders.endsAt),
        upcoming: await summaries(tx, actor, and(active, sql`${orders.startsOn} > ${day}`))
          .orderBy(asc(orders.startsOn), asc(orders.startsAt), asc(orders.number))
          .limit(5),
      };
    });
  }

  async function hasAny(actor: Actor): Promise<boolean> {
    const rows = await withTenant(tenantOf(actor), (tx) =>
      tx.select({ id: orders.id }).from(orders).where(visibleTo(actor)).limit(1),
    );
    return rows.length > 0;
  }

  async function get(actor: Actor, id: string) {
    return withTenant(tenantOf(actor), async (tx) => {
      const order = await findOrder(tx, actor, id);
      if (!order) return null;
      const days = daysIn(order.startsOn, order.endsOn);
      const showPrices = can(actor.roles, 'prices:manage');
      const lines = (await loadLines(tx, id, { days, scale: await loadScale(tx) })).map((line) =>
        showPrices ? line : { ...line, priceCents: null },
      );
      const [customer] = order.customerId
        ? await tx.select().from(customers).where(eq(customers.id, order.customerId))
        : [];
      const progress = progressOf(lines);
      const isPlanned = order.status !== 'cancelled' && can(actor.roles, 'orders:read-all');
      return {
        ...order,
        days,
        lines,
        vehicles: await loadVehicles(tx, order),
        crew: await loadCrew(tx, id),
        progress,
        hasLoaded: progress.loaded > 0,
        hasOpen: progress.open > 0,
        customer: customer
          ? can(actor.roles, 'customers:manage')
            ? customer
            : { id: customer.id, name: customer.name, contact: '', phone: '', email: '' }
          : null,
        shortages: isPlanned ? shortages(await loadSupply(tx, today()), order) : [],
      };
    });
  }

  async function create(actor: Actor, input: OrderInput): Promise<string> {
    const values = checked(input);
    return explainViolations(violations, () =>
      withTenant(tenantOf(actor), async (tx) => {
        const { companyId } = actor;
        const customerId = await chosenCustomer(tx, companyId, input);
        // Nur einer je Firma vergibt gerade eine Nummer, sonst bekämen zwei Aufträge dieselbe.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`order:${companyId}`}, 0))`,
        );
        const [last] = await tx.select({ number: max(orders.number) }).from(orders);
        const [created] = await tx
          .insert(orders)
          .values({ companyId, ...values, customerId, number: (last?.number ?? 0) + 1 })
          .returning({ id: orders.id });
        return created!.id;
      }),
    );
  }

  async function update(actor: Actor, id: string, input: OrderInput): Promise<void> {
    const values = checked(input);
    await explainViolations(violations, () =>
      withTenant(tenantOf(actor), async (tx) => {
        await lockOrder(tx, id);
        const customerId = await chosenCustomer(tx, actor.companyId, input);
        await tx
          .update(orders)
          .set({ ...values, customerId })
          .where(eq(orders.id, id));
      }),
    );
  }

  async function setStatus(actor: Actor, id: string, status: OrderStatus): Promise<void> {
    await withTenant(tenantOf(actor), async (tx) => {
      await lockOrder(tx, id);
      if (status !== 'confirmed') {
        const [open] = await tx
          .select({ id: issuedItems.id })
          .from(issuedItems)
          .where(and(eq(issuedItems.orderId, id), status === 'cancelled' ? isOpen : undefined))
          .limit(1);
        if (open) {
          throw new InputError(
            'form',
            status === 'cancelled'
              ? 'Es ist noch Material unterwegs. Nimm es zuerst zurück.'
              : 'Es wurde schon Material geladen. Der Auftrag bleibt fest gebucht.',
          );
        }
      }
      await tx.update(orders).set({ status }).where(eq(orders.id, id));
    });
  }

  /** Nur für Fehleingaben, also solange nichts geladen wurde. */
  async function remove(actor: Actor, id: string): Promise<void> {
    await explainViolations(
      {
        issued_items_order_fk: [
          'form',
          'Dafür wurde schon Material geladen. Sag den Auftrag ab, statt ihn zu löschen.',
        ],
        repairs_order_fk: [
          'form',
          'Dazu gibt es Werkstattaufträge. Sag den Auftrag ab, statt ihn zu löschen.',
        ],
        documents_order_fk: [
          'form',
          'Dazu gibt es Belege. Lösch zuerst die Entwürfe oder sag den Auftrag ab.',
        ],
        time_entries_order_fk: [
          'form',
          'Dafür sind schon Stunden eingetragen. Sag den Auftrag ab, statt ihn zu löschen.',
        ],
      },
      () => withTenant(tenantOf(actor), (tx) => tx.delete(orders).where(eq(orders.id, id))),
    );
  }

  return { list, ofCustomer, agenda, hasAny, get, create, update, setStatus, remove };
}

export type OrderDetails = NonNullable<
  Awaited<ReturnType<ReturnType<typeof createOrderService>['get']>>
>;

function checked(input: OrderInput) {
  const kind = orderKind.enumValues.find((one) => one === input.kind);
  if (!kind) throw new InputError('kind', 'Wähl Veranstaltung oder Verleih.');
  const name = requiredText('name', input.name, 'Trag einen Namen ein.');
  const day = (field: 'startsOn' | 'endsOn') => {
    const value = calendarDay(field, input[field]);
    if (!value) throw new InputError(field, 'Wähl ein Datum.');
    return value;
  };
  const period = {
    startsOn: day('startsOn'),
    startsAt: clockTime('startsAt', input.startsAt),
    endsOn: day('endsOn'),
    endsAt: clockTime('endsAt', input.endsAt),
  };
  if (period.endsOn < period.startsOn) {
    throw new InputError('endsOn', 'Das Ende liegt vor dem Anfang. Wähl einen späteren Tag.');
  }
  if (period.endsOn === period.startsOn && period.endsAt < period.startsAt) {
    throw new InputError('endsAt', 'Das Ende liegt vor dem Anfang. Wähl eine spätere Uhrzeit.');
  }
  if (daysIn(period.startsOn, period.endsOn) > 366) {
    throw new InputError('endsOn', 'Ein Auftrag dauert höchstens ein Jahr. Prüf das Datum.');
  }
  return {
    kind,
    name,
    place: optionalText('place', input.place),
    note: optionalText('note', input.note, 2000),
    ...period,
  };
}

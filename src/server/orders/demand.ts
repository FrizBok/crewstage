import { sql } from 'drizzle-orm';
import type { TenantTransaction } from '../../db/tenant.ts';
import { addDays, laterDay } from '../dates.ts';
import {
  type Demand,
  demandsOf,
  itemKey,
  type ItemType,
  type OrderItem,
  peak,
} from './availability.ts';

export interface Item {
  type: ItemType;
  id: string;
  name: string;
  /** Einsatzbereiter Bestand, bei einem Case 1, bei einem Fahrzeug oder einer Person 1 oder 0. */
  capacity: number;
}

export interface Shortage extends Item {
  /** Erster Tag, an dem am meisten fehlt. */
  day: string;
  missing: number;
}

/** Alles, was ab heute gebraucht wird, und was dafür da ist. */
export interface Supply {
  today: string;
  items: Map<string, Item>;
  /** Je Sache, siehe itemKey(). */
  demands: Map<string, Demand[]>;
}

export async function loadSupply(tx: TenantTransaction, today: string): Promise<Supply> {
  const { rows: items } = await tx.execute<Item & Record<string, unknown>>(sql`
    select 'article' as type, a.id, a.name,
           case when a.kind = 'quantity' then greatest(0, a.quantity - (
             select coalesce(sum(r.quantity), 0)::int from repairs r
              where r.article_id = a.id and r.blocks_use and r.closed_on is null)) else
             greatest(0, (select count(*)::int from devices d
               where d.article_id = a.id and d.condition = 'ok') - a.missing) end as capacity
      from articles a
    union all
    select 'case', c.id, c.name, 1 from cases c where c.active
    union all
    select 'vehicle', v.id, v.name, case when v.condition = 'ok' then 1 else 0 end from vehicles v
    union all
    select 'person', u.id, u.name, case when u.active then 1 else 0 end from users u`);

  const { rows } = await tx.execute<Omit<OrderItem, 'item'> & { type: ItemType; id: string }>(sql`
    with current_orders as (
      select o.id, o.starts_on, o.ends_on from orders o
       where o.status <> 'cancelled'
         and (o.ends_on >= ${today} or exists (
           select from issued_items i where i.order_id = o.id and i.returned + i.lost < i.quantity))
    ),
    parts as (
      select order_id, article_id, case_id, vehicle_id, user_id, quantity as booked,
             0 as out, 0 as broken_out, false as is_settling
        from bookings
      union all
      -- Ein Case nimmt seinen einsatzbereiten Inhalt mit.
      select b.order_id, d.article_id, null, null, null, 1, 0, 0, false
        from bookings b join devices d on d.case_id = b.case_id and d.condition = 'ok'
      union all
      select b.order_id, i.article_id, null, null, null, i.quantity, 0, 0, false
        from bookings b join case_items i on i.case_id = b.case_id
      union all
      select i.order_id, i.article_id, i.case_id, null, null, 0,
             case when coalesce(d.condition, 'ok') = 'ok' then i.quantity - i.returned - i.lost else 0 end,
             case when coalesce(d.condition, 'ok') = 'ok' then 0 else i.quantity - i.returned - i.lost end,
             i.returned + i.lost > 0
        from issued_items i left join devices d on d.id = i.device_id
    )
    select o.id as "orderId", o.starts_on::text as "startsOn", o.ends_on::text as "endsOn",
           case when p.article_id is not null then 'article'
                when p.case_id is not null then 'case'
                when p.vehicle_id is not null then 'vehicle' else 'person' end as type,
           coalesce(p.article_id, p.case_id, p.vehicle_id, p.user_id) as id,
           sum(p.booked)::int as booked, sum(p.out)::int as out,
           sum(p.broken_out)::int as "brokenOut", bool_or(p.is_settling) as "isSettling"
      from parts p join current_orders o on o.id = p.order_id
     group by o.id, o.starts_on, o.ends_on, p.article_id, p.case_id, p.vehicle_id, p.user_id`);

  const demands = new Map<string, Demand[]>();
  const add = (item: string, found: Demand[]) => {
    if (found.length) demands.set(item, [...(demands.get(item) ?? []), ...found]);
  };
  for (const { type, id, ...row } of rows) {
    const item = itemKey(type, id);
    add(item, demandsOf({ ...row, item }, today));
  }
  for (const { userId, startsOn, endsOn } of await loadAbsences(tx, today)) {
    const item = itemKey('person', userId);
    add(item, [{ orderId: null, item, amount: 1, from: laterDay(startsOn, today), to: endsOn }]);
  }
  return { today, items: new Map(items.map((one) => [itemKey(one.type, one.id), one])), demands };
}

interface AbsentDays {
  userId: string;
  startsOn: string;
  endsOn: string;
}

/**
 * Genehmigte Abwesenheiten ab heute. Wer im Urlaub krank ist, fehlt trotzdem nur einmal. Gesperrte
 * bleiben weg, sie zählen ohnehin nicht als frei.
 */
async function loadAbsences(tx: TenantTransaction, today: string): Promise<AbsentDays[]> {
  const { rows } = await tx.execute<AbsentDays & Record<string, unknown>>(sql`
    select a.user_id as "userId", a.starts_on::text as "startsOn", a.ends_on::text as "endsOn"
      from absences a join users u on u.id = a.user_id and u.active
     where a.status = 'approved' and a.ends_on >= ${today}
     order by a.user_id, a.starts_on`);
  const merged: AbsentDays[] = [];
  for (const row of rows) {
    const last = merged.at(-1);
    if (last?.userId === row.userId && row.startsOn <= addDays(last.endsOn, 1)) {
      last.endsOn = laterDay(last.endsOn, row.endsOn);
    } else merged.push({ ...row });
  }
  return merged;
}

/** Was von einer Sache in einem Zeitraum durchgehend frei ist. Kann negativ sein. */
export function freeIn(
  supply: Supply,
  key: string,
  { startsOn, endsOn }: { startsOn: string; endsOn: string },
  exceptOrderId?: string,
): number {
  const demands = (supply.demands.get(key) ?? []).filter((one) => one.orderId !== exceptOrderId);
  const { amount } = peak(demands, laterDay(startsOn, supply.today), endsOn);
  return (supply.items.get(key)?.capacity ?? 0) - amount;
}

/** Was überzogen ist: ab heute überhaupt oder nur in den Tagen eines Auftrags und bei dessen Sachen. */
export function shortages(
  supply: Supply,
  order?: { id: string; startsOn: string; endsOn: string },
): Shortage[] {
  const found: Shortage[] = [];
  for (const [key, demands] of supply.demands) {
    if (order && !demands.some((one) => one.orderId === order.id)) continue;
    const item = supply.items.get(key);
    if (!item) continue;
    const from = order ? laterDay(order.startsOn, supply.today) : supply.today;
    const { day, amount } = peak(demands, from, order?.endsOn ?? null);
    if (amount > item.capacity) found.push({ ...item, day, missing: amount - item.capacity });
  }
  return found.sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name, 'de'));
}

import { and, asc, eq, gte, isNotNull, lte, ne, or, sql } from 'drizzle-orm';
import { absences, bookings, orders, qualifications, users } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { optionalText } from '../input.ts';
import { can } from '../permissions.ts';
import type { AbsenceKind } from '../staff/absences.ts';
import { type Actor, gone, isId, tenantOf } from '../stock/shared.ts';
import { findOrder, lockOrder, type OrderOptions, type OrderStatus, visibleTo } from './shared.ts';

/** Jemand, der für einen Auftrag eingeplant ist. */
export interface CrewMember {
  id: string;
  name: string;
  /** Aufgabe, zum Beispiel „Licht“. */
  job: string;
}

export interface CrewChoice extends CrewMember {
  isBooked: boolean;
  /** Gesperrte stehen nur noch da, wenn sie schon eingeplant sind. */
  isActive: boolean;
  qualifications: string[];
  /** Andere Aufträge im selben Zeitraum. */
  conflicts: {
    orderId: string;
    name: string;
    status: OrderStatus;
    startsOn: string;
    endsOn: string;
  }[];
  /** Genehmigte Abwesenheiten in den Tagen des Auftrags. */
  absent: AbsenceKind[];
}

/** Ein Einsatz einer Person, eingeplant oder als Fahrer. */
export interface Assignment {
  orderId: string;
  name: string;
  status: OrderStatus;
  startsOn: string;
  endsOn: string;
  job: string;
  isDriver: boolean;
}

export const loadCrew = (tx: TenantTransaction, orderId: string): Promise<CrewMember[]> =>
  tx
    .select({ id: users.id, name: users.name, job: bookings.job })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.userId))
    .where(eq(bookings.orderId, orderId))
    .orderBy(asc(sql`lower(${users.name})`));

/** Personal für einen Auftrag auswählen. Gebucht wird wie Material, siehe bookings.ts. */
export function createCrewService({ withTenant, today }: OrderOptions) {
  async function choices(actor: Actor, orderId: string): Promise<CrewChoice[]> {
    if (!can(actor.roles, 'orders:manage')) return [];
    return withTenant(tenantOf(actor), async (tx) => {
      const order = await findOrder(tx, actor, orderId);
      if (!order) return [];
      const crew = await loadCrew(tx, orderId);
      const people = await tx
        .select({ id: users.id, name: users.name, isActive: users.active })
        .from(users)
        .orderBy(asc(sql`lower(${users.name})`));
      const others = await tx
        .select({
          userId: bookings.userId,
          orderId: orders.id,
          name: orders.name,
          status: orders.status,
          startsOn: orders.startsOn,
          endsOn: orders.endsOn,
        })
        .from(bookings)
        .innerJoin(orders, eq(orders.id, bookings.orderId))
        .where(
          and(
            isNotNull(bookings.userId),
            ne(orders.id, orderId),
            ne(orders.status, 'cancelled'),
            lte(orders.startsOn, order.endsOn),
            gte(orders.endsOn, order.startsOn),
          ),
        )
        .orderBy(asc(orders.startsOn));
      const absent = await tx
        .select({ userId: absences.userId, kind: absences.kind })
        .from(absences)
        .where(
          and(
            eq(absences.status, 'approved'),
            lte(absences.startsOn, order.endsOn),
            gte(absences.endsOn, order.startsOn),
          ),
        )
        .orderBy(asc(absences.startsOn), asc(absences.id));
      const proven = await tx
        .select({ userId: qualifications.userId, name: qualifications.name })
        .from(qualifications)
        .orderBy(asc(sql`lower(${qualifications.name})`));
      return people.flatMap((person) => {
        const booked = crew.find((one) => one.id === person.id);
        if (!booked && !person.isActive) return [];
        return {
          ...person,
          job: booked?.job ?? '',
          isBooked: Boolean(booked),
          qualifications: proven.flatMap((one) => (one.userId === person.id ? [one.name] : [])),
          conflicts: others.flatMap(({ userId, ...one }) => (userId === person.id ? [one] : [])),
          absent: [
            ...new Set(absent.flatMap((one) => (one.userId === person.id ? [one.kind] : []))),
          ],
        };
      });
    });
  }

  async function setJob(actor: Actor, orderId: string, userId: string, job: unknown) {
    if (!isId(userId)) throw gone();
    const values = { job: optionalText('job', job, 80) };
    await withTenant(tenantOf(actor), async (tx) => {
      await lockOrder(tx, orderId);
      const { rowCount } = await tx
        .update(bookings)
        .set(values)
        .where(and(eq(bookings.orderId, orderId), eq(bookings.userId, userId)));
      if (!rowCount) throw gone();
    });
  }

  /** Wofür jemand ab heute eingeplant ist, soweit der Handelnde die Aufträge sehen darf. */
  async function assignments(actor: Actor, userId: string): Promise<Assignment[]> {
    if (!isId(userId)) return [];
    const rows = await withTenant(tenantOf(actor), (tx) =>
      tx
        .select({
          orderId: orders.id,
          name: orders.name,
          status: orders.status,
          startsOn: orders.startsOn,
          endsOn: orders.endsOn,
          job: sql<string>`max(${bookings.job})`,
          isDriver: sql<boolean>`bool_or(${bookings.driverId} is not null)`,
        })
        .from(bookings)
        .innerJoin(orders, eq(orders.id, bookings.orderId))
        .where(
          and(
            or(eq(bookings.userId, userId), eq(bookings.driverId, userId)),
            ne(orders.status, 'cancelled'),
            gte(orders.endsOn, today()),
            visibleTo(actor),
          ),
        )
        .groupBy(orders.companyId, orders.id)
        .orderBy(asc(orders.startsOn), asc(orders.number)),
    );
    return rows;
  }

  return { choices, setJob, assignments };
}

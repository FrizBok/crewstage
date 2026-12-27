import { and, asc, eq, gte, lte, ne, or, sql } from 'drizzle-orm';
import { bookings, employees, orders, users, vehicles } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { type Expiring, expiringBefore } from '../deadlines/rows.ts';
import type { Vehicle } from '../fleet/vehicles.ts';
import { InputError } from '../input.ts';
import { coversLicense } from '../staff/worktime.ts';
import { type Actor, gone, isId, tenantOf } from '../stock/shared.ts';
import { findOrder, lockOrder, type OrderOptions, type OrderStatus } from './shared.ts';

type Period = Pick<typeof orders.$inferSelect, 'id' | 'startsOn' | 'endsOn'>;

/** Ein Fahrzeug, das für einen Auftrag gebucht ist. */
export interface BookedVehicle extends Vehicle {
  driver: {
    id: string;
    name: string;
    /** Die nötige Führerscheinklasse steht nicht in den Personalangaben. */
    lacksLicense: boolean;
    /** Fristen des Fahrers, die vor dem Ende ablaufen, zum Beispiel die Führerscheinkontrolle. */
    expiring: Expiring[];
  } | null;
  /** Fristen, die vor dem Ende des Auftrags ablaufen. */
  expiring: Expiring[];
}

export interface VehicleChoice extends Vehicle {
  isBooked: boolean;
  driverId: string | null;
  /** Andere Aufträge, die es im selben Zeitraum brauchen. */
  conflicts: {
    orderId: string;
    name: string;
    status: OrderStatus;
    startsOn: string;
    endsOn: string;
  }[];
  expiring: Expiring[];
}

export async function loadVehicles(tx: TenantTransaction, order: Period): Promise<BookedVehicle[]> {
  const rows = await tx
    .select({
      vehicle: vehicles,
      driver: { id: users.id, name: users.name },
      classes: employees.licenseClasses,
    })
    .from(bookings)
    .innerJoin(vehicles, eq(vehicles.id, bookings.vehicleId))
    .leftJoin(users, eq(users.id, bookings.driverId))
    .leftJoin(employees, eq(employees.userId, users.id))
    .where(eq(bookings.orderId, order.id))
    .orderBy(asc(vehicles.kind), asc(sql`lower(${vehicles.name})`));
  const expiring = await expiringBefore(
    tx,
    rows.flatMap((row) => [row.vehicle.id, row.driver?.id ?? []].flat()),
    order.endsOn,
  );
  return rows.map(({ vehicle, driver, classes }) => ({
    ...vehicle,
    driver: driver && {
      ...driver,
      lacksLicense: !coversLicense(classes ?? [], vehicle.licenseClass),
      expiring: expiring.filter(
        (one) => one.targetId === driver.id && one.kind === 'license_check',
      ),
    },
    expiring: expiring.filter((one) => one.targetId === vehicle.id),
  }));
}

/** Fahrzeuge für einen Auftrag auswählen. Gebucht wird wie Material, siehe bookings.ts. */
export function createOrderVehicleService({ withTenant }: OrderOptions) {
  async function choices(actor: Actor, orderId: string): Promise<VehicleChoice[]> {
    return withTenant(tenantOf(actor), async (tx) => {
      const order = await findOrder(tx, actor, orderId);
      if (!order) return [];
      const booked = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.orderId, orderId), sql`${bookings.vehicleId} is not null`));
      const rows = await tx
        .select()
        .from(vehicles)
        .where(
          or(
            ne(vehicles.condition, 'retired'),
            sql`${vehicles.id} in (select b.vehicle_id from bookings b where b.order_id = ${orderId})`,
          ),
        )
        .orderBy(asc(vehicles.kind), asc(sql`lower(${vehicles.name})`));
      const others = await tx
        .select({
          vehicleId: bookings.vehicleId,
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
            sql`${bookings.vehicleId} is not null`,
            ne(orders.id, orderId),
            ne(orders.status, 'cancelled'),
            lte(orders.startsOn, order.endsOn),
            gte(orders.endsOn, order.startsOn),
          ),
        )
        .orderBy(asc(orders.startsOn));
      const expiring = await expiringBefore(
        tx,
        rows.map((row) => row.id),
        order.endsOn,
      );
      return rows.map((vehicle) => {
        const booking = booked.find((one) => one.vehicleId === vehicle.id);
        return {
          ...vehicle,
          isBooked: Boolean(booking),
          driverId: booking?.driverId ?? null,
          conflicts: others.flatMap(({ vehicleId, ...one }) =>
            vehicleId === vehicle.id ? [one] : [],
          ),
          expiring: expiring.filter((one) => one.targetId === vehicle.id),
        };
      });
    });
  }

  /** Alle, die man als Fahrer eintragen kann. Fehlt die Klasse, steht das danach am Fahrzeug. */
  async function drivers(actor: Actor) {
    return withTenant(tenantOf(actor), (tx) =>
      tx
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(eq(users.active, true))
        .orderBy(asc(sql`lower(${users.name})`)),
    );
  }

  async function setDriver(
    actor: Actor,
    orderId: string,
    vehicleId: string,
    driverId: unknown,
  ): Promise<void> {
    if (!isId(vehicleId)) throw gone();
    if (driverId && !isId(driverId))
      throw new InputError('driverId', 'Wähl jemanden aus der Liste.');
    await withTenant(tenantOf(actor), async (tx) => {
      await lockOrder(tx, orderId);
      if (driverId) {
        const [driver] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, driverId as string));
        if (!driver) throw new InputError('driverId', 'Wähl jemanden aus der Liste.');
      }
      const { rowCount } = await tx
        .update(bookings)
        .set({ driverId: (driverId as string) || null })
        .where(and(eq(bookings.orderId, orderId), eq(bookings.vehicleId, vehicleId)));
      if (!rowCount) throw gone();
    });
  }

  return { choices, drivers, setDriver };
}

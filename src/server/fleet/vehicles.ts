import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { explainViolations } from '../../db/errors.ts';
import { bookings, orders, vehicleKind, vehicleOwnership, vehicles } from '../../db/schema.ts';
import type { createWithTenant, TenantTransaction } from '../../db/tenant.ts';
import type { FileService, Upload } from '../files.ts';
import { InputError, optionalText, requiredText } from '../input.ts';
import { wholeNumber } from '../stock/amounts.ts';
import { type Actor, gone, isId, tenantOf } from '../stock/shared.ts';
import { closeForGood } from '../workshop/blocking.ts';

export type VehicleKind = (typeof vehicleKind.enumValues)[number];
export type VehicleOwnership = (typeof vehicleOwnership.enumValues)[number];
export type Vehicle = typeof vehicles.$inferSelect;

export const licenseClasses = ['B', 'B96', 'BE', 'C1', 'C1E', 'C', 'CE'];

export interface FleetOptions {
  withTenant: ReturnType<typeof createWithTenant>;
  /** Der heutige Tag in deutscher Zeit. Tests setzen ihn fest. */
  today: () => string;
}

export type VehicleInput = Partial<
  Record<
    | 'name'
    | 'licensePlate'
    | 'kind'
    | 'ownership'
    | 'payload'
    | 'loadLength'
    | 'loadWidth'
    | 'loadHeight'
    | 'licenseClass'
    | 'note',
    unknown
  >
>;

/** Ein Einsatz: heute oder als Nächstes. */
export interface Trip {
  orderId: string;
  name: string;
  startsOn: string;
  endsOn: string;
}

const violations = {
  vehicles_name_unique: ['name', 'Ein Fahrzeug mit diesem Namen gibt es schon.'],
  vehicles_license_plate_unique: [
    'licensePlate',
    'Ein Fahrzeug mit diesem Kennzeichen gibt es schon.',
  ],
} as const;

export function createVehicleService({
  withTenant,
  today,
  files,
}: FleetOptions & { files: Pick<FileService, 'replaceDocument'> }) {
  /** Der Fuhrpark mit Kilometerstand und nächstem Einsatz. */
  async function list(actor: Actor, { retired = false } = {}) {
    return withTenant(tenantOf(actor), async (tx) => {
      const rows = await tx
        .select({
          vehicle: vehicles,
          // Ausgeschrieben, weil Drizzle hier nur "id" einsetzt und damit die Kennung des Eintrags trifft.
          odometerKm: sql<number | null>`(
            select max(e.odometer_km) from vehicle_entries e where e.vehicle_id = vehicles.id)`,
        })
        .from(vehicles)
        .where(retired ? eq(vehicles.condition, 'retired') : ne(vehicles.condition, 'retired'))
        .orderBy(asc(vehicles.kind), asc(sql`lower(${vehicles.name})`));
      const trips = await upcoming(tx, today());
      return rows.map(({ vehicle, odometerKm }) => ({
        ...vehicle,
        odometerKm,
        trip: trips.find((one) => one.vehicleId === vehicle.id) ?? null,
      }));
    });
  }

  async function counts(actor: Actor): Promise<{ active: number; retired: number }> {
    const [row] = await withTenant(tenantOf(actor), (tx) =>
      tx
        .select({
          active: sql<number>`(count(*) filter (where ${vehicles.condition} <> 'retired'))::int`,
          retired: sql<number>`(count(*) filter (where ${vehicles.condition} = 'retired'))::int`,
        })
        .from(vehicles),
    );
    return row!;
  }

  async function get(actor: Actor, id: string): Promise<Vehicle | null> {
    if (!isId(id)) return null;
    const [row] = await withTenant(tenantOf(actor), (tx) =>
      tx.select().from(vehicles).where(eq(vehicles.id, id)),
    );
    return row ?? null;
  }

  async function create(actor: Actor, input: VehicleInput): Promise<string> {
    const values = checked(input);
    return explainViolations(violations, () =>
      withTenant(tenantOf(actor), async (tx) => {
        const [created] = await tx
          .insert(vehicles)
          .values({ companyId: actor.companyId, ...values })
          .returning({ id: vehicles.id });
        return created!.id;
      }),
    );
  }

  async function update(actor: Actor, id: string, input: VehicleInput): Promise<void> {
    const values = checked(input);
    await explainViolations(violations, () => change(actor, id, async () => values));
  }

  /** Seine offenen Werkstattaufträge sind damit abgeschlossen. */
  async function retire(actor: Actor, id: string): Promise<void> {
    await change(actor, id, async (tx) => {
      await closeForGood(tx, 'vehicle', id, today());
      return { condition: 'retired' };
    });
  }

  /** Nimmt ein ausgemustertes Fahrzeug wieder auf. Defektes gibt nur die Werkstatt frei. */
  async function reinstate(actor: Actor, id: string): Promise<void> {
    const taken = 'Inzwischen heißt ein anderes Fahrzeug so. Benenn zuerst eins der beiden um.';
    await explainViolations(
      {
        vehicles_name_unique: ['form', taken],
        vehicles_license_plate_unique: [
          'form',
          'Das Kennzeichen gehört inzwischen einem anderen Fahrzeug.',
        ],
      },
      () =>
        change(actor, id, async (_, { condition }) => ({
          condition: condition === 'retired' ? 'ok' : condition,
        })),
    );
  }

  const change = (
    actor: Actor,
    id: string,
    valuesFor: (tx: TenantTransaction, vehicle: Vehicle) => Promise<Partial<Vehicle>>,
  ) =>
    withTenant(tenantOf(actor), async (tx) => {
      const values = await valuesFor(tx, await lockVehicle(tx, id));
      await tx.update(vehicles).set(values).where(eq(vehicles.id, id));
    });

  /** Speichert den Fahrzeugschein oder entfernt ihn (null). */
  async function setRegistration(actor: Actor, id: string, upload: Upload | null): Promise<void> {
    await files.replaceDocument(tenantOf(actor), 'file', upload, async (tx, registrationFileId) => {
      const { registrationFileId: previous } = await lockVehicle(tx, id);
      await tx.update(vehicles).set({ registrationFileId }).where(eq(vehicles.id, id));
      return previous;
    });
  }

  /** Nur für Fehleingaben. Was es wirklich gab, wird ausgemustert. */
  async function remove(actor: Actor, id: string): Promise<void> {
    const used = (what: string) =>
      [
        'form',
        `Zu dem Fahrzeug gibt es schon ${what}. Muster es aus, statt es zu löschen.`,
      ] as const;
    await explainViolations(
      {
        bookings_vehicle_fk: used('Aufträge'),
        vehicle_entries_vehicle_fk: used('Kilometer oder Kosten'),
        repairs_vehicle_fk: used('Werkstattaufträge'),
        deadline_checks_deadline_fk: used('erledigte Fristen'),
      },
      () =>
        files.replaceDocument(tenantOf(actor), 'file', null, async (tx) => {
          const { registrationFileId } = await lockVehicle(tx, id);
          await tx.delete(vehicles).where(eq(vehicles.id, id));
          return registrationFileId;
        }),
    );
  }

  return { list, counts, get, create, update, retire, reinstate, setRegistration, remove };
}

export async function lockVehicle(tx: TenantTransaction, id: string): Promise<Vehicle> {
  const [vehicle] = isId(id)
    ? await tx.select().from(vehicles).where(eq(vehicles.id, id)).for('update')
    : [];
  if (!vehicle) throw gone();
  return vehicle;
}

/** Je Fahrzeug der laufende oder nächste Einsatz. */
const upcoming = (
  tx: TenantTransaction,
  today: string,
): Promise<(Trip & { vehicleId: string })[]> =>
  tx
    .selectDistinctOn([bookings.vehicleId], {
      vehicleId: sql<string>`${bookings.vehicleId}`,
      orderId: orders.id,
      name: orders.name,
      startsOn: orders.startsOn,
      endsOn: orders.endsOn,
    })
    .from(bookings)
    .innerJoin(orders, eq(orders.id, bookings.orderId))
    .where(
      and(
        sql`${bookings.vehicleId} is not null`,
        ne(orders.status, 'cancelled'),
        sql`${orders.endsOn} >= ${today}`,
      ),
    )
    .orderBy(bookings.vehicleId, orders.startsOn, orders.startsAt);

function checked(input: VehicleInput) {
  const kind = vehicleKind.enumValues.find((one) => one === input.kind);
  if (!kind) throw new InputError('kind', 'Wähl eine Fahrzeugart.');
  const measure = (field: 'payload' | 'loadLength' | 'loadWidth' | 'loadHeight', max: number) =>
    input[field] ? wholeNumber(field, input[field], { min: 1, max }) : null;
  const licenseClass = optionalText('licenseClass', input.licenseClass);
  if (licenseClass && !licenseClasses.includes(licenseClass)) {
    throw new InputError('licenseClass', 'Wähl eine Klasse aus der Liste.');
  }
  return {
    kind,
    ownership: vehicleOwnership.enumValues.find((one) => one === input.ownership) ?? 'own',
    name: requiredText('name', input.name, 'Trag einen Namen ein.'),
    // Einheitlich geschrieben, sonst gäbe es „ab-c 123“ und „AB-C 123“ nebeneinander.
    licensePlate: optionalText('licensePlate', input.licensePlate, 15)
      .toUpperCase()
      .replace(/\s+/g, ' '),
    payloadKg: measure('payload', 100_000),
    loadLengthCm: measure('loadLength', 5_000),
    loadWidthCm: measure('loadWidth', 1_000),
    loadHeightCm: measure('loadHeight', 1_000),
    licenseClass,
    note: optionalText('note', input.note, 2000),
  };
}

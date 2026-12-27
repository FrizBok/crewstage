import { and, asc, desc, eq, gt, isNotNull, lt, sql } from 'drizzle-orm';
import { repairEntries, repairs, vehicleEntries, vehicleEntryKind } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { calendarDay, formatDay } from '../dates.ts';
import type { FileService, Upload } from '../files.ts';
import { InputError, optionalText } from '../input.ts';
import { decimal, euroCents, wholeNumber } from '../stock/amounts.ts';
import { type Actor, gone, isId, tenantOf } from '../stock/shared.ts';
import { type FleetOptions, lockVehicle } from './vehicles.ts';

export type EntryKind = (typeof vehicleEntryKind.enumValues)[number];
export type VehicleEntry = typeof vehicleEntries.$inferSelect;

export const entryPageSize = 50;

type EntryInput = Partial<
  Record<'kind' | 'enteredOn' | 'odometer' | 'amount' | 'liters' | 'note', unknown>
>;

/** Kilometerstände und Kosten eines Fahrzeugs. */
export function createEntryService({
  withTenant,
  today,
  files,
}: FleetOptions & { files: Pick<FileService, 'replaceDocument'> }) {
  /** Das Neueste zuerst, dazu die Kosten des laufenden Jahres je Art, samt Werkstattaufträgen. */
  async function list(actor: Actor, vehicleId: string, limit = entryPageSize) {
    if (!isId(vehicleId)) return { entries: [], hasMore: false, odometerKm: null, year: [] };
    return withTenant(tenantOf(actor), async (tx) => {
      const here = eq(vehicleEntries.vehicleId, vehicleId);
      const rows = await tx
        .select()
        .from(vehicleEntries)
        .where(here)
        .orderBy(desc(vehicleEntries.enteredOn), desc(vehicleEntries.id))
        .limit(limit + 1);
      const [reading] = await tx
        .select({ km: sql<number | null>`max(${vehicleEntries.odometerKm})` })
        .from(vehicleEntries)
        .where(here);
      const year = await tx
        .select({
          kind: vehicleEntries.kind,
          amountCents: sql<number>`sum(${vehicleEntries.amountCents})::int`,
        })
        .from(vehicleEntries)
        .where(
          and(
            here,
            isNotNull(vehicleEntries.amountCents),
            sql`extract(year from ${vehicleEntries.enteredOn}) = ${Number(today().slice(0, 4))}`,
          ),
        )
        .groupBy(vehicleEntries.kind)
        .orderBy(desc(sql`sum(${vehicleEntries.amountCents})`));
      const [workshop] = await tx
        .select({ amountCents: sql<number>`coalesce(sum(${repairEntries.amountCents}), 0)::int` })
        .from(repairEntries)
        .innerJoin(repairs, eq(repairs.id, repairEntries.repairId))
        .where(
          and(
            eq(repairs.vehicleId, vehicleId),
            sql`extract(year from ${repairEntries.enteredOn}) = ${Number(today().slice(0, 4))}`,
          ),
        );
      return {
        entries: rows.slice(0, limit),
        hasMore: rows.length > limit,
        odometerKm: reading!.km,
        year: withRepairs(year, workshop!.amountCents),
      };
    });
  }

  async function add(
    actor: Actor,
    vehicleId: string,
    input: EntryInput,
    receipt: Upload | null = null,
  ): Promise<void> {
    const values = checked(input, today());
    await files.replaceDocument(tenantOf(actor), 'file', receipt, async (tx, receiptFileId) => {
      // Wer zuerst sperrt, trägt zuerst ein. So passen auch gleichzeitige Kilometerstände zusammen.
      await lockVehicle(tx, vehicleId);
      if (values.odometerKm !== null) {
        await checkOdometer(tx, vehicleId, values.enteredOn, values.odometerKm, today());
      }
      await tx
        .insert(vehicleEntries)
        .values({ companyId: actor.companyId, vehicleId, ...values, receiptFileId });
      return null;
    });
  }

  /** Für den Beleg: zu welchem Eintrag welche Datei gehört. */
  async function receipt(actor: Actor, id: string): Promise<string | null> {
    if (!isId(id)) return null;
    const [row] = await withTenant(tenantOf(actor), (tx) =>
      tx
        .select({ fileId: vehicleEntries.receiptFileId })
        .from(vehicleEntries)
        .where(eq(vehicleEntries.id, id)),
    );
    return row?.fileId ?? null;
  }

  async function remove(actor: Actor, id: string): Promise<void> {
    if (!isId(id)) throw gone();
    await files.replaceDocument(tenantOf(actor), 'file', null, async (tx) => {
      const [removed] = await tx
        .delete(vehicleEntries)
        .where(eq(vehicleEntries.id, id))
        .returning({ fileId: vehicleEntries.receiptFileId });
      if (!removed) throw gone();
      return removed.fileId;
    });
  }

  return { list, add, receipt, remove };
}

type YearCost = { kind: EntryKind; amountCents: number };

function withRepairs(year: YearCost[], amountCents: number): YearCost[] {
  if (amountCents === 0) return year;
  const known = year.find((one) => one.kind === 'repair');
  return [
    ...year.filter((one) => one !== known),
    { kind: 'repair' as const, amountCents: amountCents + (known?.amountCents ?? 0) },
  ].sort((a, b) => b.amountCents - a.amountCents);
}

/** Ein Kilometerstand liegt nie unter einem früheren und nie über einem späteren. */
async function checkOdometer(
  tx: TenantTransaction,
  vehicleId: string,
  day: string,
  km: number,
  today: string,
): Promise<void> {
  const reading = async (where: ReturnType<typeof lt>, first: typeof asc | typeof desc) => {
    const [row] = await tx
      .select({ day: vehicleEntries.enteredOn, km: vehicleEntries.odometerKm })
      .from(vehicleEntries)
      .where(
        and(eq(vehicleEntries.vehicleId, vehicleId), isNotNull(vehicleEntries.odometerKm), where),
      )
      .orderBy(first(vehicleEntries.odometerKm))
      .limit(1);
    return row;
  };
  const text = ({ day: on, km: value }: { day: string; km: number | null }) =>
    `Am ${formatDay(on, today)} waren es ${value!.toLocaleString('de-DE')} km. Prüf die Zahl.`;
  const before = await reading(lt(vehicleEntries.enteredOn, day), desc);
  if (before && km < before.km!) throw new InputError('odometer', text(before));
  const after = await reading(gt(vehicleEntries.enteredOn, day), asc);
  if (after && km > after.km!) throw new InputError('odometer', text(after));
}

function checked(input: EntryInput, today: string) {
  const kind = vehicleEntryKind.enumValues.find((one) => one === input.kind);
  if (!kind) throw new InputError('kind', 'Wähl, was du eintragen willst.');
  const enteredOn = calendarDay('enteredOn', input.enteredOn);
  if (!enteredOn) throw new InputError('enteredOn', 'Wähl ein Datum.');
  if (enteredOn > today) throw new InputError('enteredOn', 'Der Tag liegt in der Zukunft.');
  const isReading = kind === 'odometer';
  if (isReading && !input.odometer) {
    throw new InputError('odometer', 'Trag den Kilometerstand ein.');
  }
  const amountCents = isReading ? null : euroCents('amount', input.amount);
  if (!isReading && amountCents === null) {
    throw new InputError('amount', 'Trag den Betrag ein, zum Beispiel 75,00.');
  }
  return {
    kind,
    enteredOn,
    odometerKm: input.odometer
      ? wholeNumber('odometer', input.odometer, { min: 0, max: 5_000_000 })
      : null,
    amountCents,
    liters: kind === 'fuel' ? litersOf(input.liters) : null,
    note: optionalText('note', input.note, 500),
  };
}

function litersOf(value: unknown): number | null {
  const text = optionalText('liters', value);
  if (!text) return null;
  const liters = decimal(text);
  if (!liters || liters > 2000) {
    throw new InputError('liters', 'Trag die Liter als Zahl ein, zum Beispiel 62,5.');
  }
  return liters;
}

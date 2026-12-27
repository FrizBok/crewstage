import { and, asc, eq, max, sql } from 'drizzle-orm';
import { explainViolations } from '../../db/errors.ts';
import { articles, cases, deviceCondition, devices } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { InputError, optionalText } from '../input.ts';
import { can } from '../permissions.ts';
import { euroCents, wholeNumber } from './amounts.ts';
import { newCode } from './codes.ts';
import { chosenLocation, type LocationInput, pathsById } from './places.ts';
import { type Actor, gone, isId, type StockOptions, tenantOf } from './shared.ts';

export type DeviceCondition = (typeof deviceCondition.enumValues)[number];

/** So viele Geräte entstehen höchstens in einem Schritt. */
export const maxNewDevices = 200;

export type NewDevicesInput = LocationInput &
  Partial<Record<'count' | 'serialNumbers' | 'purchasedOn' | 'purchaseValue', unknown>>;

export const deviceViolations = {
  devices_serial_number_unique: [
    'serialNumbers',
    'Eine dieser Seriennummern gibt es bei diesem Material schon.',
  ],
  devices_location_fk: ['locationId', 'Diesen Ort gibt es nicht mehr.'],
} as const;

export function checkNewDevices(actor: Actor, input: NewDevicesInput) {
  const serialNumbers = optionalText('serialNumbers', input.serialNumbers, 20_000)
    .split('\n')
    .map((line) => optionalText('serialNumbers', line))
    .filter(Boolean);
  const seen = new Set<string>();
  for (const serialNumber of serialNumbers) {
    if (seen.has(serialNumber.toLowerCase())) {
      throw new InputError('serialNumbers', `Die Seriennummer ${serialNumber} steht doppelt da.`);
    }
    seen.add(serialNumber.toLowerCase());
  }
  if (serialNumbers.length > maxNewDevices) {
    throw new InputError('serialNumbers', `Höchstens ${maxNewDevices} Geräte in einem Schritt.`);
  }
  const wanted = wholeNumber('count', input.count || '1', { min: 1, max: maxNewDevices });
  return {
    serialNumbers,
    count: Math.max(wanted, serialNumbers.length),
    purchasedOn: calendarDay('purchasedOn', input.purchasedOn),
    purchaseValueCents: can(actor.role, 'purchase:manage')
      ? euroCents('purchaseValue', input.purchaseValue)
      : null,
  };
}

export async function insertDevices(
  tx: TenantTransaction,
  companyId: string,
  articleId: string,
  locationId: string | null,
  { count, serialNumbers, ...shared }: ReturnType<typeof checkNewDevices>,
): Promise<void> {
  // Nur einer je Firma vergibt gerade Nummern, sonst bekämen zwei Leute dieselben.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`inventory:${companyId}`}, 0))`,
  );
  const [last] = await tx.select({ number: max(devices.inventoryNumber) }).from(devices);
  const first = (last?.number ?? 0) + 1;
  await tx.insert(devices).values(
    Array.from({ length: count }, (_, i) => ({
      companyId,
      articleId,
      locationId,
      inventoryNumber: first + i,
      serialNumber: serialNumbers[i] ?? '',
      code: newCode(),
      ...shared,
    })),
  );
}

export function createDeviceService({ withTenant }: StockOptions) {
  async function add(actor: Actor, articleId: string, input: NewDevicesInput): Promise<number> {
    const values = checkNewDevices(actor, input);
    await explainViolations(deviceViolations, () =>
      withTenant(tenantOf(actor), async (tx) => {
        const [article] = await tx
          .select({ kind: articles.kind })
          .from(articles)
          .where(eq(articles.id, articleId));
        if (article?.kind !== 'device') throw gone();
        const locationId = await chosenLocation(tx, actor.companyId, input);
        await insertDevices(tx, actor.companyId, articleId, locationId, values);
      }),
    );
    return values.count;
  }

  async function get(actor: Actor, id: string) {
    if (!isId(id)) return null;
    return withTenant(tenantOf(actor), async (tx) => {
      const [row] = await tx
        .select({
          device: devices,
          article: { id: articles.id, name: articles.name, locationId: articles.locationId },
          case: { id: cases.id, name: cases.name, locationId: cases.locationId },
        })
        .from(devices)
        .innerJoin(articles, eq(articles.id, devices.articleId))
        .leftJoin(cases, eq(cases.id, devices.caseId))
        .where(eq(devices.id, id));
      if (!row) return null;
      const paths = await pathsById(tx);
      const { device } = row;
      const place = row.case ? row.case.locationId : (device.locationId ?? row.article.locationId);
      return {
        ...device,
        purchaseValueCents: can(actor.role, 'purchase:manage') ? device.purchaseValueCents : null,
        article: { id: row.article.id, name: row.article.name },
        case: row.case && { id: row.case.id, name: row.case.name },
        /** Wo das Gerät wirklich liegt, auch wenn das am Case oder am Material steht. */
        place: (place && paths.get(place)) ?? null,
      };
    });
  }

  async function update(
    actor: Actor,
    id: string,
    input: LocationInput &
      Partial<Record<'serialNumber' | 'purchasedOn' | 'purchaseValue' | 'note', unknown>>,
  ): Promise<void> {
    const values = {
      serialNumber: optionalText('serialNumber', input.serialNumber),
      purchasedOn: calendarDay('purchasedOn', input.purchasedOn),
      note: optionalText('note', input.note, 2000),
      ...(can(actor.role, 'purchase:manage') && {
        purchaseValueCents: euroCents('purchaseValue', input.purchaseValue),
      }),
    };
    await explainViolations(
      {
        ...deviceViolations,
        devices_serial_number_unique: [
          'serialNumber',
          'Diese Seriennummer gibt es bei diesem Material schon.',
        ],
      },
      () =>
        change(actor, id, async (tx) => ({
          ...values,
          locationId: await chosenLocation(tx, actor.companyId, input),
        })),
    );
  }

  /** Ein ausgemustertes Gerät verlässt sein Case. */
  async function setCondition(actor: Actor, id: string, value: unknown): Promise<void> {
    const condition = deviceCondition.enumValues.find((one) => one === value);
    if (!condition) throw new InputError('condition', 'Wähl einen Zustand.');
    await change(actor, id, async () => ({
      condition,
      ...(condition === 'retired' && { caseId: null }),
    }));
  }

  async function change(
    actor: Actor,
    id: string,
    valuesFor: (tx: TenantTransaction) => Promise<Partial<typeof devices.$inferInsert>>,
  ): Promise<void> {
    await withTenant(tenantOf(actor), async (tx) => {
      const { rowCount } = await tx
        .update(devices)
        .set(await valuesFor(tx))
        .where(eq(devices.id, id));
      if (!rowCount) throw gone();
    });
  }

  /** Nur für Fehleingaben. Was es wirklich gab, wird ausgemustert. */
  async function remove(actor: Actor, id: string): Promise<void> {
    await withTenant(tenantOf(actor), (tx) => tx.delete(devices).where(eq(devices.id, id)));
  }

  return { add, get, update, setCondition, remove };
}

/** Geräte eines Materials oder eines Case, ausgemusterte zuletzt. */
export function deviceRows(
  tx: TenantTransaction,
  filter: { articleId: string } | { caseId: string },
) {
  return tx
    .select({
      id: devices.id,
      inventoryNumber: devices.inventoryNumber,
      serialNumber: devices.serialNumber,
      condition: devices.condition,
      locationId: devices.locationId,
      article: articles.name,
      case: cases.name,
    })
    .from(devices)
    .innerJoin(articles, eq(articles.id, devices.articleId))
    .leftJoin(cases, eq(cases.id, devices.caseId))
    .where(
      and(
        'articleId' in filter
          ? eq(devices.articleId, filter.articleId)
          : eq(devices.caseId, filter.caseId),
      ),
    )
    .orderBy(sql`${devices.condition} = 'retired'`, asc(devices.inventoryNumber));
}

/** Kalendertag aus einem Datumsfeld als JJJJ-MM-TT. */
function calendarDay(field: string, value: unknown): string | null {
  const text = optionalText(field, value);
  if (!text) return null;
  const date = new Date(`${text}T00:00:00Z`);
  const isReal = !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
  if (!isReal || date.getUTCFullYear() < 1950 || date.getUTCFullYear() > 2200) {
    throw new InputError(field, 'Wähl ein gültiges Datum.');
  }
  return text;
}

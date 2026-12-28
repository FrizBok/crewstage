import { and, asc, eq, gt, max, sql } from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { explainViolations } from '../../db/errors.ts';
import { articles, cases, type deviceCondition, devices } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { calendarDay } from '../dates.ts';
import { InputError, optionalText } from '../input.ts';
import { can } from '../permissions.ts';
import { euroCents, wholeNumber } from './amounts.ts';
import { newCode } from './codes.ts';
import { chosenLocation, type LocationInput, pathsById } from './places.ts';
import {
  lockNumbers,
  nextTagPerCategory,
  tagOf,
  tagSequence,
  tagSeries,
  withoutTag,
} from './tags.ts';
import { type Actor, gone, isId, type StockOptions, tenantOf } from './shared.ts';
import { closeForGood } from '../workshop/blocking.ts';
import { today as currentDay } from '../today.ts';

export type DeviceCondition = (typeof deviceCondition.enumValues)[number];

/** So viele Geräte entstehen höchstens in einem Schritt. */
export const maxNewDevices = 200;

export type NewDevicesInput = LocationInput &
  Partial<
    Record<
      'count' | 'firstTag' | 'tags' | 'serialNumbers' | 'purchasedOn' | 'purchaseValue',
      unknown
    >
  >;

export const deviceViolations = {
  devices_tag_unique: ['tags', 'Eine dieser Geräte-IDs gibt es schon.'],
  devices_serial_number_unique: [
    'serialNumbers',
    'Eine dieser Seriennummern gibt es bei diesem Material schon.',
  ],
  devices_location_fk: ['locationId', 'Diesen Ort gibt es nicht mehr.'],
} as const;

export function checkNewDevices(actor: Actor, input: NewDevicesInput) {
  const tags = uniqueLines('tags', input.tags, 'Die Geräte-ID', tagOf);
  const firstTag = tagOf('firstTag', input.firstTag);
  if (firstTag && tags.length) {
    throw new InputError('firstTag', 'Nimm entweder eine erste ID oder die Liste, nicht beides.');
  }
  const serialNumbers = uniqueLines('serialNumbers', input.serialNumbers, 'Die Seriennummer');
  const wanted = wholeNumber('count', input.count || '1', { min: 1, max: maxNewDevices });
  return {
    firstTag,
    tags,
    serialNumbers,
    count: Math.max(wanted, tags.length, serialNumbers.length),
    purchasedOn: calendarDay('purchasedOn', input.purchasedOn),
    purchaseValueCents: can(actor.roles, 'purchase:manage')
      ? euroCents('purchaseValue', input.purchaseValue)
      : null,
  };
}

/** Eine Angabe je Zeile, keine doppelt. */
function uniqueLines(
  field: string,
  value: unknown,
  what: string,
  checked: (field: string, line: unknown) => string = optionalText,
): string[] {
  const lines = optionalText(field, value, 20_000)
    .split('\n')
    .map((line) => checked(field, line))
    .filter(Boolean);
  const seen = new Set<string>();
  for (const line of lines) {
    if (seen.has(line.toLowerCase()))
      throw new InputError(field, `${what} ${line} steht doppelt da.`);
    seen.add(line.toLowerCase());
  }
  if (lines.length > maxNewDevices) {
    throw new InputError(field, `Höchstens ${maxNewDevices} Geräte in einem Schritt.`);
  }
  return lines;
}

export async function insertDevices(
  tx: TenantTransaction,
  companyId: string,
  articleId: string,
  locationId: string | null,
  { count, firstTag, tags: listed, serialNumbers, ...shared }: ReturnType<typeof checkNewDevices>,
): Promise<void> {
  await lockNumbers(tx, companyId);
  const [last] = await tx.select({ number: max(devices.inventoryNumber) }).from(devices);
  const first = (last?.number ?? 0) + 1;
  const tags = firstTag ? await tagSeries(tx, articleId, firstTag, count) : listed;
  const nextTag = await tagSequence(tx, articleId, tags);
  await tx.insert(devices).values(
    Array.from({ length: count }, (_, i) => ({
      companyId,
      articleId,
      locationId,
      inventoryNumber: first + i,
      tag: tags[i] ?? nextTag?.() ?? '',
      serialNumber: serialNumbers[i] ?? '',
      code: newCode(),
      ...shared,
    })),
  );
}

export function createDeviceService({
  withTenant,
  today = currentDay,
}: StockOptions & { today?: () => string }) {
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
          article: {
            id: articles.id,
            name: articles.name,
            locationId: articles.locationId,
            missing: articles.missing,
          },
          case: { id: cases.id, name: cases.name, locationId: cases.locationId },
        })
        .from(devices)
        .innerJoin(articles, eq(articles.id, devices.articleId))
        .leftJoin(cases, eq(cases.id, devices.caseId))
        .where(eq(devices.id, id));
      if (!row) return null;
      const paths = await pathsById(tx);
      const { device } = row;
      const place = row.case?.locationId ?? device.locationId ?? row.article.locationId;
      return {
        ...device,
        purchaseValueCents: can(actor.roles, 'purchase:manage') ? device.purchaseValueCents : null,
        article: { id: row.article.id, name: row.article.name, missing: row.article.missing },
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
      Partial<Record<'tag' | 'serialNumber' | 'purchasedOn' | 'purchaseValue' | 'note', unknown>>,
  ): Promise<void> {
    const tag = tagOf('tag', input.tag);
    const values = {
      tag,
      // Auf dem alten Etikett steht dann die falsche ID.
      labelPrinted: sql<boolean>`${devices.labelPrinted} and ${devices.tag} = ${tag}`,
      serialNumber: optionalText('serialNumber', input.serialNumber),
      purchasedOn: calendarDay('purchasedOn', input.purchasedOn),
      note: optionalText('note', input.note, 2000),
      ...(can(actor.roles, 'purchase:manage') && {
        purchaseValueCents: euroCents('purchaseValue', input.purchaseValue),
      }),
    };
    await explainViolations(
      {
        ...deviceViolations,
        devices_tag_unique: ['tag', 'Diese Geräte-ID gibt es schon.'],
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

  /**
   * Es verlässt sein Case, und seine offenen Werkstattaufträge sind damit abgeschlossen. Wird von dem
   * Material eins vermisst, ist es dieses: Ein defektes läge ja vor einem.
   */
  async function retire(actor: Actor, id: string): Promise<void> {
    if (!isId(id)) throw gone();
    await withTenant(tenantOf(actor), async (tx) => {
      const here = eq(devices.id, id);
      const [device] = await tx.select().from(devices).where(here).for('update');
      if (!device) throw gone();
      await tx.update(devices).set({ condition: 'retired', caseId: null }).where(here);
      await closeForGood(tx, 'device', id, today());
      if (device.condition !== 'ok') return;
      await tx
        .update(articles)
        .set({ missing: sql`${articles.missing} - 1` })
        .where(and(eq(articles.id, device.articleId), gt(articles.missing, 0)));
    });
  }

  /** Nimmt ein ausgemustertes Gerät wieder auf. Defektes gibt nur die Werkstatt frei. */
  async function reinstate(actor: Actor, id: string): Promise<void> {
    if (!isId(id)) throw gone();
    await withTenant(tenantOf(actor), (tx) =>
      tx
        .update(devices)
        .set({ condition: 'ok' })
        .where(and(eq(devices.id, id), eq(devices.condition, 'retired'))),
    );
  }

  async function change(
    actor: Actor,
    id: string,
    valuesFor: (tx: TenantTransaction) => Promise<PgUpdateSetSource<typeof devices>>,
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
    await explainViolations(
      {
        issued_items_device_fk: [
          'form',
          'Das Gerät war schon auf Aufträgen. Muster es aus, statt es zu löschen.',
        ],
        repairs_device_fk: [
          'form',
          'Für das Gerät gibt es Werkstattaufträge. Muster es aus, statt es zu löschen.',
        ],
        deadline_checks_deadline_fk: [
          'form',
          'Für das Gerät sind Prüfungen dokumentiert. Muster es aus, statt es zu löschen.',
        ],
      },
      () => withTenant(tenantOf(actor), (tx) => tx.delete(devices).where(eq(devices.id, id))),
    );
  }

  /** Welche ID das nächste Gerät dieses Materials bekäme. null: Es fehlen Kürzel. */
  async function nextTag(actor: Actor, articleId: string): Promise<string | null> {
    if (!isId(articleId)) return null;
    return withTenant(
      tenantOf(actor),
      async (tx) => (await tagSequence(tx, articleId))?.() ?? null,
    );
  }

  /** Dasselbe für jedes Gewerk, für Material, das es noch nicht gibt. */
  const nextTags = (actor: Actor): Promise<Record<string, string | null>> =>
    withTenant(tenantOf(actor), nextTagPerCategory);

  /** Wie viele Geräte noch keine ID haben, und wie vielen davon CrewStage eine geben kann. */
  async function untagged(actor: Actor): Promise<{ all: number; ready: number }> {
    const rows = await withTenant(tenantOf(actor), withoutTag);
    return { all: rows.length, ready: rows.filter((row) => row.isReady).length };
  }

  /** Gibt allen Geräten ohne ID eine. Übrig bleiben die, deren Gewerk kein Kürzel hat. */
  async function assignTags(actor: Actor): Promise<number> {
    return withTenant(tenantOf(actor), async (tx) => {
      await lockNumbers(tx, actor.companyId);
      let assigned = 0;
      for (const { id, articleId } of await withoutTag(tx)) {
        const tag = (await tagSequence(tx, articleId))?.();
        if (!tag) continue;
        await tx.update(devices).set({ tag, labelPrinted: false }).where(eq(devices.id, id));
        assigned++;
      }
      return assigned;
    });
  }

  return { add, get, update, retire, reinstate, remove, nextTag, nextTags, untagged, assignTags };
}

/** Geräte eines Materials oder eines Case, ausgemusterte zuletzt. */
export function deviceRows(
  tx: TenantTransaction,
  filter: { articleId: string } | { caseId: string },
) {
  return tx
    .select({
      id: devices.id,
      tag: devices.tag,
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

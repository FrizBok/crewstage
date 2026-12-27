import { and, asc, desc, eq, isNotNull, type SQL, sql } from 'drizzle-orm';
import { explainViolations } from '../../db/errors.ts';
import {
  articles,
  deadlines,
  devices,
  orders,
  repairEntries,
  repairs,
  repairStatus,
  users,
  vehicles,
} from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { deadlineLabel, type DeadlineState } from '../deadlines/kinds.ts';
import { openDeadlines } from '../deadlines/rows.ts';
import type { FileService, Upload } from '../files.ts';
import type { FleetOptions } from '../fleet/vehicles.ts';
import { InputError, optionalText, requiredText } from '../input.ts';
import { findOrder } from '../orders/shared.ts';
import { can } from '../permissions.ts';
import { wholeNumber } from '../stock/amounts.ts';
import { lockArticle, packedQuantity } from '../stock/articles.ts';
import { type Actor, gone, isId, tenantOf } from '../stock/shared.ts';
import { deviceNumber } from '../stock/tags.ts';
import {
  blockedOf,
  closeForGood,
  insertRepairs,
  isOpen,
  lockTargets,
  type RepairTarget,
  syncCondition,
  targetColumns,
} from './blocking.ts';

export type RepairStatus = (typeof repairStatus.enumValues)[number];
export type Repair = typeof repairs.$inferSelect;

/** Zwischen diesen geht es frei hin und her. Die anderen schließen den Auftrag. */
export const openStatuses = ['reported', 'in_progress', 'waiting', 'done'] as const;
export type OpenStatus = (typeof openStatuses)[number];

export const repairPageSize = 50;

type RepairInput = Partial<
  Record<'title' | 'description' | 'quantity' | 'blocksUse' | 'workshop', unknown>
>;
export type ReportInput = RepairInput & { orderId?: unknown; deadlineId?: unknown };

/** Eine Zeile in Listen: der Auftrag und worum es geht. */
export interface RepairRow {
  id: string;
  number: number;
  title: string;
  status: RepairStatus;
  blocksUse: boolean;
  quantity: number;
  workshop: string;
  reportedOn: string;
  closedOn: string | null;
  target: RepairTarget;
  /** Fahrzeug oder Material. */
  name: string;
  /** Kennzeichen, Geräte-ID oder „5 Stück“. */
  detail: string;
  /** null für alle, die keine Kosten sehen. */
  costCents: number | null;
  minutes: number | null;
}

export function createRepairService({
  withTenant,
  today,
  files,
}: FleetOptions & { files: Pick<FileService, 'replaceImage'> }) {
  const read = <T>(actor: Actor, run: (tx: TenantTransaction) => Promise<T>) =>
    withTenant(tenantOf(actor), run);

  /** Offene Aufträge, was sperrt und am längsten wartet zuerst; oder abgeschlossene, die neuesten zuerst. */
  async function list(
    actor: Actor,
    filter: {
      view?: 'open' | 'closed';
      search?: string;
      only?: 'vehicle' | 'stock';
      limit?: number;
    } = {},
  ): Promise<{ repairs: RepairRow[]; hasMore: boolean }> {
    const { view = 'open', limit = repairPageSize } = filter;
    const words = (filter.search ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 8);
    const rows = await read(actor, (tx) =>
      selectRows(
        tx,
        actor,
        and(
          view === 'open' ? isOpen : isNotNull(repairs.closedOn),
          filter.only &&
            (filter.only === 'vehicle'
              ? isNotNull(repairs.vehicleId)
              : sql`${repairs.vehicleId} is null`),
          ...words.map(
            (word) =>
              sql`concat_ws(' ', 'Nr. ' || ${repairs.number}, ${repairs.title}, ${repairs.workshop},
                ${vehicles.name}, ${vehicles.licensePlate}, ${articles.name}, ${devices.tag},
                ${devices.serialNumber}) ilike ${`%${word.replace(/[\\%_]/g, '\\$&')}%`}`,
          ),
        ),
        view === 'open'
          ? [desc(repairs.blocksUse), asc(repairs.reportedOn), asc(repairs.number)]
          : [desc(repairs.closedOn), desc(repairs.number)],
        limit + 1,
      ),
    );
    return { repairs: rows.slice(0, limit), hasMore: rows.length > limit };
  }

  async function counts(actor: Actor): Promise<{ open: number; closed: number }> {
    const [row] = await read(actor, (tx) =>
      tx
        .select({
          open: sql<number>`(count(*) filter (where ${isOpen}))::int`,
          closed: sql<number>`(count(*) filter (where ${repairs.closedOn} is not null))::int`,
        })
        .from(repairs),
    );
    return row!;
  }

  /** Historie eines Teils. Ohne das Recht, Aufträge zu lesen, nur was gerade gemeldet ist. */
  async function ofTarget(actor: Actor, { type, id }: RepairTarget): Promise<RepairRow[]> {
    if (!isId(id)) return [];
    return read(actor, (tx) =>
      selectRows(
        tx,
        actor,
        and(eq(targetColumns[type], id), can(actor.roles, 'repairs:read') ? undefined : isOpen),
        [sql`${repairs.closedOn} desc nulls first`, desc(repairs.number)],
      ),
    );
  }

  /** Was bei einem Auftrag kaputtging. */
  async function ofOrder(actor: Actor, orderId: string): Promise<RepairRow[]> {
    if (!isId(orderId)) return [];
    return read(actor, (tx) =>
      selectRows(tx, actor, eq(repairs.orderId, orderId), [asc(repairs.number)]),
    );
  }

  /** Wofür gemeldet werden soll. Bei Mengen auch, wie viele Stück noch nicht in der Werkstatt sind. */
  async function subject(actor: Actor, { type, id }: RepairTarget) {
    if (!isId(id)) return null;
    return read(actor, async (tx) => {
      if (type === 'vehicle') {
        const [row] = await tx.select().from(vehicles).where(eq(vehicles.id, id));
        return row && { name: row.name, detail: row.licensePlate, isRetired: isRetired(row) };
      }
      if (type === 'device') {
        const [row] = await tx
          .select({ device: devices, name: articles.name })
          .from(devices)
          .innerJoin(articles, eq(articles.id, devices.articleId))
          .where(eq(devices.id, id));
        return (
          row && {
            name: row.name,
            detail: deviceNumber(row.device),
            isRetired: isRetired(row.device),
          }
        );
      }
      const [row] = await tx.select().from(articles).where(eq(articles.id, id));
      return (
        row && {
          name: row.name,
          detail: '',
          isRetired: false,
          /** Bei Einzelgeräten muss erst ein Gerät gewählt werden. */
          available: row.kind === 'quantity' ? row.quantity - (await blockedOf(tx, id)) : null,
        }
      );
    });
  }

  async function get(actor: Actor, id: string) {
    if (!isId(id)) return null;
    return read(actor, async (tx) => {
      const [row] = await selectRows(tx, actor, eq(repairs.id, id), []);
      if (!row) return null;
      const [more] = await tx
        .select({
          description: repairs.description,
          photoFileId: repairs.photoFileId,
          reporter: users.name,
          order: { id: orders.id, name: orders.name },
          condition: sql<string | null>`coalesce(${vehicles.condition}, ${devices.condition})`,
          deadlineId: repairs.deadlineId,
        })
        .from(repairs)
        .leftJoin(users, eq(users.id, repairs.reportedBy))
        .leftJoin(orders, eq(orders.id, repairs.orderId))
        .leftJoin(vehicles, eq(vehicles.id, repairs.vehicleId))
        .leftJoin(devices, eq(devices.id, repairs.deviceId))
        .where(eq(repairs.id, id));
      const { deadlineId, ...details } = more!;
      return { ...row, ...details, deadline: await linkedDeadline(tx, deadlineId) };
    });
  }

  /** Die Prüfung, um die es geht, solange sie noch offen ist. */
  async function linkedDeadline(
    tx: TenantTransaction,
    id: string | null,
  ): Promise<{ id: string; label: string; state: DeadlineState } | null> {
    if (!id) return null;
    const [open] = await openDeadlines(tx, today(), eq(deadlines.id, id));
    return open ? { id, label: open.label, state: open.state } : null;
  }

  /** Vorschlag für das Formular, wenn der Auftrag aus einer Frist entsteht. */
  async function deadlineTitle(
    actor: Actor,
    id: string,
    target: RepairTarget,
  ): Promise<string | null> {
    if (!isId(id)) return null;
    const [row] = await read(actor, (tx) =>
      tx.select().from(deadlines).where(eq(deadlines.id, id)),
    );
    return row && belongsTo(row, target) ? deadlineLabel(row) : null;
  }

  /** Meldet einen Defekt oder legt eine Arbeit an. */
  async function report(
    actor: Actor,
    target: RepairTarget,
    input: ReportInput,
    photo: Upload | null = null,
  ): Promise<string> {
    const { type, id: targetId } = target;
    if (!isId(targetId)) throw gone();
    const values = checked(input, type);
    let id = '';
    await files.replaceImage(tenantOf(actor), 'photo', photo, async (tx, photoFileId) => {
      if (type === 'article') await checkQuantity(tx, targetId, values);
      else if (!(await lockTargets(tx, type, [targetId])).length) {
        throw new InputError('form', 'Das gibt es nicht mehr, oder es ist ausgemustert.');
      }
      const [created] = await insertRepairs(tx, actor.companyId, [
        {
          ...values,
          ...(type === 'vehicle' && { vehicleId: targetId }),
          ...(type === 'device' && { deviceId: targetId }),
          ...(type === 'article' && { articleId: targetId }),
          orderId: await linkedOrder(tx, actor, input.orderId),
          deadlineId: await chosenDeadline(tx, target, input.deadlineId),
          photoFileId,
          reportedOn: today(),
          reportedBy: actor.id,
        },
      ]);
      id = created!;
      return null;
    });
    return id;
  }

  async function update(actor: Actor, id: string, input: RepairInput): Promise<void> {
    await change(actor, id, async (tx, repair) => {
      const values = checked(input, targetOf(repair).type);
      if (repair.closedOn && values.quantity !== repair.quantity) {
        throw new InputError('quantity', 'Der Auftrag ist abgeschlossen. Öffne ihn zuerst wieder.');
      }
      if (repair.articleId && !repair.closedOn) {
        await checkQuantity(tx, repair.articleId, values, repair);
      }
      return values;
    });
  }

  async function setStatus(actor: Actor, id: string, value: unknown): Promise<void> {
    const status = openStatuses.find((one) => one === value);
    if (!status) throw new InputError('form', 'Wähl einen Stand.');
    await change(actor, id, async (_, repair) => {
      if (repair.closedOn) throw alreadyClosed();
      return { status };
    });
  }

  /** Danach ist es wieder einsatzbereit, außer ein anderer offener Auftrag sperrt es noch. */
  async function release(actor: Actor, id: string): Promise<void> {
    await change(actor, id, async (_, repair) => {
      if (repair.closedOn) throw alreadyClosed();
      return { status: 'released', closedOn: today() };
    });
  }

  async function reopen(actor: Actor, id: string): Promise<void> {
    await change(actor, id, async (tx, repair) => {
      if (repair.status !== 'released') throw gone();
      const target = targetOf(repair);
      if (target.type === 'article') await checkQuantity(tx, target.id, repair);
      else if (!(await lockTargets(tx, target.type, [target.id])).length) {
        throw new InputError('form', 'Es ist ausgemustert. Nimm es zuerst wieder auf.');
      }
      return { status: 'in_progress', closedOn: null };
    });
  }

  /** Nicht zu retten: verlässt den Bestand. */
  async function scrap(actor: Actor, id: string): Promise<void> {
    await change(actor, id, async (tx, repair) => {
      if (repair.closedOn) throw alreadyClosed();
      if (repair.articleId) {
        const { quantity: stock } = await lockArticle(tx, repair.articleId);
        const quantity = stock - repair.quantity;
        if (quantity < (await packedQuantity(tx, repair.articleId))) {
          throw new InputError(
            'form',
            'Laut Liste steckt mehr in Cases, als dann noch da wäre. Prüf zuerst die Cases.',
          );
        }
        await tx.update(articles).set({ quantity }).where(eq(articles.id, repair.articleId));
      } else if (repair.deviceId) {
        await tx
          .update(devices)
          .set({ condition: 'retired', caseId: null })
          .where(eq(devices.id, repair.deviceId));
        await closeForGood(tx, 'device', repair.deviceId, today());
      } else {
        await tx
          .update(vehicles)
          .set({ condition: 'retired' })
          .where(eq(vehicles.id, repair.vehicleId!));
        await closeForGood(tx, 'vehicle', repair.vehicleId!, today());
      }
      return { status: 'scrapped', closedOn: today() };
    });
  }

  /** Speichert ein Foto oder entfernt es (null). */
  async function setPhoto(actor: Actor, id: string, photo: Upload | null): Promise<void> {
    if (!isId(id)) throw gone();
    await files.replaceImage(tenantOf(actor), 'photo', photo, async (tx, photoFileId) => {
      const [repair] = await tx.select().from(repairs).where(eq(repairs.id, id)).for('update');
      if (!repair) throw gone();
      await tx.update(repairs).set({ photoFileId }).where(eq(repairs.id, id));
      return repair.photoFileId;
    });
  }

  async function photo(actor: Actor, id: string): Promise<string | null> {
    if (!isId(id)) return null;
    const [row] = await read(actor, (tx) =>
      tx.select({ fileId: repairs.photoFileId }).from(repairs).where(eq(repairs.id, id)),
    );
    return row?.fileId ?? null;
  }

  /** Nur für Fehleingaben, also solange nichts eingetragen und nichts ausgemustert ist. */
  async function remove(actor: Actor, id: string): Promise<void> {
    await explainViolations(
      {
        repair_entries_repair_fk: [
          'form',
          'Es sind schon Zeiten oder Kosten eingetragen. Gib den Auftrag frei, statt ihn zu löschen.',
        ],
        time_entries_repair_fk: [
          'form',
          'Es sind schon Zeiten eingetragen. Gib den Auftrag frei, statt ihn zu löschen.',
        ],
      },
      () =>
        files.replaceImage(tenantOf(actor), 'photo', null, async (tx) => {
          const repair = await lockRepair(tx, id);
          if (repair.status === 'scrapped') {
            throw new InputError('form', 'Der Auftrag belegt, warum etwas ausgemustert wurde.');
          }
          await tx.delete(repairs).where(eq(repairs.id, id));
          const target = targetOf(repair);
          await syncCondition(tx, target.type, [target.id]);
          return repair.photoFileId;
        }),
    );
  }

  const change = (
    actor: Actor,
    id: string,
    valuesFor: (tx: TenantTransaction, repair: Repair) => Promise<Partial<Repair>>,
  ) =>
    read(actor, async (tx) => {
      const repair = await lockRepair(tx, id);
      const values = await valuesFor(tx, repair);
      await tx.update(repairs).set(values).where(eq(repairs.id, id));
      const target = targetOf(repair);
      await syncCondition(tx, target.type, [target.id]);
    });

  return {
    list,
    counts,
    ofTarget,
    ofOrder,
    subject,
    get,
    deadlineTitle,
    report,
    update,
    setStatus,
    release,
    reopen,
    scrap,
    setPhoto,
    photo,
    remove,
  };
}

const isRetired = ({ condition }: { condition: string }) => condition === 'retired';

const alreadyClosed = () =>
  new InputError('form', 'Der Auftrag ist inzwischen abgeschlossen. Lade die Seite neu.');

export const targetOf = (
  row: Pick<Repair, 'vehicleId' | 'deviceId' | 'articleId'>,
): RepairTarget =>
  row.vehicleId
    ? { type: 'vehicle', id: row.vehicleId }
    : row.deviceId
      ? { type: 'device', id: row.deviceId }
      : { type: 'article', id: row.articleId! };

/** Sperrt zuerst das Teil und dann den Auftrag, wie beim Melden und beim Ausmustern. */
async function lockRepair(tx: TenantTransaction, id: string): Promise<Repair> {
  const find = () => tx.select().from(repairs).where(eq(repairs.id, id));
  const [seen] = isId(id) ? await find() : [];
  if (!seen) throw gone();
  const target = targetOf(seen);
  if (target.type === 'article') await lockArticle(tx, target.id);
  else {
    const isThere = await lockTargets(tx, target.type, [target.id]);
    if (!seen.closedOn && !isThere.length) throw alreadyClosed();
  }
  const [repair] = await find().for('update');
  if (!repair) throw gone();
  return repair;
}

/** Es können nicht mehr Stück kaputt sein, als da sind. */
async function checkQuantity(
  tx: TenantTransaction,
  articleId: string,
  wanted: { quantity: number; blocksUse: boolean },
  current?: Repair,
): Promise<void> {
  const article = await lockArticle(tx, articleId);
  if (article.kind === 'device') {
    throw new InputError('form', 'Hier zählt jedes Gerät einzeln. Wähl zuerst das Gerät.');
  }
  const others = (await blockedOf(tx, articleId)) - (current?.blocksUse ? current.quantity : 0);
  const left = wanted.blocksUse ? article.quantity - others : article.quantity;
  if (wanted.quantity > left) {
    throw new InputError(
      'quantity',
      others > 0 && wanted.blocksUse
        ? `Von ${article.quantity} Stück sind schon ${others} in der Werkstatt.`
        : `Es sind nur ${article.quantity} Stück da.`,
    );
  }
}

async function linkedOrder(
  tx: TenantTransaction,
  actor: Actor,
  id: unknown,
): Promise<string | null> {
  if (!id) return null;
  const order = await findOrder(tx, actor, String(id));
  if (!order) throw gone();
  return order.id;
}

const belongsTo = (row: typeof deadlines.$inferSelect, { type, id }: RepairTarget) =>
  ({ vehicle: row.vehicleId, device: row.deviceId, article: row.articleId })[type] === id;

async function chosenDeadline(
  tx: TenantTransaction,
  target: RepairTarget,
  id: unknown,
): Promise<string | null> {
  if (!id) return null;
  const [row] = isId(id) ? await tx.select().from(deadlines).where(eq(deadlines.id, id)) : [];
  if (!row || !belongsTo(row, target)) throw gone();
  return row.id;
}

function checked(input: RepairInput, type: RepairTarget['type']) {
  return {
    title: requiredText('title', input.title, 'Schreib kurz, was kaputt oder zu tun ist.', 120),
    description: optionalText('description', input.description, 4000),
    blocksUse: input.blocksUse === '1',
    workshop: optionalText('workshop', input.workshop, 120),
    quantity:
      type === 'article' ? wholeNumber('quantity', input.quantity, { min: 1, max: 100_000 }) : 1,
  };
}

/** Zeilen für Listen, mit Namen und Summen. */
async function selectRows(
  tx: TenantTransaction,
  actor: Actor,
  where: SQL | undefined,
  order: SQL[],
  limit = 200,
): Promise<RepairRow[]> {
  const sums = tx
    .select({
      repairId: repairEntries.repairId,
      costCents: sql<number>`coalesce(sum(${repairEntries.amountCents}), 0)::int`.as('cost_cents'),
      minutes: sql<number>`coalesce(sum(${repairEntries.minutes}), 0)::int`.as('minutes'),
    })
    .from(repairEntries)
    .groupBy(repairEntries.repairId)
    .as('sums');
  const showCosts = can(actor.roles, 'repairs:read');
  const rows = await tx
    .select({
      repair: repairs,
      vehicle: { name: vehicles.name, licensePlate: vehicles.licensePlate },
      device: { tag: devices.tag, inventoryNumber: devices.inventoryNumber },
      article: articles.name,
      costCents: sums.costCents,
      // Dazu die Stunden, die jemand auf den Auftrag geschrieben hat. Was noch läuft, zählt nicht.
      minutes: sql<number>`(coalesce(${sums.minutes}, 0) + (select coalesce(sum(
        floor(extract(epoch from w.ended_at - w.started_at) / 60) - w.break_minutes), 0)
        from time_entries w where w.repair_id = ${repairs.id} and w.ended_at is not null))::int`,
    })
    .from(repairs)
    .leftJoin(vehicles, eq(vehicles.id, repairs.vehicleId))
    .leftJoin(devices, eq(devices.id, repairs.deviceId))
    .leftJoin(articles, eq(articles.id, sql`coalesce(${repairs.articleId}, ${devices.articleId})`))
    .leftJoin(sums, eq(sums.repairId, repairs.id))
    .where(where)
    .orderBy(...order)
    .limit(limit);
  return rows.map(({ repair, vehicle, device, article, costCents, minutes }) => ({
    id: repair.id,
    number: repair.number,
    title: repair.title,
    status: repair.status,
    blocksUse: repair.blocksUse,
    quantity: repair.quantity,
    workshop: repair.workshop,
    reportedOn: repair.reportedOn,
    closedOn: repair.closedOn,
    target: targetOf(repair),
    name: vehicle?.name ?? article!,
    detail: vehicle
      ? vehicle.licensePlate
      : device
        ? deviceNumber(device)
        : `${repair.quantity.toLocaleString('de-DE')} Stück`,
    costCents: showCosts ? (costCents ?? 0) : null,
    minutes: showCosts ? minutes : null,
  }));
}

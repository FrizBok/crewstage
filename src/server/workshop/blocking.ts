import { and, asc, eq, inArray, isNull, max, ne, type SQL, sql } from 'drizzle-orm';
import { articles, devices, repairs, vehicles } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';

/*
 * Was ein Werkstattauftrag mit Gerät, Fahrzeug oder Menge macht. Der Zustand „defekt“ folgt immer aus
 * den offenen Aufträgen: Jede Änderung an ihnen endet mit syncCondition().
 */

/** Woran ein Werkstattauftrag hängen kann. */
export interface RepairTarget {
  type: 'vehicle' | 'device' | 'article';
  id: string;
}

export const isRepairTarget = (target: { type: string; id: string }): target is RepairTarget =>
  target.type in targetColumns;

export const isOpen = isNull(repairs.closedOn);

export const targetColumns = {
  vehicle: repairs.vehicleId,
  device: repairs.deviceId,
  article: repairs.articleId,
} as const;

const tables = { vehicle: vehicles, device: devices } as const;

/** Setzt Geräte oder Fahrzeuge auf defekt oder einsatzbereit. Ausgemustertes bleibt es. */
export async function syncCondition(
  tx: TenantTransaction,
  type: RepairTarget['type'],
  ids: string[],
): Promise<void> {
  // Bei Mengen wird gerechnet, siehe blockedQuantity.
  if (type === 'article' || ids.length === 0) return;
  const blocked = await tx
    .selectDistinct({ id: targetColumns[type] })
    .from(repairs)
    .where(and(inArray(targetColumns[type], ids), isOpen, repairs.blocksUse));
  const isBlocked = new Set(blocked.map((one) => one.id));
  const table = tables[type];
  for (const [condition, other] of [
    ['defective', 'ok'],
    ['ok', 'defective'],
  ] as const) {
    const affected = ids.filter((id) => isBlocked.has(id) === (condition === 'defective'));
    if (affected.length === 0) continue;
    await tx
      .update(table)
      .set({ condition })
      .where(and(inArray(table.id, affected), eq(table.condition, other)));
  }
}

/** So viele Stück eines Mengenartikels sind gerade nicht einsatzfähig. Für Abfragen auf articles. */
export const blockedQuantity = sql<number>`(
  select coalesce(sum(r.quantity), 0)::int from repairs r
   where r.article_id = ${articles}."id" and r.blocks_use and r.closed_on is null)`;

/** Dasselbe für ein einzelnes Material. */
export async function blockedOf(tx: TenantTransaction, articleId: string): Promise<number> {
  const [row] = await tx
    .select({ sum: sql<number>`coalesce(sum(${repairs.quantity}), 0)::int` })
    .from(repairs)
    .where(and(eq(repairs.articleId, articleId), isOpen, repairs.blocksUse));
  return row!.sum;
}

/** Sperrt das, wofür Aufträge entstehen, damit niemand es gleichzeitig ausmustert. Nur was es gibt. */
export async function lockTargets(
  tx: TenantTransaction,
  type: 'vehicle' | 'device',
  ids: string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const table = tables[type];
  const rows = await tx
    .select({ id: table.id })
    .from(table)
    .where(and(inArray(table.id, ids), ne(table.condition, 'retired')))
    .orderBy(asc(table.id))
    .for('update');
  return rows.map((row) => row.id);
}

type NewRepair = Omit<typeof repairs.$inferInsert, 'number' | 'companyId'>;

/** Legt Aufträge mit fortlaufender Nummer an. Ihre Ziele sind schon gesperrt. */
export async function insertRepairs(
  tx: TenantTransaction,
  companyId: string,
  list: NewRepair[],
): Promise<string[]> {
  if (list.length === 0) return [];
  // Nur einer je Firma vergibt gerade eine Nummer, sonst bekämen zwei Aufträge dieselbe.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`repair:${companyId}`}, 0))`,
  );
  const [last] = await tx.select({ number: max(repairs.number) }).from(repairs);
  const first = (last?.number ?? 0) + 1;
  const created = await tx
    .insert(repairs)
    .values(list.map((one, i) => ({ ...one, companyId, number: first + i })))
    .returning({ id: repairs.id });
  for (const type of ['vehicle', 'device'] as const) {
    await syncCondition(
      tx,
      type,
      list.flatMap((one) => (type === 'vehicle' ? one.vehicleId : one.deviceId) ?? []),
    );
  }
  return created.map((one) => one.id);
}

/** Wer etwas ausmustert, schließt damit seine offenen Aufträge. */
export async function closeForGood(
  tx: TenantTransaction,
  type: 'vehicle' | 'device',
  id: string,
  today: string,
): Promise<void> {
  await tx
    .update(repairs)
    .set({ status: 'scrapped', closedOn: today })
    .where(and(eq(targetColumns[type], id), isOpen));
}

/** Nichtbestandene Prüfungen: ein Auftrag je Teil, außer es gibt für diese Frist schon einen. */
export async function repairFailed(
  tx: TenantTransaction,
  companyId: string,
  failed: { deadlineId: string; vehicleId: string | null; deviceId: string | null }[],
  shared: Pick<NewRepair, 'title' | 'description' | 'reportedBy' | 'reportedOn'>,
): Promise<void> {
  const present = new Set([
    ...(await lockTargets(
      tx,
      'device',
      failed.flatMap((one) => one.deviceId ?? []),
    )),
    ...(await lockTargets(
      tx,
      'vehicle',
      failed.flatMap((one) => one.vehicleId ?? []),
    )),
  ]);
  const wanted = failed.filter((one) => present.has((one.vehicleId ?? one.deviceId)!));
  if (wanted.length === 0) return;
  const inFailed: SQL = inArray(
    repairs.deadlineId,
    wanted.map((one) => one.deadlineId),
  );
  // Ein Auftrag aus dem Vorlauf der Prüfung sperrt noch nicht, ab jetzt schon.
  const known = await tx
    .update(repairs)
    .set({ blocksUse: true })
    .where(and(inFailed, isOpen))
    .returning({ deadlineId: repairs.deadlineId });
  const isKnown = new Set(known.map((one) => one.deadlineId));
  await insertRepairs(
    tx,
    companyId,
    wanted
      .filter((one) => !isKnown.has(one.deadlineId))
      .map((one) => ({ ...one, ...shared, blocksUse: true })),
  );
  for (const type of ['vehicle', 'device'] as const) {
    await syncCondition(
      tx,
      type,
      wanted.flatMap((one) => (type === 'vehicle' ? one.vehicleId : one.deviceId) ?? []),
    );
  }
}

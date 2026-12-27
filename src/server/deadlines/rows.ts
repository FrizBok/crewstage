import { and, eq, inArray, isNull, ne, or, type SQL, sql } from 'drizzle-orm';
import { articles, deadlines, devices, users, vehicles } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { addDays } from '../dates.ts';
import { byName } from '../stock/shared.ts';
import { deviceNumber } from '../stock/tags.ts';
import {
  type DeadlineKind,
  deadlineKinds,
  deadlineLabel,
  type DeadlineState,
  type DeadlineTarget,
  stateOf,
} from './kinds.ts';

/** Eine offene Frist und das, woran sie hängt. */
export interface DeadlineRow {
  id: string;
  kind: DeadlineKind;
  title: string;
  label: string;
  note: string;
  dueOn: string;
  intervalMonths: number | null;
  remindDays: number;
  state: DeadlineState;
  type: DeadlineTarget;
  targetId: string;
  /** Fahrzeug, Material oder Person. */
  name: string;
  /** Kennzeichen, Geräte-ID oder Nummer. */
  detail: string;
  /** Bei Geräten das Material, an dem gleiche Fristen zusammengehören. */
  articleId: string | null;
}

const target = sql<string>`coalesce(${deadlines.vehicleId}, ${deadlines.deviceId}, ${deadlines.articleId}, ${deadlines.userId})`;

/** Für Ausgemustertes, Ausgelistetes und Gesperrte ruhen die Fristen. */
const isInUse = or(
  ne(vehicles.condition, 'retired'),
  and(ne(devices.condition, 'retired'), articles.active),
  and(isNull(deadlines.deviceId), articles.active),
  users.active,
);

function targetOf(row: typeof deadlines.$inferSelect): Pick<DeadlineRow, 'type' | 'targetId'> {
  if (row.vehicleId) return { type: 'vehicle', targetId: row.vehicleId };
  if (row.deviceId) return { type: 'device', targetId: row.deviceId };
  if (row.articleId) return { type: 'article', targetId: row.articleId };
  return { type: 'person', targetId: row.userId! };
}

export async function openDeadlines(
  tx: TenantTransaction,
  today: string,
  where?: SQL,
): Promise<DeadlineRow[]> {
  const rows = await tx
    .select({
      deadline: deadlines,
      vehicle: { name: vehicles.name, licensePlate: vehicles.licensePlate },
      device: { tag: devices.tag, inventoryNumber: devices.inventoryNumber },
      article: { id: articles.id, name: articles.name },
      person: users.name,
    })
    .from(deadlines)
    .leftJoin(vehicles, eq(vehicles.id, deadlines.vehicleId))
    .leftJoin(devices, eq(devices.id, deadlines.deviceId))
    .leftJoin(
      articles,
      eq(articles.id, sql`coalesce(${deadlines.articleId}, ${devices.articleId})`),
    )
    .leftJoin(users, eq(users.id, deadlines.userId))
    .where(and(isNull(deadlines.closedOn), isInUse, where));
  return rows
    .map(({ deadline, vehicle, device, article, person }): DeadlineRow => {
      const { id, kind, title, note, dueOn, intervalMonths, remindDays } = deadline;
      return {
        id,
        kind,
        title,
        label: deadlineLabel(deadline),
        note,
        dueOn,
        intervalMonths,
        remindDays,
        state: stateOf({ dueOn, remindFrom: addDays(dueOn, -remindDays) }, today),
        ...targetOf(deadline),
        name: vehicle?.name ?? article?.name ?? person!,
        detail: vehicle ? vehicle.licensePlate : device ? deviceNumber(device) : '',
        articleId: deadline.deviceId && article!.id,
      };
    })
    .sort(
      (a, b) =>
        a.dueOn.localeCompare(b.dueOn) ||
        byName(a.name, b.name) ||
        byName(a.label, b.label) ||
        byName(a.detail, b.detail),
    );
}

/** Schon fällig oder innerhalb des Vorlaufs. */
export const isDue = (today: string) =>
  sql`${deadlines.dueOn} - ${deadlines.remindDays} <= ${today}::date`;

/** Gleiche Fristen gleicher Geräte am selben Tag sind in der Liste eine Zeile. */
export interface DeadlineGroup extends DeadlineRow {
  items: DeadlineRow[];
}

export function grouped(rows: DeadlineRow[]): DeadlineGroup[] {
  const groups = new Map<string, DeadlineGroup>();
  for (const row of rows) {
    const key = row.articleId
      ? [row.articleId, row.kind, row.title.toLowerCase(), row.dueOn].join()
      : row.id;
    const group = groups.get(key);
    if (group) {
      group.items.push(row);
      // Der Vorlauf kann je Gerät verschieden sein; es zählt der früheste.
      if (row.state === 'due') group.state = 'due';
    } else groups.set(key, { ...row, items: [row] });
  }
  return [...groups.values()];
}

export interface Expiring {
  targetId: string;
  kind: DeadlineKind;
  label: string;
  dueOn: string;
}

/**
 * Was an Fahrzeugen, Geräten, Mengen oder Personen vor einem Tag abläuft, der Tag selbst gilt noch. Mit
 * onlyInspections nur das, womit etwas nicht mehr benutzt werden soll.
 */
export async function expiringBefore(
  tx: TenantTransaction,
  ids: string[],
  day: string,
  { onlyInspections = false } = {},
): Promise<Expiring[]> {
  if (ids.length === 0) return [];
  const rows = await tx
    .select()
    .from(deadlines)
    .where(and(inArray(target, ids), isNull(deadlines.closedOn), sql`${deadlines.dueOn} < ${day}`))
    .orderBy(deadlines.dueOn);
  return rows
    .filter((row) => !onlyInspections || deadlineKinds[row.kind].isInspection)
    .map((row) => ({
      targetId: targetOf(row).targetId,
      kind: row.kind,
      label: deadlineLabel(row),
      dueOn: row.dueOn,
    }));
}

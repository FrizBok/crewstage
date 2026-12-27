import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  notExists,
  type SQL,
  sql,
} from 'drizzle-orm';
import { explainViolations } from '../../db/errors.ts';
import {
  articles,
  deadlineChecks,
  deadlineKind,
  deadlines,
  devices,
  repairs,
  users,
  vehicles,
} from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { addMonths, calendarDay, endOfMonth } from '../dates.ts';
import type { FileService, Upload } from '../files.ts';
import type { FleetOptions } from '../fleet/vehicles.ts';
import { InputError, optionalText, requiredText } from '../input.ts';
import { can } from '../permissions.ts';
import { wholeNumber } from '../stock/amounts.ts';
import { type Actor, gone, isId, tenantOf } from '../stock/shared.ts';
import { repairFailed, type RepairTarget } from '../workshop/blocking.ts';
import {
  type DeadlineKind,
  deadlineKinds,
  deadlineLabel,
  type DeadlineTarget,
  kindsFor,
} from './kinds.ts';
import { type DeadlineGroup, type DeadlineRow, grouped, isDue, openDeadlines } from './rows.ts';

type DeadlineInput = Partial<
  Record<'kind' | 'title' | 'dueOn' | 'interval' | 'remindDays' | 'note', unknown>
>;
export type CheckInput = Partial<
  Record<'doneOn' | 'result' | 'inspector' | 'note' | 'nextDueOn', unknown>
> & {
  /** Je Frist die Kennung und der Fälligkeitstag, den der Nutzer gesehen hat, siehe seenKey(). */
  seen: unknown[];
};

export interface Target {
  type: DeadlineTarget;
  id: string;
}

/** Ein Nachweis mit der Frist, zu der er gehört. */
export interface CheckRow {
  id: string;
  label: string;
  dueOn: string;
  doneOn: string;
  passed: boolean;
  isInspection: boolean;
  inspector: string;
  note: string;
  hasReport: boolean;
  /** Nur die letzte Erledigung einer Frist lässt sich zurücknehmen. */
  isLatest: boolean;
}

/** Stand einer Fristart bei allen Geräten eines Materials. */
export interface Coverage extends DeadlineRow {
  /** So viele Geräte haben sie. Die Angaben gelten für das, was zuerst fällig ist. */
  count: number;
  /** Davon überfällig oder bald fällig. */
  due: number;
  missing: number;
}

/** Eine offene Frist mit ihrer letzten Erledigung. */
export interface CheckableRow extends DeadlineRow {
  lastCheck: { doneOn: string; passed: boolean } | null;
}

const violations = {
  deadlines_open_unique: ['kind', 'Diese Frist gibt es hier schon.'],
} as const;

/** Eine Prüfung oder Wartung, für die ein Werkstattauftrag entstehen kann, also nie an einer Person. */
export type DueWork = DeadlineGroup & { type: RepairTarget['type'] };

/** Was in der Fristenliste zusammengehört. */
export type DeadlineArea = 'vehicle' | 'stock' | 'person';

/** Die Fristen von Personen sehen nur Chef und Büro, ändern kann sie nur der Chef. */
const visibleTo = (actor: Actor) =>
  can(actor.roles, 'staff:read') ? undefined : isNull(deadlines.userId);
const manageableBy = (actor: Actor) =>
  can(actor.roles, 'staff:manage') ? undefined : isNull(deadlines.userId);

const alreadyDone = () =>
  new InputError('form', 'Das hat inzwischen jemand erledigt oder geändert. Lade die Seite neu.');

/** Geht mit dem Formular mit, damit zwei Leute dieselbe Frist nicht zweimal weiterrücken. */
export const seenKey = ({ id, dueOn }: { id: string; dueOn: string }) => `${id}.${dueOn}`;

export function createDeadlineService({
  withTenant,
  today,
  files,
}: FleetOptions & { files: Pick<FileService, 'replaceDocument'> }) {
  const read = <T>(actor: Actor, run: (tx: TenantTransaction) => Promise<T>) =>
    withTenant(tenantOf(actor), run);

  /** Alle offenen Fristen, was zuerst fällig ist, zuerst. */
  async function list(
    actor: Actor,
    filter: { search?: string; only?: DeadlineArea } = {},
  ): Promise<DeadlineGroup[]> {
    const words = (filter.search ?? '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
    const rows = await read(actor, (tx) =>
      openDeadlines(tx, today(), and(visibleTo(actor), onlyArea(filter.only))),
    );
    return grouped(
      rows.filter((row) =>
        words.every((word) =>
          `${row.name} ${row.detail} ${row.label}`.toLowerCase().includes(word),
        ),
      ),
    );
  }

  /** Für die Startseite: überfällig oder bald fällig. */
  const due = async (actor: Actor): Promise<DeadlineGroup[]> =>
    grouped(
      await read(actor, (tx) => openDeadlines(tx, today(), and(visibleTo(actor), isDue(today())))),
    );

  /** Für die Werkstatt: fällige Prüfungen und Wartungen, für die noch kein Auftrag läuft. */
  async function dueWork(actor: Actor, only?: 'vehicle' | 'stock'): Promise<DueWork[]> {
    const rows = await read(actor, (tx) =>
      openDeadlines(
        tx,
        today(),
        and(
          isDue(today()),
          isNull(deadlines.userId),
          onlyArea(only),
          notExists(
            tx
              .select({ id: repairs.id })
              .from(repairs)
              .where(and(eq(repairs.deadlineId, deadlines.id), isNull(repairs.closedOn))),
          ),
        ),
      ),
    );
    return grouped(rows.filter((row) => !deadlineKinds[row.kind].isContract)) as DueWork[];
  }

  /** Was als Nächstes fällig ist, je Fahrzeug. */
  async function nextPerVehicle(actor: Actor): Promise<Map<string, DeadlineRow>> {
    const rows = await read(actor, (tx) =>
      openDeadlines(tx, today(), sql`${deadlines.vehicleId} is not null`),
    );
    // Von hinten, damit die erste Frist eines Fahrzeugs stehen bleibt.
    return new Map(rows.reverse().map((row) => [row.targetId, row]));
  }

  async function ofTarget(actor: Actor, target: Target) {
    if (!isId(target.id)) return { open: [], checks: [] };
    return read(actor, async (tx) => {
      const here = and(eq(columnOf(target.type), target.id), visibleTo(actor));
      const checks = await tx
        .select({ check: deadlineChecks, deadline: deadlines })
        .from(deadlineChecks)
        .innerJoin(deadlines, eq(deadlines.id, deadlineChecks.deadlineId))
        .where(here)
        .orderBy(desc(deadlineChecks.doneOn), desc(deadlineChecks.id))
        .limit(50);
      const latest = new Map<string, string>();
      for (const { check } of checks) {
        const known = latest.get(check.deadlineId);
        if (!known || check.id > known) latest.set(check.deadlineId, check.id);
      }
      return {
        open: await openDeadlines(tx, today(), here),
        checks: checks.map(({ check, deadline }): CheckRow => ({
          id: check.id,
          label: deadlineLabel(deadline),
          dueOn: check.dueOn,
          doneOn: check.doneOn,
          passed: check.passed,
          isInspection: deadlineKinds[deadline.kind].isInspection,
          inspector: check.inspector,
          note: check.note,
          hasReport: check.reportFileId !== null,
          isLatest: latest.get(check.deadlineId) === check.id,
        })),
      };
    });
  }

  /** Bei Einzelgeräten: welche Fristen die Geräte haben und wie vielen eine davon noch fehlt. */
  async function coverage(actor: Actor, articleId: string): Promise<Coverage[]> {
    if (!isId(articleId)) return [];
    return read(actor, async (tx) => {
      const rows = await openDeadlines(tx, today(), devicesOf(tx, articleId));
      const [all] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(devices)
        .where(and(eq(devices.articleId, articleId), ne(devices.condition, 'retired')));
      const byKind = Map.groupBy(rows, (row) => `${row.kind},${row.title.toLowerCase()}`);
      return [...byKind.values()].map((same) => ({
        ...same[0]!,
        count: same.length,
        due: same.filter((row) => row.state !== 'ok').length,
        missing: all!.count - same.length,
      }));
    });
  }

  /** Eine offene Frist und alle gleichen Fristen an Geräten desselben Materials, Offenes zuerst. */
  async function get(
    actor: Actor,
    id: string,
  ): Promise<{ deadline: DeadlineRow; same: CheckableRow[] } | null> {
    if (!isId(id)) return null;
    return read(actor, async (tx) => {
      const [deadline] = await openDeadlines(
        tx,
        today(),
        and(eq(deadlines.id, id), visibleTo(actor)),
      );
      if (!deadline) return null;
      const same = await sameAs(tx, deadline);
      const checks = await tx
        .selectDistinctOn([deadlineChecks.deadlineId], {
          deadlineId: deadlineChecks.deadlineId,
          doneOn: deadlineChecks.doneOn,
          passed: deadlineChecks.passed,
        })
        .from(deadlineChecks)
        .where(
          inArray(
            deadlineChecks.deadlineId,
            same.map((row) => row.id),
          ),
        )
        .orderBy(deadlineChecks.deadlineId, desc(deadlineChecks.id));
      const last = new Map(checks.map(({ deadlineId, ...check }) => [deadlineId, check]));
      return {
        deadline,
        same: same.map((row) => ({ ...row, lastCheck: last.get(row.id) ?? null })),
      };
    });
  }

  async function sameAs(tx: TenantTransaction, row: DeadlineRow): Promise<DeadlineRow[]> {
    if (!row.articleId) return [row];
    return openDeadlines(
      tx,
      today(),
      and(
        devicesOf(tx, row.articleId),
        eq(deadlines.kind, row.kind),
        sql`lower(${deadlines.title}) = lower(${row.title})`,
      ),
    );
  }

  /** Name dessen, wofür eine Frist angelegt werden soll, und bei Geräten eines Materials ihre Zahl. */
  async function subject(actor: Actor, { type, id }: Target) {
    if (!isId(id)) return null;
    return read(actor, async (tx) => {
      if (type === 'vehicle') {
        const [row] = await tx.select().from(vehicles).where(eq(vehicles.id, id));
        return row ? { name: row.name, devices: 0, vehicleKind: row.kind } : null;
      }
      if (type === 'person') {
        if (!can(actor.roles, 'staff:manage')) return null;
        const [row] = await tx.select().from(users).where(eq(users.id, id));
        return row ? { name: row.name, devices: 0, vehicleKind: undefined } : null;
      }
      const [row] = await tx
        .select({
          name: articles.name,
          kind: articles.kind,
          // Ausgeschrieben, weil Drizzle hier die Tabelle vor der Spalte weglässt.
          devices: sql<number>`(select count(*)::int from devices d
            where d.article_id = articles.id and d.condition <> 'retired')`,
        })
        .from(articles)
        .where(
          type === 'article'
            ? eq(articles.id, id)
            : sql`${articles.id} = (select d.article_id from devices d where d.id = ${id})`,
        );
      if (!row) return null;
      return {
        name: row.name,
        devices: type === 'article' && row.kind === 'device' ? row.devices : 0,
        vehicleKind: undefined,
      };
    });
  }

  /**
   * Legt eine Frist an. Bei Material mit Einzelgeräten bekommt sie jedes Gerät, das sie noch nicht hat.
   * Gibt zurück, wie viele entstanden sind.
   */
  async function create(actor: Actor, { type, id }: Target, input: DeadlineInput): Promise<number> {
    const kind = deadlineKind.enumValues.find((one) => one === input.kind);
    if (!kind || !kindsFor(type).includes(kind)) {
      throw new InputError('kind', 'Wähl eine Art von Frist.');
    }
    if (!isId(id) || (type === 'person' && !can(actor.roles, 'staff:manage'))) throw gone();
    const { companyId } = actor;
    const values = { companyId, kind, ...checkedDeadline(input, kind) };
    return explainViolations(
      {
        ...violations,
        deadlines_vehicle_fk: ['form', gone().message],
        deadlines_device_fk: ['form', gone().message],
        deadlines_user_fk: ['form', gone().message],
      },
      () =>
        read(actor, async (tx) => {
          if (type === 'article') {
            const [article] = await tx.select().from(articles).where(eq(articles.id, id));
            if (!article) throw gone();
            if (article.kind === 'device') return createForDevices(tx, id, values);
          }
          await tx.insert(deadlines).values({
            ...values,
            ...(type === 'vehicle' && { vehicleId: id }),
            ...(type === 'device' && { deviceId: id }),
            ...(type === 'article' && { articleId: id }),
            ...(type === 'person' && { userId: id }),
          });
          return 1;
        }),
    );
  }

  async function createForDevices(
    tx: TenantTransaction,
    articleId: string,
    values: Omit<typeof deadlines.$inferInsert, 'deviceId'>,
  ): Promise<number> {
    const lacking = await tx
      .select({ deviceId: devices.id })
      .from(devices)
      .where(
        and(
          eq(devices.articleId, articleId),
          ne(devices.condition, 'retired'),
          notExists(
            tx
              .select({ id: deadlines.id })
              .from(deadlines)
              .where(
                and(
                  eq(deadlines.deviceId, devices.id),
                  isNull(deadlines.closedOn),
                  eq(deadlines.kind, values.kind),
                  sql`lower(${deadlines.title}) = lower(${values.title ?? ''})`,
                ),
              ),
          ),
        ),
      );
    if (lacking.length === 0) {
      throw new InputError('kind', 'Es gibt kein Gerät, dem diese Frist fehlt.');
    }
    await tx.insert(deadlines).values(lacking.map((one) => ({ ...values, ...one })));
    return lacking.length;
  }

  /** Mit wholeGroup gilt die Änderung für alle gleichen Geräte, die am selben Tag fällig sind. */
  async function update(
    actor: Actor,
    id: string,
    input: DeadlineInput,
    { wholeGroup = false } = {},
  ): Promise<void> {
    await explainViolations(
      { deadlines_open_unique: ['title', violations.deadlines_open_unique[1]] },
      () =>
        read(actor, async (tx) => {
          const { deadline, ids } = await affected(tx, actor, id, wholeGroup);
          const { title, ...values } = checkedDeadline(input, deadline.kind);
          await tx
            .update(deadlines)
            // Die Frist einer Qualifikation heißt wie diese.
            .set(deadline.kind === 'certificate' ? values : { title, ...values })
            .where(inArray(deadlines.id, ids));
        }),
    );
  }

  /** Was dokumentiert ist, bleibt stehen: Dann wird die Frist beendet statt gelöscht. */
  async function remove(actor: Actor, id: string, { wholeGroup = false } = {}): Promise<void> {
    await read(actor, async (tx) => {
      const { ids } = await affected(tx, actor, id, wholeGroup);
      const documented = tx
        .select({ id: deadlineChecks.deadlineId })
        .from(deadlineChecks)
        .where(inArray(deadlineChecks.deadlineId, ids))
        .union(
          tx
            .select({ id: sql<string>`${repairs.deadlineId}` })
            .from(repairs)
            .where(inArray(repairs.deadlineId, ids)),
        );
      await tx
        .update(deadlines)
        .set({ closedOn: today() })
        .where(and(inArray(deadlines.id, ids), inArray(deadlines.id, documented)));
      await tx.delete(deadlines).where(and(inArray(deadlines.id, ids), isNull(deadlines.closedOn)));
    });
  }

  async function affected(tx: TenantTransaction, actor: Actor, id: string, wholeGroup: boolean) {
    const [deadline] = isId(id)
      ? await openDeadlines(tx, today(), and(eq(deadlines.id, id), manageableBy(actor)))
      : [];
    if (!deadline) throw gone();
    const same = wholeGroup
      ? (await sameAs(tx, deadline)).filter((one) => one.dueOn === deadline.dueOn)
      : [deadline];
    return { deadline, ids: same.map((one) => one.id) };
  }

  /**
   * Hakt eine oder viele gleiche Fristen ab. Bestanden oder erledigt: Sie rücken weiter oder sind
   * abgeschlossen. Nicht bestanden: Sie bleiben offen, und jedes Teil bekommt einen Werkstattauftrag.
   */
  async function check(
    actor: Actor,
    input: CheckInput,
    report: Upload | null = null,
  ): Promise<number> {
    const seen = new Map(
      input.seen.map((one) => String(one).split('.') as [id: string, dueOn: string]),
    );
    const ids = [...seen.keys()];
    if (ids.length === 0) throw new InputError('seen', 'Wähl mindestens ein Gerät.');
    if (!ids.every(isId)) throw gone();
    const doneOn = calendarDay('doneOn', input.doneOn);
    if (!doneOn) throw new InputError('doneOn', 'Wähl ein Datum.');
    if (doneOn > today()) throw new InputError('doneOn', 'Der Tag liegt in der Zukunft.');
    const nextDueOn = calendarDay('nextDueOn', input.nextDueOn);
    if (nextDueOn && nextDueOn <= doneOn) {
      throw new InputError('nextDueOn', 'Der nächste Termin muss nach diesem Tag liegen.');
    }
    const documented = {
      doneOn,
      inspector: optionalText('inspector', input.inspector),
      note: optionalText('note', input.note, 2000),
    };
    await files.replaceDocument(tenantOf(actor), 'file', report, async (tx, reportFileId) => {
      // Immer in derselben Reihenfolge sperren, damit sich zwei Leute nicht gegenseitig blockieren.
      const rows = await tx
        .select()
        .from(deadlines)
        .where(and(inArray(deadlines.id, ids), isNull(deadlines.closedOn), manageableBy(actor)))
        .orderBy(deadlines.id)
        .for('update');
      if (rows.length !== ids.length) throw alreadyDone();
      if (rows.some((row) => row.dueOn !== seen.get(row.id))) throw alreadyDone();
      const { kind, title } = rows[0]!;
      if (
        rows.some((row) => row.kind !== kind || row.title.toLowerCase() !== title.toLowerCase())
      ) {
        throw gone();
      }
      if (kind === 'certificate' && !nextDueOn) {
        throw new InputError('nextDueOn', 'Trag ein, bis wann es jetzt gilt.');
      }
      const { isInspection } = deadlineKinds[kind];
      if (isInspection && input.result !== 'passed' && input.result !== 'failed') {
        throw new InputError('result', 'Wähl das Ergebnis der Prüfung.');
      }
      const passed = !isInspection || input.result === 'passed';
      await tx.insert(deadlineChecks).values(
        rows.map((row) => ({
          companyId: actor.companyId,
          deadlineId: row.id,
          dueOn: row.dueOn,
          passed,
          reportFileId,
          ...documented,
        })),
      );
      if (passed) {
        for (const [months, same] of Map.groupBy(rows, (row) => row.intervalMonths)) {
          const next = nextDueOn ?? (months && addMonths(doneOn, months));
          await tx
            .update(deadlines)
            .set(next ? { dueOn: lastValidDay(kind, next) } : { closedOn: doneOn })
            .where(
              inArray(
                deadlines.id,
                same.map((row) => row.id),
              ),
            );
        }
      } else {
        const failed = rows.map(({ id: deadlineId, vehicleId, deviceId }) => ({
          deadlineId,
          vehicleId,
          deviceId,
        }));
        await repairFailed(tx, actor.companyId, failed, {
          title: `${deadlineLabel(rows[0]!)} nicht bestanden`,
          description: documented.note,
          reportedBy: actor.id,
          reportedOn: today(),
        });
      }
      return null;
    });
    return ids.length;
  }

  /** Nimmt die letzte Erledigung zurück. Danach ist die Frist wieder so fällig wie vorher. */
  async function undoCheck(actor: Actor, checkId: string): Promise<void> {
    if (!isId(checkId)) throw gone();
    await explainViolations(
      {
        deadlines_open_unique: [
          'form',
          'Diese Frist gibt es inzwischen neu. Lösch zuerst die neue.',
        ],
      },
      () =>
        files.replaceDocument(tenantOf(actor), 'file', null, async (tx) => {
          const [found] = await tx
            .select({ deadlineId: deadlineChecks.deadlineId })
            .from(deadlineChecks)
            .innerJoin(deadlines, eq(deadlines.id, deadlineChecks.deadlineId))
            .where(and(eq(deadlineChecks.id, checkId), manageableBy(actor)));
          if (!found) throw gone();
          const here = eq(deadlines.id, found.deadlineId);
          await tx.select().from(deadlines).where(here).for('update');
          const [last] = await tx
            .select()
            .from(deadlineChecks)
            .where(eq(deadlineChecks.deadlineId, found.deadlineId))
            .orderBy(desc(deadlineChecks.id))
            .limit(1);
          if (last?.id !== checkId) throw alreadyDone();
          // Ein Bericht kann zu mehreren Nachweisen gehören. Gesperrt, damit bei zwei Leuten
          // gleichzeitig der zweite sieht, dass er den letzten entfernt und die Datei weg kann.
          const sharing = last.reportFileId
            ? await tx
                .select({ id: deadlineChecks.id })
                .from(deadlineChecks)
                .where(eq(deadlineChecks.reportFileId, last.reportFileId))
                .orderBy(deadlineChecks.id)
                .for('update')
            : [];
          await tx.delete(deadlineChecks).where(eq(deadlineChecks.id, checkId));
          await tx.update(deadlines).set({ dueOn: last.dueOn, closedOn: null }).where(here);
          return sharing.length === 1 ? last.reportFileId : null;
        }),
    );
  }

  async function report(actor: Actor, checkId: string): Promise<string | null> {
    if (!isId(checkId)) return null;
    const [row] = await read(actor, (tx) =>
      tx
        .select({ fileId: deadlineChecks.reportFileId })
        .from(deadlineChecks)
        .innerJoin(deadlines, eq(deadlines.id, deadlineChecks.deadlineId))
        .where(and(eq(deadlineChecks.id, checkId), manageableBy(actor))),
    );
    return row?.fileId ?? null;
  }

  return {
    list,
    due,
    dueWork,
    nextPerVehicle,
    ofTarget,
    coverage,
    get,
    subject,
    create,
    update,
    remove,
    check,
    undoCheck,
    report,
  };
}

const columnOf = (type: DeadlineTarget) =>
  ({
    vehicle: deadlines.vehicleId,
    device: deadlines.deviceId,
    article: deadlines.articleId,
    person: deadlines.userId,
  })[type];

const onlyArea = (only?: DeadlineArea) =>
  only &&
  {
    vehicle: isNotNull(deadlines.vehicleId),
    stock: and(isNull(deadlines.vehicleId), isNull(deadlines.userId)),
    person: isNotNull(deadlines.userId),
  }[only];

const devicesOf = (tx: TenantTransaction, articleId: string): SQL =>
  inArray(
    deadlines.deviceId,
    tx.select({ id: devices.id }).from(devices).where(eq(devices.articleId, articleId)),
  );

/** Eine Plakette nennt nur den Monat und gilt bis zu dessen Ende. */
const lastValidDay = (kind: DeadlineKind, day: string) =>
  deadlineKinds[kind].endsWithMonth ? endOfMonth(day) : day;

function checkedDeadline(input: DeadlineInput, kind: DeadlineKind) {
  const dueOn = calendarDay('dueOn', input.dueOn);
  if (!dueOn) throw new InputError('dueOn', 'Wähl ein Datum.');
  return {
    title:
      kind === 'other' ? requiredText('title', input.title, 'Trag ein, worum es geht.', 80) : '',
    dueOn: lastValidDay(kind, dueOn),
    intervalMonths: input.interval
      ? wholeNumber('interval', input.interval, { min: 1, max: 240 })
      : null,
    remindDays: wholeNumber('remindDays', input.remindDays, { min: 0, max: 365 }),
    note: optionalText('note', input.note, 2000),
  };
}

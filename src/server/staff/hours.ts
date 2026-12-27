import {
  and,
  asc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { absences, employees, orders, repairs, timeEntries, users } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { addDays, addMonths, calendarDay, clockTime } from '../dates.ts';
import { InputError, optionalText } from '../input.ts';
import { findOrder, visibleTo } from '../orders/shared.ts';
import { can, type Role } from '../permissions.ts';
import { wholeNumber } from '../stock/amounts.ts';
import { type Actor, gone, isId, tenantOf } from '../stock/shared.ts';
import { canDecideFor, lockPerson, type StaffOptions, visiblePerson } from './shared.ts';
import {
  absenceDays,
  type Absent,
  dayHints,
  dayOf,
  entryPeriod,
  type Hint,
  instantAt,
  minutesBetween,
  timeOf,
  wholeMinute,
  workedMinutes,
} from './worktime.ts';

export type HoursInput = Partial<
  Record<'day' | 'start' | 'end' | 'breakMinutes' | 'purpose' | 'note', unknown>
>;

/** Wofür gearbeitet wurde. */
export interface Purpose {
  type: 'order' | 'repair';
  id: string;
  name: string;
}

export interface HoursEntry {
  id: string;
  userId: string;
  day: string;
  start: string;
  /** Leer, solange die Uhr läuft. */
  end: string;
  endsNextDay: boolean;
  breakMinutes: number;
  /** Gearbeitet, bei laufender Uhr bis jetzt. */
  minutes: number;
  purpose: Purpose | null;
  note: string;
  isRunning: boolean;
  /** Uhrzeit, seit der Pause ist, sonst leer. */
  pausedSince: string;
  /** Läuft so lange, dass wohl jemand den Feierabend vergessen hat. */
  isForgotten: boolean;
  /** Wer freigegeben hat. */
  approvedBy: string | null;
  canEdit: boolean;
  canDecide: boolean;
  /** Geht beim Freigeben mit, damit niemand etwas freigibt, das sich inzwischen geändert hat. */
  key: string;
}

export interface HoursDay {
  day: string;
  entries: HoursEntry[];
  minutes: number;
  hints: Hint[];
}

interface Totals {
  minutes: number;
  approvedMinutes: number;
  /** Fertige Einträge, die noch niemand freigegeben hat. */
  openCount: number;
}

const maxRunningMinutes = 24 * 60;
/** Ab hier fragt die Oberfläche nach dem Ende, statt einfach zu stoppen. */
const forgottenMinutes = 16 * 60;
/** Wer kurz vor Feierabend einträgt, rundet gern auf. */
const toleranceMinutes = 15;

const approver = alias(users, 'approver');

export function createHoursService({
  withTenant,
  now,
}: Pick<StaffOptions, 'withTenant'> & {
  /** Der jetzige Zeitpunkt. Tests setzen ihn fest. */
  now: () => Date;
}) {
  const read = <T>(actor: Actor, run: (tx: TenantTransaction) => Promise<T>) =>
    withTenant(tenantOf(actor), run);
  const currentMinute = () => wholeMinute(now());

  const load = async (tx: TenantTransaction, actor: Actor, where: ReturnType<typeof and>) => {
    const rows = await tx
      .select({
        entry: timeEntries,
        name: users.name,
        roles: users.roles,
        employment: employees.employment,
        approvedBy: approver.name,
        order: { id: orders.id, name: orders.name },
        repair: { id: repairs.id, title: repairs.title },
      })
      .from(timeEntries)
      .innerJoin(users, eq(users.id, timeEntries.userId))
      .leftJoin(employees, eq(employees.userId, users.id))
      .leftJoin(approver, eq(approver.id, timeEntries.approvedBy))
      .leftJoin(orders, eq(orders.id, timeEntries.orderId))
      .leftJoin(repairs, eq(repairs.id, timeEntries.repairId))
      .where(
        and(
          can(actor.roles, 'hours:approve') ? undefined : eq(timeEntries.userId, actor.id),
          where,
        ),
      )
      .orderBy(asc(timeEntries.startedAt));
    return rows.map((row) => ({
      ...row,
      view: viewOf(actor, row, currentMinute()),
    }));
  };
  type Loaded = Awaited<ReturnType<typeof load>>[number];

  const mineRunning = (actor: Actor) =>
    and(eq(timeEntries.userId, actor.id), isNull(timeEntries.endedAt));

  async function running(actor: Actor): Promise<HoursEntry | null> {
    const [row] = await read(actor, (tx) => load(tx, actor, mineRunning(actor)));
    return row?.view ?? null;
  }

  async function start(actor: Actor, purpose: unknown): Promise<void> {
    await read(actor, async (tx) => {
      await lockPerson(tx, actor, actor.id);
      const [already] = await tx
        .select({ id: timeEntries.id })
        .from(timeEntries)
        .where(mineRunning(actor));
      if (already) throw new InputError('form', 'Die Uhr läuft schon.');
      const startedAt = currentMinute();
      await checkFree(tx, actor.id, startedAt, null, { field: 'form' });
      await tx.insert(timeEntries).values({
        companyId: actor.companyId,
        userId: actor.id,
        startedAt,
        ...(await chosenPurpose(tx, actor, purpose)),
      });
    });
  }

  /** Ändert die eigene laufende Uhr. */
  const change = <T>(
    actor: Actor,
    run: (tx: TenantTransaction, entry: typeof timeEntries.$inferSelect) => Promise<T>,
  ) =>
    read(actor, async (tx) => {
      const [entry] = await tx.select().from(timeEntries).where(mineRunning(actor)).for('update');
      if (!entry) throw new InputError('form', 'Die Uhr läuft nicht mehr. Lade die Seite neu.');
      return run(tx, entry);
    });

  async function pause(actor: Actor): Promise<void> {
    await change(actor, async (tx, entry) => {
      if (entry.pausedAt) return;
      await tx
        .update(timeEntries)
        .set({ pausedAt: currentMinute() })
        .where(eq(timeEntries.id, entry.id));
    });
  }

  async function resume(actor: Actor): Promise<void> {
    await change(actor, async (tx, entry) => {
      if (!entry.pausedAt) return;
      await tx
        .update(timeEntries)
        .set({
          pausedAt: null,
          breakMinutes: entry.breakMinutes + minutesBetween(entry.pausedAt, currentMinute()),
        })
        .where(eq(timeEntries.id, entry.id));
    });
  }

  /** Feierabend. Wer gerade Pause macht, hat mit deren Beginn aufgehört. */
  async function stop(actor: Actor): Promise<'saved' | 'discarded'> {
    return change(actor, async (tx, entry) => {
      const endedAt = entry.pausedAt ?? currentMinute();
      if (minutesBetween(entry.startedAt, endedAt) > maxRunningMinutes) {
        throw new InputError(
          'form',
          'Die Uhr läuft seit mehr als 24 Stunden. Trag das Ende selbst ein.',
        );
      }
      const here = eq(timeEntries.id, entry.id);
      if (workedMinutes({ ...entry, endedAt }) <= 0) {
        await tx.delete(timeEntries).where(here);
        return 'discarded';
      }
      await tx.update(timeEntries).set({ endedAt, pausedAt: null }).where(here);
      return 'saved';
    });
  }

  async function create(actor: Actor, userId: string, input: HoursInput): Promise<string> {
    return read(actor, async (tx) => {
      await lockPerson(tx, actor, userId);
      const values = checked(input, currentMinute());
      await checkFree(tx, userId, values.startedAt, values.endedAt);
      const [created] = await tx
        .insert(timeEntries)
        .values({
          companyId: actor.companyId,
          userId,
          ...values,
          ...(await chosenPurpose(tx, actor, input.purpose)),
        })
        .returning({ id: timeEntries.id });
      return created!.id;
    });
  }

  async function get(actor: Actor, id: string): Promise<(HoursEntry & { name: string }) | null> {
    if (!isId(id)) return null;
    const [row] = await read(actor, (tx) => load(tx, actor, eq(timeEntries.id, id)));
    return row ? { ...row.view, name: row.name } : null;
  }

  /** Sperrt erst die Person, dann den Eintrag. */
  async function lockEntry(tx: TenantTransaction, actor: Actor, id: string) {
    const find = () => tx.select().from(timeEntries).where(eq(timeEntries.id, id));
    const [seen] = isId(id) ? await find() : [];
    if (!seen) throw gone();
    await lockPerson(tx, actor, seen.userId);
    const [entry] = await find().for('update');
    if (!entry) throw gone();
    return entry;
  }

  async function lockEditable(tx: TenantTransaction, actor: Actor, id: string) {
    const entry = await lockEntry(tx, actor, id);
    if (entry.approvedAt) {
      throw new InputError(
        'form',
        'Der Eintrag ist freigegeben. Ändern geht erst, wenn das Büro die Freigabe zurücknimmt.',
      );
    }
    return entry;
  }

  /** Bei laufender Uhr darf das Ende leer bleiben, dann läuft sie weiter. */
  async function update(actor: Actor, id: string, input: HoursInput): Promise<void> {
    await read(actor, async (tx) => {
      const entry = await lockEditable(tx, actor, id);
      const values = checked(input, currentMinute(), entry);
      await checkFree(tx, entry.userId, values.startedAt, values.endedAt, { except: id });
      await tx
        .update(timeEntries)
        .set({
          ...values,
          ...(values.endedAt && { pausedAt: null }),
          ...(await chosenPurpose(tx, actor, input.purpose, entry)),
        })
        .where(eq(timeEntries.id, id));
    });
  }

  async function remove(actor: Actor, id: string): Promise<void> {
    await read(actor, async (tx) => {
      await lockEditable(tx, actor, id);
      await tx.delete(timeEntries).where(eq(timeEntries.id, id));
    });
  }

  /** Alles, was in einem Monat (JJJJ-MM) in deutscher Zeit beginnt. */
  const startsIn = (month: string) =>
    and(
      gte(timeEntries.startedAt, instantAt(`${month}-01`, '00:00')),
      lt(timeEntries.startedAt, instantAt(addMonths(`${month}-01`, 1), '00:00')),
    );

  /** Genehmigte Abwesenheiten, die in den Monat reichen. */
  const absencesIn = (tx: TenantTransaction, month: string, userId?: string) =>
    tx
      .select()
      .from(absences)
      .where(
        and(
          eq(absences.status, 'approved'),
          userId ? eq(absences.userId, userId) : undefined,
          lt(absences.startsOn, addMonths(`${month}-01`, 1)),
          gte(absences.endsOn, `${month}-01`),
        ),
      )
      .orderBy(asc(absences.startsOn));

  async function month(actor: Actor, userId: string, monthOf: string) {
    if (!isMonth(monthOf)) return null;
    return read(actor, async (tx) => {
      const person = await visiblePerson(tx, actor, userId);
      if (!person) return null;
      const rows = await load(tx, actor, and(eq(timeEntries.userId, userId), startsIn(monthOf)));
      const absent = await absencesIn(tx, monthOf, userId);
      return {
        person,
        canDecide: canDecideFor(actor, person.roles),
        days: byDay(rows),
        ...totalsOf(rows),
        absences: absent.map(({ id, kind, startsOn, endsOn }) => ({ id, kind, startsOn, endsOn })),
        absent: absenceDays(absent, monthOf),
      };
    });
  }

  /** Eine Zeile je Person, auch für Gesperrte, wenn in dem Monat etwas eingetragen ist. */
  async function overview(actor: Actor, monthOf: string) {
    if (!isMonth(monthOf) || !can(actor.roles, 'hours:approve')) return [];
    return read(actor, async (tx) => {
      const people = await tx
        .select({ id: users.id, name: users.name, active: users.active })
        .from(users)
        .orderBy(asc(sql`lower(${users.name})`));
      const entries = Map.groupBy(
        await load(tx, actor, startsIn(monthOf)),
        (row) => row.entry.userId,
      );
      const absent = Map.groupBy(await absencesIn(tx, monthOf), (row) => row.userId);
      return people
        .filter(({ id, active }) => active || entries.has(id) || absent.has(id))
        .map(({ id, name }) => {
          const rows = entries.get(id) ?? [];
          return {
            id,
            name,
            ...totalsOf(rows),
            hintCount: byDay(rows).filter((day) => day.hints.length).length,
            absent: absenceDays((absent.get(id) ?? []) satisfies Absent[], monthOf),
          };
        });
    });
  }

  /** Alles Fertige, worüber der Handelnde entscheiden kann, je Person. */
  async function pending(actor: Actor) {
    if (!can(actor.roles, 'hours:approve')) return [];
    const rows = await read(actor, (tx) =>
      load(tx, actor, and(isNull(timeEntries.approvedAt), isNotNull(timeEntries.endedAt))),
    );
    const decidable = rows.filter((row) => canDecideFor(actor, row.roles));
    return [...Map.groupBy(decidable, (row) => row.entry.userId)]
      .map(([userId, own]) => ({
        userId,
        name: own[0]!.name,
        minutes: totalsOf(own).minutes,
        count: own.length,
        days: byDay(own),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }

  /** Gibt frei, was der Nutzer gesehen hat, siehe HoursEntry.key. Alles oder nichts. */
  async function approve(actor: Actor, seen: unknown[]): Promise<number> {
    const keys = new Map(seen.map((one) => String(one).split('.') as [id: string, key: string]));
    const ids = [...keys.keys()];
    if (ids.length === 0) throw new InputError('seen', 'Wähl mindestens einen Eintrag.');
    if (!ids.every(isId)) throw gone();
    await read(actor, async (tx) => {
      const rows = await tx
        .select({ entry: timeEntries, roles: users.roles })
        .from(timeEntries)
        .innerJoin(users, eq(users.id, timeEntries.userId))
        .where(inArray(timeEntries.id, ids))
        .orderBy(timeEntries.id)
        .for('update', { of: timeEntries });
      const isAllowed = rows.every((row) => canDecideFor(actor, row.roles));
      if (!isAllowed) throw gone();
      const isUnchanged = rows.every(
        ({ entry }) => !entry.approvedAt && entry.endedAt && keyOf(entry) === fullKey(entry, keys),
      );
      if (rows.length !== ids.length || !isUnchanged) {
        throw new InputError(
          'form',
          'Davon hat sich inzwischen etwas geändert. Lade die Seite neu und sieh noch einmal nach.',
        );
      }
      await tx
        .update(timeEntries)
        .set({ approvedAt: now(), approvedBy: actor.id })
        .where(inArray(timeEntries.id, ids));
    });
    return ids.length;
  }

  async function withdraw(actor: Actor, id: string): Promise<void> {
    await read(actor, async (tx) => {
      const { userId } = await lockEntry(tx, actor, id);
      const person = await visiblePerson(tx, actor, userId);
      if (!canDecideFor(actor, person!.roles)) throw gone();
      await tx
        .update(timeEntries)
        .set({ approvedAt: null, approvedBy: null })
        .where(eq(timeEntries.id, id));
    });
  }

  /** Aufträge und Werkstattaufträge rund um einen Tag, die der Handelnde selbst sehen darf. */
  async function purposes(actor: Actor, day: string) {
    const [from, to] = [addDays(day, -35), addDays(day, 14)];
    return read(actor, async (tx) => ({
      orders: await tx
        .select({ id: orders.id, name: orders.name })
        .from(orders)
        .where(
          and(
            visibleTo(actor),
            ne(orders.status, 'cancelled'),
            gte(orders.endsOn, from),
            lte(orders.startsOn, to),
          ),
        )
        .orderBy(asc(orders.startsOn), asc(orders.number)),
      repairs: can(actor.roles, 'repairs:read')
        ? await tx
            .select({ id: repairs.id, name: repairs.title, number: repairs.number })
            .from(repairs)
            .where(or(isNull(repairs.closedOn), gte(repairs.closedOn, from)))
            .orderBy(asc(repairs.number))
        : [],
    }));
  }

  return {
    running,
    start,
    pause,
    resume,
    stop,
    create,
    get,
    update,
    remove,
    month,
    overview,
    pending,
    approve,
    withdraw,
    purposes,
  };

  function byDay(rows: Loaded[]): HoursDay[] {
    return [...Map.groupBy(rows, (row) => row.view.day)].map(([day, own]) => ({
      day,
      entries: own.map((row) => row.view),
      minutes: totalsOf(own).minutes,
      // Für freie Mitarbeiter gilt das Arbeitszeitgesetz nicht.
      hints: own[0]!.employment === 'freelance' ? [] : dayHints(finished(own)),
    }));
  }
}

export type HoursMonth = NonNullable<
  Awaited<ReturnType<ReturnType<typeof createHoursService>['month']>>
>;
export type HoursOverview = Awaited<ReturnType<ReturnType<typeof createHoursService>['overview']>>;
export type PendingHours = Awaited<ReturnType<ReturnType<typeof createHoursService>['pending']>>;
export type PurposeChoices = Awaited<ReturnType<ReturnType<typeof createHoursService>['purposes']>>;

type Entry = typeof timeEntries.$inferSelect;

export const isMonth = (month: string) => /^20\d\d-(0[1-9]|1[0-2])$/.test(month);

const keyOf = ({ id, updatedAt }: Entry) => `${id}.${updatedAt.getTime()}`;
const fullKey = ({ id }: Entry, keys: Map<string, string>) => `${id}.${keys.get(id)}`;

const finished = (rows: { entry: Entry }[]) =>
  rows.flatMap(({ entry }) => (entry.endedAt ? [{ ...entry, endedAt: entry.endedAt }] : []));

function totalsOf(rows: { entry: Entry }[]): Totals {
  const done = finished(rows);
  const sum = (entries: typeof done) =>
    entries.reduce((minutes, entry) => minutes + workedMinutes(entry), 0);
  const approved = done.filter((entry) => entry.approvedAt);
  return {
    minutes: sum(done),
    approvedMinutes: sum(approved),
    openCount: done.length - approved.length,
  };
}

function viewOf(
  actor: Actor,
  row: {
    entry: Entry;
    roles: Role[];
    approvedBy: string | null;
    order: { id: string; name: string } | null;
    repair: { id: string; title: string } | null;
  },
  now: Date,
): HoursEntry {
  const { entry, order, repair } = row;
  const { startedAt, endedAt, pausedAt } = entry;
  const canDecide = canDecideFor(actor, row.roles);
  return {
    id: entry.id,
    userId: entry.userId,
    day: dayOf(startedAt),
    start: timeOf(startedAt),
    end: endedAt ? timeOf(endedAt) : '',
    endsNextDay: Boolean(endedAt) && dayOf(endedAt!) !== dayOf(startedAt),
    breakMinutes: entry.breakMinutes,
    minutes: Math.max(0, workedMinutes({ ...entry, endedAt: endedAt ?? pausedAt ?? now })),
    purpose: order
      ? { type: 'order', ...order }
      : repair && { type: 'repair', id: repair.id, name: repair.title },
    note: entry.note,
    isRunning: !endedAt,
    pausedSince: pausedAt ? timeOf(pausedAt) : '',
    isForgotten: !endedAt && minutesBetween(startedAt, pausedAt ?? now) > forgottenMinutes,
    approvedBy: row.approvedBy,
    canEdit: !entry.approvedAt && (entry.userId === actor.id || canDecide),
    canDecide,
    key: keyOf(entry),
  };
}

function checked(input: HoursInput, now: Date, current?: Entry) {
  const day = calendarDay('day', input.day);
  if (!day) throw new InputError('day', 'Wähl ein Datum.');
  const start = clockTime('start', input.start);
  const keepsRunning = current && !current.endedAt && !optionalText('end', input.end);
  const end = keepsRunning ? null : clockTime('end', input.end);
  if (start === end) throw new InputError('end', 'Beginn und Ende sind gleich.');

  // Was unverändert im Formular stand, behält seinen Zeitpunkt. In der Nacht der Zeitumstellung gibt
  // es manche Uhrzeit zweimal, und das Formular zeigt nicht, welche gemeint war.
  const isSameStart =
    current && day === dayOf(current.startedAt) && start === timeOf(current.startedAt);
  const typed = entryPeriod(day, start, end ?? start);
  const startedAt = isSameStart ? current.startedAt : typed.startedAt;
  const endedAt =
    end === null
      ? null
      : isSameStart && current.endedAt && end === timeOf(current.endedAt)
        ? current.endedAt
        : typed.endedAt;

  const breakMinutes = wholeNumber('breakMinutes', input.breakMinutes || '0', {
    min: 0,
    max: maxRunningMinutes,
  });
  const latest = endedAt ?? current?.pausedAt ?? now;
  if (startedAt > latest || startedAt > now) {
    throw new InputError('start', 'Der Beginn liegt in der Zukunft oder nach der Pause.');
  }
  if (endedAt && minutesBetween(now, endedAt) > toleranceMinutes) {
    throw new InputError('end', 'Das Ende liegt in der Zukunft.');
  }
  if (breakMinutes > 0 && minutesBetween(startedAt, latest) <= breakMinutes) {
    throw new InputError('breakMinutes', 'Die Pause ist so lang wie die ganze Zeit.');
  }
  return { startedAt, endedAt, breakMinutes, note: optionalText('note', input.note, 500) };
}

/** Eine Person arbeitet nie zweimal zur selben Zeit. Davor muss sie gesperrt sein. */
async function checkFree(
  tx: TenantTransaction,
  userId: string,
  startedAt: Date,
  endedAt: Date | null,
  { except, field = 'start' }: { except?: string; field?: string } = {},
): Promise<void> {
  const [other] = await tx
    .select()
    .from(timeEntries)
    .where(
      and(
        eq(timeEntries.userId, userId),
        except ? ne(timeEntries.id, except) : undefined,
        endedAt ? lt(timeEntries.startedAt, endedAt) : undefined,
        or(isNull(timeEntries.endedAt), gt(timeEntries.endedAt, startedAt)),
      ),
    )
    .limit(1);
  if (!other) return;
  const until = other.endedAt ? `bis ${timeOf(other.endedAt)} Uhr` : 'bis jetzt';
  throw new InputError(
    field,
    `Von ${timeOf(other.startedAt)} ${until} ist schon etwas eingetragen.`,
  );
}

/** „order:…“, „repair:…“ oder leer. */
async function chosenPurpose(
  tx: TenantTransaction,
  actor: Actor,
  value: unknown,
  current?: Entry,
): Promise<{ orderId: string | null; repairId: string | null }> {
  const [type, id = ''] = optionalText('purpose', value).split(':');
  if (!type) return { orderId: null, repairId: null };
  // Was schon eingetragen ist, bleibt, auch wenn es inzwischen abgesagt oder nicht mehr sichtbar ist.
  if (type === 'order' && isId(id)) {
    const isKept = id === current?.orderId;
    const order = isKept ? null : await findOrder(tx, actor, id);
    if (isKept || (order && order.status !== 'cancelled')) return { orderId: id, repairId: null };
  }
  if (type === 'repair' && isId(id)) {
    const isKept = id === current?.repairId;
    const [repair] =
      !isKept && can(actor.roles, 'repairs:read')
        ? await tx.select({ id: repairs.id }).from(repairs).where(eq(repairs.id, id))
        : [];
    if (isKept || repair) return { orderId: null, repairId: id };
  }
  throw new InputError('purpose', 'Wähl etwas aus der Liste.');
}

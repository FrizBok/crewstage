import { and, asc, desc, eq, gte, inArray, lte, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  absenceKind,
  absences,
  type absenceStatus,
  bookings,
  orders,
  users,
} from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { calendarDay, daysIn } from '../dates.ts';
import { InputError, optionalText } from '../input.ts';
import { can } from '../permissions.ts';
import { type Actor, gone, isId, tenantOf } from '../stock/shared.ts';
import { canDecideFor, lockPerson, type StaffOptions } from './shared.ts';
import { weekdaysIn } from './worktime.ts';

export type AbsenceKind = (typeof absenceKind.enumValues)[number];
export type AbsenceStatus = (typeof absenceStatus.enumValues)[number];
export type AbsenceInput = Partial<Record<'kind' | 'startsOn' | 'endsOn' | 'note', unknown>>;

export interface Absence {
  id: string;
  userId: string;
  name: string;
  kind: AbsenceKind;
  status: AbsenceStatus;
  startsOn: string;
  endsOn: string;
  /** Montag bis Freitag. */
  days: number;
  note: string;
  answer: string;
  decidedBy: string | null;
  canDecide: boolean;
}

/** Ein Antrag und die Aufträge, für die jemand in der Zeit eingeplant ist. */
export interface AbsenceRequest extends Absence {
  orders: { id: string; name: string; startsOn: string; endsOn: string }[];
}

const decider = alias(users, 'decider');

export function createAbsenceService({ withTenant, today }: StaffOptions) {
  const read = <T>(actor: Actor, run: (tx: TenantTransaction) => Promise<T>) =>
    withTenant(tenantOf(actor), run);

  /** Andere als Chef und Büro sehen nur ihre eigenen, auch wenn sie nach fremden fragen. */
  async function load(
    tx: TenantTransaction,
    actor: Actor,
    where: ReturnType<typeof and>,
    order = asc(absences.startsOn),
  ): Promise<Absence[]> {
    const rows = await tx
      .select({
        absence: absences,
        name: users.name,
        roles: users.roles,
        decidedBy: decider.name,
      })
      .from(absences)
      .innerJoin(users, eq(users.id, absences.userId))
      .leftJoin(decider, eq(decider.id, absences.decidedBy))
      .where(
        and(can(actor.roles, 'hours:approve') ? undefined : eq(absences.userId, actor.id), where),
      )
      .orderBy(order, asc(absences.id))
      .limit(200);
    return rows.map(({ absence, name, roles, decidedBy }) => ({
      id: absence.id,
      userId: absence.userId,
      name,
      kind: absence.kind,
      status: absence.status,
      startsOn: absence.startsOn,
      endsOn: absence.endsOn,
      days: weekdaysIn(absence.startsOn, absence.endsOn),
      note: absence.note,
      answer: absence.answer,
      decidedBy,
      canDecide: canDecideFor(actor, roles),
    }));
  }

  /** Alle einer Person, das Späteste zuerst. */
  async function of(actor: Actor, userId: string): Promise<Absence[]> {
    if (!isId(userId)) return [];
    return read(actor, (tx) =>
      load(tx, actor, eq(absences.userId, userId), desc(absences.startsOn)),
    );
  }

  /** Offene Anträge, über die der Handelnde entscheiden kann. */
  async function requests(actor: Actor): Promise<AbsenceRequest[]> {
    if (!can(actor.roles, 'hours:approve')) return [];
    return read(actor, async (tx) => {
      const open = (await load(tx, actor, eq(absences.status, 'requested'))).filter(
        (one) => one.canDecide,
      );
      if (open.length === 0) return [];
      const planned = await tx
        .select({
          userId: sql<string>`coalesce(${bookings.userId}, ${bookings.driverId})`,
          id: orders.id,
          name: orders.name,
          startsOn: orders.startsOn,
          endsOn: orders.endsOn,
        })
        .from(bookings)
        .innerJoin(orders, eq(orders.id, bookings.orderId))
        .where(
          and(
            ne(orders.status, 'cancelled'),
            inArray(
              sql`coalesce(${bookings.userId}, ${bookings.driverId})`,
              open.map((one) => one.userId),
            ),
          ),
        )
        .orderBy(asc(orders.startsOn));
      return open.map((one) => {
        const affected = planned.filter(
          (order) =>
            order.userId === one.userId &&
            order.startsOn <= one.endsOn &&
            order.endsOn >= one.startsOn,
        );
        // Wer eingeplant ist und auch fährt, hat zwei Buchungen am selben Auftrag.
        const byId = new Map(
          affected.map(({ id, name, startsOn, endsOn }) => [id, { id, name, startsOn, endsOn }]),
        );
        return { ...one, orders: [...byId.values()] };
      });
    });
  }

  /** Genehmigtes ab heute für alle, was zuerst beginnt, zuerst. */
  async function upcoming(actor: Actor): Promise<Absence[]> {
    if (!can(actor.roles, 'hours:approve')) return [];
    return read(actor, (tx) =>
      load(tx, actor, and(eq(absences.status, 'approved'), gte(absences.endsOn, today()))),
    );
  }

  /** Wer heute fehlt. */
  async function absentToday(actor: Actor): Promise<Absence[]> {
    return (await upcoming(actor)).filter((one) => one.startsOn <= today());
  }

  /**
   * Beantragt etwas für sich oder trägt es für jemand anderen ein. Krankmeldungen und was jemand
   * einträgt, der darüber entscheiden darf, gelten sofort.
   */
  async function request(actor: Actor, userId: string, input: AbsenceInput): Promise<void> {
    await read(actor, async (tx) => {
      const person = await lockPerson(tx, actor, userId);
      const values = checked(input);
      const isDecided = canDecideFor(actor, person.roles);
      const isSick = values.kind === 'sick';
      const [other] = await tx
        .select()
        .from(absences)
        .where(
          and(
            eq(absences.userId, userId),
            ne(absences.status, 'rejected'),
            // Wer im Urlaub krank wird, meldet sich trotzdem krank.
            isSick ? eq(absences.kind, 'sick') : ne(absences.kind, 'sick'),
            lte(absences.startsOn, values.endsOn),
            gte(absences.endsOn, values.startsOn),
          ),
        )
        .limit(1);
      if (other) {
        throw new InputError('startsOn', 'In dieser Zeit ist schon eine Abwesenheit eingetragen.');
      }
      await tx.insert(absences).values({
        companyId: actor.companyId,
        userId,
        ...values,
        status: isSick || isDecided ? 'approved' : 'requested',
        decidedBy: isDecided ? actor.id : null,
      });
    });
  }

  async function lockAbsence(tx: TenantTransaction, actor: Actor, id: string) {
    const [absence] = isId(id)
      ? await tx.select().from(absences).where(eq(absences.id, id)).for('update')
      : [];
    if (!absence) throw gone();
    const [person] = await tx
      .select({ roles: users.roles })
      .from(users)
      .where(eq(users.id, absence.userId));
    return { absence, canDecide: canDecideFor(actor, person!.roles) };
  }

  async function decide(
    actor: Actor,
    id: string,
    status: 'approved' | 'rejected',
    answer: unknown,
  ): Promise<void> {
    await read(actor, async (tx) => {
      const { absence, canDecide } = await lockAbsence(tx, actor, id);
      if (!canDecide) throw gone();
      if (absence.status !== 'requested') {
        throw new InputError('form', 'Darüber hat inzwischen jemand entschieden.');
      }
      await tx
        .update(absences)
        .set({ status, decidedBy: actor.id, answer: optionalText('answer', answer, 500) })
        .where(eq(absences.id, id));
    });
  }

  /** Zieht den eigenen Antrag zurück. Alles andere nimmt nur weg, wer darüber entscheidet. */
  async function remove(actor: Actor, id: string): Promise<void> {
    await read(actor, async (tx) => {
      const { absence, canDecide } = await lockAbsence(tx, actor, id);
      if (!canDecide && absence.userId !== actor.id) throw gone();
      if (!canDecide && absence.status !== 'requested') {
        throw new InputError('form', 'Das kann nur noch das Büro ändern.');
      }
      await tx.delete(absences).where(eq(absences.id, id));
    });
  }

  return { of, requests, upcoming, today: absentToday, request, decide, remove };
}

function checked(input: AbsenceInput) {
  const kind = absenceKind.enumValues.find((one) => one === input.kind);
  if (!kind) throw new InputError('kind', 'Wähl, worum es geht.');
  const startsOn = calendarDay('startsOn', input.startsOn);
  if (!startsOn) throw new InputError('startsOn', 'Wähl ein Datum.');
  const endsOn = calendarDay('endsOn', input.endsOn);
  if (!endsOn) throw new InputError('endsOn', 'Wähl ein Datum.');
  if (endsOn < startsOn) {
    throw new InputError('endsOn', 'Das Ende liegt vor dem Anfang. Wähl einen späteren Tag.');
  }
  if (daysIn(startsOn, endsOn) > 366) {
    throw new InputError('endsOn', 'Trag höchstens ein Jahr am Stück ein. Prüf das Datum.');
  }
  return { kind, startsOn, endsOn, note: optionalText('note', input.note, 500) };
}

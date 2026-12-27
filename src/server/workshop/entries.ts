import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { repairEntries, repairEntryKind, repairs, timeEntries, users } from '../../db/schema.ts';
import { calendarDay } from '../dates.ts';
import type { FileService, Upload } from '../files.ts';
import type { FleetOptions } from '../fleet/vehicles.ts';
import { InputError, optionalText, requiredText } from '../input.ts';
import { dayOf, workedMinutes } from '../staff/worktime.ts';
import { decimal, euroCents } from '../stock/amounts.ts';
import { type Actor, gone, isId, tenantOf } from '../stock/shared.ts';

export type RepairEntryKind = (typeof repairEntryKind.enumValues)[number];

type EntryInput = Partial<Record<'kind' | 'enteredOn' | 'duration' | 'amount' | 'note', unknown>>;

/** Arbeitszeit, Ersatzteile und Rechnungen eines Werkstattauftrags. */
export function createRepairEntryService({
  withTenant,
  today,
  files,
}: FleetOptions & { files: Pick<FileService, 'replaceDocument'> }) {
  async function list(actor: Actor, repairId: string) {
    if (!isId(repairId)) return [];
    return withTenant(tenantOf(actor), async (tx) => {
      const rows = await tx
        .select({ entry: repairEntries, user: users.name })
        .from(repairEntries)
        .innerJoin(users, eq(users.id, repairEntries.userId))
        .where(eq(repairEntries.repairId, repairId))
        .orderBy(desc(repairEntries.enteredOn), desc(repairEntries.id));
      return rows.map(({ entry, user }) => ({ ...entry, user }));
    });
  }

  /** Was jemand unter „Stunden“ auf den Auftrag geschrieben hat. Ändern kann man es nur dort. */
  async function workedOn(actor: Actor, repairId: string) {
    if (!isId(repairId)) return [];
    const rows = await withTenant(tenantOf(actor), (tx) =>
      tx
        .select({ entry: timeEntries, user: users.name })
        .from(timeEntries)
        .innerJoin(users, eq(users.id, timeEntries.userId))
        .where(and(eq(timeEntries.repairId, repairId), isNotNull(timeEntries.endedAt)))
        .orderBy(desc(timeEntries.startedAt)),
    );
    return rows.map(({ entry, user }) => ({
      id: entry.id,
      user,
      day: dayOf(entry.startedAt),
      minutes: workedMinutes({ ...entry, endedAt: entry.endedAt! }),
      note: entry.note,
    }));
  }

  /** Geht auch noch nach der Freigabe, denn die Rechnung kommt oft später. */
  async function add(
    actor: Actor,
    repairId: string,
    input: EntryInput,
    receipt: Upload | null = null,
  ): Promise<void> {
    const values = checked(input, today());
    if (!isId(repairId)) throw gone();
    await files.replaceDocument(tenantOf(actor), 'file', receipt, async (tx, receiptFileId) => {
      const [repair] = await tx
        .select({ id: repairs.id })
        .from(repairs)
        .where(eq(repairs.id, repairId))
        .for('update');
      if (!repair) throw gone();
      await tx.insert(repairEntries).values({
        companyId: actor.companyId,
        repairId,
        userId: actor.id,
        ...values,
        receiptFileId,
      });
      return null;
    });
  }

  async function receipt(actor: Actor, id: string): Promise<string | null> {
    if (!isId(id)) return null;
    const [row] = await withTenant(tenantOf(actor), (tx) =>
      tx
        .select({ fileId: repairEntries.receiptFileId })
        .from(repairEntries)
        .where(eq(repairEntries.id, id)),
    );
    return row?.fileId ?? null;
  }

  async function remove(actor: Actor, id: string): Promise<void> {
    if (!isId(id)) throw gone();
    await files.replaceDocument(tenantOf(actor), 'file', null, async (tx) => {
      const [removed] = await tx
        .delete(repairEntries)
        .where(eq(repairEntries.id, id))
        .returning({ fileId: repairEntries.receiptFileId });
      if (!removed) throw gone();
      return removed.fileId;
    });
  }

  /** Fremde Werkstätten, die schon einmal eingetragen waren, als Vorschlag beim Tippen. */
  async function knownWorkshops(actor: Actor): Promise<string[]> {
    const rows = await withTenant(tenantOf(actor), (tx) =>
      tx
        .selectDistinct({ name: repairs.workshop })
        .from(repairs)
        .where(sql`${repairs.workshop} <> ''`)
        .orderBy(asc(repairs.workshop))
        .limit(50),
    );
    return rows.map((row) => row.name);
  }

  return { list, workedOn, add, receipt, remove, knownWorkshops };
}

export type RepairEntry = Awaited<
  ReturnType<ReturnType<typeof createRepairEntryService>['list']>
>[number];

export type WorkedHour = Awaited<
  ReturnType<ReturnType<typeof createRepairEntryService>['workedOn']>
>[number];

function checked(input: EntryInput, today: string) {
  const kind = repairEntryKind.enumValues.find((one) => one === input.kind);
  if (!kind) throw new InputError('kind', 'Wähl, was du eintragen willst.');
  const enteredOn = calendarDay('enteredOn', input.enteredOn);
  if (!enteredOn) throw new InputError('enteredOn', 'Wähl ein Datum.');
  if (enteredOn > today) throw new InputError('enteredOn', 'Der Tag liegt in der Zukunft.');
  const isLabor = kind === 'labor';
  const amountCents = isLabor ? null : euroCents('amount', input.amount);
  if (!isLabor && amountCents === null) {
    throw new InputError('amount', 'Trag den Betrag ein, zum Beispiel 75,00.');
  }
  return {
    kind,
    enteredOn,
    minutes: isLabor ? minutesOf(input.duration) : null,
    amountCents,
    note:
      kind === 'part'
        ? requiredText('note', input.note, 'Schreib dazu, welches Teil es war.', 500)
        : optionalText('note', input.note, 500),
  };
}

/** „1,5“ sind anderthalb Stunden, „1:30“ auch. */
export function minutesOf(value: unknown): number {
  const text = optionalText('duration', value).replace(/\s*(h|std\.?)$/i, '');
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(text);
  const hours = clock ? null : decimal(text);
  const minutes = clock
    ? Number(clock[1]) * 60 + Number(clock[2])
    : hours === null
      ? 0
      : Math.round(hours * 60);
  if (minutes < 1 || minutes > 24 * 60) {
    throw new InputError('duration', 'Trag die Stunden ein, zum Beispiel 1,5 oder 1:30.');
  }
  return minutes;
}

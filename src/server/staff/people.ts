import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { explainViolations } from '../../db/errors.ts';
import {
  deadlineChecks,
  deadlines,
  employees,
  type employmentKind,
  employmentKind as employmentKinds,
  qualifications,
  rateUnit,
  users,
} from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { addDays, calendarDay } from '../dates.ts';
import { type DeadlineState, stateOf } from '../deadlines/kinds.ts';
import type { FileService, Upload } from '../files.ts';
import { licenseClasses } from '../fleet/vehicles.ts';
import { InputError, optionalText, requiredText } from '../input.ts';
import { can } from '../permissions.ts';
import { euroCents } from '../stock/amounts.ts';
import { type Actor, byName, gone, isId, tenantOf } from '../stock/shared.ts';
import type { Person, StaffOptions } from './shared.ts';

export type Employment = (typeof employmentKind.enumValues)[number];
export type RateUnit = (typeof rateUnit.enumValues)[number];

export type PersonInput = Partial<
  Record<
    | 'employment'
    | 'phone'
    | 'street'
    | 'postalCode'
    | 'city'
    | 'emergencyContact'
    | 'startedOn'
    | 'endedOn'
    | 'licenseClasses'
    | 'rate'
    | 'rateUnit'
    | 'note',
    unknown
  >
>;

export interface Qualification {
  id: string;
  name: string;
  /** null: läuft nicht ab. */
  validUntil: string | null;
  /** Die Frist dazu, zum Verlängern. */
  deadlineId: string | null;
  state: DeadlineState;
  hasProof: boolean;
}

type EmployeeValues = Omit<
  typeof employees.$inferSelect,
  'id' | 'companyId' | 'userId' | 'createdAt' | 'updatedAt'
>;

/** Eine Person mit ihren Angaben. Vertrauliches ist leer für alle, die es nicht sehen dürfen. */
export interface StaffMember extends Person, EmployeeValues {
  qualifications: Qualification[];
}

/** Gilt, solange noch nichts eingetragen ist. */
const blank: EmployeeValues = {
  employment: 'employee',
  phone: '',
  street: '',
  postalCode: '',
  city: '',
  emergencyContact: '',
  startedOn: null,
  endedOn: null,
  licenseClasses: [],
  rateCents: null,
  rateUnit: 'hour',
  note: '',
};

/** Nur die Angaben, ohne Kennungen und Zeitstempel der Zeile. */
const valuesOf = (row: EmployeeValues) =>
  Object.fromEntries(
    (Object.keys(blank) as (keyof EmployeeValues)[]).map((key) => [key, row[key]]),
  ) as unknown as EmployeeValues;

/** Sieht nur, wer Personal verwaltet. */
const confidential = {
  street: '',
  postalCode: '',
  city: '',
  emergencyContact: '',
  rateCents: null,
  note: '',
} satisfies Partial<EmployeeValues>;

/** So lange vorher erinnert CrewStage an eine ablaufende Qualifikation. */
const remindDays = 60;

export function createPeopleService({
  withTenant,
  today,
  files,
}: StaffOptions & { files: Pick<FileService, 'replaceDocument'> }) {
  async function load(tx: TenantTransaction, actor: Actor, id?: string): Promise<StaffMember[]> {
    const rows = await tx
      .select({ user: users, employee: employees })
      .from(users)
      .leftJoin(employees, eq(employees.userId, users.id))
      .where(id ? eq(users.id, id) : undefined)
      .orderBy(asc(sql`lower(${users.name})`));
    const proven = await tx
      .select({ qualification: qualifications, deadline: deadlines })
      .from(qualifications)
      .leftJoin(
        deadlines,
        and(eq(deadlines.qualificationId, qualifications.id), isNull(deadlines.closedOn)),
      )
      .where(id ? eq(qualifications.userId, id) : undefined);
    const showsAll = can(actor.roles, 'staff:manage');
    return rows.map(({ user, employee }) => {
      const { id: userId, name, roles, active } = user;
      const values = valuesOf(employee ?? blank);
      return {
        ...values,
        ...(!showsAll && confidential),
        id: userId,
        name,
        roles,
        active,
        qualifications: proven
          .filter((one) => one.qualification.userId === userId)
          .map(({ qualification, deadline }) => ({
            id: qualification.id,
            name: qualification.name,
            validUntil: deadline?.dueOn ?? null,
            deadlineId: deadline?.id ?? null,
            state: deadline
              ? stateOf(
                  {
                    dueOn: deadline.dueOn,
                    remindFrom: addDays(deadline.dueOn, -deadline.remindDays),
                  },
                  today(),
                )
              : ('ok' as const),
            hasProof: qualification.fileId !== null,
          }))
          .sort((a, b) => byName(a.name, b.name)),
      };
    });
  }

  async function list(actor: Actor): Promise<StaffMember[]> {
    if (!can(actor.roles, 'staff:read')) return [];
    return withTenant(tenantOf(actor), (tx) => load(tx, actor));
  }

  async function get(actor: Actor, id: string): Promise<StaffMember | null> {
    if (!isId(id) || !can(actor.roles, 'staff:read')) return null;
    const [person] = await withTenant(tenantOf(actor), (tx) => load(tx, actor, id));
    return person ?? null;
  }

  function checkManager(actor: Actor, ...ids: string[]) {
    if (!can(actor.roles, 'staff:manage') || !ids.every(isId)) throw gone();
  }

  async function update(actor: Actor, id: string, input: PersonInput): Promise<void> {
    checkManager(actor, id);
    const values = checked(input);
    await explainViolations({ employees_user_fk: ['form', gone().message] }, () =>
      withTenant(tenantOf(actor), (tx) =>
        tx
          .insert(employees)
          .values({ companyId: actor.companyId, userId: id, ...values })
          .onConflictDoUpdate({
            target: [employees.companyId, employees.userId],
            set: { ...values, updatedAt: sql`now()` },
          }),
      ),
    );
  }

  /** Mit Ablaufdatum entsteht dazu eine Frist, die rechtzeitig erinnert. */
  async function addQualification(
    actor: Actor,
    userId: string,
    input: { name: unknown; validUntil: unknown },
    proof: Upload | null = null,
  ): Promise<void> {
    checkManager(actor, userId);
    const name = requiredText('name', input.name, 'Trag ein, was es ist.', 80);
    const validUntil = calendarDay('validUntil', input.validUntil);
    const { companyId } = actor;
    await explainViolations(
      {
        qualifications_name_unique: ['name', 'Das ist bei dieser Person schon eingetragen.'],
        qualifications_user_fk: ['form', gone().message],
      },
      () =>
        files.replaceDocument(tenantOf(actor), 'file', proof, async (tx, fileId) => {
          const [created] = await tx
            .insert(qualifications)
            .values({ companyId, userId, name, fileId })
            .returning({ id: qualifications.id });
          if (validUntil) {
            await tx.insert(deadlines).values({
              companyId,
              userId,
              qualificationId: created!.id,
              kind: 'certificate',
              title: name,
              dueOn: validUntil,
              remindDays,
            });
          }
          return null;
        }),
    );
  }

  /** Nimmt auch die Frist mit allen Nachweisen der Verlängerungen mit. */
  async function removeQualification(actor: Actor, id: string): Promise<void> {
    checkManager(actor, id);
    await files.replaceDocument(tenantOf(actor), 'file', null, async (tx) => {
      const [found] = await tx
        .select()
        .from(qualifications)
        .where(eq(qualifications.id, id))
        .for('update');
      if (!found) throw gone();
      const own = tx
        .select({ id: deadlines.id })
        .from(deadlines)
        .where(eq(deadlines.qualificationId, id));
      const checks = await tx
        .delete(deadlineChecks)
        .where(inArray(deadlineChecks.deadlineId, own))
        .returning({ fileId: deadlineChecks.reportFileId });
      await tx.delete(qualifications).where(eq(qualifications.id, id));
      return [found.fileId, ...checks.map((one) => one.fileId)].filter((one) => one !== null);
    });
  }

  async function proof(actor: Actor, id: string): Promise<string | null> {
    if (!isId(id) || !can(actor.roles, 'staff:manage')) return null;
    const [row] = await withTenant(tenantOf(actor), (tx) =>
      tx
        .select({ fileId: qualifications.fileId })
        .from(qualifications)
        .where(eq(qualifications.id, id)),
    );
    return row?.fileId ?? null;
  }

  return { list, get, update, addQualification, removeQualification, proof };
}

function checked(input: PersonInput) {
  const employment = employmentKinds.enumValues.find((one) => one === input.employment);
  if (!employment) throw new InputError('employment', 'Wähl die Art der Beschäftigung.');
  const chosen = Array.isArray(input.licenseClasses) ? input.licenseClasses : [];
  if (!chosen.every((one) => licenseClasses.includes(one))) {
    throw new InputError('licenseClasses', 'Wähl Klassen aus der Liste.');
  }
  const startedOn = calendarDay('startedOn', input.startedOn);
  const endedOn = calendarDay('endedOn', input.endedOn);
  if (startedOn && endedOn && endedOn < startedOn) {
    throw new InputError('endedOn', 'Das Ende liegt vor dem Anfang. Wähl einen späteren Tag.');
  }
  return {
    employment,
    phone: optionalText('phone', input.phone, 50),
    street: optionalText('street', input.street),
    postalCode: optionalText('postalCode', input.postalCode, 10),
    city: optionalText('city', input.city),
    emergencyContact: optionalText('emergencyContact', input.emergencyContact),
    startedOn,
    endedOn,
    licenseClasses: licenseClasses.filter((one) => chosen.includes(one)),
    rateCents: euroCents('rate', input.rate),
    rateUnit: rateUnit.enumValues.find((one) => one === input.rateUnit) ?? 'hour',
    note: optionalText('note', input.note, 2000),
  };
}

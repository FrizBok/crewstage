import { and, desc, eq, lt, notInArray, sql } from 'drizzle-orm';
import { auditLog } from '../db/schema.ts';
import { deadlineKinds } from './deadlines/kinds.ts';
import { deviceNumberSql } from './stock/tags.ts';
import type { createWithTenant, TenantContext, TenantTransaction } from '../db/tenant.ts';

export const auditPageSize = 50;
export const timeZone = 'Europe/Berlin';

export interface AuditEntry {
  id: string;
  at: Date;
  /**
   * null: der Betreiber von CrewStage, er gehört als solcher zu keiner Firma. Nutzer der
   * eigenen Firma haben immer einen Namen, denn sie werden nie gelöscht.
   */
  actor: string | null;
  table: string;
  action: 'insert' | 'update' | 'delete';
  /** Name des betroffenen Nutzers, Materials, Geräts und so weiter, solange es ihn gibt. */
  subject: string | null;
  oldValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
}

export interface AuditFilter {
  /** Tage als JJJJ-MM-TT, beide eingeschlossen, in deutscher Zeit. */
  from?: string;
  to?: string;
  /** Nur Einträge vor diesem, zum Weiterblättern. */
  before?: string;
}

export function createAuditService({
  withTenant,
}: {
  withTenant: ReturnType<typeof createWithTenant>;
}) {
  async function list(tenant: TenantContext, filter: AuditFilter) {
    return withTenant(tenant, async (tx) => {
      const startOf = (date: string, plusDays: number) =>
        sql`(${date}::date + ${plusDays}::int)::timestamp at time zone ${timeZone}`;
      const rows = await tx
        .select()
        .from(auditLog)
        .where(
          and(
            filter.from ? sql`${auditLog.at} >= ${startOf(filter.from, 0)}` : undefined,
            filter.to ? sql`${auditLog.at} < ${startOf(filter.to, 1)}` : undefined,
            filter.before ? lt(auditLog.id, filter.before) : undefined,
          ),
        )
        // Die Kennungen sind nach Zeit sortierbar (uuidv7).
        .orderBy(desc(auditLog.id))
        .limit(auditPageSize + 1);

      const entries = await describe(tx, rows.slice(0, auditPageSize));
      return { entries, hasMore: rows.length > auditPageSize };
    });
  }

  /**
   * Verlauf eines einzelnen Eintrags, das Neueste zuerst. Anders als das Protokoll sehen ihn auch
   * andere Rollen, deshalb bleiben die Spalten weg, die der Leser nicht sehen darf.
   */
  async function history(
    tenant: TenantContext,
    table: string,
    id: string,
    hiddenColumns: string[],
  ): Promise<AuditEntry[]> {
    return withTenant(tenant, async (tx) => {
      const rows = await tx
        .select()
        .from(auditLog)
        .where(
          and(
            eq(auditLog.tableName, table),
            eq(auditLog.rowId, id),
            // Einträge, die nur Verborgenes ändern, würden sonst als leere Zeilen auftauchen.
            sql`(${auditLog.action} <> 'update' or exists (
              select from jsonb_object_keys(${auditLog.newValues}) as key
               where ${hiddenColumns.length ? notInArray(sql`key`, hiddenColumns) : sql`true`}))`,
          ),
        )
        .orderBy(desc(auditLog.id))
        .limit(auditPageSize);
      const withoutHidden = (values: Record<string, unknown>) =>
        Object.fromEntries(Object.entries(values).filter(([key]) => !hiddenColumns.includes(key)));
      return (await describe(tx, rows)).map((entry) => ({
        ...entry,
        oldValues: withoutHidden(entry.oldValues),
        newValues: withoutHidden(entry.newValues),
      }));
    });
  }

  return { list, history };
}

/** Spalten, die auf einen anderen Eintrag zeigen. Im Protokoll steht dort dessen Name. */
const references = [
  'category_id',
  'location_id',
  'parent_id',
  'article_id',
  'device_id',
  'case_id',
  'in_case_id',
  'customer_id',
  'order_id',
  'vehicle_id',
  'driver_id',
  'deadline_id',
  'repair_id',
  'reported_by',
  'decided_by',
  'approved_by',
  'qualification_id',
  'user_id',
  'template_id',
  'quote_id',
];

/** Setzt Namen ein, wo im Protokoll nur Kennungen stehen. */
async function describe(
  tx: TenantTransaction,
  rows: (typeof auditLog.$inferSelect)[],
): Promise<AuditEntry[]> {
  const referenced = (values: Record<string, unknown> | null) =>
    references.map((column) => values?.[column]).filter((id) => typeof id === 'string');
  const names = await namesOf(
    tx,
    rows
      .flatMap((row) => [
        row.actorUserId ?? [],
        row.rowId,
        ...referenced(row.oldValues),
        ...referenced(row.newValues),
      ])
      .flat(),
  );
  const withNames = (values: Record<string, unknown> | null) =>
    Object.fromEntries(
      Object.entries(values ?? {}).map(([column, value]) => [
        column,
        typeof value === 'string' && references.includes(column)
          ? (names.get(value) ?? 'inzwischen gelöscht')
          : value,
      ]),
    );
  return rows.map((row) => ({
    id: row.id,
    at: row.at,
    actor: names.get(row.actorUserId ?? '') ?? null,
    table: row.tableName,
    action: row.action,
    subject: names.get(row.rowId) ?? null,
    oldValues: withNames(row.oldValues),
    newValues: withNames(row.newValues),
  }));
}

/** „Hauptuntersuchung, Sprinter 1“, in Abfragen, in denen die Tabelle deadlines „f“ heißt. */
const deadlineNameSql = sql`coalesce(nullif(f.title, ''), ${sql.join(
  [
    sql`case f.kind`,
    ...Object.entries(deadlineKinds).map(([kind, { label }]) => sql`when ${kind} then ${label}`),
    sql`end`,
  ],
  sql` `,
)}) || ', ' || coalesce(v.name, u.name, a.name || coalesce(', ' || ${deviceNumberSql}, ''))`;
const deadlineTargetSql = sql`
  left join vehicles v on v.id = f.vehicle_id left join devices d on d.id = f.device_id
  left join users u on u.id = f.user_id
  left join articles a on a.id = coalesce(f.article_id, d.article_id)`;

/** „Kabel gebrochen, Shure SM58, Nr. 2“, in Abfragen, in denen repairs „r“ heißt. */
const repairNameSql = sql`r.title || ', ' || coalesce(v.name, a.name || coalesce(', ' || ${deviceNumberSql}, ''))`;
const repairTargetSql = sql`
  left join vehicles v on v.id = r.vehicle_id left join devices d on d.id = r.device_id
  left join articles a on a.id = coalesce(r.article_id, d.article_id)`;

/** Neue Tabellen mit einem Namen hier ergänzen. */
async function namesOf(tx: TenantTransaction, ids: string[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return new Map();
  const { rows } = await tx.execute<{ id: string; name: string }>(sql`
    select id, name from (
      select id, name from users
      union all select id, name from categories
      union all select id, name from locations
      union all select id, name from articles
      union all select id, name from cases
      union all select d.id, a.name || ', ' || ${deviceNumberSql}
        from devices d join articles a on a.id = d.article_id
      union all select i.id, a.name || ' in ' || c.name
        from case_items i join articles a on a.id = i.article_id join cases c on c.id = i.case_id
      union all select id, name from customers
      union all select id, name from orders
      union all select id, name from label_templates
      union all select id, name from label_sizes
      union all select b.id, coalesce(a.name, c.name, v.name, u.name) || ' für ' || o.name
        from bookings b join orders o on o.id = b.order_id
        left join articles a on a.id = b.article_id left join cases c on c.id = b.case_id
        left join vehicles v on v.id = b.vehicle_id left join users u on u.id = b.user_id
      union all select i.id, coalesce(a.name || coalesce(', ' || ${deviceNumberSql}, ''), c.name)
          || ' auf ' || o.name
        from issued_items i join orders o on o.id = i.order_id
        left join articles a on a.id = i.article_id left join devices d on d.id = i.device_id
        left join cases c on c.id = i.case_id
      union all select id, name from vehicles
      union all select e.id, v.name from vehicle_entries e join vehicles v on v.id = e.vehicle_id
      union all select f.id, ${deadlineNameSql} from deadlines f ${deadlineTargetSql}
      union all select k.id, ${deadlineNameSql} from deadline_checks k
        join deadlines f on f.id = k.deadline_id ${deadlineTargetSql}
      union all select r.id, ${repairNameSql} from repairs r ${repairTargetSql}
      union all select w.id, ${repairNameSql} from repair_entries w
        join repairs r on r.id = w.repair_id ${repairTargetSql}
      union all select q.id, q.name || ', ' || u.name
        from qualifications q join users u on u.id = q.user_id
      union all select p.id, u.name from (
        select id, user_id from employees
        union all select id, user_id from absences
        union all select id, user_id from time_entries
      ) as p join users u on u.id = p.user_id
      union all select id, name from services
      union all select id, name from document_templates
      union all select id, case kind when 'quote' then 'Angebot' when 'confirmation'
          then 'Auftragsbestätigung' else 'Lieferschein' end || ' ' || number
          || case when version > 1 then ', Version ' || version else '' end from documents
    ) as named where id in ${wanted}`);
  return new Map(rows.map((row) => [row.id, row.name]));
}

import { and, desc, inArray, lt, sql } from 'drizzle-orm';
import { auditLog, users } from '../db/schema.ts';
import type { createWithTenant, TenantContext } from '../db/tenant.ts';

export const auditPageSize = 50;
export const timeZone = 'Europe/Berlin';

export interface AuditEntry {
  id: string;
  at: Date;
  /**
   * null: der Betreiber, per Befehl auf dem Server oder aus seiner eigenen Firma heraus. Nutzer der
   * eigenen Firma haben immer einen Namen, denn sie werden nie gelöscht.
   */
  actor: string | null;
  table: string;
  action: 'insert' | 'update' | 'delete';
  /** Name der betroffenen Person, sofern es um einen Nutzer geht. */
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

      const page = rows.slice(0, auditPageSize);
      const names = await userNames(page.flatMap((row) => [row.actorUserId, row.rowId]));
      const entries: AuditEntry[] = page.map((row) => ({
        id: row.id,
        at: row.at,
        actor: names.get(row.actorUserId ?? '') ?? null,
        table: row.tableName,
        action: row.action,
        subject: row.tableName === 'users' ? (names.get(row.rowId) ?? null) : null,
        oldValues: row.oldValues ?? {},
        newValues: row.newValues ?? {},
      }));
      return { entries, hasMore: rows.length > auditPageSize };

      async function userNames(ids: (string | null)[]) {
        const wanted = [...new Set(ids.filter((id) => id !== null))];
        if (wanted.length === 0) return new Map<string, string>();
        const found = await tx
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, wanted));
        return new Map(found.map((user) => [user.id, user.name]));
      }
    });
  }

  return { list };
}

import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import * as schema from './schema.ts';

export interface TenantContext {
  companyId: string;
  /** Wer handelt; steht im Änderungsprotokoll. null nur bei Verwaltungsbefehlen. */
  userId: string | null;
}

type Database = NodePgDatabase<typeof schema>;
export type TenantTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * Der einzige Weg zu Firmendaten. Setzt Firma und Nutzer für genau eine Transaktion;
 * PostgreSQL vergisst beides an deren Ende, auch bei einem Abbruch.
 */
export function createWithTenant(pool: Pool) {
  const db = drizzle(pool, { schema, casing: 'snake_case' });

  return function withTenant<T>(
    context: TenantContext,
    run: (tx: TenantTransaction) => Promise<T>,
  ): Promise<T> {
    return db.transaction(async (tx) => {
      await tx.execute(sql`
        select set_config('app.company_id', ${context.companyId}, true),
               set_config('app.user_id', ${context.userId ?? ''}, true)`);
      return run(tx);
    });
  };
}

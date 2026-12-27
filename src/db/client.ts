import { Pool } from 'pg';
import { connectionConfig } from './config.ts';
import { createWithTenant } from './tenant.ts';

type Login = 'app' | 'auth';

// Der Entwicklungsserver lädt Module bei jeder Änderung neu; die Pools sollen dabei dieselben bleiben.
const store = globalThis as typeof globalThis & { crewstagePools?: Partial<Record<Login, Pool>> };

/** Verbindet erst beim ersten Zugriff: Beim Bauen des Images gibt es noch keine Datenbank. */
export function pool(login: Login): Pool {
  const pools = (store.crewstagePools ??= {});
  return (pools[login] ??= createPool(login));
}

function createPool(login: Login): Pool {
  const created = new Pool({ ...connectionConfig(login), max: login === 'app' ? 10 : 5 });
  // Ohne diese Zeile beendet ein Verbindungsabbruch im Leerlauf den ganzen Prozess.
  created.on('error', (error) => console.error('Datenbankverbindung verloren:', error.message));
  return created;
}

export const withTenant: ReturnType<typeof createWithTenant> = (context, run) =>
  createWithTenant(pool('app'))(context, run);

export async function pingDatabase(): Promise<void> {
  await pool('app').query('select 1');
}

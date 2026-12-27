import { Pool } from 'pg';
import { connectionConfig } from './config.ts';
import { createWithTenant } from './tenant.ts';

function createPool(): Pool {
  const pool = new Pool({ ...connectionConfig('app'), max: 10 });
  // Ohne diese Zeile beendet ein Verbindungsabbruch im Leerlauf den ganzen Prozess.
  pool.on('error', (error) => console.error('Datenbankverbindung verloren:', error.message));
  return pool;
}

// Der Entwicklungsserver lädt Module bei jeder Änderung neu; der Pool soll dabei derselbe bleiben.
const store = globalThis as typeof globalThis & { crewstagePool?: Pool };

// Erst beim ersten Zugriff verbinden: Beim Bauen des Images gibt es noch keine Datenbank.
function pool(): Pool {
  return (store.crewstagePool ??= createPool());
}

export const withTenant: ReturnType<typeof createWithTenant> = (context, run) =>
  createWithTenant(pool())(context, run);

export async function pingDatabase(): Promise<void> {
  await pool().query('select 1');
}

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';
import { connectionConfig, requiredEnv } from './config.ts';

const migrationsFolder = new URL('../../drizzle', import.meta.url).pathname;

/** Legt die Datenbankrollen an und bringt die Tabellen auf den neuesten Stand. Mehrfach ausführbar. */
export async function prepareDatabase(): Promise<void> {
  await withClient('admin', ensureRoles);
  await withClient('owner', (client) => migrate(drizzle(client), { migrationsFolder }));
}

async function withClient(login: 'admin' | 'owner', run: (client: Client) => Promise<void>) {
  const client = new Client(connectionConfig(login));
  await client.connect();
  try {
    await run(client);
  } finally {
    await client.end();
  }
}

async function ensureRoles(client: Client): Promise<void> {
  const roles = [
    ['crewstage_owner', requiredEnv('DB_OWNER_PASSWORD')],
    ['crewstage_app', requiredEnv('DB_APP_PASSWORD')],
    ['crewstage_auth', requiredEnv('DB_AUTH_PASSWORD')],
  ] as const;

  for (const [role, password] of roles) {
    const { rowCount } = await client.query('select from pg_roles where rolname = $1', [role]);
    await client.query(
      `${rowCount ? 'alter' : 'create'} role ${role}
       login nosuperuser nocreatedb nocreaterole noreplication nobypassrls
       password ${client.escapeLiteral(password)}`,
    );
  }

  await ensureBackupRole(client);

  const database = client.escapeIdentifier(client.database ?? '');
  await client.query(`alter database ${database} owner to crewstage_owner`);
  await client.query(`revoke all on database ${database} from public`);
  await client.query(`grant connect on database ${database} to crewstage_app, crewstage_auth`);
}

/**
 * Liest für die Sicherung alles über alle Firmen und ändert nichts. Ein eigenes Login gibt es nicht:
 * crewstage_auth muss die Rolle mit SET ROLE ausdrücklich annehmen, so wie pg_dump --role es tut.
 */
async function ensureBackupRole(client: Client): Promise<void> {
  const { rowCount } = await client.query(
    `select from pg_roles where rolname = 'crewstage_backup'`,
  );
  await client.query(
    `${rowCount ? 'alter' : 'create'} role crewstage_backup
     nologin nosuperuser nocreatedb nocreaterole noreplication bypassrls`,
  );
  await client.query('grant pg_read_all_data to crewstage_backup');
  await client.query('grant crewstage_backup to crewstage_auth with inherit false, set true');
}

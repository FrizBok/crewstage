import type { ClientConfig } from 'pg';

/**
 * admin: Superuser, nur zum Anlegen der Rollen.
 * owner: besitzt die Tabellen, führt Migrationen und Verwaltungsbefehle aus.
 * app:   die laufende Anwendung, unterliegt der Firmentrennung.
 * auth:  nur für die Anmeldung; sieht Nutzer aller Firmen, aber keine Fachdaten.
 */
export type DbLogin = 'admin' | 'owner' | 'app' | 'auth';

const logins = {
  admin: { user: 'postgres', passwordVariable: 'POSTGRES_PASSWORD' },
  owner: { user: 'crewstage_owner', passwordVariable: 'DB_OWNER_PASSWORD' },
  app: { user: 'crewstage_app', passwordVariable: 'DB_APP_PASSWORD' },
  auth: { user: 'crewstage_auth', passwordVariable: 'DB_AUTH_PASSWORD' },
} as const;

export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Umgebungsvariable ${name} fehlt, siehe .env.example`);
  return value;
}

export function connectionConfig(login: DbLogin): ClientConfig {
  const { user, passwordVariable } = logins[login];
  return {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5432),
    database: process.env.DB_NAME ?? 'crewstage',
    user,
    password: requiredEnv(passwordVariable),
    connectionTimeoutMillis: 5_000,
  };
}

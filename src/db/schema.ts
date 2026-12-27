import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSchema,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

/*
 * Firmentrennung, Protokoll und Rechte stehen nicht hier, sondern in den Migrationen
 * (app.protect_table und grant). Regeln für neue Tabellen: docs/plaene/phase-1-fundament.md
 */

const id = () =>
  uuid()
    .primaryKey()
    .default(sql`uuidv7()`);
const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => sql`now()`),
};

export const userRole = pgEnum('user_role', ['chef', 'buero', 'lager', 'techniker']);

export const companies = pgTable(
  'companies',
  {
    id: id(),
    name: text().notNull(),
    street: text().notNull().default(''),
    postalCode: text().notNull().default(''),
    city: text().notNull().default(''),
    logoFileId: uuid(),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: 'companies_logo_fk',
      columns: [t.id, t.logoFileId],
      foreignColumns: [files.companyId, files.id],
    }),
  ],
);

/** Verzeichnis der Dateien. Der Inhalt liegt außerhalb der Datenbank, siehe src/server/files.ts */
export const files = pgTable(
  'files',
  {
    id: id(),
    companyId: uuid()
      .notNull()
      .references((): AnyPgColumn => companies.id),
    name: text().notNull(),
    mimeType: text().notNull(),
    size: integer().notNull(),
    createdAt: timestamps.createdAt,
  },
  (t) => [unique('files_company_id_id_unique').on(t.companyId, t.id)],
);

export const users = pgTable(
  'users',
  {
    id: id(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id),
    name: text().notNull(),
    // Über alle Firmen eindeutig, weil ein Zugang zu genau einer Firma gehört.
    email: text().notNull().unique(),
    role: userRole().notNull(),
    active: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [
    unique('users_company_id_id_unique').on(t.companyId, t.id),
    check('users_email_lowercase', sql`${t.email} = lower(${t.email})`),
  ],
);

export const mailSecurity = pgEnum('mail_security', ['tls', 'starttls']);

/** SMTP-Zugang der Firma, höchstens einer. Spalten auf _encrypted maskiert das Änderungsprotokoll. */
export const mailSettings = pgTable('mail_settings', {
  id: id(),
  companyId: uuid()
    .notNull()
    .unique()
    .references(() => companies.id),
  host: text().notNull(),
  port: integer().notNull(),
  security: mailSecurity().notNull(),
  username: text().notNull(),
  passwordEncrypted: text().notNull(),
  fromName: text().notNull(),
  fromAddress: text().notNull(),
  ...timestamps,
});

export const auditLog = pgTable(
  'audit_log',
  {
    id: id(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
    // Ohne Fremdschlüssel: Der Eintrag überlebt den Nutzer. Leer bei Verwaltungsbefehlen.
    actorUserId: uuid(),
    tableName: text().notNull(),
    rowId: uuid().notNull(),
    action: text({ enum: ['insert', 'update', 'delete'] }).notNull(),
    oldValues: jsonb().$type<Record<string, unknown>>(),
    newValues: jsonb().$type<Record<string, unknown>>(),
  },
  (t) => [index().on(t.companyId, t.tableName, t.rowId, t.at)],
);

/*
 * Schema "auth": alles für die Anmeldung. Nur die Datenbankrolle crewstage_auth kommt heran,
 * die Anwendungsrolle nicht. Hier gibt es keine Firmentrennung, weil die Firma erst nach der
 * Anmeldung feststeht. Zugriff nur über src/server/auth.ts
 */
export const auth = pgSchema('auth');

const userId = () => uuid().references(() => users.id, { onDelete: 'cascade' });

export const credentials = auth.table('credentials', {
  userId: userId().primaryKey(),
  passwordHash: text().notNull(),
  updatedAt: timestamps.updatedAt,
});

/** Gespeichert wird nur der Hash des Tokens. Wer die Datenbank liest, kann sich damit nicht anmelden. */
export const sessions = auth.table(
  'sessions',
  {
    tokenHash: text().primaryKey(),
    userId: userId().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamps.createdAt,
  },
  (t) => [index().on(t.userId)],
);

/** Link zum Setzen des Passworts, für Einladung und vergessenes Passwort. Höchstens einer je Nutzer. */
export const passwordLinks = auth.table('password_links', {
  userId: userId().primaryKey(),
  tokenHash: text().notNull().unique(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});

/** Zählt Anmeldeversuche je Schlüssel (E-Mail, Adresse) in einem Zeitfenster. */
export const loginAttempts = auth.table('login_attempts', {
  key: text().primaryKey(),
  count: integer().notNull(),
  windowStart: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

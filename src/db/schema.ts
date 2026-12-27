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

/** Wer im Absender steht, wenn die Firma an Kunden schreibt. */
export const mailSender = pgEnum('mail_sender', ['crewstage', 'own']);

export const companies = pgTable(
  'companies',
  {
    id: id(),
    name: text().notNull(),
    street: text().notNull().default(''),
    postalCode: text().notNull().default(''),
    city: text().notNull().default(''),
    /** Antworten auf Mails der Firma gehen hierhin. */
    email: text().notNull().default(''),
    mailSender: mailSender().notNull().default('crewstage'),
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

const smtpAccess = {
  host: text().notNull(),
  port: integer().notNull(),
  security: mailSecurity().notNull(),
  username: text().notNull(),
  passwordEncrypted: text().notNull(),
  fromName: text().notNull(),
  fromAddress: text().notNull(),
};

/** Eigener SMTP-Zugang einer Firma, höchstens einer. Das Protokoll maskiert Spalten auf _encrypted. */
export const mailSettings = pgTable('mail_settings', {
  id: id(),
  companyId: uuid()
    .notNull()
    .unique()
    .references(() => companies.id),
  ...smtpAccess,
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
 * Schema "auth": alles, was keiner Firma gehört, also die Anmeldung und der Versand von CrewStage
 * selbst. Nur die Datenbankrolle crewstage_auth kommt heran, die Anwendungsrolle nicht.
 * Zugriff nur über src/server/auth.ts und src/server/mail.ts
 */
export const auth = pgSchema('auth');

/**
 * Ein Login. Meist gehört er zu einem Nutzer einer Firma, dann stehen Name und E-Mail dort. Ein
 * Betreiber von CrewStage gehört zu keiner Firma und hat beides hier. Legt er seine eigene Firma an,
 * verweist user_id zusätzlich auf seinen Zugang dort: ein Login für beides.
 */
export const accounts = auth.table(
  'accounts',
  {
    id: id(),
    userId: uuid()
      .unique()
      .references(() => users.id),
    operatorName: text(),
    operatorEmail: text().unique(),
    /** Leer, bis die Einladung angenommen ist. */
    passwordHash: text(),
    updatedAt: timestamps.updatedAt,
  },
  (t) => [
    check('accounts_owner', sql`${t.userId} is not null or ${t.operatorEmail} is not null`),
    check('accounts_operator', sql`(${t.operatorName} is null) = (${t.operatorEmail} is null)`),
    check('accounts_email_lowercase', sql`${t.operatorEmail} = lower(${t.operatorEmail})`),
  ],
);

const accountId = () => uuid().references(() => accounts.id, { onDelete: 'cascade' });

/** Gespeichert wird nur der Hash des Tokens. Wer die Datenbank liest, kann sich damit nicht anmelden. */
export const sessions = auth.table(
  'sessions',
  {
    tokenHash: text().primaryKey(),
    accountId: accountId().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamps.createdAt,
  },
  (t) => [index().on(t.accountId)],
);

/** Link zum Setzen des Passworts, für Einladung und vergessenes Passwort. Höchstens einer je Login. */
export const passwordLinks = auth.table('password_links', {
  accountId: accountId().primaryKey(),
  tokenHash: text().notNull().unique(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});

/** Zählt Anmeldeversuche je Schlüssel (E-Mail, Adresse) in einem Zeitfenster. */
export const loginAttempts = auth.table('login_attempts', {
  key: text().primaryKey(),
  count: integer().notNull(),
  windowStart: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Zentraler SMTP-Zugang von CrewStage. Die feste Kennung lässt nur eine Zeile zu. */
export const systemMail = auth.table(
  'system_mail',
  {
    id: integer().primaryKey().default(1),
    ...smtpAccess,
    /** Wer CrewStage betreibt, mit Anschrift. Steht am Ende jeder Mail von CrewStage. */
    imprint: text().notNull().default(''),
    updatedAt: timestamps.updatedAt,
  },
  (t) => [check('system_mail_single', sql`${t.id} = 1`)],
);

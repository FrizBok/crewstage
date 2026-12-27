import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgEnum,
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

export const companies = pgTable('companies', {
  id: id(),
  name: text().notNull(),
  ...timestamps,
});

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

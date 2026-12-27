import { asc, type Column, sql } from 'drizzle-orm';
import type { createWithTenant } from '../../db/tenant.ts';
import type { CurrentUser } from '../auth.ts';
import { InputError } from '../input.ts';

export interface StockOptions {
  withTenant: ReturnType<typeof createWithTenant>;
}

/** Wer handelt. Die Rolle entscheidet, ob Preise und Anschaffungswerte dabei sind. */
export type Actor = Pick<CurrentUser, 'id' | 'companyId' | 'roles'>;
export const tenantOf = (actor: Actor) => ({ companyId: actor.companyId, userId: actor.id });

/** Kennungen kommen aus der Adresszeile; an einer falschen soll keine Abfrage scheitern. */
export const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

export const gone = () => new InputError('form', 'Das gibt es nicht mehr. Lade die Seite neu.');

/** „5 m“ steht vor „10 m“. */
export const byName = new Intl.Collator('de', { numeric: true, sensitivity: 'base' }).compare;

/** Dieselbe Reihenfolge für Abfragen, damit sie auch bei abgeschnittenen Listen stimmt. */
export const ascByName = (column: Column) => asc(sql`${column} collate app.natural_order`);

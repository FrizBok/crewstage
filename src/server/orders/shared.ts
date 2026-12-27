import { and, eq, type SQL } from 'drizzle-orm';
import { type orderKind, orders, type orderStatus } from '../../db/schema.ts';
import type { createWithTenant, TenantTransaction } from '../../db/tenant.ts';
import { can } from '../permissions.ts';
import { type Actor, gone, isId } from '../stock/shared.ts';

export interface OrderOptions {
  withTenant: ReturnType<typeof createWithTenant>;
  /** Der heutige Tag in deutscher Zeit. Tests setzen ihn fest. */
  today: () => string;
}

export type OrderKind = (typeof orderKind.enumValues)[number];
export type OrderStatus = (typeof orderStatus.enumValues)[number];
export type Order = typeof orders.$inferSelect;

/** Wer nur Einsätze sieht, sieht nichts, was noch verhandelt wird oder abgesagt ist. */
export const visibleTo = (actor: Actor): SQL | undefined =>
  can(actor.roles, 'orders:read-all') ? undefined : eq(orders.status, 'confirmed');

export async function findOrder(
  tx: TenantTransaction,
  actor: Actor,
  id: string,
): Promise<Order | null> {
  if (!isId(id)) return null;
  const [order] = await tx
    .select()
    .from(orders)
    .where(and(eq(orders.id, id), visibleTo(actor)));
  return order ?? null;
}

/** Sperrt den Auftrag: Alles, was seine Buchungen oder Ausgaben ändert, läuft nacheinander. */
export async function lockOrder(tx: TenantTransaction, id: string): Promise<Order> {
  const [order] = isId(id)
    ? await tx.select().from(orders).where(eq(orders.id, id)).for('update')
    : [];
  if (!order) throw gone();
  return order;
}

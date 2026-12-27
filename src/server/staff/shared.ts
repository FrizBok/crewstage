import { eq } from 'drizzle-orm';
import { users } from '../../db/schema.ts';
import type { createWithTenant, TenantTransaction } from '../../db/tenant.ts';
import { can, type Role } from '../permissions.ts';
import { type Actor, gone, isId } from '../stock/shared.ts';

export interface StaffOptions {
  withTenant: ReturnType<typeof createWithTenant>;
  /** Der heutige Tag in deutscher Zeit. Tests setzen ihn fest. */
  today: () => string;
}

export type Person = Pick<typeof users.$inferSelect, 'id' | 'name' | 'roles' | 'active'>;

/**
 * Über Stunden und Abwesenheiten entscheidet das Büro, außer über die eigenen, die anderer im Büro
 * und die der Chefs. Darüber entscheidet ein Chef.
 */
export const canDecideFor = (actor: Actor, roles: readonly Role[]) =>
  can(actor.roles, 'hours:approve') &&
  (actor.roles.includes('chef') || !roles.some((role) => role === 'chef' || role === 'buero'));

const person = { id: users.id, name: users.name, roles: users.roles, active: users.active };

/** Die Person, wenn der Handelnde ihre Stunden und Abwesenheiten sehen darf. */
export async function visiblePerson(
  tx: TenantTransaction,
  actor: Actor,
  id: string,
): Promise<Person | null> {
  if (!isId(id) || (id !== actor.id && !can(actor.roles, 'hours:approve'))) return null;
  const [row] = await tx.select(person).from(users).where(eq(users.id, id));
  return row ?? null;
}

/**
 * Sperrt eine Person, damit alles, was sich bei ihr nicht überschneiden darf, nacheinander
 * gespeichert wird. Nur für sie selbst und wer über sie entscheidet.
 */
export async function lockPerson(tx: TenantTransaction, actor: Actor, id: string): Promise<Person> {
  const [row] = isId(id)
    ? await tx.select(person).from(users).where(eq(users.id, id)).for('no key update')
    : [];
  if (!row || (row.id !== actor.id && !canDecideFor(actor, row.roles))) throw gone();
  return row;
}

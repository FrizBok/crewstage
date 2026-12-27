import { and, asc, eq } from 'drizzle-orm';
import { userRole, users } from '../db/schema.ts';
import type { createWithTenant, TenantTransaction } from '../db/tenant.ts';
import type { Auth, CurrentUser } from './auth.ts';
import { emailAddress, InputError, requiredText } from './input.ts';
import type { Role } from './permissions.ts';

export type UserStatus = 'active' | 'invited' | 'blocked';

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: UserStatus;
}

interface Services {
  withTenant: ReturnType<typeof createWithTenant>;
  auth: Auth;
}

const tenantOf = (actor: CurrentUser) => ({ companyId: actor.companyId, userId: actor.id });

/** Nutzer der eigenen Firma verwalten. Alle Änderungen darf nur ein Chef. */
export function createUserService({ withTenant, auth }: Services) {
  async function list(actor: CurrentUser): Promise<TeamMember[]> {
    const rows = await withTenant(tenantOf(actor), (tx) =>
      tx
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          active: users.active,
        })
        .from(users)
        .orderBy(asc(users.name)),
    );
    const accepted = await auth.withPassword(rows.map((row) => row.id));
    return rows.map(({ active, ...user }) => ({
      ...user,
      status: !active ? 'blocked' : accepted.has(user.id) ? 'active' : 'invited',
    }));
  }

  async function invite(actor: CurrentUser, input: Record<'name' | 'email' | 'role', unknown>) {
    const values = checkInput(input);
    const id = await changeAsChef(actor, async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({ companyId: actor.companyId, ...values })
        .returning({ id: users.id });
      return created!.id;
    });
    return { id, name: values.name, ...(await auth.createPasswordLink(id)) };
  }

  async function update(
    actor: CurrentUser,
    id: string,
    input: Record<'name' | 'email' | 'role', unknown>,
  ): Promise<void> {
    const values = checkInput({ ...input, role: id === actor.id ? actor.role : input.role });
    await changeAsChef(actor, (tx) => updateExisting(tx, id, values));
  }

  async function setActive(actor: CurrentUser, id: string, active: boolean): Promise<void> {
    if (id === actor.id) throw new InputError('form', 'Du kannst dich nicht selbst sperren.');
    await changeAsChef(actor, (tx) => updateExisting(tx, id, { active }));
    if (!active) await auth.revokeAccess(id);
  }

  async function createPasswordLink(actor: CurrentUser, id: string) {
    const user = await changeAsChef(actor, async (tx) => {
      const [row] = await tx
        .select()
        .from(users)
        .where(and(eq(users.id, id), users.active));
      return row;
    });
    if (!user) throw notFound();
    return auth.createPasswordLink(id);
  }

  /**
   * Sperrt alle Chefs der Firma für die Dauer der Änderung und prüft dann noch einmal, ob der
   * Handelnde Chef ist. Zusammen damit, dass niemand sich selbst herabstufen oder sperren kann,
   * bleibt so immer ein Chef übrig, auch wenn zwei Chefs sich gleichzeitig herabstufen.
   */
  async function changeAsChef<T>(
    actor: CurrentUser,
    change: (tx: TenantTransaction) => Promise<T>,
  ): Promise<T> {
    try {
      return await withTenant(tenantOf(actor), async (tx) => {
        const chefs = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.role, 'chef'), users.active))
          .orderBy(asc(users.id))
          .for('update');
        if (!chefs.some((chef) => chef.id === actor.id)) {
          throw new InputError('form', 'Das darf nur ein Chef.');
        }
        return change(tx);
      });
    } catch (error) {
      if (isTakenEmail(error)) {
        throw new InputError('email', 'Diese E-Mail-Adresse hat schon einen Zugang.');
      }
      throw error;
    }
  }

  return { list, invite, update, setActive, createPasswordLink };
}

const notFound = () => new InputError('form', 'Diese Person gibt es nicht mehr.');

async function updateExisting(
  tx: TenantTransaction,
  id: string,
  values: Partial<typeof users.$inferInsert>,
): Promise<void> {
  const { rowCount } = await tx.update(users).set(values).where(eq(users.id, id));
  if (!rowCount) throw notFound();
}

function checkInput(input: Record<'name' | 'email' | 'role', unknown>) {
  const role = userRole.enumValues.find((value) => value === input.role);
  if (!role) throw new InputError('role', 'Wähl eine Rolle.');
  return {
    name: requiredText('name', input.name, 'Trag den Namen ein.'),
    email: emailAddress('email', input.email),
    role,
  };
}

function isTakenEmail(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  return (
    typeof cause === 'object' &&
    cause !== null &&
    'constraint' in cause &&
    cause.constraint === 'users_email_unique'
  );
}

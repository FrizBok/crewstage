import { asc, eq, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { companies, users } from '../db/schema.ts';
import type { Auth, CurrentUser } from './auth.ts';
import { emailAddress, InputError, requiredText } from './input.ts';
import { isTakenEmail } from './users.ts';

export interface CompanyOverview {
  id: string;
  name: string;
  /** Wer die Firma eingerichtet hat oder noch einrichten soll. */
  chef: { id: string; name: string; email: string };
  /** Ein Chef hat die Einladung angenommen. Ab dann verwaltet die Firma ihre Zugänge selbst. */
  isActive: boolean;
}

/** Alle Firmen auf diesem CrewStage, nur für den Betreiber. Mehr als Name und Chef sieht er nicht. */
export function createCompaniesService({
  getPool,
  auth,
}: {
  /** Datenbankzugang "auth": Die Anwendungsrolle sieht immer nur eine Firma. */
  getPool: () => Pool;
  auth: Auth;
}) {
  let connected: NodePgDatabase | undefined;
  const db = () => (connected ??= drizzle(getPool(), { casing: 'snake_case' }));

  async function list(actor: CurrentUser): Promise<CompanyOverview[]> {
    checkOperator(actor);
    const chefs = await db()
      .select({
        companyId: companies.id,
        company: companies.name,
        id: users.id,
        name: users.name,
        email: users.email,
      })
      .from(companies)
      .innerJoin(users, eq(users.companyId, companies.id))
      .where(eq(users.role, 'chef'))
      .orderBy(asc(companies.name), asc(companies.id), asc(users.createdAt));
    const accepted = await auth.withPassword(chefs.map((chef) => chef.id));

    const overview = new Map<string, CompanyOverview>();
    for (const { companyId, company, ...chef } of chefs) {
      const isActive = accepted.has(chef.id);
      const known = overview.get(companyId);
      if (!known || (isActive && !known.isActive)) {
        overview.set(companyId, { id: companyId, name: company, chef, isActive });
      }
    }
    return [...overview.values()];
  }

  async function create(
    actor: CurrentUser,
    input: Record<'company' | 'name' | 'email', unknown>,
  ): Promise<{
    name: string;
    chef: { name: string; email: string };
    token: string;
    expiresAt: Date;
  }> {
    checkOperator(actor);
    const name = requiredText('company', input.company, 'Trag den Namen der Firma ein.');
    const chef = {
      name: requiredText('name', input.name, 'Trag den Namen ein.'),
      email: emailAddress('email', input.email),
    };
    try {
      const { rows } = await db().execute<{ id: string }>(
        sql`select app.create_company(${actor.id}, ${name}, ${chef.name}, ${chef.email}) as id`,
      );
      return { name, chef, ...(await auth.createPasswordLink(rows[0]!.id)) };
    } catch (error) {
      if (isTakenEmail(error)) {
        throw new InputError('email', 'Diese E-Mail-Adresse hat schon einen Zugang.');
      }
      throw error;
    }
  }

  /** Nur solange niemand die Einladung angenommen hat. Danach käme der Betreiber so in fremde Zugänge. */
  async function renewInvitation(actor: CurrentUser, companyId: string) {
    const company = (await list(actor)).find((candidate) => candidate.id === companyId);
    if (!company) throw new InputError('form', 'Diese Firma gibt es nicht mehr.');
    if (company.isActive) {
      throw new InputError('form', 'Die Einladung ist schon angenommen.');
    }
    return { ...company, ...(await auth.createPasswordLink(company.chef.id)) };
  }

  return { list, create, renewInvitation };
}

function checkOperator(actor: CurrentUser): void {
  if (!actor.isOperator) throw new InputError('form', 'Das darf nur der Betreiber von CrewStage.');
}

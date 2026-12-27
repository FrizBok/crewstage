import { and, arrayContains, asc, eq, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { accounts, companies, users } from '../db/schema.ts';
import type { Auth, Operator, PasswordLink } from './auth.ts';
import { emailAddress, InputError, requiredText } from './input.ts';
import { emailTaken, isTakenEmail } from './users.ts';

export interface CompanyOverview {
  id: string;
  name: string;
  /** Wer die Firma eingerichtet hat oder noch einrichten soll. */
  chef: { id: string; name: string; email: string };
  /** Ein Chef hat die Einladung angenommen. Ab dann verwaltet die Firma ihre Zugänge selbst. */
  isActive: boolean;
  /** Die eigene Firma des Betreibers. */
  isOwn: boolean;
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

  async function list(operator: Operator): Promise<CompanyOverview[]> {
    const chefs = await db()
      .select({
        company: { id: companies.id, name: companies.name },
        chef: { id: users.id, name: users.name, email: users.email },
        accountId: accounts.id,
        hash: accounts.passwordHash,
      })
      .from(companies)
      .innerJoin(
        users,
        and(eq(users.companyId, companies.id), arrayContains(users.roles, ['chef'])),
      )
      .leftJoin(accounts, eq(accounts.userId, users.id))
      .orderBy(asc(companies.name), asc(companies.id), asc(users.createdAt));

    const overview = new Map<string, CompanyOverview>();
    for (const { company, chef, accountId, hash } of chefs) {
      const known = overview.get(company.id);
      const isActive = hash !== null;
      const isOwn = accountId === operator.accountId;
      if (!known || (isActive && !known.isActive)) {
        overview.set(company.id, { ...company, chef, isActive, isOwn });
      }
      if (isOwn) overview.get(company.id)!.isOwn = true;
    }
    return [...overview.values()];
  }

  /** Eine Firma für jemand anderen. Der Chef bekommt einen Link und richtet den Rest selbst ein. */
  async function create(
    operator: Operator,
    input: Record<'company' | 'name' | 'email', unknown>,
  ): Promise<PasswordLink & { name: string; chef: { name: string; email: string } }> {
    const name = companyName(input.company);
    const chef = {
      name: requiredText('name', input.name, 'Trag den Namen ein.'),
      email: emailAddress('email', input.email),
    };
    if (chef.email === operator.email) {
      throw new InputError(
        'email',
        'Das ist deine eigene E-Mail. Nimm dafür „Eigene Firma anlegen“.',
      );
    }
    if (await auth.isOperatorEmail(chef.email)) throw emailTaken();
    const chefId = await insert(operator, name, chef);
    return { name, chef, ...(await auth.createPasswordLink(chefId)) };
  }

  /** Die eigene Firma: Der Betreiber ist dort Chef, mit demselben Login. */
  async function createOwn(operator: Operator, input: { company: unknown }): Promise<void> {
    const name = companyName(input.company);
    if ((await list(operator)).some((company) => company.isOwn)) {
      throw new InputError('form', 'Deine eigene Firma gibt es schon.');
    }
    await insert(operator, name, null);
  }

  async function insert(
    operator: Operator,
    name: string,
    chef: { name: string; email: string } | null,
  ): Promise<string> {
    try {
      const { rows } = await db().execute<{ id: string }>(
        sql`select app.create_company(
          ${operator.accountId}, ${name}, ${chef?.name ?? null}, ${chef?.email ?? null}) as id`,
      );
      return rows[0]!.id;
    } catch (error) {
      if (isTakenEmail(error)) throw emailTaken();
      throw error;
    }
  }

  /** Nur solange niemand die Einladung angenommen hat. Danach käme der Betreiber so in fremde Zugänge. */
  async function renewInvitation(operator: Operator, companyId: string) {
    const company = (await list(operator)).find((candidate) => candidate.id === companyId);
    if (!company) throw new InputError('form', 'Diese Firma gibt es nicht mehr.');
    if (company.isActive) throw new InputError('form', 'Die Einladung ist schon angenommen.');
    return { ...company, ...(await auth.createPasswordLink(company.chef.id)) };
  }

  return { list, create, createOwn, renewInvitation };
}

const companyName = (value: unknown) =>
  requiredText('company', value, 'Trag den Namen der Firma ein.');

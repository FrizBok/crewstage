import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import {
  accounts,
  companies,
  loginAttempts,
  passwordLinks,
  sessions,
  users,
} from '../db/schema.ts';
import { emailAddress, InputError, requiredText } from './input.ts';
import { hashPassword, verifyPassword } from './password.ts';
import type { Role } from './permissions.ts';

/** Zugang zu einer Firma. */
export interface CurrentUser {
  id: string;
  companyId: string;
  name: string;
  email: string;
  roles: Role[];
}

/** Betreibt CrewStage: legt Firmen an und stellt den zentralen E-Mail-Versand ein. */
export interface Operator {
  accountId: string;
  name: string;
  email: string;
}

/** Wer angemeldet ist. Mindestens eins von beiden ist gesetzt, beim Betreiber mit Firma beides. */
export interface Session {
  accountId: string;
  operator: Operator | null;
  user: CurrentUser | null;
}

export interface PasswordLink {
  token: string;
  expiresAt: Date;
}

export type LoginResult =
  { ok: true; token: string } | { ok: false; reason: 'wrong' | 'throttled' };

const day = 24 * 60 * 60 * 1000;
/** So lange bleibt man ohne Nutzung angemeldet. */
const sessionLifetime = 30 * day;
const invitationDays = 7;
const resetDays = 1;

const attemptWindowMinutes = 15;
const attemptLimits = { emailAndAddress: 10, email: 100, address: 60 };

// Wird für unbekannte E-Mails geprüft, damit die Antwortzeit nicht verrät, wer einen Zugang hat.
let decoyHash: Promise<string> | undefined;

const newToken = () => randomBytes(32).toString('base64url');
const hashToken = (token: string) => createHash('sha256').update(token).digest('base64url');

// Beim Betreiber zählen die eigenen Angaben, nicht die aus seiner Firma.
const accountName = sql<string>`coalesce(${accounts.operatorName}, ${users.name})`;
const accountEmail = sql<string>`coalesce(${accounts.operatorEmail}, ${users.email})`;
/** Gesperrte Nutzer kommen nicht hinein. Den Betreiber kann keine Firma aussperren. */
const isUsable = or(isNotNull(accounts.operatorEmail), users.active);

export type Auth = ReturnType<typeof createAuth>;

/** Anmeldung, Sitzungen und Passwort-Links. Braucht den Datenbankzugang "auth". */
export function createAuth(getPool: () => Pool) {
  let connected: NodePgDatabase | undefined;
  const db = () => (connected ??= drizzle(getPool(), { casing: 'snake_case' }));

  async function login(input: {
    email: string;
    password: string;
    address: string;
  }): Promise<LoginResult> {
    const email = input.email.trim().toLowerCase();
    if (await isThrottled(email, input.address)) return { ok: false, reason: 'throttled' };

    const [found] = await db()
      .select({ accountId: accounts.id, hash: accounts.passwordHash })
      .from(accounts)
      .leftJoin(users, eq(users.id, accounts.userId))
      .where(and(eq(accountEmail, email), isUsable));

    const hash = found?.hash ?? (await (decoyHash ??= hashPassword(newToken())));
    const matches = await verifyPassword(input.password, hash);
    if (!found || !matches) return { ok: false, reason: 'wrong' };

    await db()
      .delete(loginAttempts)
      .where(eq(loginAttempts.key, `${email} ${input.address}`));
    await removeExpired();
    return { ok: true, token: await startSession(db(), found.accountId) };
  }

  /** Zählt vor der Prüfung, damit viele gleichzeitige Versuche nicht an der Grenze vorbeikommen. */
  async function isThrottled(email: string, address: string): Promise<boolean> {
    const limits = new Map([
      [`${email} ${address}`, attemptLimits.emailAndAddress],
      [email, attemptLimits.email],
      [address, attemptLimits.address],
    ]);
    const windowStart = sql`now() - make_interval(mins => ${attemptWindowMinutes})`;
    let throttled = false;
    for (const [key, limit] of limits) {
      const [row] = await db()
        .insert(loginAttempts)
        .values({ key, count: 1 })
        .onConflictDoUpdate({
          target: loginAttempts.key,
          set: {
            count: sql`case when ${loginAttempts.windowStart} < ${windowStart} then 1 else ${loginAttempts.count} + 1 end`,
            windowStart: sql`case when ${loginAttempts.windowStart} < ${windowStart} then now() else ${loginAttempts.windowStart} end`,
          },
        })
        .returning({ count: loginAttempts.count });
      if (row && row.count > limit) throttled = true;
    }
    return throttled;
  }

  async function removeExpired(): Promise<void> {
    await db()
      .delete(sessions)
      .where(lt(sessions.expiresAt, sql`now()`));
    await db()
      .delete(loginAttempts)
      .where(lt(loginAttempts.windowStart, sql`now() - interval '1 day'`));
  }

  async function startSession(
    tx: Pick<NodePgDatabase, 'insert'>,
    accountId: string,
  ): Promise<string> {
    const token = newToken();
    await tx.insert(sessions).values({
      tokenHash: hashToken(token),
      accountId,
      expiresAt: new Date(Date.now() + sessionLifetime),
    });
    return token;
  }

  /** Wer gesperrt ist, verliert den Zugang sofort: Alles wird bei jedem Aufruf neu gelesen. */
  async function session(token: string): Promise<Session | null> {
    const tokenHash = hashToken(token);
    const [row] = await db()
      .select({
        accountId: accounts.id,
        name: accounts.operatorName,
        email: accounts.operatorEmail,
        user: {
          id: users.id,
          companyId: users.companyId,
          name: users.name,
          email: users.email,
          roles: users.roles,
        },
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .innerJoin(accounts, eq(accounts.id, sessions.accountId))
      .leftJoin(users, and(eq(users.id, accounts.userId), users.active))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, sql`now()`), isUsable));
    if (!row) return null;

    if (row.expiresAt.getTime() - Date.now() < sessionLifetime - day) {
      await db()
        .update(sessions)
        .set({ expiresAt: new Date(Date.now() + sessionLifetime) })
        .where(eq(sessions.tokenHash, tokenHash));
    }
    const { accountId, name, email, user } = row;
    return { accountId, operator: name && email ? { accountId, name, email } : null, user };
  }

  async function logout(token: string): Promise<void> {
    await db()
      .delete(sessions)
      .where(eq(sessions.tokenHash, hashToken(token)));
  }

  /** Für gesperrte Nutzer: abmelden und offene Links entwerten. */
  async function revokeAccess(userId: string): Promise<void> {
    const account = db()
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), isNull(accounts.operatorEmail)));
    await db().delete(passwordLinks).where(inArray(passwordLinks.accountId, account));
    await db().delete(sessions).where(inArray(sessions.accountId, account));
  }

  /** Für Nutzer einer Firma. Der Betreiber bekommt seinen Link nie über eine Firma. */
  async function createPasswordLink(userId: string): Promise<PasswordLink> {
    await db().insert(accounts).values({ userId }).onConflictDoNothing();
    const [account] = await db()
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), isNull(accounts.operatorEmail)));
    if (!account) throw new Error('Der Betreiber setzt sein Passwort nicht über eine Firma zurück');
    return createAccountLink(account.id);
  }

  /** Ein neuer Link macht den vorigen ungültig. */
  async function createAccountLink(accountId: string): Promise<PasswordLink> {
    const [account] = await db()
      .select({ hash: accounts.passwordHash })
      .from(accounts)
      .where(eq(accounts.id, accountId));
    const token = newToken();
    const days = account?.hash ? resetDays : invitationDays;
    const expiresAt = new Date(Date.now() + days * day);
    const link = { tokenHash: hashToken(token), expiresAt };
    await db()
      .insert(passwordLinks)
      .values({ accountId, ...link })
      .onConflictDoUpdate({ target: passwordLinks.accountId, set: link });
    return { token, expiresAt };
  }

  /** Legt den Betreiber an. Gibt es ihn schon, bekommt er nur einen neuen Link. */
  async function inviteOperator(input: Record<'name' | 'email', unknown>): Promise<PasswordLink> {
    const operatorName = requiredText('name', input.name, 'Trag den Namen ein.');
    const operatorEmail = emailAddress('email', input.email);
    const [existing] = await db()
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.operatorEmail, operatorEmail));
    if (existing) return createAccountLink(existing.id);

    const [taken] = await db()
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, operatorEmail));
    if (taken) throw new InputError('email', 'Diese E-Mail-Adresse gehört schon zu einer Firma.');
    const [created] = await db()
      .insert(accounts)
      .values({ operatorName, operatorEmail })
      .returning({ id: accounts.id });
    return createAccountLink(created!.id);
  }

  async function findPasswordLink(token: string) {
    const [row] = await db()
      .select({
        name: accountName,
        email: accountEmail,
        /** null beim Betreiber, solange er keine eigene Firma hat. */
        company: companies.name,
        isInvitation: isNull(accounts.passwordHash).mapWith(Boolean),
      })
      .from(passwordLinks)
      .innerJoin(accounts, eq(accounts.id, passwordLinks.accountId))
      .leftJoin(users, eq(users.id, accounts.userId))
      .leftJoin(companies, eq(companies.id, users.companyId))
      .where(validLink(token));
    return row ?? null;
  }

  /**
   * Für "Passwort vergessen". Zählt wie ein Anmeldeversuch, damit niemand fremde Postfächer flutet.
   */
  async function findForReset(input: { email: string; address: string }) {
    const email = input.email.trim().toLowerCase();
    if (await isThrottled(email, input.address)) return null;
    const [account] = await db()
      .select({ accountId: accounts.id, name: accountName, email: accountEmail })
      .from(accounts)
      .leftJoin(users, eq(users.id, accounts.userId))
      .where(and(eq(accountEmail, email), isNotNull(accounts.passwordHash), isUsable));
    return account ?? null;
  }

  const validLink = (token: string) =>
    and(
      eq(passwordLinks.tokenHash, hashToken(token)),
      gt(passwordLinks.expiresAt, sql`now()`),
      isUsable,
    );

  /** Setzt das Passwort, meldet alle anderen Geräte ab und meldet hier an. */
  async function redeemPasswordLink(token: string, password: string): Promise<string | null> {
    const passwordHash = await hashPassword(password);
    return db().transaction(async (tx) => {
      const [valid] = await tx
        .select({ accountId: accounts.id })
        .from(passwordLinks)
        .innerJoin(accounts, eq(accounts.id, passwordLinks.accountId))
        .leftJoin(users, eq(users.id, accounts.userId))
        .where(validLink(token));
      if (!valid) return null;
      // Nur wer den Link hier löscht, darf weiter: So gilt er auch bei doppeltem Absenden einmal.
      const removed = await tx
        .delete(passwordLinks)
        .where(eq(passwordLinks.tokenHash, hashToken(token)))
        .returning({ accountId: passwordLinks.accountId });
      if (removed.length === 0) return null;

      await tx.update(accounts).set({ passwordHash }).where(eq(accounts.id, valid.accountId));
      await tx.delete(sessions).where(eq(sessions.accountId, valid.accountId));
      return startSession(tx, valid.accountId);
    });
  }

  /** Meldet alle anderen Geräte ab. */
  async function changePassword(input: {
    accountId: string;
    current: string;
    next: string;
    token: string;
  }): Promise<void> {
    const [row] = await db()
      .select({ hash: accounts.passwordHash })
      .from(accounts)
      .where(eq(accounts.id, input.accountId));
    if (!row?.hash || !(await verifyPassword(input.current, row.hash))) {
      throw new InputError('current', 'Das ist nicht dein jetziges Passwort.');
    }
    await db()
      .update(accounts)
      .set({ passwordHash: await hashPassword(input.next) })
      .where(eq(accounts.id, input.accountId));
    await db()
      .delete(sessions)
      .where(
        and(
          eq(sessions.accountId, input.accountId),
          ne(sessions.tokenHash, hashToken(input.token)),
        ),
      );
  }

  /** Zu Nutzern einer Firma: Wer hat die Einladung angenommen, wer ist zugleich der Betreiber? */
  async function accountStates(
    userIds: string[],
  ): Promise<Map<string, { hasPassword: boolean; operatorEmail: string | null }>> {
    if (userIds.length === 0) return new Map();
    const rows = await db()
      .select({
        userId: accounts.userId,
        hasPassword: isNotNull(accounts.passwordHash).mapWith(Boolean),
        operatorEmail: accounts.operatorEmail,
      })
      .from(accounts)
      .where(inArray(accounts.userId, userIds));
    return new Map(rows.map(({ userId, ...state }) => [userId!, state]));
  }

  /** Die E-Mail des Betreibers darf in keiner Firma vergeben werden, sonst wäre der Login doppelt. */
  async function isOperatorEmail(email: string): Promise<boolean> {
    const found = await db()
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.operatorEmail, email));
    return found.length > 0;
  }

  return {
    login,
    session,
    logout,
    revokeAccess,
    createPasswordLink,
    createAccountLink,
    inviteOperator,
    findPasswordLink,
    findForReset,
    redeemPasswordLink,
    changePassword,
    accountStates,
    isOperatorEmail,
  };
}

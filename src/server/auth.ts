import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, inArray, isNotNull, isNull, lt, ne, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import {
  companies,
  credentials,
  loginAttempts,
  operators,
  passwordLinks,
  sessions,
  users,
} from '../db/schema.ts';
import { InputError } from './input.ts';
import { hashPassword, verifyPassword } from './password.ts';
import type { Role } from './permissions.ts';

export interface CurrentUser {
  id: string;
  companyId: string;
  name: string;
  email: string;
  role: Role;
  /** Betreibt CrewStage und darf den zentralen E-Mail-Versand einstellen. */
  isOperator: boolean;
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
      .select({ userId: users.id, active: users.active, hash: credentials.passwordHash })
      .from(users)
      .innerJoin(credentials, eq(credentials.userId, users.id))
      .where(eq(users.email, email));

    const hash = found?.hash ?? (await (decoyHash ??= hashPassword(newToken())));
    const matches = await verifyPassword(input.password, hash);
    if (!found?.active || !matches) return { ok: false, reason: 'wrong' };

    await db()
      .delete(loginAttempts)
      .where(eq(loginAttempts.key, `${email} ${input.address}`));
    await removeExpired();
    return { ok: true, token: await startSession(db(), found.userId) };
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

  async function startSession(tx: Pick<NodePgDatabase, 'insert'>, userId: string): Promise<string> {
    const token = newToken();
    await tx.insert(sessions).values({
      tokenHash: hashToken(token),
      userId,
      expiresAt: new Date(Date.now() + sessionLifetime),
    });
    return token;
  }

  /** Wer gesperrt ist, verliert den Zugang sofort: Der Nutzer wird bei jedem Aufruf neu gelesen. */
  async function currentUser(token: string): Promise<CurrentUser | null> {
    const tokenHash = hashToken(token);
    const [row] = await db()
      .select({
        id: users.id,
        companyId: users.companyId,
        name: users.name,
        email: users.email,
        role: users.role,
        isOperator: isNotNull(operators.userId).mapWith(Boolean),
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .leftJoin(operators, eq(operators.userId, users.id))
      .where(
        and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, sql`now()`), users.active),
      );
    if (!row) return null;

    const { expiresAt, ...user } = row;
    if (expiresAt.getTime() - Date.now() < sessionLifetime - day) {
      await db()
        .update(sessions)
        .set({ expiresAt: new Date(Date.now() + sessionLifetime) })
        .where(eq(sessions.tokenHash, tokenHash));
    }
    return user;
  }

  async function logout(token: string): Promise<void> {
    await db()
      .delete(sessions)
      .where(eq(sessions.tokenHash, hashToken(token)));
  }

  /** Meldet überall ab, auf Wunsch außer auf dem eigenen Gerät. */
  async function endSessions(userId: string, exceptToken?: string): Promise<void> {
    await db()
      .delete(sessions)
      .where(
        and(
          eq(sessions.userId, userId),
          exceptToken ? ne(sessions.tokenHash, hashToken(exceptToken)) : undefined,
        ),
      );
  }

  /** Für gesperrte Nutzer: abmelden und offene Links entwerten. */
  async function revokeAccess(userId: string): Promise<void> {
    await db().delete(passwordLinks).where(eq(passwordLinks.userId, userId));
    await endSessions(userId);
  }

  /** Ein neuer Link macht den vorigen ungültig. */
  async function createPasswordLink(userId: string): Promise<{ token: string; expiresAt: Date }> {
    const [existing] = await db()
      .select({ userId: credentials.userId })
      .from(credentials)
      .where(eq(credentials.userId, userId));
    const days = existing ? resetDays : invitationDays;
    const token = newToken();
    const expiresAt = new Date(Date.now() + days * day);
    const link = { tokenHash: hashToken(token), expiresAt };
    await db()
      .insert(passwordLinks)
      .values({ userId, ...link })
      .onConflictDoUpdate({ target: passwordLinks.userId, set: link });
    return { token, expiresAt };
  }

  async function findPasswordLink(token: string) {
    const [row] = await db()
      .select({
        name: users.name,
        email: users.email,
        company: companies.name,
        isInvitation: isNull(credentials.userId).mapWith(Boolean),
      })
      .from(passwordLinks)
      .innerJoin(users, eq(users.id, passwordLinks.userId))
      .innerJoin(companies, eq(companies.id, users.companyId))
      .leftJoin(credentials, eq(credentials.userId, users.id))
      .where(validLink(token));
    return row ?? null;
  }

  /**
   * Für "Passwort vergessen". Zählt wie ein Anmeldeversuch, damit niemand fremde Postfächer flutet.
   */
  async function findForReset(input: { email: string; address: string }) {
    const email = input.email.trim().toLowerCase();
    if (await isThrottled(email, input.address)) return null;
    const [user] = await db()
      .select({ id: users.id, companyId: users.companyId, name: users.name, email: users.email })
      .from(users)
      .innerJoin(credentials, eq(credentials.userId, users.id))
      .where(and(eq(users.email, email), users.active));
    return user ?? null;
  }

  const validLink = (token: string) =>
    and(
      eq(passwordLinks.tokenHash, hashToken(token)),
      gt(passwordLinks.expiresAt, sql`now()`),
      users.active,
    );

  /** Setzt das Passwort, meldet alle anderen Geräte ab und meldet hier an. */
  async function redeemPasswordLink(token: string, password: string): Promise<string | null> {
    const passwordHash = await hashPassword(password);
    return db().transaction(async (tx) => {
      const [valid] = await tx
        .select({ userId: users.id })
        .from(passwordLinks)
        .innerJoin(users, eq(users.id, passwordLinks.userId))
        .where(validLink(token));
      if (!valid) return null;
      // Nur wer den Link hier löscht, darf weiter: So gilt er auch bei doppeltem Absenden einmal.
      const removed = await tx
        .delete(passwordLinks)
        .where(eq(passwordLinks.tokenHash, hashToken(token)))
        .returning({ userId: passwordLinks.userId });
      if (removed.length === 0) return null;

      await tx
        .insert(credentials)
        .values({ userId: valid.userId, passwordHash })
        .onConflictDoUpdate({
          target: credentials.userId,
          set: { passwordHash, updatedAt: sql`now()` },
        });
      await tx.delete(sessions).where(eq(sessions.userId, valid.userId));
      return startSession(tx, valid.userId);
    });
  }

  async function changePassword(input: {
    userId: string;
    current: string;
    next: string;
    token: string;
  }): Promise<void> {
    const [row] = await db()
      .select({ hash: credentials.passwordHash })
      .from(credentials)
      .where(eq(credentials.userId, input.userId));
    if (!row || !(await verifyPassword(input.current, row.hash))) {
      throw new InputError('current', 'Das ist nicht dein jetziges Passwort.');
    }
    await db()
      .update(credentials)
      .set({ passwordHash: await hashPassword(input.next), updatedAt: sql`now()` })
      .where(eq(credentials.userId, input.userId));
    await endSessions(input.userId, input.token);
  }

  /** Wer von diesen Nutzern hat schon ein Passwort gesetzt, die Einladung also angenommen? */
  async function withPassword(userIds: string[]): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const rows = await db()
      .select({ userId: credentials.userId })
      .from(credentials)
      .where(inArray(credentials.userId, userIds));
    return new Set(rows.map((row) => row.userId));
  }

  async function makeOperator(userId: string): Promise<void> {
    await db().insert(operators).values({ userId }).onConflictDoNothing();
  }

  return {
    login,
    currentUser,
    logout,
    endSessions,
    revokeAccess,
    createPasswordLink,
    findPasswordLink,
    findForReset,
    redeemPasswordLink,
    changePassword,
    withPassword,
    makeOperator,
  };
}

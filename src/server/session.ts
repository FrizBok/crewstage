import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import type { CurrentUser, Operator, Session } from './auth.ts';
import { can, type Permission } from './permissions.ts';
import { auth } from './runtime.ts';

const cookieName = 'crewstage';

export async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(cookieName)?.value;
}

/** Wer angemeldet ist, höchstens einmal je Anfrage aus der Datenbank gelesen. */
export const currentSession = cache(async (): Promise<Session | null> => {
  const token = await sessionToken();
  return token ? auth.session(token) : null;
});

export async function requireSession(): Promise<Session> {
  return (await currentSession()) ?? redirect('/anmelden');
}

/** Für alles, was zu einer Firma gehört. Ein Betreiber ohne eigene Firma landet in seinem Bereich. */
export async function requireUser(): Promise<CurrentUser> {
  return (await requireSession()).user ?? redirect('/betreiber');
}

/** Muss am Anfang jeder Seite und jeder Aktion stehen, die nicht allen offensteht. */
export async function requirePermission(permission: Permission): Promise<CurrentUser> {
  const user = await requireUser();
  return can(user.roles, permission) ? user : notFound();
}

/** Für den Bereich /betreiber, der CrewStage als Ganzes betrifft und keiner Firma gehört. */
export async function requireOperator(): Promise<Operator> {
  return (await requireSession()).operator ?? notFound();
}

export const tenantOf = (user: CurrentUser) => ({ companyId: user.companyId, userId: user.id });

export async function rememberSession(token: string): Promise<void> {
  (await cookies()).set(cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    // Lokal gibt es kein HTTPS. Auf dem Server meldet der Webserver davor, wie die Anfrage kam.
    secure: (await headers()).get('x-forwarded-proto') === 'https',
    path: '/',
    // Das Ende bestimmt die Datenbank; der Browser soll das Cookie nur nicht früher vergessen.
    maxAge: 400 * 24 * 60 * 60,
  });
}

export async function forgetSession(): Promise<void> {
  (await cookies()).delete(cookieName);
}

/** Adresse des Aufrufers. Der Webserver davor trägt sie als letzten Eintrag ein. */
export async function clientAddress(): Promise<string> {
  return (await headers()).get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? 'unbekannt';
}

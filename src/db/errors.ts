import { InputError } from '../server/input.ts';

/** Name der verletzten Regel, wenn PostgreSQL eine Änderung deswegen abgelehnt hat. */
export function violatedConstraint(error: unknown): string | null {
  const cause = error instanceof Error ? error.cause : undefined;
  if (typeof cause !== 'object' || cause === null || !('constraint' in cause)) return null;
  return typeof cause.constraint === 'string' ? cause.constraint : null;
}

/**
 * Macht aus einer verletzten Regel der Datenbank eine Meldung am Feld. Die Datenbank prüft auch dann
 * richtig, wenn zwei Leute gleichzeitig speichern; eine Abfrage vorab könnte das nicht.
 */
export async function explainViolations<T>(
  messages: Record<string, readonly [field: string, message: string]>,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const known = messages[violatedConstraint(error) ?? ''];
    throw known ? new InputError(...known) : error;
  }
}

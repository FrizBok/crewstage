import { InputError } from './input.ts';

export interface FormState {
  /** Meldungen je Feld; "form" gilt für das ganze Formular. */
  errors?: Record<string, string>;
  /** Eingaben, die nach einem Fehler stehen bleiben. Passwörter gehören nie dazu. */
  values?: Record<string, string>;
  /** Bestätigung nach Erfolg. */
  done?: string;
}

/** Führt eine Aktion aus und macht aus einer falschen Eingabe Meldungen am Formular. */
export async function handleForm<T extends FormState>(
  data: FormData,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    // Alle Angaben in T sind freiwillig, eine reine Fehlermeldung ist also immer ein gültiges T.
    return { errors: { [error.field]: error.message }, values: textValues(data) } as T;
  }
}

function textValues(data: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [name, value] of data) {
    const isSecret = name === 'password' || name === 'current' || name === 'next';
    if (typeof value === 'string' && !name.startsWith('$') && !isSecret) values[name] = value;
  }
  return values;
}

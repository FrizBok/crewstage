'use server';

import { refresh } from 'next/cache';
import { type FormState, handleForm } from '../../../server/form.ts';
import { backup } from '../../../server/runtime.ts';
import { requireOperator } from '../../../server/session.ts';

export async function createBackup(_: FormState, data: FormData): Promise<FormState> {
  await requireOperator();
  return handleForm<FormState>(data, async () => {
    // Läuft nach der Antwort weiter und fängt seine Fehler selbst ab.
    void backup.start({ password: data.get('password'), repeat: data.get('repeat') });
    refresh();
    return {};
  });
}

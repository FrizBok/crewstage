'use server';

import { refresh } from 'next/cache';
import { InputError } from '../../../../../server/input.ts';
import { labelTemplates } from '../../../../../server/runtime.ts';
import { requirePermission } from '../../../../../server/session.ts';
import type { NewIds, SetupChanges } from '../../../../../server/stock/label-templates.ts';

export type SaveResult = { ids: NewIds; error?: undefined } | { error: string };

export async function saveSetup(changes: SetupChanges): Promise<SaveResult> {
  const user = await requirePermission('stock:manage');
  try {
    const ids = await labelTemplates.save(user, changes);
    // Auch die Druckseite soll beim Zurückgehen den neuen Stand zeigen.
    refresh();
    return { ids };
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    return { error: error.message };
  }
}

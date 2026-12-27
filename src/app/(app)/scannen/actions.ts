'use server';

import { redirect } from 'next/navigation';
import { type FormState, handleForm } from '../../../server/form.ts';
import { InputError } from '../../../server/input.ts';
import { lookup } from '../../../server/runtime.ts';
import { requirePermission } from '../../../server/session.ts';
import { stockPath } from '../../../server/stock/paths.ts';

/** Öffnet, was gescannt oder eingetippt wurde. */
export async function openItem(_: FormState, data: FormData): Promise<FormState> {
  const user = await requirePermission('stock:read');
  let path = '';
  const state = await handleForm<FormState>(data, async () => {
    const found = await lookup.find(user, String(data.get('text') ?? ''));
    if (!found) {
      throw new InputError(
        'text',
        'Dazu gibt es in eurem Lager nichts. Prüf die Nummer auf dem Etikett.',
      );
    }
    path = stockPath(found);
    return {};
  });
  if (path) redirect(path);
  return state;
}

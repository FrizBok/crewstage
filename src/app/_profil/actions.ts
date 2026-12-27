'use server';

import { type FormState, handleForm } from '../../server/form.ts';
import { checkNewPassword } from '../../server/password.ts';
import { auth } from '../../server/runtime.ts';
import { requireSession, sessionToken } from '../../server/session.ts';

export async function changePassword(_: FormState, data: FormData): Promise<FormState> {
  const { accountId } = await requireSession();
  return handleForm(data, async () => {
    await auth.changePassword({
      accountId,
      current: String(data.get('current') ?? ''),
      next: checkNewPassword('next', data.get('next')),
      token: (await sessionToken())!,
    });
    return { done: 'Passwort geändert' };
  });
}

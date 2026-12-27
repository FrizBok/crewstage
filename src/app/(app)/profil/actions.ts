'use server';

import { type FormState, handleForm } from '../../../server/form.ts';
import { checkNewPassword } from '../../../server/password.ts';
import { auth } from '../../../server/runtime.ts';
import { requireUser, sessionToken } from '../../../server/session.ts';

export async function changePassword(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser();
  return handleForm(data, async () => {
    await auth.changePassword({
      userId: user.id,
      current: String(data.get('current') ?? ''),
      next: checkNewPassword('next', data.get('next')),
      token: (await sessionToken())!,
    });
    return { done: 'Passwort geändert' };
  });
}

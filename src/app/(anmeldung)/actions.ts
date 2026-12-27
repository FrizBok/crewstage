'use server';

import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { passwordLinkUrl } from '../../server/base-url.ts';
import { type FormState, handleForm } from '../../server/form.ts';
import { emailAddress, InputError } from '../../server/input.ts';
import { resetMail } from '../../server/mail-texts.ts';
import { checkNewPassword } from '../../server/password.ts';
import { auth, mail } from '../../server/runtime.ts';
import {
  clientAddress,
  forgetSession,
  rememberSession,
  sessionToken,
} from '../../server/session.ts';

export async function login(_: FormState, data: FormData): Promise<FormState> {
  const state = await handleForm<FormState>(data, async () => {
    const result = await auth.login({
      email: String(data.get('email') ?? ''),
      // Mehr nimmt auch das Festlegen des Passworts nicht an.
      password: String(data.get('password') ?? '').slice(0, 1000),
      address: await clientAddress(),
    });
    if (!result.ok) {
      throw new InputError(
        'form',
        result.reason === 'throttled'
          ? 'Zu viele Versuche. Warte eine Viertelstunde oder lass dir einen neuen Link geben.'
          : 'E-Mail oder Passwort stimmt nicht.',
      );
    }
    await rememberSession(result.token);
    return {};
  });
  if (state.errors) return state;
  redirect('/');
}

export async function logout(): Promise<void> {
  const token = await sessionToken();
  if (token) await auth.logout(token);
  await forgetSession();
  redirect('/anmelden');
}

export async function requestReset(_: FormState, data: FormData): Promise<FormState> {
  return handleForm(data, async () => {
    const email = emailAddress('email', data.get('email'));
    const address = await clientAddress();
    // Erst nach der Antwort, damit deren Dauer nicht verrät, ob es den Zugang gibt.
    after(async () => {
      const user = await auth.findForReset({ email, address });
      if (!user) return;
      if (!(await mail.system.settings())) return;
      const { token, days } = await auth.createPasswordLink(user.id);
      await mail.system.send(
        resetMail({ to: user.email, name: user.name, link: passwordLinkUrl(token), days }),
      );
    });
    return { done: email };
  });
}

export async function setPassword(token: string, _: FormState, data: FormData): Promise<FormState> {
  const state = await handleForm<FormState>(data, async () => {
    const password = checkNewPassword('password', data.get('password'));
    const session = await auth.redeemPasswordLink(token, password);
    if (!session)
      throw new InputError('form', 'Der Link gilt nicht mehr. Lass dir einen neuen geben.');
    await rememberSession(session);
    return {};
  });
  if (state.errors) return state;
  redirect('/');
}

import type { FormState } from './form.ts';
import { InputError } from './input.ts';
import type { CurrentUser } from './auth.ts';
import { imprint } from './account-mails.ts';
import { formatDateTime, renderMail } from './mail-templates.ts';
import { type Mail, MailError, type SmtpAccess, type SmtpInput } from './smtp.ts';

export const smtpInput = (data: FormData): SmtpInput => ({
  host: data.get('host'),
  port: data.get('port'),
  security: data.get('security'),
  username: data.get('username'),
  password: data.get('password'),
  fromName: data.get('fromName'),
  fromAddress: data.get('fromAddress'),
});

/** Schickt die Test-Mail an den, der sie auslöst, und zeigt am Formular, falls sie nicht rausging. */
export async function sendTestMail(
  user: CurrentUser,
  access: SmtpAccess | null,
  send: (mail: Mail) => Promise<boolean>,
): Promise<FormState> {
  if (!access)
    throw new InputError('form', 'Der Versand von CrewStage ist noch nicht eingerichtet.');
  const content = await renderMail('test-mail', {
    ausgeloest_von: user.name,
    absender_adresse: access.fromAddress,
    smtp_server: access.host,
    gesendet_am: formatDateTime(new Date()),
    betreiber_angaben: await imprint(),
  });
  try {
    await send({ to: user.email, ...content });
  } catch (error) {
    if (error instanceof MailError) throw new InputError('form', error.message);
    throw error;
  }
  return { done: 'Test-Mail verschickt' };
}

import type { FormState } from './form.ts';
import { InputError } from './input.ts';
import { MailError, type SmtpInput } from './smtp.ts';

export const smtpInput = (data: FormData): SmtpInput => ({
  host: data.get('host'),
  port: data.get('port'),
  security: data.get('security'),
  username: data.get('username'),
  password: data.get('password'),
  fromName: data.get('fromName'),
  fromAddress: data.get('fromAddress'),
});

/** Zeigt am Formular, warum eine Test-Mail nicht rausging. */
export async function runTest(send: () => Promise<boolean>): Promise<FormState> {
  try {
    if (await send()) return { done: 'Test-Mail verschickt' };
  } catch (error) {
    if (error instanceof MailError) throw new InputError('form', error.message);
    throw error;
  }
  throw new InputError('form', 'Der Versand von CrewStage ist noch nicht eingerichtet.');
}

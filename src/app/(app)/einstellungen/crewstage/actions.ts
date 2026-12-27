'use server';

import { refresh } from 'next/cache';
import { type FormState, handleForm } from '../../../../server/form.ts';
import { mail } from '../../../../server/runtime.ts';
import { requireOperator } from '../../../../server/session.ts';
import { sendTestMail, smtpInput } from '../../../../server/smtp-form.ts';

export async function saveSystemMail(_: FormState, data: FormData): Promise<FormState> {
  await requireOperator();
  return handleForm<FormState>(data, async () => {
    await mail.system.save({ ...smtpInput(data), imprint: data.get('imprint') });
    refresh();
    return { done: 'Gespeichert' };
  });
}

export async function sendSystemTest(_: FormState, data: FormData): Promise<FormState> {
  const operator = await requireOperator();
  return handleForm(data, async () =>
    sendTestMail(operator, await mail.system.settings(), (message) => mail.system.send(message)),
  );
}

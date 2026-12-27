'use server';

import { refresh } from 'next/cache';
import { type FormState, handleForm } from '../../../../server/form.ts';
import { testMail } from '../../../../server/mail-texts.ts';
import { company, mail } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';
import { runTest, smtpInput } from '../../../../server/smtp-form.ts';

export async function saveOwnMailbox(_: FormState, data: FormData): Promise<FormState> {
  const chef = await requirePermission('mail:manage');
  return handleForm<FormState>(data, async () => {
    await mail.company.useOwn(tenantOf(chef), smtpInput(data));
    refresh();
    return { done: 'Gespeichert' };
  });
}

export async function sendViaCrewStage(): Promise<void> {
  const chef = await requirePermission('mail:manage');
  await mail.company.useCrewStage(tenantOf(chef));
  refresh();
}

export async function sendTest(_: FormState, data: FormData): Promise<FormState> {
  const chef = await requirePermission('mail:manage');
  const tenant = tenantOf(chef);
  return handleForm(data, async () => {
    const { name } = await company.get(tenant);
    return runTest(() => mail.company.send(tenant, testMail(chef.email, name)));
  });
}

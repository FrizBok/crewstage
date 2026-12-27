'use server';

import { refresh } from 'next/cache';
import { passwordLinkUrl } from '../../../../server/base-url.ts';
import type { CurrentUser } from '../../../../server/auth.ts';
import { type FormState, handleForm } from '../../../../server/form.ts';
import { MailError } from '../../../../server/smtp.ts';
import { invitationMail, resetMail } from '../../../../server/mail-texts.ts';
import { company, mail, team } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';

export interface LinkState extends FormState {
  link?: { token: string; days: number; name: string; delivery: 'mail' | 'manual' | 'failed' };
}

const formInput = (data: FormData) => ({
  name: data.get('name'),
  email: data.get('email'),
  role: data.get('role'),
});

export async function invite(_: LinkState, data: FormData): Promise<LinkState> {
  const chef = await requirePermission('users:manage');
  return handleForm<LinkState>(data, async () => {
    const { id, token, days } = await team.invite(chef, formInput(data));
    return { link: await deliver(chef, id, token, days) };
  });
}

export async function createLink(id: string, _: LinkState, data: FormData): Promise<LinkState> {
  const chef = await requirePermission('users:manage');
  return handleForm<LinkState>(data, async () => {
    const { token, days } = await team.createPasswordLink(chef, id);
    return { link: await deliver(chef, id, token, days) };
  });
}

export async function updateUser(id: string, _: FormState, data: FormData): Promise<FormState> {
  const chef = await requirePermission('users:manage');
  return handleForm(data, async () => {
    await team.update(chef, id, formInput(data));
    refresh();
    return { done: 'Gespeichert' };
  });
}

export async function setActive(
  id: string,
  active: boolean,
  _: FormState,
  data: FormData,
): Promise<FormState> {
  const chef = await requirePermission('users:manage');
  return handleForm(data, async () => {
    await team.setActive(chef, id, active);
    refresh();
    return {};
  });
}

/** Schickt den Link per E-Mail, wenn der Versand von CrewStage eingerichtet ist. Anzeigen lässt er sich immer. */
async function deliver(
  chef: CurrentUser,
  id: string,
  token: string,
  days: number,
): Promise<LinkState['link']> {
  const [members, own] = await Promise.all([team.list(chef), company.get(tenantOf(chef))]);
  const member = members.find((candidate) => candidate.id === id)!;
  const content = { to: member.email, name: member.name, link: passwordLinkUrl(token), days };
  const message =
    member.status === 'invited'
      ? invitationMail({ ...content, company: own.name })
      : resetMail(content);
  const result = { token, days, name: member.name };
  try {
    return { ...result, delivery: (await mail.system.send(message)) ? 'mail' : 'manual' };
  } catch (error) {
    if (!(error instanceof MailError)) throw error;
    console.error('Einladung nicht verschickt:', error.message);
    return { ...result, delivery: 'failed' };
  }
}

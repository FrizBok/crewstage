'use server';

import { refresh } from 'next/cache';
import { sendInvitation, sendReset } from '../../../../server/account-mails.ts';
import type { CurrentUser } from '../../../../server/auth.ts';
import { type FormState, handleForm } from '../../../../server/form.ts';
import { formatDateTime } from '../../../../server/mail-templates.ts';
import { MailError } from '../../../../server/smtp.ts';
import { team } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';

export interface LinkState extends FormState {
  link?: {
    token: string;
    validUntil: string;
    name: string;
    delivery: 'mail' | 'manual' | 'failed';
  };
}

const formInput = (data: FormData) => ({
  name: data.get('name'),
  email: data.get('email'),
  role: data.get('role'),
});

export async function invite(_: LinkState, data: FormData): Promise<LinkState> {
  const chef = await requirePermission('users:manage');
  return handleForm<LinkState>(data, async () => {
    const { id, ...link } = await team.invite(chef, formInput(data));
    return { link: await deliver(chef, id, link) };
  });
}

export async function createLink(id: string, _: LinkState, data: FormData): Promise<LinkState> {
  const chef = await requirePermission('users:manage');
  return handleForm<LinkState>(data, async () => {
    return { link: await deliver(chef, id, await team.createPasswordLink(chef, id)) };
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
  link: { token: string; expiresAt: Date },
): Promise<LinkState['link']> {
  const member = (await team.list(chef)).find((candidate) => candidate.id === id)!;
  const shown = {
    token: link.token,
    validUntil: formatDateTime(link.expiresAt),
    name: member.name,
  };
  try {
    const isSent =
      member.status === 'invited'
        ? await sendInvitation(chef, member, link)
        : await sendReset(member, link);
    return { ...shown, delivery: isSent ? 'mail' : 'manual' };
  } catch (error) {
    if (!(error instanceof MailError)) throw error;
    console.error('Link nicht verschickt:', error.message);
    return { ...shown, delivery: 'failed' };
  }
}

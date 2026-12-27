'use server';

import { refresh } from 'next/cache';
import {
  type LinkState,
  sendInvitation,
  sendReset,
  share,
} from '../../../../server/account-mails.ts';
import type { CurrentUser } from '../../../../server/auth.ts';
import { type FormState, handleForm } from '../../../../server/form.ts';
import { team } from '../../../../server/runtime.ts';
import { requirePermission } from '../../../../server/session.ts';

const formInput = (data: FormData) => ({
  name: data.get('name'),
  email: data.get('email'),
  roles: data.getAll('roles'),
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

async function deliver(
  chef: CurrentUser,
  id: string,
  link: { token: string; expiresAt: Date },
): Promise<LinkState['link']> {
  const member = (await team.list(chef)).find((candidate) => candidate.id === id)!;
  return share(member.name, link, () =>
    member.status === 'invited' ? sendInvitation(chef, member, link) : sendReset(member, link),
  );
}

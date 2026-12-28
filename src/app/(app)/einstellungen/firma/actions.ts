'use server';

import { refresh } from 'next/cache';
import { type FormState, handleForm } from '../../../../server/form.ts';
import { InputError } from '../../../../server/input.ts';
import { company, files } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';

export async function saveCompany(_: FormState, data: FormData): Promise<FormState> {
  const chef = await requirePermission('company:update');
  return handleForm(data, async () => {
    await company.update(tenantOf(chef), {
      name: data.get('name'),
      street: data.get('street'),
      postalCode: data.get('postalCode'),
      city: data.get('city'),
      email: data.get('email'),
      phone: data.get('phone'),
      shortCode: data.get('shortCode'),
      tagPattern: data.get('tagPattern'),
      taxation: data.get('taxation'),
    });
    refresh();
    return { done: 'Gespeichert' };
  });
}

export async function saveLogo(_: FormState, data: FormData): Promise<FormState> {
  const chef = await requirePermission('company:update');
  return handleForm(data, async () => {
    const file = data.get('logo');
    if (!(file instanceof File) || file.size === 0)
      throw new InputError('logo', 'Wähl ein Bild aus.');
    await files.setLogo(tenantOf(chef), {
      name: file.name,
      content: new Uint8Array(await file.arrayBuffer()),
    });
    refresh();
    return { done: 'Logo gespeichert' };
  });
}

export async function removeLogo(): Promise<void> {
  const chef = await requirePermission('company:update');
  await files.setLogo(tenantOf(chef), null);
  refresh();
}

'use server';

import { refresh } from 'next/cache';
import { type FormState, handleForm } from '../../../../server/form.ts';
import { company, numbers } from '../../../../server/runtime.ts';
import { requirePermission, tenantOf } from '../../../../server/session.ts';

export async function saveLegal(_: FormState, data: FormData): Promise<FormState> {
  const chef = await requirePermission('company:update');
  return handleForm(data, async () => {
    await company.updateLegal(tenantOf(chef), {
      owners: data.get('owners'),
      registerEntry: data.get('registerEntry'),
      taxNumber: data.get('taxNumber'),
      vatId: data.get('vatId'),
      website: data.get('website'),
      bankName: data.get('bankName'),
      iban: data.get('iban'),
      bic: data.get('bic'),
    });
    refresh();
    return { done: 'Gespeichert' };
  });
}

export async function saveNumbers(_: FormState, data: FormData): Promise<FormState> {
  const chef = await requirePermission('templates:manage');
  const range = (kind: string) => ({
    pattern: data.get(`${kind}Pattern`),
    startNumber: data.get(`${kind}Start`),
  });
  return handleForm(data, async () => {
    await numbers.save(chef, {
      quote: range('quote'),
      confirmation: range('confirmation'),
      delivery: range('delivery'),
    });
    refresh();
    return { done: 'Gespeichert' };
  });
}

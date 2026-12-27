'use server';

import { redirect } from 'next/navigation';
import { type LinkState, sendCompanyInvitation, share } from '../../../server/account-mails.ts';
import { type FormState, handleForm } from '../../../server/form.ts';
import { companies } from '../../../server/runtime.ts';
import { requireOperator } from '../../../server/session.ts';

export async function createCompany(_: LinkState, data: FormData): Promise<LinkState> {
  const operator = await requireOperator();
  return handleForm<LinkState>(data, async () => {
    const created = await companies.create(operator, {
      company: data.get('company'),
      name: data.get('name'),
      email: data.get('email'),
    });
    return {
      link: await share(created.chef.name, created, () => sendCompanyInvitation(operator, created)),
    };
  });
}

export async function createOwnCompany(_: FormState, data: FormData): Promise<FormState> {
  const operator = await requireOperator();
  const state = await handleForm<FormState>(data, async () => {
    await companies.createOwn(operator, { company: data.get('company') });
    return {};
  });
  if (state.errors) return state;
  redirect('/');
}

export async function renewInvitation(
  id: string,
  _: LinkState,
  data: FormData,
): Promise<LinkState> {
  const operator = await requireOperator();
  return handleForm<LinkState>(data, async () => {
    const company = await companies.renewInvitation(operator, id);
    return {
      link: await share(company.chef.name, company, () => sendCompanyInvitation(operator, company)),
    };
  });
}

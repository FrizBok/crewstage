import { companies, taxation } from '../db/schema.ts';
import type { createWithTenant, TenantContext } from '../db/tenant.ts';
import { emailAddress, InputError, optionalText, requiredText } from './input.ts';
import { shortCodeOf } from './stock/tags.ts';

export type CompanyInput = Record<
  'name' | 'street' | 'postalCode' | 'city' | 'email' | 'phone' | 'shortCode' | 'taxation',
  unknown
>;

export function createCompanyService({
  withTenant,
}: {
  withTenant: ReturnType<typeof createWithTenant>;
}) {
  async function get(tenant: TenantContext) {
    const [company] = await withTenant(tenant, (tx) => tx.select().from(companies));
    if (!company) throw new Error('Die eigene Firma fehlt');
    return company;
  }

  async function update(tenant: TenantContext, input: CompanyInput): Promise<void> {
    const values = {
      name: requiredText('name', input.name, 'Trag den Namen der Firma ein.'),
      street: optionalText('street', input.street),
      postalCode: optionalText('postalCode', input.postalCode, 20),
      city: optionalText('city', input.city),
      email: input.email ? emailAddress('email', input.email) : '',
      phone: optionalText('phone', input.phone, 40),
      shortCode: shortCodeOf('shortCode', input.shortCode),
      taxation: chosenTaxation(input.taxation),
    };
    await withTenant(tenant, (tx) => tx.update(companies).set(values));
  }

  return { get, update };
}

function chosenTaxation(value: unknown) {
  const chosen = taxation.enumValues.find((one) => one === value);
  if (!chosen) throw new InputError('taxation', 'Wähl eine Besteuerung aus.');
  return chosen;
}

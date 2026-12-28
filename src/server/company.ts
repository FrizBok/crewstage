import { companies, taxation } from '../db/schema.ts';
import type { createWithTenant, TenantContext } from '../db/tenant.ts';
import { emailAddress, InputError, optionalText, requiredText } from './input.ts';
import { cleanTagPattern, tagPatternProblem } from './stock/tag-pattern.ts';
import { shortCodeOf } from './stock/tags.ts';

export type CompanyInput = Record<
  'name' | 'street' | 'postalCode' | 'city' | 'email' | 'phone' | 'shortCode' | 'taxation',
  unknown
> & {
  /** Fehlt es, bleibt das Muster, wie es ist. */
  tagPattern?: unknown;
};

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
    const shortCode = shortCodeOf('shortCode', input.shortCode);
    const values = {
      name: requiredText('name', input.name, 'Trag den Namen der Firma ein.'),
      street: optionalText('street', input.street),
      postalCode: optionalText('postalCode', input.postalCode, 20),
      city: optionalText('city', input.city),
      email: input.email ? emailAddress('email', input.email) : '',
      phone: optionalText('phone', input.phone, 40),
      shortCode,
      ...(input.tagPattern !== undefined && {
        tagPattern: checkedTagPattern(input.tagPattern, shortCode),
      }),
      taxation: chosenTaxation(input.taxation),
    };
    await withTenant(tenant, (tx) => tx.update(companies).set(values));
  }

  /** Was nur auf Belegen steht. */
  async function updateLegal(tenant: TenantContext, input: LegalInput): Promise<void> {
    const values = {
      owners: optionalText('owners', input.owners),
      registerEntry: optionalText('registerEntry', input.registerEntry),
      taxNumber: optionalText('taxNumber', input.taxNumber, 40),
      vatId: optionalText('vatId', input.vatId, 20),
      website: optionalText('website', input.website, 100),
      bankName: optionalText('bankName', input.bankName, 100),
      iban: checkedIban('iban', input.iban),
      bic: optionalText('bic', input.bic, 11).toUpperCase(),
    };
    await withTenant(tenant, (tx) => tx.update(companies).set(values));
  }

  return { get, update, updateLegal };
}

function checkedTagPattern(value: unknown, shortCode: string): string {
  const pattern = cleanTagPattern(optionalText('tagPattern', value));
  const problem = tagPatternProblem(pattern, shortCode);
  if (problem) throw new InputError('tagPattern', problem);
  return pattern;
}

export type LegalInput = Record<
  'owners' | 'registerEntry' | 'taxNumber' | 'vatId' | 'website' | 'bankName' | 'iban' | 'bic',
  unknown
>;

/** In Vierergruppen. Die Prüfziffer fängt Zahlendreher ab, bevor Kunden falsch überweisen. */
function checkedIban(field: string, value: unknown): string {
  const iban = optionalText(field, value, 60).replace(/\s/g, '').toUpperCase();
  if (!iban) return '';
  const digits = [...iban.slice(4), ...iban.slice(0, 4)]
    .map((char) => Number.parseInt(char, 36))
    .join('');
  const isValid = /^[A-Z]{2}\d{2}[A-Z\d]{11,30}$/.test(iban) && BigInt(digits) % 97n === 1n;
  if (!isValid) throw new InputError(field, 'Diese IBAN stimmt nicht. Prüf die Ziffern.');
  return iban.replace(/.{4}(?=.)/g, '$& ');
}

function chosenTaxation(value: unknown) {
  const chosen = taxation.enumValues.find((one) => one === value);
  if (!chosen) throw new InputError('taxation', 'Wähl eine Besteuerung aus.');
  return chosen;
}

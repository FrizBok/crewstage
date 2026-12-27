import { asc, eq, ilike, or, sql } from 'drizzle-orm';
import { explainViolations } from '../../db/errors.ts';
import { customers } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { emailAddress, InputError, optionalText, requiredText } from '../input.ts';
import { type Actor, gone, isId, type StockOptions, tenantOf } from '../stock/shared.ts';

type CustomerInput = Partial<
  Record<
    'name' | 'contact' | 'email' | 'phone' | 'street' | 'postalCode' | 'city' | 'note',
    unknown
  >
>;

/** Wert im Auswahlfeld für einen Kunden, der mit dem Auftrag zusammen entsteht. */
export const newCustomerValue = 'neu';

export const customerViolations = {
  customers_name_unique: ['name', 'Diesen Kunden gibt es schon.'],
} as const;

/** Für LIKE: Platzhalter der Datenbank sind in der Suche gewöhnliche Zeichen. */
export const containing = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

export function createCustomerService({ withTenant }: StockOptions) {
  async function list(actor: Actor, search = '') {
    const pattern = containing(search.trim());
    return withTenant(tenantOf(actor), (tx) =>
      tx
        .select()
        .from(customers)
        .where(
          search.trim()
            ? or(
                ilike(customers.name, pattern),
                ilike(customers.contact, pattern),
                ilike(customers.city, pattern),
              )
            : undefined,
        )
        .orderBy(asc(sql`lower(${customers.name})`)),
    );
  }

  async function get(actor: Actor, id: string) {
    if (!isId(id)) return null;
    const [row] = await withTenant(tenantOf(actor), (tx) =>
      tx.select().from(customers).where(eq(customers.id, id)),
    );
    return row ?? null;
  }

  async function create(actor: Actor, input: CustomerInput): Promise<string> {
    const values = checked(input);
    return explainViolations(customerViolations, () =>
      withTenant(tenantOf(actor), async (tx) => {
        const [created] = await tx
          .insert(customers)
          .values({ companyId: actor.companyId, ...values })
          .returning({ id: customers.id });
        return created!.id;
      }),
    );
  }

  async function update(actor: Actor, id: string, input: CustomerInput): Promise<void> {
    const values = checked(input);
    const { rowCount } = await explainViolations(customerViolations, () =>
      withTenant(tenantOf(actor), (tx) =>
        tx.update(customers).set(values).where(eq(customers.id, id)),
      ),
    );
    if (!rowCount) throw gone();
  }

  async function remove(actor: Actor, id: string): Promise<void> {
    await explainViolations(
      { orders_customer_fk: ['form', 'Zu diesem Kunden gibt es Aufträge.'] },
      () => withTenant(tenantOf(actor), (tx) => tx.delete(customers).where(eq(customers.id, id))),
    );
  }

  return { list, get, create, update, remove };
}

/** Der Kunde aus dem Auftragsformular: keiner, ein vorhandener oder ein neuer, der dabei entsteht. */
export async function chosenCustomer(
  tx: TenantTransaction,
  companyId: string,
  { customerId, newCustomer }: Partial<Record<'customerId' | 'newCustomer', unknown>>,
): Promise<string | null> {
  if (!customerId) return null;
  if (customerId !== newCustomerValue) {
    if (!isId(customerId)) throw new InputError('customerId', 'Wähl einen Kunden aus der Liste.');
    return customerId;
  }
  const name = requiredText('newCustomer', newCustomer, 'Trag den Namen des Kunden ein.');
  const [existing] = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(eq(sql`lower(${customers.name})`, sql`lower(${name})`));
  if (existing) return existing.id;
  const [created] = await tx
    .insert(customers)
    .values({ companyId, name })
    .returning({ id: customers.id });
  return created!.id;
}

function checked(input: CustomerInput) {
  return {
    name: requiredText('name', input.name, 'Trag den Namen des Kunden ein.'),
    contact: optionalText('contact', input.contact),
    email: optionalText('email', input.email) && emailAddress('email', input.email),
    phone: optionalText('phone', input.phone),
    street: optionalText('street', input.street),
    postalCode: optionalText('postalCode', input.postalCode),
    city: optionalText('city', input.city),
    note: optionalText('note', input.note, 2000),
  };
}

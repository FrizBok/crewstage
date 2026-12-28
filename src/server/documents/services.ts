import { eq } from 'drizzle-orm';
import { explainViolations } from '../../db/errors.ts';
import { serviceUnit, services } from '../../db/schema.ts';
import { InputError, optionalText, requiredText } from '../input.ts';
import { euroCents } from '../stock/amounts.ts';
import { type Actor, ascByName, gone, isId, type StockOptions, tenantOf } from '../stock/shared.ts';

export type Service = typeof services.$inferSelect;
export type ServiceInput = Partial<Record<'name' | 'description' | 'unit' | 'price', unknown>>;

const violations = { services_name_unique: ['name', 'Diese Leistung gibt es schon.'] } as const;

/** Die Preisliste. Belege übernehmen Name und Preis, spätere Änderungen hier ändern sie nicht. */
export function createServiceService({ withTenant }: StockOptions) {
  const list = (actor: Actor): Promise<Service[]> =>
    withTenant(tenantOf(actor), (tx) =>
      tx.select().from(services).orderBy(ascByName(services.name)),
    );

  async function get(actor: Actor, id: string): Promise<Service | null> {
    if (!isId(id)) return null;
    const [row] = await withTenant(tenantOf(actor), (tx) =>
      tx.select().from(services).where(eq(services.id, id)),
    );
    return row ?? null;
  }

  async function create(actor: Actor, input: ServiceInput): Promise<string> {
    const values = checked(input);
    return explainViolations(violations, () =>
      withTenant(tenantOf(actor), async (tx) => {
        const [created] = await tx
          .insert(services)
          .values({ companyId: actor.companyId, ...values })
          .returning({ id: services.id });
        return created!.id;
      }),
    );
  }

  async function update(actor: Actor, id: string, input: ServiceInput): Promise<void> {
    if (!isId(id)) throw gone();
    const values = checked(input);
    const { rowCount } = await explainViolations(violations, () =>
      withTenant(tenantOf(actor), (tx) =>
        tx.update(services).set(values).where(eq(services.id, id)),
      ),
    );
    if (!rowCount) throw gone();
  }

  async function remove(actor: Actor, id: string): Promise<void> {
    if (!isId(id)) return;
    await withTenant(tenantOf(actor), (tx) => tx.delete(services).where(eq(services.id, id)));
  }

  return { list, get, create, update, remove };
}

function checked(input: ServiceInput) {
  const unit = serviceUnit.enumValues.find((one) => one === input.unit);
  if (!unit) throw new InputError('unit', 'Wähl eine Einheit.');
  const priceCents = euroCents('price', input.price);
  if (priceCents === null) throw new InputError('price', 'Trag einen Preis ein.');
  return {
    name: requiredText('name', input.name, 'Trag einen Namen ein.'),
    description: optionalText('description', input.description, 2000),
    unit,
    priceCents,
  };
}

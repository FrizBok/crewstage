import { asc, count, eq, sql } from 'drizzle-orm';
import { explainViolations } from '../../db/errors.ts';
import { articles, categories, locations } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { InputError, requiredText } from '../input.ts';
import { wholeNumber } from './amounts.ts';
import { shortCodeOf } from './tags.ts';
import { type Actor, byName, gone, isId, type StockOptions, tenantOf } from './shared.ts';

export interface Location {
  id: string;
  name: string;
  parentId: string | null;
  /** Vom größten zum kleinsten Ort: „Halle 1, Regal A3“. */
  path: string;
}

/** Wert im Auswahlfeld für einen Ort, der mit dem Formular zusammen entsteht. */
export const newLocationValue = 'neu';

export type LocationInput = Partial<
  Record<'locationId' | 'newLocation' | 'newLocationParent', unknown>
>;

const locationViolations = {
  locations_name_unique: ['name', 'Diesen Ort gibt es dort schon.'],
  locations_parent_fk: ['form', 'Darin liegen noch andere Orte. Räum sie zuerst um.'],
  articles_location_fk: ['form', 'Hier liegt noch Material. Räum es zuerst um.'],
  devices_location_fk: ['form', 'Hier liegen noch Geräte. Räum sie zuerst um.'],
  cases_location_fk: ['form', 'Hier stehen noch Cases. Räum sie zuerst um.'],
} as const;

export async function loadLocations(tx: TenantTransaction): Promise<Location[]> {
  const rows = await tx
    .select({ id: locations.id, name: locations.name, parentId: locations.parentId })
    .from(locations);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const pathOf = ({ name, parentId }: (typeof rows)[number]): string => {
    const parent = parentId && byId.get(parentId);
    return parent ? `${pathOf(parent)}, ${name}` : name;
  };
  return rows.map((row) => ({ ...row, path: pathOf(row) })).sort((a, b) => byName(a.path, b.path));
}

export const pathsById = async (tx: TenantTransaction) =>
  new Map((await loadLocations(tx)).map(({ id, path }) => [id, path]));

/** Der Ort aus einem Formular: keiner, ein vorhandener oder ein neuer, der dabei angelegt wird. */
export async function chosenLocation(
  tx: TenantTransaction,
  companyId: string,
  input: LocationInput,
): Promise<string | null> {
  if (input.locationId !== newLocationValue) return existingOrNone('locationId', input.locationId);
  const name = requiredText('newLocation', input.newLocation, 'Trag den Namen des Orts ein.');
  const parentId = existingOrNone('newLocationParent', input.newLocationParent);
  const siblings = (await loadLocations(tx)).filter((one) => one.parentId === parentId);
  const existing = siblings.find((one) => one.name.toLowerCase() === name.toLowerCase());
  return existing?.id ?? (await insertLocation(tx, { companyId, name, parentId }));
}

function existingOrNone(field: string, value: unknown): string | null {
  if (!value) return null;
  if (!isId(value)) throw new InputError(field, 'Wähl einen Ort aus der Liste.');
  return value;
}

async function insertLocation(
  tx: TenantTransaction,
  values: { companyId: string; name: string; parentId: string | null },
): Promise<string> {
  const [created] = await tx.insert(locations).values(values).returning({ id: locations.id });
  return created!.id;
}

export function createLocationService({ withTenant }: StockOptions) {
  const list = (actor: Actor) => withTenant(tenantOf(actor), loadLocations);

  const checked = (input: Record<'name' | 'parentId', unknown>) => ({
    name: requiredText('name', input.name, 'Trag den Namen des Orts ein.'),
    parentId: existingOrNone('parentId', input.parentId),
  });

  async function create(actor: Actor, input: Record<'name' | 'parentId', unknown>) {
    const values = checked(input);
    return explainViolations(
      {
        ...locationViolations,
        locations_parent_fk: ['parentId', 'Diesen Ort gibt es nicht mehr.'],
      },
      () =>
        withTenant(tenantOf(actor), (tx) =>
          insertLocation(tx, { companyId: actor.companyId, ...values }),
        ),
    );
  }

  async function update(actor: Actor, id: string, input: Record<'name' | 'parentId', unknown>) {
    const values = checked(input);
    await explainViolations(locationViolations, () =>
      withTenant(tenantOf(actor), async (tx) => {
        // Alle Orte sperren: Zwei gleichzeitige Umzüge könnten sonst zusammen einen Kreis ergeben.
        const all = await tx.select().from(locations).orderBy(asc(locations.id)).for('update');
        const parentOf = new Map(all.map((one) => [one.id, one.parentId]));
        if (!parentOf.has(id)) throw gone();
        for (let above = values.parentId; above; above = parentOf.get(above) ?? null) {
          if (above === id) {
            throw new InputError('parentId', 'Ein Ort kann nicht in sich selbst liegen.');
          }
        }
        await tx.update(locations).set(values).where(eq(locations.id, id));
      }),
    );
  }

  async function remove(actor: Actor, id: string) {
    await explainViolations(locationViolations, () =>
      withTenant(tenantOf(actor), (tx) => tx.delete(locations).where(eq(locations.id, id))),
    );
  }

  return { list, create, update, remove };
}

type CategoryInput = Record<'name' | 'shortCode', unknown> & {
  /** Fehlt die Angabe, bleibt sie beim Ändern, wie sie ist. */
  numberDigits?: unknown;
};

export function createCategoryService({ withTenant }: StockOptions) {
  const violations = {
    categories_name_unique: ['name', 'Dieses Gewerk gibt es schon.'],
    articles_category_fk: ['form', 'Dazu gehört noch Material. Ordne es zuerst um.'],
  } as const;
  const checked = (input: CategoryInput) => ({
    name: requiredText('name', input.name, 'Trag den Namen des Gewerks ein.', 40),
    shortCode: shortCodeOf('shortCode', input.shortCode),
    numberDigits:
      input.numberDigits === undefined
        ? undefined
        : wholeNumber('numberDigits', input.numberDigits, { min: 3, max: 6 }),
  });

  const list = (actor: Actor) =>
    withTenant(tenantOf(actor), (tx) =>
      tx
        .select({
          id: categories.id,
          name: categories.name,
          shortCode: categories.shortCode,
          numberDigits: categories.numberDigits,
          articles: count(articles.id),
        })
        .from(categories)
        .leftJoin(articles, eq(articles.categoryId, categories.id))
        .groupBy(categories.id)
        .orderBy(asc(categories.position), asc(categories.name)),
    );

  async function create(actor: Actor, input: CategoryInput) {
    const values = { companyId: actor.companyId, ...checked(input) };
    await explainViolations(violations, () =>
      withTenant(tenantOf(actor), (tx) =>
        tx.insert(categories).values({
          ...values,
          position: sql`(select coalesce(max(position), 0) + 1 from categories)`,
        }),
      ),
    );
  }

  async function update(actor: Actor, id: string, input: CategoryInput) {
    const values = checked(input);
    const { rowCount } = await explainViolations(violations, () =>
      withTenant(tenantOf(actor), (tx) =>
        tx.update(categories).set(values).where(eq(categories.id, id)),
      ),
    );
    if (!rowCount) throw gone();
  }

  async function remove(actor: Actor, id: string) {
    await explainViolations(violations, () =>
      withTenant(tenantOf(actor), (tx) => tx.delete(categories).where(eq(categories.id, id))),
    );
  }

  return { list, create, update, remove };
}

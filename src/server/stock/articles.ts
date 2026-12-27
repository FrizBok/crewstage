import { and, count, eq, exists, ilike, inArray, or, type SQL, sql } from 'drizzle-orm';
import { explainViolations } from '../../db/errors.ts';
import {
  articleKind,
  articles,
  caseItems,
  cases,
  categories,
  devices,
  pricing,
} from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import type { FileService, Upload } from '../files.ts';
import { InputError, optionalText, requiredText } from '../input.ts';
import { can } from '../permissions.ts';
import { euroCents, wholeNumber } from './amounts.ts';
import { newCode } from './codes.ts';
import {
  checkNewDevices,
  deviceRows,
  deviceViolations,
  insertDevices,
  type NewDevicesInput,
} from './devices.ts';
import { chosenLocation, type LocationInput, pathsById } from './places.ts';
import { type Actor, ascByName, gone, isId, type StockOptions, tenantOf } from './shared.ts';
import { blockedOf, blockedQuantity } from '../workshop/blocking.ts';

export type ArticleKind = (typeof articleKind.enumValues)[number];

export const articlePageSize = 100;

export interface ArticleFilter {
  search?: string;
  categoryId?: string;
  /** low: unter Mindestbestand. defective: davon ist etwas defekt. inactive: ausgelistet. */
  only?: 'low' | 'defective' | 'inactive';
  limit?: number;
}

type ArticleInput = LocationInput &
  Partial<
    Record<'name' | 'description' | 'note' | 'categoryId' | 'minStock' | 'countedOnly', unknown>
  >;
type PriceInput = Partial<Record<'dailyPrice' | 'pricing', unknown>>;
export type NewArticleInput = ArticleInput &
  PriceInput &
  NewDevicesInput & { kind?: unknown; quantity?: unknown };

const violations = {
  articles_name_unique: ['name', 'Material mit dieser Bezeichnung gibt es schon.'],
  articles_category_fk: ['categoryId', 'Dieses Gewerk gibt es nicht mehr.'],
  articles_location_fk: ['locationId', 'Diesen Ort gibt es nicht mehr.'],
} as const;

const inOrders = 'Das Material steht in Aufträgen. List es aus, statt es zu löschen.';

const devicesOf = (condition: SQL) => sql<number>`(
  select count(*)::int from ${devices}
   where ${devices.articleId} = ${articles.id} and ${condition})`;

/** Bestand: gezählte Menge oder die Zahl der Geräte, die nicht ausgemustert sind. */
const stock = sql<number>`case when ${articles.kind} = 'quantity' then ${articles.quantity}
  else ${devicesOf(sql`${devices.condition} <> 'retired'`)} end`;
/** Defekte Geräte oder die Stückzahl, die laut Werkstatt nicht einsatzfähig ist. */
const defective = sql<number>`case when ${articles.kind} = 'quantity' then ${blockedQuantity}
  else ${devicesOf(sql`${devices.condition} = 'defective'`)} end`;
const isLow = sql`${articles.quantity} < ${articles.minStock}`;

export function createArticleService({
  withTenant,
  files,
}: StockOptions & { files: Pick<FileService, 'replaceImage'> }) {
  async function list(actor: Actor, filter: ArticleFilter = {}) {
    return withTenant(tenantOf(actor), async (tx) => {
      const paths = await pathsById(tx);
      const where = and(
        eq(articles.active, filter.only !== 'inactive'),
        isId(filter.categoryId) ? eq(articles.categoryId, filter.categoryId) : undefined,
        filter.only === 'low' ? isLow : undefined,
        filter.only === 'defective' ? sql`(${defective}) > 0` : undefined,
        ...searchWords(filter.search).map((word) => matches(tx, word, paths)),
      );
      const limit = filter.limit ?? articlePageSize;
      const rows = await tx
        .select({
          id: articles.id,
          name: articles.name,
          description: articles.description,
          category: categories.name,
          locationId: articles.locationId,
          kind: articles.kind,
          minStock: articles.minStock,
          dailyPriceCents: articles.dailyPriceCents,
          pricing: articles.pricing,
          stock,
          defective,
          isLow: sql<boolean>`coalesce(${isLow}, false)`,
        })
        .from(articles)
        .innerJoin(categories, eq(categories.id, articles.categoryId))
        .where(where)
        .orderBy(ascByName(articles.name))
        .limit(limit + 1);
      return {
        hasMore: rows.length > limit,
        articles: rows.slice(0, limit).map(({ locationId, ...row }) => ({
          ...withoutPrices(actor, row),
          location: (locationId && paths.get(locationId)) ?? null,
        })),
      };
    });
  }

  /** Für den Hinweis über der Liste. */
  async function counts(actor: Actor) {
    return withTenant(tenantOf(actor), async (tx) => {
      const [row] = await tx
        .select({
          all: count(),
          low: sql<number>`(count(*) filter (where ${isLow} and ${articles.active}))::int`,
        })
        .from(articles);
      return row!;
    });
  }

  async function get(actor: Actor, id: string) {
    if (!isId(id)) return null;
    return withTenant(tenantOf(actor), async (tx) => {
      const [row] = await tx
        .select({ article: articles, category: categories.name, stock, defective })
        .from(articles)
        .innerJoin(categories, eq(categories.id, articles.categoryId))
        .where(eq(articles.id, id));
      if (!row) return null;
      const paths = await pathsById(tx);
      const packed = await tx
        .select({ id: cases.id, name: cases.name, quantity: caseItems.quantity })
        .from(caseItems)
        .innerJoin(cases, eq(cases.id, caseItems.caseId))
        .where(eq(caseItems.articleId, id))
        .orderBy(ascByName(cases.name));
      return {
        ...withoutPrices(actor, row.article),
        category: row.category,
        stock: row.stock,
        defective: row.defective,
        location: (row.article.locationId && paths.get(row.article.locationId)) ?? null,
        devices: (await deviceRows(tx, { articleId: id })).map(({ locationId, ...device }) => ({
          ...device,
          location: (locationId && paths.get(locationId)) ?? null,
        })),
        cases: packed,
      };
    });
  }

  /** Mengenartikel für ein Auswahlfeld. */
  async function quantityOptions(actor: Actor) {
    return withTenant(tenantOf(actor), (tx) =>
      tx
        .select({ value: articles.id, label: articles.name })
        .from(articles)
        .where(and(eq(articles.kind, 'quantity'), articles.active))
        .orderBy(ascByName(articles.name)),
    );
  }

  /** Legt Material an, bei Einzelgeräten gleich mit allen Stücken. */
  async function create(
    actor: Actor,
    input: NewArticleInput,
    photo: Upload | null = null,
  ): Promise<string> {
    const kind = articleKind.enumValues.find((one) => one === input.kind);
    if (!kind) throw new InputError('kind', 'Wähl, wie du das Material führen willst.');
    const values = {
      ...checkArticle(input, kind),
      ...(can(actor.roles, 'prices:manage') && checkPrice(input)),
      kind,
      quantity: kind === 'quantity' ? wholeNumber('quantity', input.quantity, { min: 0 }) : 0,
    };
    const newDevices = kind === 'device' ? checkNewDevices(actor, input) : null;
    let id = '';
    await explainViolations({ ...violations, ...deviceViolations }, () =>
      files.replaceImage(tenantOf(actor), 'photo', photo, async (tx, photoFileId) => {
        const { companyId } = actor;
        const locationId = await chosenLocation(tx, companyId, input);
        const [created] = await tx
          .insert(articles)
          .values({ companyId, ...values, locationId, photoFileId, code: newCode() })
          .returning({ id: articles.id });
        id = created!.id;
        // Der Ort steht am Material. Geräte bekommen nur dann einen eigenen, wenn sie woanders liegen.
        if (newDevices) await insertDevices(tx, companyId, id, null, newDevices);
        return null;
      }),
    );
    return id;
  }

  async function update(actor: Actor, id: string, input: ArticleInput): Promise<void> {
    await explainViolations(violations, () =>
      withLocked(actor, id, async (tx, article) => ({
        ...checkArticle(input, article.kind),
        locationId: await chosenLocation(tx, actor.companyId, input),
      })),
    );
  }

  async function setPrice(actor: Actor, id: string, input: PriceInput): Promise<void> {
    const values = checkPrice(input);
    await withLocked(actor, id, async () => values);
  }

  /** add: Zugang, take: Entnahme, count: Zählung. Gibt den neuen Bestand zurück. */
  async function changeStock(
    actor: Actor,
    id: string,
    input: { mode: 'add' | 'take' | 'count'; amount: unknown },
  ): Promise<number> {
    const amount = wholeNumber('amount', input.amount, { min: input.mode === 'count' ? 0 : 1 });
    let quantity = 0;
    await withLocked(actor, id, async (tx, article) => {
      if (article.kind !== 'quantity') throw gone();
      quantity =
        input.mode === 'count'
          ? amount
          : article.quantity + (input.mode === 'add' ? amount : -amount);
      if (quantity < 0) {
        throw new InputError('amount', `Es sind nur ${article.quantity} Stück da.`);
      }
      const packed = await packedQuantity(tx, id);
      if (quantity < packed) {
        throw new InputError(
          'amount',
          `${packed} Stück stecken laut Liste in Cases. Nimm dort zuerst welche heraus.`,
        );
      }
      const blocked = await blockedOf(tx, id);
      if (quantity < blocked) {
        throw new InputError(
          'amount',
          `${blocked} Stück sind in der Werkstatt. Gib sie dort zuerst frei oder muster sie aus.`,
        );
      }
      return { quantity };
    });
    return quantity;
  }

  /** Eins der vermissten Geräte ist wieder da. */
  async function found(actor: Actor, id: string): Promise<void> {
    await withLocked(actor, id, async (_, { missing }) => {
      if (missing === 0) throw gone();
      return { missing: missing - 1 };
    });
  }

  async function setActive(actor: Actor, id: string, active: boolean): Promise<void> {
    await withLocked(actor, id, async () => ({ active }));
  }

  async function setPhoto(actor: Actor, id: string, photo: Upload | null): Promise<void> {
    await files.replaceImage(tenantOf(actor), 'photo', photo, async (tx, photoFileId) => {
      const { photoFileId: previous } = await lockArticle(tx, id);
      await tx.update(articles).set({ photoFileId }).where(eq(articles.id, id));
      return previous;
    });
  }

  /** Nur für Fehleingaben, also ohne Geräte und ohne Platz in einem Case. */
  async function remove(actor: Actor, id: string): Promise<void> {
    await explainViolations(
      {
        devices_article_fk: ['form', 'Dazu gibt es noch Geräte. Lösch sie zuerst.'],
        case_items_article_fk: ['form', 'Davon steckt noch etwas in einem Case.'],
        bookings_article_fk: ['form', inOrders],
        issued_items_article_fk: ['form', inOrders],
        repairs_article_fk: [
          'form',
          'Dafür gibt es Werkstattaufträge. List es aus, statt es zu löschen.',
        ],
        deadline_checks_deadline_fk: [
          'form',
          'Dafür sind Prüfungen dokumentiert. List es aus, statt es zu löschen.',
        ],
      },
      () =>
        files.replaceImage(tenantOf(actor), 'photo', null, async (tx) => {
          const { photoFileId } = await lockArticle(tx, id);
          await tx.delete(articles).where(eq(articles.id, id));
          return photoFileId;
        }),
    );
  }

  async function withLocked(
    actor: Actor,
    id: string,
    valuesFor: (
      tx: TenantTransaction,
      article: typeof articles.$inferSelect,
    ) => Promise<Partial<typeof articles.$inferInsert>>,
  ): Promise<void> {
    await withTenant(tenantOf(actor), async (tx) => {
      const values = await valuesFor(tx, await lockArticle(tx, id));
      await tx.update(articles).set(values).where(eq(articles.id, id));
    });
  }

  return {
    list,
    counts,
    quantityOptions,
    get,
    create,
    update,
    setPrice,
    changeStock,
    found,
    setActive,
    setPhoto,
    remove,
  };
}

export async function lockArticle(tx: TenantTransaction, id: string) {
  const [article] = isId(id)
    ? await tx.select().from(articles).where(eq(articles.id, id)).for('update')
    : [];
  if (!article) throw gone();
  return article;
}

/** Wie viel eines Mengenartikels in allen Cases zusammen steckt. */
export async function packedQuantity(tx: TenantTransaction, articleId: string): Promise<number> {
  const [row] = await tx
    .select({ sum: sql<number>`coalesce(sum(${caseItems.quantity}), 0)::int` })
    .from(caseItems)
    .where(eq(caseItems.articleId, articleId));
  return row!.sum;
}

/** Preise verlassen den Server nur für Rollen, die sie sehen dürfen. */
function withoutPrices<T extends { dailyPriceCents: number | null }>(actor: Actor, article: T): T {
  return can(actor.roles, 'prices:manage') ? article : { ...article, dailyPriceCents: null };
}

function checkArticle(input: ArticleInput, kind: ArticleKind) {
  if (!isId(input.categoryId)) throw new InputError('categoryId', 'Wähl ein Gewerk.');
  return {
    name: requiredText('name', input.name, 'Trag eine Bezeichnung ein.'),
    description: optionalText('description', input.description),
    note: optionalText('note', input.note, 2000),
    categoryId: input.categoryId,
    minStock:
      kind === 'quantity' && input.minStock
        ? wholeNumber('minStock', input.minStock, { min: 1 })
        : null,
    countedOnly: kind === 'device' && input.countedOnly === '1',
  };
}

function checkPrice(input: PriceInput) {
  return {
    dailyPriceCents: euroCents('dailyPrice', input.dailyPrice),
    pricing: pricing.enumValues.find((one) => one === input.pricing) ?? 'daily',
  };
}

const searchWords = (search = '') => search.trim().split(/\s+/).filter(Boolean).slice(0, 8);

/** Jedes Wort muss irgendwo vorkommen: Bezeichnung, Gewerk, Nummern der Geräte oder Lagerort. */
function matches(tx: TenantTransaction, word: string, paths: Map<string, string>) {
  const pattern = `%${word.replace(/[\\%_]/g, '\\$&')}%`;
  const places = [...paths]
    .filter(([, path]) => path.toLowerCase().includes(word.toLowerCase()))
    .map(([id]) => id);
  return or(
    ilike(articles.name, pattern),
    ilike(articles.description, pattern),
    ilike(categories.name, pattern),
    inArray(articles.locationId, places),
    exists(
      tx
        .select({ id: devices.id })
        .from(devices)
        .where(
          and(
            eq(devices.articleId, articles.id),
            or(
              ilike(devices.tag, pattern),
              ilike(devices.serialNumber, pattern),
              /^\d{1,9}$/.test(word) ? eq(devices.inventoryNumber, Number(word)) : undefined,
              inArray(devices.locationId, places),
            ),
          ),
        ),
    ),
  );
}

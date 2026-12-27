import { and, eq, ne, sql } from 'drizzle-orm';
import { explainViolations } from '../../db/errors.ts';
import { articles, caseItems, cases, devices, orders } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { InputError, optionalText, requiredText } from '../input.ts';
import { today as currentDay } from '../today.ts';
import { wholeNumber } from './amounts.ts';
import { lockArticle, packedQuantity } from './articles.ts';
import { newCode } from './codes.ts';
import { deviceRows } from './devices.ts';
import { lookUp } from './lookup.ts';
import { chosenLocation, type LocationInput, pathsById } from './places.ts';
import { type Actor, ascByName, gone, isId, type StockOptions, tenantOf } from './shared.ts';
import { deviceNumber } from './tags.ts';

type CaseInput = LocationInput & Partial<Record<'name' | 'note', unknown>>;

const violations = {
  cases_name_unique: ['name', 'Ein Case mit diesem Namen gibt es schon.'],
  cases_location_fk: ['locationId', 'Diesen Ort gibt es nicht mehr.'],
} as const;

const caseGone = ['form', 'Dieses Case gibt es nicht mehr.'] as const;
const contentViolations = { devices_case_fk: caseGone, case_items_case_fk: caseGone };

export function createCaseService({
  withTenant,
  today = currentDay,
}: StockOptions & { today?: () => string }) {
  async function list(actor: Actor) {
    return withTenant(tenantOf(actor), async (tx) => {
      const paths = await pathsById(tx);
      const rows = await tx
        .select({
          id: cases.id,
          name: cases.name,
          locationId: cases.locationId,
          // Von Hand benannt: In einer Abfrage auf eine Tabelle lässt Drizzle deren Namen weg.
          pieces: sql<number>`(
            (select count(*) from devices d where d.case_id = "cases"."id") +
            (select coalesce(sum(i.quantity), 0) from case_items i
              where i.case_id = "cases"."id"))::int`,
          defective: sql<number>`(select count(*)::int from devices d
            where d.case_id = "cases"."id" and d.condition = 'defective')`,
        })
        .from(cases)
        .where(eq(cases.active, true))
        .orderBy(ascByName(cases.name));
      return rows.map(({ locationId, ...row }) => ({
        ...row,
        location: (locationId && paths.get(locationId)) ?? null,
      }));
    });
  }

  async function get(actor: Actor, id: string) {
    if (!isId(id)) return null;
    return withTenant(tenantOf(actor), async (tx) => {
      const [row] = await tx
        .select()
        .from(cases)
        .where(and(eq(cases.id, id), cases.active));
      if (!row) return null;
      const items = await tx
        .select({
          id: caseItems.id,
          articleId: articles.id,
          name: articles.name,
          quantity: caseItems.quantity,
        })
        .from(caseItems)
        .innerJoin(articles, eq(articles.id, caseItems.articleId))
        .where(eq(caseItems.caseId, id))
        .orderBy(ascByName(articles.name));
      return {
        ...row,
        location: (row.locationId && (await pathsById(tx)).get(row.locationId)) ?? null,
        devices: await deviceRows(tx, { caseId: id }),
        items,
      };
    });
  }

  const checked = (input: CaseInput) => ({
    name: requiredText('name', input.name, 'Trag einen Namen ein.'),
    note: optionalText('note', input.note, 2000),
  });

  async function create(actor: Actor, input: CaseInput): Promise<string> {
    const values = checked(input);
    return explainViolations(violations, () =>
      withTenant(tenantOf(actor), async (tx) => {
        const locationId = await chosenLocation(tx, actor.companyId, input);
        const [created] = await tx
          .insert(cases)
          .values({ companyId: actor.companyId, ...values, locationId, code: newCode() })
          .returning({ id: cases.id });
        return created!.id;
      }),
    );
  }

  async function update(actor: Actor, id: string, input: CaseInput): Promise<void> {
    const values = checked(input);
    await explainViolations(violations, () =>
      withTenant(tenantOf(actor), async (tx) => {
        const locationId = await chosenLocation(tx, actor.companyId, input);
        const { rowCount } = await tx
          .update(cases)
          .set({ ...values, locationId })
          .where(eq(cases.id, id));
        if (!rowCount) throw gone();
      }),
    );
  }

  /** Löscht nur das Case, der Inhalt bleibt im Bestand. Steht es in Aufträgen, wird es aufgelöst. */
  async function remove(actor: Actor, id: string): Promise<void> {
    if (!isId(id)) throw gone();
    await withTenant(tenantOf(actor), async (tx) => {
      const [needed] = await tx
        .select({ name: orders.name })
        .from(orders)
        .where(
          and(
            ne(orders.status, 'cancelled'),
            sql`(${orders.endsOn} >= ${today()} and exists (select from bookings b
                   where b.order_id = ${orders.id} and b.case_id = ${id})
              or exists (select from issued_items i where i.order_id = ${orders.id}
                   and i.case_id = ${id} and i.returned + i.lost < i.quantity))`,
          ),
        )
        .limit(1);
      if (needed) {
        throw new InputError('form', `Das Case ist für den Auftrag ${needed.name} gebucht.`);
      }
      await dissolveCase(tx, id);
    });
  }

  /** Packt ein Gerät ein, das gescannt oder eingetippt wurde, und gibt dessen Namen zurück. */
  async function addDevice(actor: Actor, id: string, text: string): Promise<string> {
    return changeContents(actor, async (tx) => {
      const found = await lookUp(tx, text);
      if (!found) {
        throw new InputError('text', 'Dazu gibt es kein Gerät. Prüf die Nummer auf dem Etikett.');
      }
      if (found.type === 'case') {
        throw new InputError('text', 'Das ist ein Case. Es passt nicht in ein anderes Case.');
      }
      if (found.type === 'article') {
        throw new InputError('text', 'Das wird als Menge geführt. Trag es unter „Menge“ ein.');
      }
      const [device] = await tx
        .select({
          tag: devices.tag,
          inventoryNumber: devices.inventoryNumber,
          condition: devices.condition,
          caseId: devices.caseId,
          case: cases.name,
          article: articles.name,
        })
        .from(devices)
        .innerJoin(articles, eq(articles.id, devices.articleId))
        .leftJoin(cases, eq(cases.id, devices.caseId))
        .where(eq(devices.id, found.id))
        .for('update', { of: devices });
      if (!device) throw gone();
      const name = `${device.article}, ${deviceNumber(device)}`;
      if (device.condition === 'retired') {
        throw new InputError('text', `${name} ist ausgemustert.`);
      }
      if (device.caseId === id)
        throw new InputError('text', `${name} steckt schon in diesem Case.`);
      if (device.caseId) {
        throw new InputError(
          'text',
          `${name} steckt in ${device.case}. Nimm es dort zuerst heraus.`,
        );
      }
      await tx.update(devices).set({ caseId: id }).where(eq(devices.id, found.id));
      return name;
    });
  }

  async function removeDevice(actor: Actor, id: string, deviceId: string): Promise<void> {
    await withTenant(tenantOf(actor), (tx) =>
      tx
        .update(devices)
        .set({ caseId: null })
        .where(and(eq(devices.id, deviceId), eq(devices.caseId, id))),
    );
  }

  /** Legt fest, wie viel eines Mengenartikels im Case steckt. 0 nimmt ihn heraus. */
  async function setQuantity(
    actor: Actor,
    id: string,
    input: Record<'articleId' | 'quantity', unknown>,
  ): Promise<void> {
    const { articleId } = input;
    if (!isId(articleId)) throw new InputError('articleId', 'Wähl ein Material.');
    const quantity = wholeNumber('quantity', input.quantity, { min: 0 });
    await changeContents(actor, async (tx) => {
      const article = await lockArticle(tx, articleId);
      if (article.kind !== 'quantity') throw gone();
      const here = and(eq(caseItems.caseId, id), eq(caseItems.articleId, articleId));
      if (quantity === 0) {
        await tx.delete(caseItems).where(here);
        return;
      }
      const [current] = await tx.select().from(caseItems).where(here);
      const left =
        article.quantity - (await packedQuantity(tx, articleId)) + (current?.quantity ?? 0);
      if (quantity > left) {
        throw new InputError(
          'quantity',
          `Davon sind nur ${left} Stück übrig, der Rest steckt in anderen Cases.`,
        );
      }
      await tx
        .insert(caseItems)
        .values({ companyId: actor.companyId, caseId: id, articleId, quantity })
        .onConflictDoUpdate({
          target: [caseItems.companyId, caseItems.caseId, caseItems.articleId],
          set: { quantity },
        });
    });
  }

  const changeContents = <T>(actor: Actor, change: (tx: TenantTransaction) => Promise<T>) =>
    explainViolations(contentViolations, () => withTenant(tenantOf(actor), change));

  return { list, get, create, update, remove, addDevice, removeDevice, setQuantity };
}

/** Leert ein Case und löscht es. Steht es in Aufträgen, bleibt es dort lesbar und sonst unsichtbar. */
export async function dissolveCase(tx: TenantTransaction, id: string): Promise<void> {
  await tx.update(devices).set({ caseId: null }).where(eq(devices.caseId, id));
  await tx.delete(caseItems).where(eq(caseItems.caseId, id));
  const { rows } = await tx.execute(sql`
    select from bookings where case_id = ${id}
    union all select from issued_items where case_id = ${id} or in_case_id = ${id} limit 1`);
  if (rows.length) await tx.update(cases).set({ active: false }).where(eq(cases.id, id));
  else await tx.delete(cases).where(eq(cases.id, id));
}

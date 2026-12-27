import { and, asc, eq, inArray, ne, type SQL } from 'drizzle-orm';
import { articles, cases, devices } from '../../db/schema.ts';
import { type Actor, isId, type StockOptions, tenantOf } from './shared.ts';

export interface Label {
  id: string;
  type: 'device' | 'case' | 'article';
  title: string;
  /** Zweite Zeile, zum Beispiel „Nr. 12“. */
  detail: string;
  code: string;
}

/** Was gedruckt werden soll. Ohne Angabe alles, was noch kein Etikett hat. */
export type LabelSelection = { type: Label['type'] | 'devicesOf'; id: string } | null;

/** So viele Etiketten kommen höchstens auf einmal; der Rest folgt im nächsten Durchgang. */
export const maxLabels = 480;

export function createLabelService({ withTenant }: StockOptions) {
  async function list(actor: Actor, selection: LabelSelection): Promise<Label[]> {
    if (selection && !isId(selection.id)) return [];
    return withTenant(tenantOf(actor), async (tx) => {
      const deviceLabels = async (where: SQL | undefined): Promise<Label[]> =>
        (
          await tx
            .select({
              id: devices.id,
              title: articles.name,
              number: devices.inventoryNumber,
              code: devices.code,
            })
            .from(devices)
            .innerJoin(articles, eq(articles.id, devices.articleId))
            .where(where)
            .orderBy(asc(devices.inventoryNumber))
            .limit(maxLabels)
        ).map(({ number, ...row }) => ({ ...row, type: 'device', detail: `Nr. ${number}` }));
      const caseLabels = async (where: SQL): Promise<Label[]> =>
        (
          await tx
            .select({ id: cases.id, title: cases.name, code: cases.code })
            .from(cases)
            .where(where)
            .orderBy(asc(cases.name))
            .limit(maxLabels)
        ).map((row) => ({ ...row, type: 'case', detail: 'Case' }));

      switch (selection?.type) {
        case 'device':
          return deviceLabels(eq(devices.id, selection.id));
        case 'devicesOf':
          return deviceLabels(
            and(eq(devices.articleId, selection.id), ne(devices.condition, 'retired')),
          );
        case 'case':
          return caseLabels(eq(cases.id, selection.id));
        case 'article':
          return (
            await tx
              .select({ id: articles.id, title: articles.name, code: articles.code })
              .from(articles)
              .where(and(eq(articles.id, selection.id), eq(articles.kind, 'quantity')))
          ).map((row) => ({ ...row, type: 'article', detail: 'Menge' }));
        default:
          return [
            ...(await caseLabels(and(eq(cases.labelPrinted, false), cases.active)!)),
            ...(await deviceLabels(
              and(eq(devices.labelPrinted, false), ne(devices.condition, 'retired')),
            )),
          ].slice(0, maxLabels);
      }
    });
  }

  /** Erst nach dem Drucken aufrufen: Ob der Druck gelungen ist, weiß nur der Mensch davor. */
  async function markPrinted(actor: Actor, ids: string[]): Promise<void> {
    const wanted = ids.filter(isId);
    if (wanted.length === 0) return;
    await withTenant(tenantOf(actor), async (tx) => {
      await tx
        .update(devices)
        .set({ labelPrinted: true })
        .where(and(inArray(devices.id, wanted), eq(devices.labelPrinted, false)));
      await tx
        .update(cases)
        .set({ labelPrinted: true })
        .where(and(inArray(cases.id, wanted), eq(cases.labelPrinted, false)));
    });
  }

  return { list, markPrinted };
}

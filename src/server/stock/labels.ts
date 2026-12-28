import { and, asc, eq, inArray, ne, type SQL } from 'drizzle-orm';
import { articles, cases, categories, devices } from '../../db/schema.ts';
import { deviceNumber } from './tags.ts';
import { type Actor, ascByName, isId, type StockOptions, tenantOf } from './shared.ts';

export interface Label {
  id: string;
  type: 'device' | 'case' | 'article';
  title: string;
  description: string;
  /** Gewerk, beim Case „Case“. */
  group: string;
  /** Woran man das Stück erkennt: Geräte-ID oder „Nr. 12“, sonst „Case“ oder „Menge“. */
  detail: string;
  /** Geräte-ID, falls das Gerät eine hat. */
  tag: string;
  serial: string;
  code: string;
  /** Bekommt das kleine Etikett für Kabel. */
  isCable: boolean;
}

/**
 * Was gedruckt werden soll. Ohne Angabe alles, was noch kein Etikett hat, mit „category“ davon nur
 * die Geräte eines Gewerks.
 */
export type LabelSelection = {
  type: Label['type'] | 'devicesOf' | 'category';
  id: string;
} | null;

/** So viele Etiketten kommen höchstens auf einmal; der Rest folgt im nächsten Durchgang. */
export const maxLabels = 480;

export function createLabelService({ withTenant }: StockOptions) {
  async function list(actor: Actor, selection: LabelSelection): Promise<Label[]> {
    if (selection && !isId(selection.id)) return [];
    const isOpen = and(eq(devices.labelPrinted, false), ne(devices.condition, 'retired'));
    return withTenant(tenantOf(actor), async (tx) => {
      const deviceLabels = async (where: SQL | undefined): Promise<Label[]> =>
        (
          await tx
            .select({
              id: devices.id,
              title: articles.name,
              description: articles.description,
              group: categories.name,
              tag: devices.tag,
              serial: devices.serialNumber,
              inventoryNumber: devices.inventoryNumber,
              code: devices.code,
              countedOnly: articles.countedOnly,
            })
            .from(devices)
            .innerJoin(articles, eq(articles.id, devices.articleId))
            .innerJoin(categories, eq(categories.id, articles.categoryId))
            .where(where)
            .orderBy(asc(devices.inventoryNumber))
            .limit(maxLabels)
        ).map(({ tag, inventoryNumber, countedOnly, ...row }) => ({
          ...row,
          tag,
          type: 'device',
          detail: deviceNumber({ tag, inventoryNumber }),
          // Wer Kabel nicht als „nur zählen“ führt, hat sie doch meist in einem eigenen Gewerk.
          isCable: countedOnly || /kabel/i.test(row.group),
        }));
      const caseLabels = async (where: SQL): Promise<Label[]> =>
        (
          await tx
            .select({ id: cases.id, title: cases.name, code: cases.code })
            .from(cases)
            .where(where)
            .orderBy(ascByName(cases.name))
            .limit(maxLabels)
        ).map((row) => ({
          ...row,
          type: 'case',
          tag: '',
          serial: '',
          description: '',
          group: 'Case',
          detail: 'Case',
          isCable: false,
        }));

      switch (selection?.type) {
        case 'device':
          return deviceLabels(eq(devices.id, selection.id));
        case 'devicesOf':
          return deviceLabels(
            and(eq(devices.articleId, selection.id), ne(devices.condition, 'retired')),
          );
        case 'category':
          return deviceLabels(and(eq(articles.categoryId, selection.id), isOpen));
        case 'case':
          return caseLabels(eq(cases.id, selection.id));
        case 'article':
          return (
            await tx
              .select({
                id: articles.id,
                title: articles.name,
                description: articles.description,
                group: categories.name,
                code: articles.code,
              })
              .from(articles)
              .innerJoin(categories, eq(categories.id, articles.categoryId))
              .where(and(eq(articles.id, selection.id), eq(articles.kind, 'quantity')))
          ).map((row) => ({
            ...row,
            tag: '',
            serial: '',
            type: 'article',
            detail: 'Menge',
            isCable: false,
          }));
        default:
          return [
            ...(await caseLabels(and(eq(cases.labelPrinted, false), cases.active)!)),
            ...(await deviceLabels(isOpen)),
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

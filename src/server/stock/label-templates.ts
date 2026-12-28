import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { labelSizes, labelTemplates } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { InputError } from '../input.ts';
import { checkedSize, checkedTemplate, type LabelSetup, startTemplates } from './label-model.ts';
import { type Actor, isId, type StockOptions, tenantOf } from './shared.ts';

const maxEntries = 100;

/**
 * Nur was sich geändert hat, damit zwei Leute gleichzeitig an verschiedenen Vorlagen arbeiten können.
 * Neues trägt eine vorläufige Kennung aus dem Browser.
 */
export type SetupChanges = Record<
  'templates' | 'removedTemplates' | 'sizes' | 'removedSizes',
  unknown
>;

/** Vorläufige Kennung und die, unter der es jetzt gespeichert ist. */
export type NewIds = Record<string, string>;

export function createLabelTemplateService({ withTenant }: StockOptions) {
  /** Solange eine Firma nichts gespeichert hat, sind es die mitgelieferten Vorlagen. */
  async function get(actor: Actor): Promise<LabelSetup> {
    return withTenant(tenantOf(actor), async (tx) => {
      const { id, name, width, height, margin, dpi, blocks } = labelTemplates;
      const { isDefault, isCableDefault } = labelTemplates;
      const stored = await tx
        .select({ id, name, width, height, margin, dpi, blocks, isDefault, isCableDefault })
        .from(labelTemplates)
        .orderBy(asc(id));
      // Ältere Vorlagen kennen noch keine Schriftwahl.
      const templates = stored.map((one) => ({
        ...one,
        blocks: one.blocks.map((block) => ({ ...block, font: block.font ?? 'funnel' })),
      }));
      const sizes = await tx
        .select({
          id: labelSizes.id,
          name: labelSizes.name,
          width: labelSizes.width,
          height: labelSizes.height,
        })
        .from(labelSizes)
        .orderBy(asc(labelSizes.id));
      return { templates: templates.length ? templates : startTemplates, sizes };
    });
  }

  async function save(actor: Actor, changes: SetupChanges): Promise<NewIds> {
    const templates = entries(changes.templates, checkedTemplate);
    const sizes = entries(changes.sizes, checkedSize);
    if (templates.filter(({ values }) => values.isDefault).length > 1) {
      throw new InputError('form', 'Nur eine Vorlage kann der Standard sein.');
    }
    if (templates.filter(({ values }) => values.isCableDefault).length > 1) {
      throw new InputError('form', 'Nur eine Vorlage kann der Standard für Kabel sein.');
    }
    const { companyId } = actor;
    const newIds: NewIds = {};
    await withTenant(tenantOf(actor), async (tx) => {
      const removedTemplates = idsIn(changes.removedTemplates);
      if (removedTemplates.length) {
        await tx.delete(labelTemplates).where(inArray(labelTemplates.id, removedTemplates));
      }
      const removedSizes = idsIn(changes.removedSizes);
      if (removedSizes.length) {
        await tx.delete(labelSizes).where(inArray(labelSizes.id, removedSizes));
      }

      for (const { id, values } of sizes) {
        const known = isId(id)
          ? await tx.update(labelSizes).set(values).where(eq(labelSizes.id, id))
          : null;
        if (known?.rowCount) continue;
        const [created] = await tx
          .insert(labelSizes)
          .values({ companyId, ...values })
          .returning({ id: labelSizes.id });
        newIds[id] = created!.id;
      }

      let defaultId: string | null = null;
      let cableDefaultId: string | null = null;
      for (const { id, values } of templates) {
        // Der Standard wechselt erst am Schluss, denn es darf nie zwei geben.
        const { isDefault, isCableDefault, ...content } = values;
        const known = isId(id)
          ? await tx.update(labelTemplates).set(content).where(eq(labelTemplates.id, id))
          : null;
        let savedId = id;
        if (!known?.rowCount) {
          // Neu, oder jemand hat sie inzwischen gelöscht. Dann soll die Arbeit daran nicht weg sein.
          const [created] = await tx
            .insert(labelTemplates)
            .values({ companyId, ...content })
            .returning({ id: labelTemplates.id });
          savedId = created!.id;
          newIds[id] = savedId;
        }
        if (isDefault) defaultId = savedId;
        if (isCableDefault) cableDefaultId = savedId;
      }
      await settleDefault(tx, defaultId);
      if (cableDefaultId) await settleCableDefault(tx, cableDefaultId);
    });
    return newIds;
  }

  return { get, save };
}

/** Es gibt immer genau einen Standard: den gewünschten, sonst den bisherigen, sonst die älteste Vorlage. */
async function settleDefault(tx: TenantTransaction, wanted: string | null): Promise<void> {
  const all = await tx
    .select({ id: labelTemplates.id, isDefault: labelTemplates.isDefault })
    .from(labelTemplates)
    .orderBy(asc(labelTemplates.id));
  if (all.length > maxEntries) {
    throw new InputError('form', `Mehr als ${maxEntries} Vorlagen gehen nicht.`);
  }
  const id = wanted ?? all.find((one) => one.isDefault)?.id ?? all[0]?.id;
  // Ohne eigene Vorlage gelten wieder die mitgelieferten.
  if (!id) return;
  await tx
    .update(labelTemplates)
    .set({ isDefault: false })
    .where(and(labelTemplates.isDefault, ne(labelTemplates.id, id)));
  await tx
    .update(labelTemplates)
    .set({ isDefault: true })
    .where(and(eq(labelTemplates.id, id), eq(labelTemplates.isDefault, false)));
}

/** Für Kabel darf der Standard fehlen, dann gilt der allgemeine. */
async function settleCableDefault(tx: TenantTransaction, id: string): Promise<void> {
  const { isCableDefault } = labelTemplates;
  await tx
    .update(labelTemplates)
    .set({ isCableDefault: false })
    .where(and(isCableDefault, ne(labelTemplates.id, id)));
  await tx
    .update(labelTemplates)
    .set({ isCableDefault: true })
    .where(and(eq(labelTemplates.id, id), eq(isCableDefault, false)));
}

function entries<T>(input: unknown, check: (one: unknown) => T): { id: string; values: T }[] {
  if (!Array.isArray(input) || input.length > maxEntries) {
    throw new InputError('form', 'Das sind zu viele Änderungen auf einmal.');
  }
  return input.map((one: unknown) => {
    const values = check(one);
    return { id: String((one as { id?: unknown }).id), values };
  });
}

const idsIn = (input: unknown) => (Array.isArray(input) ? input.filter(isId) : []);

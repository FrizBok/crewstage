import { and, asc, eq, ne } from 'drizzle-orm';
import { explainViolations } from '../../db/errors.ts';
import { companies, documents, documentTemplates, users } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { InputError } from '../input.ts';
import type { OrderOptions } from '../orders/shared.ts';
import { type Actor, isId, tenantOf } from '../stock/shared.ts';
import { measureWith } from './fonts.ts';
import { layOut } from './layout.ts';
import type { LoadLogo } from './logo.ts';
import {
  checkedTemplate,
  type DocumentKind,
  type DocumentTemplate,
  startTemplate,
} from './model.ts';
import type { Pages } from './paper.ts';
import { sampleFacts } from './sample.ts';

const maxTemplates = 50;
const violations = {
  document_templates_name_unique: ['form', 'Eine Vorlage mit diesem Namen gibt es schon.'],
} as const;

/** Alle Vorlagen. Solange eine Firma keine eigene gespeichert hat, ist es die mitgelieferte. */
export async function loadTemplates(tx: TenantTransaction): Promise<DocumentTemplate[]> {
  const { id, name, layout, texts, validDays, isDefault } = documentTemplates;
  const own = await tx
    .select({ id, name, layout, texts, validDays, isDefault })
    .from(documentTemplates)
    .orderBy(asc(id));
  return own.length ? own : [startTemplate];
}

/** Die gewünschte oder, wenn es sie nicht mehr gibt, der Standard. */
export const templateFor = (all: DocumentTemplate[], id: string | null): DocumentTemplate =>
  all.find((one) => one.id === id) ?? all.find((one) => one.isDefault) ?? all[0]!;

export function createTemplateService({
  withTenant,
  today,
  loadLogo,
}: OrderOptions & { loadLogo: LoadLogo }) {
  const list = (actor: Actor) => withTenant(tenantOf(actor), loadTemplates);

  /** Speichert eine neue oder vorhandene Vorlage und gibt ihre Kennung zurück. */
  async function save(actor: Actor, id: string | null, input: unknown): Promise<string> {
    const { isDefault, ...values } = checkedTemplate(input);
    return explainViolations(violations, () =>
      withTenant(tenantOf(actor), async (tx) => {
        const known = isId(id)
          ? await tx.update(documentTemplates).set(values).where(eq(documentTemplates.id, id))
          : null;
        let savedId = id;
        if (!known?.rowCount) {
          // Neu, oder jemand hat sie inzwischen gelöscht. Dann soll die Arbeit daran nicht weg sein.
          const [created] = await tx
            .insert(documentTemplates)
            .values({ companyId: actor.companyId, ...values })
            .returning({ id: documentTemplates.id });
          savedId = created!.id;
        }
        await settleDefault(tx, isDefault ? savedId : null);
        return savedId!;
      }),
    );
  }

  /** Entwürfe mit dieser Vorlage nehmen danach den Standard. Fertige Belege haben ihr PDF. */
  async function remove(actor: Actor, id: string): Promise<void> {
    if (!isId(id)) return;
    await withTenant(tenantOf(actor), async (tx) => {
      await tx.update(documents).set({ templateId: null }).where(eq(documents.templateId, id));
      await tx.delete(documentTemplates).where(eq(documentTemplates.id, id));
      await settleDefault(tx, null);
    });
  }

  /** Die Vorlage an einem erfundenen Auftrag, mit den Angaben der eigenen Firma. */
  async function preview(actor: Actor, kind: DocumentKind, input: unknown): Promise<Pages> {
    const template = checkedTemplate(input);
    const logo = await loadLogo(tenantOf(actor));
    return withTenant(tenantOf(actor), async (tx) => {
      const [company] = await tx.select().from(companies);
      const [contact] = await tx.select().from(users).where(eq(users.id, actor.id));
      const facts = sampleFacts({
        kind,
        template,
        company: company!,
        taxation: company!.taxation,
        contactName: contact!.name,
        today: today(),
        logo: logo && { ...logo, source: `/api/logo/${logo.fileId}` },
      });
      return layOut(facts, measureWith(template.layout.font));
    });
  }

  return { list, save, remove, preview };
}

/** Es gibt immer genau einen Standard: den gewünschten, sonst den bisherigen, sonst die älteste Vorlage. */
async function settleDefault(tx: TenantTransaction, wanted: string | null): Promise<void> {
  const all = await tx
    .select({ id: documentTemplates.id, isDefault: documentTemplates.isDefault })
    .from(documentTemplates)
    .orderBy(asc(documentTemplates.id));
  if (all.length > maxTemplates) {
    throw new InputError('form', `Mehr als ${maxTemplates} Vorlagen gehen nicht.`);
  }
  const id = wanted ?? all.find((one) => one.isDefault)?.id ?? all[0]?.id;
  if (!id) return;
  // Erst den alten abwählen, denn es darf nie zwei geben.
  await tx
    .update(documentTemplates)
    .set({ isDefault: false })
    .where(and(documentTemplates.isDefault, ne(documentTemplates.id, id)));
  await tx
    .update(documentTemplates)
    .set({ isDefault: true })
    .where(and(eq(documentTemplates.id, id), eq(documentTemplates.isDefault, false)));
}

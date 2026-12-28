import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, ilike, inArray, ne, or, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { companies, customers, documents, orders, services, users } from '../../db/schema.ts';
import type { TenantTransaction } from '../../db/tenant.ts';
import { addDays, calendarDay, daysIn } from '../dates.ts';
import type { FileService } from '../files.ts';
import { InputError } from '../input.ts';
import { containing } from '../orders/customers.ts';
import { loadSupply, shortages } from '../orders/demand.ts';
import { lockOrder, type OrderOptions } from '../orders/shared.ts';
import { can } from '../permissions.ts';
import { loadScale } from '../stock/scale.ts';
import { type Actor, ascByName, gone, isId, tenantOf } from '../stock/shared.ts';
import type { Taxation } from '../taxation.ts';
import { type CustomerFacts, documentTitle, factsOf } from './facts.ts';
import { measureWith } from './fonts.ts';
import {
  bookedItems,
  bookedServices,
  compareWithOrder,
  groupsFrom,
  type OrderChange,
} from './from-order.ts';
import { layOut } from './layout.ts';
import type { LoadLogo } from './logo.ts';
import {
  checkedContent,
  type DocumentContent,
  type DocumentKind,
  documentKinds,
  type DocumentStatus,
  kindLabels,
  startTexts,
} from './model.ts';
import { takeNumber } from './numbers.ts';
import type { Pages } from './paper.ts';
import { drawPdf } from './pdf.ts';
import { loadTemplates, templateFor } from './templates.ts';
import { totalsOf, unpriced } from './totals.ts';

export type Document = typeof documents.$inferSelect;

export const documentPageSize = 50;

/** Die Listen: was noch läuft, was der Kunde entschieden hat, oder alles samt ersetzten Versionen. */
export type DocumentView = 'open' | 'accepted' | 'declined' | 'all';

export interface DocumentSummary {
  id: string;
  kind: DocumentKind;
  title: string;
  status: DocumentStatus;
  isSent: boolean;
  /** Ein fertiges Angebot, dessen Frist vorbei ist. */
  isExpired: boolean;
  order: { id: string; number: number; name: string };
  customer: string | null;
  /** Tag des Fertigstellens. */
  issuedOn: string | null;
  validUntil: string | null;
  /** null bei Lieferscheinen und solange ein Preis fehlt. */
  totalCents: number | null;
}

/** Was der Editor schickt. Alles wird hier geprüft. */
export interface DraftInput {
  content: unknown;
  templateId: unknown;
  userId: unknown;
  validUntil?: unknown;
}

interface Options extends OrderOptions {
  files: FileService;
  loadLogo: LoadLogo;
}

/** Angebote und Bestätigungen haben Preise, Lieferscheine darf auch das Lager sehen und schreiben. */
export const mayHandle = (actor: Actor, kind: DocumentKind) =>
  can(actor.roles, kind === 'delivery' ? 'deliveries:manage' : 'quotes:manage');

const notDraft = () =>
  new InputError('form', 'Der Beleg ist schon fertig. Leg für Änderungen eine neue Version an.');

export function createDocumentService({ withTenant, today, files, loadLogo }: Options) {
  const kindsOf = (actor: Actor) => documentKinds.filter((kind) => mayHandle(actor, kind));

  async function find(
    tx: TenantTransaction,
    actor: Actor,
    id: string,
    { lock = false } = {},
  ): Promise<Document | null> {
    const kinds = kindsOf(actor);
    if (!isId(id) || kinds.length === 0) return null;
    const query = tx
      .select()
      .from(documents)
      .where(and(eq(documents.id, id), inArray(documents.kind, kinds)));
    const [row] = await (lock ? query.for('update') : query);
    return row ?? null;
  }

  /** Sperrt den Beleg: Was ihn ändert, läuft nacheinander. */
  async function lock(tx: TenantTransaction, actor: Actor, id: string): Promise<Document> {
    const row = await find(tx, actor, id, { lock: true });
    if (!row) throw gone();
    return row;
  }

  const loadCompany = async (tx: TenantTransaction) => (await tx.select().from(companies))[0]!;

  /** Im Entwurf gilt die Einstellung der Firma, bei einer Bestätigung zu einem Angebot dessen Satz. */
  const taxationOf = (document: Document, company: { taxation: Taxation }): Taxation =>
    document.taxation ?? company.taxation;

  /** Alles, was neben dem Inhalt auf dem Papier steht. */
  async function surroundings(tx: TenantTransaction, document: Document, orderRow?: Order) {
    const [order] = orderRow
      ? [orderRow]
      : await tx.select().from(orders).where(eq(orders.id, document.orderId));
    const [customer] = order!.customerId
      ? await tx.select().from(customers).where(eq(customers.id, order!.customerId))
      : [];
    const [quote] = document.quoteId
      ? await tx
          .select({ id: documents.id, number: documents.number, version: documents.version })
          .from(documents)
          .where(eq(documents.id, document.quoteId))
      : [];
    return {
      order: order!,
      customer: customer ?? null,
      quote: quote ?? null,
      company: await loadCompany(tx),
      templates: await loadTemplates(tx),
    };
  }
  type Surroundings = Awaited<ReturnType<typeof surroundings>>;

  function arrange(
    document: Pick<Document, 'kind' | 'number' | 'version' | 'content' | 'validUntil'> & {
      templateId: string | null;
      taxation: Taxation;
    },
    around: Surroundings,
    contactName: string,
    logo: { source: string; width: number; height: number } | null,
  ): Pages {
    const { layout } = templateFor(around.templates, document.templateId);
    const facts = factsOf({
      ...document,
      title: documentTitle(document),
      layout,
      date: today(),
      quoteNumber: around.quote && documentTitle(around.quote),
      contactName,
      company: around.company,
      customer: around.customer,
      order: around.order,
      logo,
    });
    return layOut(facts, measureWith(layout.font));
  }

  /* Lesen */

  async function summaries(
    tx: TenantTransaction,
    actor: Actor,
    where: SQL | undefined,
    limit: number,
  ): Promise<DocumentSummary[]> {
    const kinds = kindsOf(actor);
    if (kinds.length === 0) return [];
    const { taxation } = await loadCompany(tx);
    const rows = await tx
      .select({
        document: documents,
        order: { id: orders.id, number: orders.number, name: orders.name },
        customer: customers.name,
      })
      .from(documents)
      .innerJoin(orders, eq(orders.id, documents.orderId))
      .leftJoin(customers, eq(customers.id, orders.customerId))
      .where(and(inArray(documents.kind, kinds), where))
      .orderBy(desc(documents.id))
      .limit(limit);
    return rows.map(({ document, order, customer }) => ({
      id: document.id,
      kind: document.kind,
      title: documentTitle(document),
      status: document.status,
      isSent: document.sentAt !== null,
      isExpired: isExpired(document),
      order,
      customer,
      issuedOn: document.issuedOn,
      validUntil: document.validUntil,
      totalCents:
        document.kind === 'delivery' || unpriced(document.content).length > 0
          ? null
          : totalsOf(document.content, document.taxation ?? taxation).totalCents,
    }));
  }

  const isExpired = ({ status, validUntil }: Pick<Document, 'status' | 'validUntil'>) =>
    status === 'issued' && validUntil !== null && validUntil < today();

  async function list(
    actor: Actor,
    kind: DocumentKind,
    filter: { view?: DocumentView; search?: string; limit?: number } = {},
  ): Promise<{ documents: DocumentSummary[]; hasMore: boolean }> {
    const { view = 'open', search = '', limit = documentPageSize } = filter;
    const words = search.trim().split(/\s+/).filter(Boolean).slice(0, 8);
    const found = await withTenant(tenantOf(actor), (tx) =>
      summaries(
        tx,
        actor,
        and(
          eq(documents.kind, kind),
          view === 'open' ? inArray(documents.status, ['draft', 'issued']) : undefined,
          view === 'accepted' || view === 'declined' ? eq(documents.status, view) : undefined,
          ...words.map((word) =>
            or(
              ilike(documents.number, containing(word)),
              ilike(orders.name, containing(word)),
              ilike(customers.name, containing(word)),
            ),
          ),
        ),
        limit + 1,
      ),
    );
    return { documents: found.slice(0, limit), hasMore: found.length > limit };
  }

  const ofOrder = (actor: Actor, orderId: string): Promise<DocumentSummary[]> =>
    isId(orderId)
      ? withTenant(tenantOf(actor), (tx) =>
          summaries(tx, actor, eq(documents.orderId, orderId), documentPageSize),
        )
      : Promise.resolve([]);

  async function get(actor: Actor, id: string) {
    return withTenant(tenantOf(actor), async (tx) => {
      const document = await find(tx, actor, id);
      if (!document) return null;
      const around = await surroundings(tx, document);
      const { order, customer, company, templates, quote } = around;
      const [contact] = await tx.select().from(users).where(eq(users.id, document.userId));
      const others = alias(documents, 'others');
      const versions = await tx
        .select({ id: others.id, version: others.version, status: others.status })
        .from(others)
        .where(and(eq(others.kind, document.kind), eq(others.number, document.number)))
        .orderBy(desc(others.version));
      const [confirmation] =
        document.kind === 'quote'
          ? await tx
              .select()
              .from(documents)
              .where(and(eq(documents.quoteId, id), ne(documents.status, 'replaced')))
              .orderBy(desc(documents.version))
              .limit(1)
          : [];
      const taxation = taxationOf(document, company);
      const isPriced = document.kind !== 'delivery';
      return {
        ...document,
        title: documentTitle(document),
        taxation,
        /** Die Firma rechnet inzwischen anders als dieser Beleg. */
        differsFromCompany: isPriced && taxation !== company.taxation,
        isExpired: isExpired(document),
        order: {
          id: order.id,
          number: order.number,
          name: order.name,
          status: order.status,
          startsOn: order.startsOn,
          endsOn: order.endsOn,
        },
        customer: customer && {
          id: customer.id,
          name: customer.name,
          contact: customer.contact,
          email: customer.email,
        },
        contactName: contact!.name,
        quote: quote && { id: quote.id, title: documentTitle(quote) },
        confirmation: confirmation
          ? { id: confirmation.id, title: documentTitle(confirmation), status: confirmation.status }
          : null,
        versions,
        templates,
        totals: isPriced ? totalsOf(document.content, taxation) : null,
        blockers: blockersOf(document, customer, order),
        notes: notesOf(document.kind, customer, company),
        shortages:
          isPriced && order.status !== 'cancelled' && order.endsOn >= today()
            ? shortages(await loadSupply(tx, today()), order).map(({ name, missing }) => ({
                name,
                missing,
              }))
            : [],
      };
    });
  }

  /** Was der Editor zusätzlich braucht: Abgleich mit dem Auftrag, Preisliste, Ansprechpartner. */
  async function editing(actor: Actor, id: string) {
    return withTenant(tenantOf(actor), async (tx) => {
      const document = await find(tx, actor, id);
      if (document?.status !== 'draft') return null;
      const { changes } = await comparison(tx, document, document.content);
      return {
        changes,
        booked: await bookedServices(tx, document.orderId),
        services:
          document.kind === 'delivery'
            ? []
            : await tx.select().from(services).orderBy(ascByName(services.name)),
        scale: await loadScale(tx),
        people: await tx
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(or(users.active, eq(users.id, document.userId)))
          .orderBy(asc(sql`lower(${users.name})`)),
      };
    });
  }

  async function comparison(
    tx: TenantTransaction,
    document: Document,
    content: DocumentContent,
  ): Promise<{ content: DocumentContent; changes: OrderChange[] }> {
    const [order] = await tx.select().from(orders).where(eq(orders.id, document.orderId));
    return compareWithOrder(
      content,
      await bookedItems(tx, order!, document.kind),
      { days: daysIn(order!.startsOn, order!.endsOn), scale: await loadScale(tx) },
      randomUUID,
    );
  }

  /** Gleicht den Stand aus dem Editor mit dem Auftrag ab. Gespeichert wird dabei nichts. */
  async function adopt(actor: Actor, id: string, content: unknown): Promise<DocumentContent> {
    const checked = checkedContent(content);
    return withTenant(tenantOf(actor), async (tx) => {
      const document = await find(tx, actor, id);
      if (!document) throw gone();
      return (await comparison(tx, document, checked)).content;
    });
  }

  /** Die Seiten zum Stand im Editor, ohne ihn zu speichern. */
  async function preview(actor: Actor, id: string, input: DraftInput): Promise<Pages | null> {
    const logo = await loadLogo(tenantOf(actor));
    return withTenant(tenantOf(actor), async (tx) => {
      const document = await find(tx, actor, id);
      if (!document) return null;
      const values = await checkedDraft(tx, document, input);
      const around = await surroundings(tx, document);
      const [contact] = await tx.select().from(users).where(eq(users.id, values.userId));
      return arrange(
        { ...document, ...values, taxation: taxationOf(document, around.company) },
        around,
        contact!.name,
        logo && { source: `/api/logo/${logo.fileId}`, width: logo.width, height: logo.height },
      );
    });
  }

  /** Die Datei eines fertigen Belegs: das PDF oder die Seiten für den Bildschirm. */
  async function file(actor: Actor, id: string, part: 'pdf' | 'pages') {
    const document = await withTenant(tenantOf(actor), (tx) => find(tx, actor, id));
    const fileId = part === 'pdf' ? document?.pdfFileId : document?.pagesFileId;
    const found = fileId ? await files.open(tenantOf(actor), fileId) : null;
    return found && { content: found.content, name: fileName(document!) };
  }

  async function pages(actor: Actor, id: string): Promise<Pages | null> {
    const found = await file(actor, id, 'pages');
    return found && (JSON.parse(found.content.toString('utf8')) as Pages);
  }

  /* Schreiben */

  async function create(actor: Actor, orderId: string, kind: DocumentKind): Promise<string> {
    if (!mayHandle(actor, kind)) throw gone();
    return withTenant(tenantOf(actor), async (tx) => {
      const order = await lockOrder(tx, orderId);
      if (order.status === 'cancelled') {
        throw new InputError('form', 'Der Auftrag ist abgesagt. Nimm ihn zuerst wieder auf.');
      }
      const template = templateFor(await loadTemplates(tx), null);
      const [created] = await tx
        .insert(documents)
        .values({
          companyId: actor.companyId,
          orderId,
          kind,
          ...(await takeNumber(tx, actor.companyId, kind, today())),
          userId: actor.id,
          content: {
            groups: groupsFrom(await bookedItems(tx, order, kind), randomUUID),
            discount: 0,
            texts: startTexts(template.texts, kind),
            orderDays: daysIn(order.startsOn, order.endsOn),
          },
          validUntil: kind === 'quote' ? addDays(today(), template.validDays) : null,
        })
        .returning({ id: documents.id });
      return created!.id;
    });
  }

  async function checkedDraft(tx: TenantTransaction, document: Document, input: DraftInput) {
    const { userId, templateId } = input;
    const [contact] = isId(userId)
      ? await tx.select({ id: users.id }).from(users).where(eq(users.id, userId))
      : [];
    if (!contact) throw new InputError('form', 'Wähl einen Ansprechpartner.');
    const templates = await loadTemplates(tx);
    return {
      content: checkedContent(input.content),
      // „start“ ist die mitgelieferte Vorlage, die in keiner Tabelle steht.
      templateId: templates.some((one) => one.id === templateId && isId(one.id))
        ? (templateId as string)
        : null,
      userId: contact.id,
      validUntil: document.kind === 'quote' ? calendarDay('validUntil', input.validUntil) : null,
    };
  }

  /** revision: der Stand, den der Editor geladen hat. Gibt den neuen zurück. */
  async function save(
    actor: Actor,
    id: string,
    revision: number,
    input: DraftInput,
  ): Promise<number> {
    return withTenant(tenantOf(actor), async (tx) => {
      const document = await lock(tx, actor, id);
      if (document.status !== 'draft') throw notDraft();
      if (document.revision !== revision) {
        throw new InputError(
          'form',
          'Jemand anderes hat den Beleg inzwischen geändert. Lade die Seite neu, bevor du weitermachst.',
        );
      }
      const values = await checkedDraft(tx, document, input);
      await tx
        .update(documents)
        .set({ ...values, revision: revision + 1 })
        .where(eq(documents.id, id));
      return revision + 1;
    });
  }

  /** Nur Entwürfe. War es der letzte, bekommt der nächste Beleg seine Nummer. */
  async function remove(actor: Actor, id: string): Promise<void> {
    await withTenant(tenantOf(actor), async (tx) => {
      const document = await find(tx, actor, id, { lock: true });
      if (!document) return;
      if (document.status !== 'draft') {
        throw new InputError('form', 'Fertige Belege lassen sich nicht löschen.');
      }
      await tx.delete(documents).where(eq(documents.id, id));
    });
  }

  /** Schreibt das PDF. Danach ändert sich der Beleg nicht mehr. */
  async function issue(actor: Actor, id: string): Promise<void> {
    const tenant = tenantOf(actor);
    const logo = await loadLogo(tenant);
    await files.withGenerated(tenant, async (tx, store) => {
      const document = await lock(tx, actor, id);
      if (document.status !== 'draft') throw notDraft();
      const around = await surroundings(tx, document);
      const [blocker] = blockersOf(document, around.customer, around.order);
      if (blocker) throw new InputError('form', blocker);
      const otherVersions = and(
        eq(documents.kind, document.kind),
        eq(documents.number, document.number),
        ne(documents.id, id),
      );
      const [accepted] = await tx
        .select({ id: documents.id })
        .from(documents)
        .where(and(otherVersions, eq(documents.status, 'accepted')));
      if (accepted) {
        throw new InputError('form', 'Der Kunde hat schon eine andere Version angenommen.');
      }
      const [contact] = await tx.select().from(users).where(eq(users.id, document.userId));
      const taxation = taxationOf(document, around.company);
      const pages = arrange(
        { ...document, taxation },
        around,
        contact!.name,
        logo && {
          source: `data:image/png;base64,${logo.png.toString('base64')}`,
          width: logo.width,
          height: logo.height,
        },
      );
      const pdf = await drawPdf(pages, {
        title: `${kindLabels[document.kind]} ${documentTitle(document)}`,
        author: around.company.name,
        logo: logo?.png ?? null,
      });
      const name = fileName(document);
      const pdfFileId = await store({ name, mimeType: 'application/pdf', content: pdf });
      const pagesFileId = await store({
        name: name.replace(/pdf$/, 'json'),
        mimeType: 'application/json',
        content: Buffer.from(JSON.stringify(pages)),
      });
      await tx.update(documents).set({ status: 'replaced', decidedOn: null }).where(otherVersions);
      await tx
        .update(documents)
        .set({ status: 'issued', taxation, issuedOn: today(), pdfFileId, pagesFileId })
        .where(eq(documents.id, id));
    });
  }

  /** Ein neuer Entwurf mit derselben Nummer. Gibt es ihn schon, geht es dort weiter. */
  async function newVersion(actor: Actor, id: string): Promise<string> {
    return withTenant(tenantOf(actor), async (tx) => {
      const document = await lock(tx, actor, id);
      if (document.status === 'draft') return id;
      if (document.status === 'accepted') {
        throw new InputError('form', 'Das Angebot ist angenommen. Nimm das zuerst zurück.');
      }
      const [newest] = await tx
        .select()
        .from(documents)
        .where(and(eq(documents.kind, document.kind), eq(documents.number, document.number)))
        .orderBy(desc(documents.version))
        .limit(1);
      if (newest!.status === 'draft') return newest!.id;
      if (newest!.id !== id) {
        throw new InputError('form', 'Es gibt schon eine neuere Version. Mach dort weiter.');
      }
      const template = templateFor(await loadTemplates(tx), document.templateId);
      const { companyId, orderId, kind, number, sequence, sequenceYear, quoteId, content } =
        document;
      const [created] = await tx
        .insert(documents)
        .values({
          companyId,
          orderId,
          kind,
          number,
          sequence,
          sequenceYear,
          quoteId,
          content,
          version: document.version + 1,
          templateId: document.templateId,
          userId: actor.id,
          validUntil: kind === 'quote' ? addDays(today(), template.validDays) : null,
          // Eine Bestätigung bleibt beim Satz des Angebots, das der Kunde angenommen hat.
          taxation: quoteId ? document.taxation : null,
        })
        .returning({ id: documents.id });
      return created!.id;
    });
  }

  async function markSent(actor: Actor, id: string, sentTo: string): Promise<void> {
    await withTenant(tenantOf(actor), async (tx) => {
      const document = await lock(tx, actor, id);
      if (document.status === 'draft') throw gone();
      await tx.update(documents).set({ sentAt: new Date(), sentTo }).where(eq(documents.id, id));
    });
  }

  async function lockIssuedQuote(tx: TenantTransaction, actor: Actor, id: string) {
    // Erst der Auftrag, dann der Beleg: dieselbe Reihenfolge wie beim Anlegen.
    const unlocked = await find(tx, actor, id);
    if (unlocked?.kind !== 'quote') throw gone();
    const order = await lockOrder(tx, unlocked.orderId);
    const quote = await lock(tx, actor, id);
    if (quote.status !== 'issued') {
      throw new InputError('form', 'Der Stand des Angebots hat sich geändert. Lade die Seite neu.');
    }
    return { order, quote };
  }

  /**
   * Der Kunde nimmt an: Der Auftrag ist fest gebucht, und die Auftragsbestätigung liegt als Entwurf
   * bereit. Gibt ihre Kennung zurück.
   */
  async function accept(actor: Actor, id: string): Promise<string> {
    return withTenant(tenantOf(actor), async (tx) => {
      const { order, quote } = await lockIssuedQuote(tx, actor, id);
      if (order.status === 'cancelled') {
        throw new InputError('form', 'Der Auftrag ist abgesagt. Nimm ihn zuerst wieder auf.');
      }
      await tx
        .update(documents)
        .set({ status: 'accepted', decidedOn: today() })
        .where(eq(documents.id, id));
      if (order.status !== 'confirmed') {
        await tx.update(orders).set({ status: 'confirmed' }).where(eq(orders.id, order.id));
      }
      const [existing] = await tx
        .select({ id: documents.id })
        .from(documents)
        .where(and(eq(documents.quoteId, id), eq(documents.status, 'draft')));
      if (existing) return existing.id;
      const { texts } = templateFor(await loadTemplates(tx), quote.templateId);
      const own = startTexts(texts, 'confirmation');
      const [created] = await tx
        .insert(documents)
        .values({
          companyId: actor.companyId,
          orderId: order.id,
          kind: 'confirmation',
          ...(await takeNumber(tx, actor.companyId, 'confirmation', today())),
          quoteId: id,
          templateId: quote.templateId,
          userId: quote.userId,
          content: {
            ...quote.content,
            texts: { ...quote.content.texts, intro: own.intro, closing: own.closing },
          },
          taxation: quote.taxation,
        })
        .returning({ id: documents.id });
      return created!.id;
    });
  }

  /** cancelOrder: den Auftrag gleich mit absagen, dann ist das Material wieder frei. */
  async function decline(
    actor: Actor,
    id: string,
    { cancelOrder }: { cancelOrder: boolean },
  ): Promise<void> {
    await withTenant(tenantOf(actor), async (tx) => {
      const { order } = await lockIssuedQuote(tx, actor, id);
      await tx
        .update(documents)
        .set({ status: 'declined', decidedOn: today() })
        .where(eq(documents.id, id));
      if (!cancelOrder || order.status === 'cancelled') return;
      if (order.status !== 'tentative') {
        throw new InputError(
          'form',
          'Der Auftrag ist schon fest gebucht. Sag ihn am Auftrag selbst ab, wenn das stimmt.',
        );
      }
      await tx.update(orders).set({ status: 'cancelled' }).where(eq(orders.id, order.id));
    });
  }

  /** Nimmt Annahme oder Ablehnung zurück, etwa nach einem falschen Klick. Der Auftrag bleibt, wie er ist. */
  async function reopen(actor: Actor, id: string): Promise<void> {
    await withTenant(tenantOf(actor), async (tx) => {
      const quote = await lock(tx, actor, id);
      if (quote.status !== 'accepted' && quote.status !== 'declined') throw gone();
      const [confirmation] = await tx
        .select({ id: documents.id })
        .from(documents)
        .where(and(eq(documents.quoteId, id), eq(documents.status, 'issued')));
      if (confirmation) {
        throw new InputError('form', 'Dazu gibt es schon eine fertige Auftragsbestätigung.');
      }
      await tx
        .update(documents)
        .set({ status: 'issued', decidedOn: null })
        .where(eq(documents.id, id));
    });
  }

  return {
    list,
    ofOrder,
    get,
    editing,
    adopt,
    preview,
    file,
    pages,
    create,
    save,
    remove,
    issue,
    newVersion,
    markSent,
    accept,
    decline,
    reopen,
  };
}

type Order = typeof orders.$inferSelect;

export type DocumentService = ReturnType<typeof createDocumentService>;
export type DocumentDetails = NonNullable<Awaited<ReturnType<DocumentService['get']>>>;
export type DocumentEditing = NonNullable<Awaited<ReturnType<DocumentService['editing']>>>;

/** Was noch fehlt, bevor ein Beleg fertig werden kann. */
function blockersOf(
  { kind, content, validUntil }: Pick<Document, 'kind' | 'content' | 'validUntil'>,
  customer: CustomerFacts | null,
  order: Pick<Order, 'status'>,
): string[] {
  const missing: string[] = [];
  if (order.status === 'cancelled') missing.push('Der Auftrag ist abgesagt.');
  if (!customer) missing.push('Der Auftrag hat noch keinen Kunden. Trag ihn am Auftrag ein.');
  if (content.groups.every((group) => group.items.length === 0)) {
    missing.push('Der Beleg hat noch keine Positionen.');
  }
  if (kind !== 'delivery') {
    const [first, ...others] = unpriced(content);
    if (first) {
      const more = others.length ? ` und ${others.length} weitere` : '';
      missing.push(`Es fehlt ein Preis: ${first.name}${more}. Trag 0 ein, wenn es nichts kostet.`);
    }
  }
  if (kind === 'quote' && !validUntil) missing.push('Trag ein, bis wann das Angebot gilt.');
  return missing;
}

/** Was auf einem Geschäftsbrief üblich oder Pflicht ist und noch leer steht. Hält nichts auf. */
function notesOf(
  kind: DocumentKind,
  customer: CustomerFacts | null,
  company: typeof companies.$inferSelect,
): string[] {
  const notes: string[] = [];
  if (customer && (!customer.street || !customer.city)) {
    notes.push('Beim Kunden fehlt die Anschrift.');
  }
  if (!company.street || !company.city) notes.push('In den Firmendaten fehlt eure Anschrift.');
  if (kind !== 'delivery' && !company.owners) {
    notes.push('Unter „Einstellungen, Belege“ fehlt, wem die Firma gehört oder wer sie leitet.');
  }
  return notes;
}

/** „Angebot AN-2027-0001.pdf“, ohne Zeichen, die in Dateinamen stören. */
export const fileName = (document: Pick<Document, 'kind' | 'number' | 'version'>) =>
  `${kindLabels[document.kind]} ${documentTitle(document)}.pdf`.replace(/[\\/:*?"<>|]/g, '-');

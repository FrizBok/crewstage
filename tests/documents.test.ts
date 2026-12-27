import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Pool } from 'pg';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditChanges, auditTitle } from '../src/server/audit-texts.ts';
import type { DocumentDetails } from '../src/server/documents/documents.ts';
import {
  type DocumentContent,
  type DocumentKind,
  startTemplate,
} from '../src/server/documents/model.ts';
import type { ItemType } from '../src/server/orders/availability.ts';
import type { Actor } from '../src/server/stock/shared.ts';
import { group, item } from './setup/documents.ts';
import { companyInput, type Stock, stockCompany, stockServices } from './setup/stock.ts';
import { appPool, ownerPool } from './setup/tenants.ts';

let today = '2027-01-04';
let owner: Pool;
let app: Pool;
let stock: Stock;

beforeAll(async () => {
  owner = ownerPool();
  app = appPool(10);
  stock = await stockServices(app, () => today);
});
beforeEach(() => {
  today = '2027-01-04';
});
afterAll(() => Promise.all([owner.end(), app.end()]));

/** Firma mit Kunde und einem dreitägigen Auftrag, auf dem Material gebucht ist. */
async function company() {
  const base = await stockCompany(owner, stock);
  const { chef, tenant } = base;
  const customerId = await stock.customers.create(chef, {
    name: 'Stadtwerke',
    contact: 'Alex Beispiel',
    street: 'Testplatz 2',
    postalCode: '12345',
    city: 'Musterstadt',
    email: 'alex@example.com',
  });
  const plan = (name = 'Sommerfest', more = {}) =>
    stock.orders.create(chef, {
      name,
      kind: 'event',
      customerId,
      startsOn: '2027-01-07',
      startsAt: '08:00',
      endsOn: '2027-01-09',
      endsAt: '18:00',
      ...more,
    });
  const book = (orderId: string, id: string, quantity: number, type: ItemType = 'article') =>
    stock.bookings.set(
      chef,
      orderId,
      { type, id },
      { quantity: String(quantity), isConfirmed: true },
    );
  const get = async (id: string, actor: Actor = chef) => (await stock.documents.get(actor, id))!;
  /** Ändert den Entwurf so, wie es der Editor tut. */
  const edit = async (
    id: string,
    change: (content: DocumentContent) => DocumentContent,
    more: Partial<DocumentDetails> = {},
  ) => {
    const { content, templateId, userId, validUntil, revision } = { ...(await get(id)), ...more };
    return stock.documents.save(chef, id, revision, {
      content: change(content),
      templateId,
      userId,
      validUntil,
    });
  };
  const useTaxation = (taxation: string) =>
    stock.company.update(tenant, companyInput({ taxation }));
  const speakers = await base.quantityOf('Lautsprecher', 20, {
    dailyPrice: '50',
    pricing: 'scale',
  });
  const cables = await base.quantityOf('Kabel', 100, { dailyPrice: '2', pricing: 'daily' });
  const orderId = await plan();
  await book(orderId, speakers, 4);
  await book(orderId, cables, 10);
  const issued = async (kind: DocumentKind = 'quote', order = orderId) => {
    const id = await stock.documents.create(chef, order, kind);
    await stock.documents.issue(chef, id);
    return id;
  };
  const text = async (id: string) =>
    (await stock.documents.pages(chef, id))!.pages
      .flat()
      .flatMap((mark) => (mark.type === 'text' ? mark.text : []))
      .join(' ')
      .replaceAll('\u00a0', ' ');
  return {
    ...base,
    customerId,
    orderId,
    speakers,
    cables,
    plan,
    book,
    get,
    edit,
    useTaxation,
    issued,
    text,
  };
}

const itemsOf = ({ content }: { content: DocumentContent }) =>
  content.groups.flatMap((one) => one.items);

describe('Positionen aus dem Auftrag', () => {
  it('übernimmt Material nach Gewerk, mit Preis und Faktor für die Miettage', async () => {
    const { chef, orderId, get } = await company();
    const quote = await get(await stock.documents.create(chef, orderId, 'quote'));
    expect(quote.content.groups.map((one) => one.name)).toEqual(['Ton']);
    expect(itemsOf(quote)).toMatchObject([
      { name: 'Kabel', quantity: 10, priceCents: 2_00, days: 3, factor: 3, usesScale: false },
      { name: 'Lautsprecher', quantity: 4, priceCents: 50_00, days: 3, factor: 2, usesScale: true },
    ]);
    // 10 x 2 x 3 + 4 x 50 x 2
    expect(quote.totals).toMatchObject({ netCents: 460_00, vatCents: 87_40, totalCents: 547_40 });
    // Dieselbe Summe wie am Auftrag.
    const order = (await stock.orders.get(chef, orderId))!;
    expect(order.lines.reduce((all, line) => all + line.priceCents!, 0)).toBe(460_00);
  });

  it('nimmt für ein Case den Preis seines Inhalts, auch wenn es schon geladen ist', async () => {
    const { chef, plan, book, cables, speakers, get } = await company();
    const caseId = await stock.cases.create(chef, { name: 'Kabelcase' });
    await stock.cases.setQuantity(chef, caseId, { articleId: cables, quantity: '5' });
    const orderId = await plan('Mit Case');
    await book(orderId, caseId, 1, 'case');
    const quoteId = await stock.documents.create(chef, orderId, 'quote');
    const expected = { name: 'Kabelcase', description: '5 × Kabel', priceCents: 10_00, factor: 3 };
    expect(itemsOf(await get(quoteId))).toMatchObject([expected]);

    // Rechnet der Inhalt teils nach Staffel, steht der Preis für den ganzen Zeitraum da.
    await stock.cases.setQuantity(chef, caseId, { articleId: speakers, quantity: '1' });
    const mixed = await get(await stock.documents.create(chef, orderId, 'quote'));
    expect(itemsOf(mixed)).toMatchObject([{ priceCents: 130_00, factor: 1, days: null }]);

    await stock.orders.setStatus(chef, orderId, 'confirmed');
    await stock.loading.load(chef, orderId, (await stock.cases.get(chef, caseId))!.code);
    const loaded = await get(await stock.documents.create(chef, orderId, 'quote'));
    expect(itemsOf(loaded)).toMatchObject([{ priceCents: 130_00 }]);
    const delivery = await get(await stock.documents.create(chef, orderId, 'delivery'));
    expect(itemsOf(delivery)).toMatchObject([
      { name: 'Kabelcase', description: '5 × Kabel\n1 × Lautsprecher', priceCents: null },
    ]);
  });

  it('gleicht Änderungen am Auftrag ab und lässt Eigenes stehen', async () => {
    const {
      chef,
      tenant: _,
      orderId,
      speakers,
      cables,
      quantityOf,
      book,
      get,
      edit,
    } = await company();
    const id = await stock.documents.create(chef, orderId, 'quote');
    await edit(id, (content) => ({
      ...content,
      groups: [
        ...content.groups.map((one) => ({
          ...one,
          items: one.items.map((position) =>
            position.name === 'Lautsprecher' ? { ...position, priceCents: 40_00 } : position,
          ),
        })),
        group('Personal', item({ name: 'Techniker' })),
      ],
    }));
    expect((await stock.documents.editing(chef, id))!.changes).toEqual([]);

    const lamp = await quantityOf('Lampe', 5, { dailyPrice: '10' });
    await book(orderId, lamp, 2);
    await book(orderId, speakers, 6);
    await book(orderId, cables, 0);
    await stock.orders.update(chef, orderId, {
      name: 'Sommerfest',
      kind: 'event',
      customerId: (await get(id)).customer!.id,
      startsOn: '2027-01-07',
      startsAt: '08:00',
      endsOn: '2027-01-08',
      endsAt: '18:00',
    });
    const { changes } = (await stock.documents.editing(chef, id))!;
    expect(changes).toEqual([
      { type: 'changed', name: 'Zeitraum', text: '2 Tage statt 3 Tage' },
      { type: 'removed', name: 'Kabel', text: '' },
      { type: 'changed', name: 'Lautsprecher', text: '6 statt 4' },
      { type: 'added', name: 'Lampe', text: '' },
    ]);
    const adopted = await stock.documents.adopt(chef, id, (await get(id)).content);
    expect(itemsOf({ content: adopted })).toMatchObject([
      { name: 'Lautsprecher', quantity: 6, priceCents: 40_00, days: 2, factor: 1.5 },
      { name: 'Lampe', quantity: 2 },
      { name: 'Techniker', quantity: 1 },
    ]);
    await edit(id, () => adopted);
    expect((await stock.documents.editing(chef, id))!.changes).toEqual([]);
  });

  it('nimmt für den Lieferschein, was geladen ist, sonst was gebucht ist, immer ohne Preise', async () => {
    const { chef, orderId, speakers, get } = await company();
    await stock.orders.setStatus(chef, orderId, 'confirmed');
    const before = await get(await stock.documents.create(chef, orderId, 'delivery'));
    expect(itemsOf(before).map((one) => [one.name, one.quantity, one.priceCents])).toEqual([
      ['Kabel', 10, null],
      ['Lautsprecher', 4, null],
    ]);
    await stock.loading.loadQuantity(chef, orderId, speakers, { amount: '3' });
    const after = await get(await stock.documents.create(chef, orderId, 'delivery'));
    expect(itemsOf(after).map((one) => [one.name, one.quantity])).toEqual([['Lautsprecher', 3]]);
    expect(after.totals).toBeNull();
  });
});

describe('Fertigstellen', () => {
  it('schreibt ein PDF und lässt danach keine Änderung mehr zu', async () => {
    const { chef, orderId, get, edit, text } = await company();
    const id = await stock.documents.create(chef, orderId, 'quote');
    await stock.documents.issue(chef, id);
    const quote = await get(id);
    expect(quote).toMatchObject({
      status: 'issued',
      number: 'AN-2027-0001',
      issuedOn: '2027-01-04',
      validUntil: '2027-01-18',
      taxation: 'standard',
    });
    const pdf = (await stock.documents.file(chef, id, 'pdf'))!;
    expect(pdf.name).toBe('Angebot AN-2027-0001.pdf');
    expect(pdf.content.subarray(0, 5).toString()).toBe('%PDF-');
    expect(await text(id)).toContain('547,40 €');

    await expect(edit(id, (content) => content)).rejects.toThrow('schon fertig');
    await expect(stock.documents.issue(chef, id)).rejects.toThrow('schon fertig');
    await expect(stock.documents.remove(chef, id)).rejects.toThrow('nicht löschen');
    await expect(stock.orders.remove(chef, orderId)).rejects.toThrow('gibt es Belege');
  });

  it('braucht Kunde, Positionen, Preise und eine Frist und hinterlässt sonst keine Dateien', async () => {
    const { chef, tenant, orderId, plan, edit, get } = await company();
    const id = await stock.documents.create(
      chef,
      await plan('Ohne alles', { customerId: '' }),
      'quote',
    );
    await expect(stock.documents.issue(chef, id)).rejects.toThrow('keinen Kunden');
    expect((await get(id)).blockers).toHaveLength(2);

    const second = await stock.documents.create(chef, orderId, 'quote');
    await edit(second, (content) => ({
      ...content,
      groups: [group('', item({ name: 'Nebel', priceCents: null }))],
    }));
    await expect(stock.documents.issue(chef, second)).rejects.toThrow('Es fehlt ein Preis: Nebel');
    await edit(
      second,
      (content) => ({ ...content, groups: [group('', item({ priceCents: 0 }))] }),
      {
        validUntil: '',
      },
    );
    await expect(stock.documents.issue(chef, second)).rejects.toThrow('bis wann');
    expect(await readdir(path.join(stock.directory, tenant.companyId)).catch(() => [])).toEqual([]);
  });

  it('zeigt das Logo in PDF und Seiten, auch als WebP', async () => {
    const { chef, tenant, issued } = await company();
    const content = await sharp({
      create: { width: 300, height: 100, channels: 4, background: '#00707a' },
    })
      .webp()
      .toBuffer();
    await stock.files.setLogo(tenant, { name: 'logo.webp', content });
    const id = await issued();
    const pages = (await stock.documents.pages(chef, id))!;
    expect(pages.logo).toMatch(/^data:image\/png;base64,/);
    const logo = pages.pages[0]!.find((mark) => mark.type === 'logo')!;
    expect(logo.width / logo.height).toBeCloseTo(3, 1);
  });

  it('merkt, wenn zwei Leute denselben Entwurf ändern', async () => {
    const { chef, orderId, edit, get } = await company();
    const id = await stock.documents.create(chef, orderId, 'quote');
    const { revision } = await get(id);
    await edit(id, (content) => ({ ...content, discount: 5 }));
    await expect(edit(id, (content) => content, { revision })).rejects.toThrow('Jemand anderes');
    expect((await get(id)).content.discount).toBe(5);
  });

  it('stellt bei zwei Klicks zugleich nur einmal fertig', async () => {
    const { chef, tenant, orderId } = await company();
    const id = await stock.documents.create(chef, orderId, 'quote');
    const results = await Promise.allSettled([
      stock.documents.issue(chef, id),
      stock.documents.issue(chef, id),
    ]);
    expect(results.map((one) => one.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await readdir(path.join(stock.directory, tenant.companyId))).toHaveLength(2);
  });
});

describe('Besteuerung', () => {
  it('folgt im Entwurf der Firma und steht danach fest', async () => {
    const { chef, orderId, useTaxation, get, text } = await company();
    const id = await stock.documents.create(chef, orderId, 'quote');
    await useTaxation('small_business');
    expect((await get(id)).totals).toMatchObject({ vatCents: 0, totalCents: 460_00 });
    await useTaxation('standard');
    expect((await get(id)).totals!.totalCents).toBe(547_40);
    await stock.documents.issue(chef, id);

    await useTaxation('small_business');
    const quote = await get(id);
    expect(quote).toMatchObject({ taxation: 'standard', differsFromCompany: true });
    expect(quote.totals!.totalCents).toBe(547_40);
    expect(await text(id)).toContain('Umsatzsteuer 19 %');
    const [listed] = (await stock.documents.list(chef, 'quote')).documents;
    expect(listed!.totalCents).toBe(547_40);
  });

  it('nimmt die Auftragsbestätigung vom Angebot mit, auch in neuen Versionen', async () => {
    const { chef, issued, useTaxation, get, text } = await company();
    await useTaxation('small_business');
    const quoteId = await issued();
    await useTaxation('standard');
    const confirmationId = await stock.documents.accept(chef, quoteId);
    expect((await get(confirmationId)).taxation).toBe('small_business');
    await stock.documents.issue(chef, confirmationId);
    expect(await text(confirmationId)).toContain('§ 19 UStG');
    const next = await stock.documents.newVersion(chef, confirmationId);
    expect((await get(next)).taxation).toBe('small_business');
  });
});

describe('Versionen', () => {
  it('behalten die Nummer und ersetzen die alte erst, wenn sie fertig sind', async () => {
    const { chef, issued, get } = await company();
    const first = await issued();
    const second = await stock.documents.newVersion(chef, first);
    expect(await stock.documents.newVersion(chef, first)).toBe(second);
    expect((await get(second)).title).toBe('AN-2027-0001, Version 2');
    expect((await get(first)).status).toBe('issued');
    await stock.documents.issue(chef, second);
    expect((await get(first)).status).toBe('replaced');
    expect(await stock.documents.file(chef, first, 'pdf')).not.toBeNull();
    await expect(stock.documents.newVersion(chef, first)).rejects.toThrow('neuere Version');
    await expect(stock.documents.accept(chef, first)).rejects.toThrow('Stand');
  });

  it('ersetzen kein Angebot, das der Kunde schon angenommen hat', async () => {
    const { chef, issued } = await company();
    const first = await issued();
    const second = await stock.documents.newVersion(chef, first);
    await stock.documents.accept(chef, first);
    await expect(stock.documents.issue(chef, second)).rejects.toThrow('andere Version angenommen');
    await expect(stock.documents.newVersion(chef, first)).rejects.toThrow('angenommen');
  });

  it('ersetzen auch ein abgelehntes Angebot', async () => {
    const { chef, issued, get } = await company();
    const first = await issued();
    await stock.documents.decline(chef, first, { cancelOrder: false });
    await stock.documents.issue(chef, await stock.documents.newVersion(chef, first));
    expect(await get(first)).toMatchObject({ status: 'replaced', decidedOn: null });
  });
});

describe('Entscheidung des Kunden', () => {
  it('bucht bei Annahme den Auftrag fest und legt die Bestätigung an', async () => {
    const { chef, orderId, issued, get, text } = await company();
    const quoteId = await issued();
    const confirmationId = await stock.documents.accept(chef, quoteId);
    expect((await stock.orders.get(chef, orderId))!.status).toBe('confirmed');
    expect(await get(quoteId)).toMatchObject({
      status: 'accepted',
      decidedOn: '2027-01-04',
      confirmation: { id: confirmationId, status: 'draft' },
    });
    const confirmation = await get(confirmationId);
    expect(confirmation).toMatchObject({ kind: 'confirmation', number: 'AB-2027-0001' });
    expect(itemsOf(confirmation)).toEqual(itemsOf(await get(quoteId)));
    await stock.documents.issue(chef, confirmationId);
    expect(await text(confirmationId)).toContain('AN-2027-0001');
    await expect(stock.documents.reopen(chef, quoteId)).rejects.toThrow('fertige Auftragsbest');
  });

  it('lässt sich zurücknehmen und benutzt danach denselben Entwurf', async () => {
    const { chef, issued, get } = await company();
    const quoteId = await issued();
    const confirmationId = await stock.documents.accept(chef, quoteId);
    await stock.documents.reopen(chef, quoteId);
    expect(await get(quoteId)).toMatchObject({ status: 'issued', decidedOn: null });
    expect(await stock.documents.accept(chef, quoteId)).toBe(confirmationId);
  });

  it('nimmt nur einmal an, auch bei zwei Klicks zugleich', async () => {
    const { chef, issued } = await company();
    const quoteId = await issued();
    const results = await Promise.allSettled([
      stock.documents.accept(chef, quoteId),
      stock.documents.accept(chef, quoteId),
    ]);
    expect(results.map((one) => one.status).sort()).toEqual(['fulfilled', 'rejected']);
    const { documents } = await stock.documents.list(chef, 'confirmation');
    expect(documents).toHaveLength(1);
  });

  it('gibt bei Ablehnung auf Wunsch das Material wieder frei', async () => {
    const { chef, orderId, speakers, issued } = await company();
    const free = async () =>
      (await stock.bookings.perDay(chef, [speakers], '2027-01-07', 1)).get(speakers)!.free;
    const quoteId = await issued();
    await stock.documents.decline(chef, quoteId, { cancelOrder: false });
    expect(await free()).toEqual([16]);
    await stock.documents.reopen(chef, quoteId);
    await stock.documents.decline(chef, quoteId, { cancelOrder: true });
    expect((await stock.orders.get(chef, orderId))!.status).toBe('cancelled');
    expect(await free()).toEqual([20]);
  });

  it('sagt einen fest gebuchten Auftrag nicht nebenbei ab', async () => {
    const { chef, orderId, issued, get } = await company();
    const quoteId = await issued();
    await stock.orders.setStatus(chef, orderId, 'confirmed');
    await expect(stock.documents.decline(chef, quoteId, { cancelOrder: true })).rejects.toThrow(
      'fest gebucht',
    );
    expect((await get(quoteId)).status).toBe('issued');
  });

  it('merkt, wenn die Frist vorbei ist', async () => {
    const { issued, get } = await company();
    const quoteId = await issued();
    today = '2027-01-18';
    expect((await get(quoteId)).isExpired).toBe(false);
    today = '2027-01-19';
    expect((await get(quoteId)).isExpired).toBe(true);
  });
});

describe('Nummern', () => {
  const numbers = async (chef: Actor, kind: DocumentKind) =>
    (await stock.documents.list(chef, kind)).documents.map((one) => one.title).sort();

  it('laufen je Belegart, auch gleichzeitig, und beginnen jedes Jahr neu', async () => {
    const { chef, orderId } = await company();
    await Promise.all(
      Array.from({ length: 4 }, () => stock.documents.create(chef, orderId, 'quote')),
    );
    await stock.documents.create(chef, orderId, 'delivery');
    expect(await numbers(chef, 'quote')).toEqual([1, 2, 3, 4].map((one) => `AN-2027-000${one}`));
    expect(await numbers(chef, 'delivery')).toEqual(['LS-2027-0001']);
    today = '2028-01-02';
    await stock.documents.create(chef, orderId, 'quote');
    expect(await numbers(chef, 'quote')).toContain('AN-2028-0001');
  });

  it('vergeben die Nummer eines gelöschten letzten Entwurfs wieder', async () => {
    const { chef, orderId } = await company();
    await stock.documents.create(chef, orderId, 'quote');
    await stock.documents.remove(chef, await stock.documents.create(chef, orderId, 'quote'));
    await stock.documents.create(chef, orderId, 'quote');
    expect(await numbers(chef, 'quote')).toEqual(['AN-2027-0001', 'AN-2027-0002']);
  });

  it('folgen dem eigenen Muster und der eigenen Startnummer', async () => {
    const { chef, orderId } = await company();
    const start = {
      quote: { pattern: 'A{nr}', startNumber: '250' },
      confirmation: { pattern: 'AB-{jahr}-{nr}', startNumber: '1' },
      delivery: { pattern: 'LS-{jahr}-{nr}', startNumber: '40' },
    };
    await stock.numbers.save(chef, start);
    expect(await stock.numbers.get(chef)).toMatchObject({
      quote: { number: 'A0250' },
      confirmation: { number: 'AB-2027-0001' },
      delivery: { number: 'LS-2027-0040' },
    });
    await stock.documents.create(chef, orderId, 'quote');
    await stock.documents.create(chef, orderId, 'delivery');
    today = '2028-01-02';
    expect(await stock.numbers.get(chef)).toMatchObject({
      quote: { number: 'A0251' },
      delivery: { number: 'LS-2028-0001' },
    });
    for (const pattern of ['', 'AN', '{nr}{nr}', 'AN{nr}<b>']) {
      await expect(
        stock.numbers.save(chef, { ...start, quote: { pattern, startNumber: '1' } }),
      ).rejects.toMatchObject({ field: 'quotePattern' });
    }
  });

  it('überspringen eine Nummer, die es aus einem alten Muster schon gibt', async () => {
    const { chef, orderId } = await company();
    const save = (pattern: string) =>
      stock.numbers.save(chef, {
        quote: { pattern, startNumber: '1' },
        confirmation: { pattern: 'AB{nr}', startNumber: '1' },
        delivery: { pattern: 'LS{nr}', startNumber: '1' },
      });
    await save('X-2027-{nr}');
    await stock.documents.create(chef, orderId, 'quote');
    today = '2027-06-01';
    await save('X-{jahr}-{nr}');
    await stock.documents.create(chef, orderId, 'quote');
    expect(await numbers(chef, 'quote')).toEqual(['X-2027-0001', 'X-2027-0002']);
  });
});

describe('Preisliste und Vorlagen', () => {
  it('verwaltet Leistungen', async () => {
    const { chef } = await company();
    const input = { name: 'Techniker', unit: 'hour', price: '45,00', description: '' };
    const id = await stock.services.create(chef, input);
    await expect(
      stock.services.create(chef, { ...input, name: 'techniker' }),
    ).rejects.toMatchObject({ field: 'name' });
    await expect(stock.services.create(chef, { ...input, price: '' })).rejects.toMatchObject({
      field: 'price',
    });
    await stock.services.update(chef, id, { ...input, price: '50' });
    expect(await stock.services.list(chef)).toMatchObject([{ priceCents: 50_00, unit: 'hour' }]);
    await stock.services.remove(chef, id);
    expect(await stock.services.list(chef)).toEqual([]);
  });

  it('beginnt mit der mitgelieferten Vorlage und hat immer genau einen Standard', async () => {
    const { chef } = await company();
    expect(await stock.templates.list(chef)).toEqual([startTemplate]);
    const first = await stock.templates.save(chef, 'start', { ...startTemplate, isDefault: false });
    const second = await stock.templates.save(chef, null, { ...startTemplate, name: 'Hochzeit' });
    const defaults = async () =>
      (await stock.templates.list(chef)).filter((one) => one.isDefault).map((one) => one.id);
    expect(await defaults()).toEqual([second]);
    await expect(
      stock.templates.save(chef, null, { ...startTemplate, name: 'hochzeit' }),
    ).rejects.toThrow('gibt es schon');
    await stock.templates.remove(chef, second);
    expect(await defaults()).toEqual([first]);
  });

  it('lässt Entwürfe den Standard nehmen, wenn ihre Vorlage gelöscht wird', async () => {
    const { chef, orderId, edit, get } = await company();
    await stock.templates.save(chef, 'start', startTemplate);
    const other = await stock.templates.save(chef, null, {
      ...startTemplate,
      name: 'Andere',
      isDefault: false,
      layout: { ...startTemplate.layout, font: 'lato' },
    });
    const id = await stock.documents.create(chef, orderId, 'quote');
    await edit(id, (content) => content, { templateId: other });
    const { content, userId, validUntil } = await get(id);
    const preview = await stock.documents.preview(chef, id, {
      content,
      userId,
      validUntil,
      templateId: other,
    });
    expect(preview!.font).toBe('lato');
    await stock.templates.remove(chef, other);
    await stock.documents.issue(chef, id);
    expect((await stock.documents.pages(chef, id))!.font).toBe('open-sans');
  });
});

describe('Rechte und Firmentrennung', () => {
  it('zeigt dem Lager nur Lieferscheine und Technikern nichts', async () => {
    const { as, chef, orderId, issued } = await company();
    const quoteId = await issued();
    const lager = as('lager');
    const deliveryId = await stock.documents.create(lager, orderId, 'delivery');
    expect((await stock.documents.ofOrder(lager, orderId)).map((one) => one.id)).toEqual([
      deliveryId,
    ]);
    expect((await stock.documents.ofOrder(chef, orderId)).length).toBe(2);
    expect(await stock.documents.ofOrder(as('techniker'), orderId)).toEqual([]);
    expect(await stock.documents.get(lager, quoteId)).toBeNull();
    expect(await stock.documents.file(lager, quoteId, 'pdf')).toBeNull();
    expect((await stock.documents.list(lager, 'quote')).documents).toEqual([]);
    await expect(stock.documents.create(lager, orderId, 'quote')).rejects.toThrow();
    await expect(stock.documents.newVersion(lager, quoteId)).rejects.toThrow();
    await expect(stock.documents.accept(lager, quoteId)).rejects.toThrow();
  });

  it('trennt die Firmen', async () => {
    const a = await company();
    const b = await company();
    const quoteId = await a.issued();
    expect(await stock.documents.get(b.chef, quoteId)).toBeNull();
    expect(await stock.documents.file(b.chef, quoteId, 'pdf')).toBeNull();
    await expect(stock.documents.create(b.chef, a.orderId, 'quote')).rejects.toThrow();
    const own = await stock.documents.create(b.chef, b.orderId, 'quote');
    const { content, templateId, validUntil, revision } = await b.get(own);
    await expect(
      stock.documents.save(b.chef, own, revision, {
        content,
        templateId,
        validUntil,
        userId: a.chef.id,
      }),
    ).rejects.toThrow('Ansprechpartner');
    expect(await stock.documents.get(b.chef, randomUUID())).toBeNull();
    expect(await stock.documents.get(b.chef, 'kaputt')).toBeNull();
  });
});

describe('Firmenangaben und Verlauf', () => {
  it('prüft die IBAN', async () => {
    const { tenant } = await company();
    const input = {
      owners: 'Inhaber: Kim Muster',
      registerEntry: '',
      taxNumber: '',
      vatId: '',
      website: '',
      bankName: '',
      iban: 'de02120300000000202051',
      bic: '',
    };
    await stock.company.updateLegal(tenant, input);
    expect(await stock.company.get(tenant)).toMatchObject({ iban: 'DE02 1203 0000 0000 2020 51' });
    await expect(
      stock.company.updateLegal(tenant, { ...input, iban: 'DE02120300000000202015' }),
    ).rejects.toMatchObject({ field: 'iban' });
  });

  it('beschreibt Belege im Protokoll verständlich', async () => {
    const { tenant, issued } = await company();
    await issued();
    const { entries } = await stock.audit.list(tenant, {});
    const lines = entries
      .filter((entry) => entry.table === 'documents')
      .map((entry) => [auditTitle(entry), ...auditChanges(entry)]);
    expect(lines).toEqual([
      [
        'Chef von Testfirma hat den Beleg Angebot AN-2027-0001 geändert',
        'Stand: Entwurf → Fertig',
        'Besteuerung: leer → Normale Besteuerung (19 %)',
        'Fertiggestellt am: leer → 04.01.2027',
        'PDF geändert',
      ],
      ['Chef von Testfirma hat den Beleg Angebot AN-2027-0001 angelegt'],
    ]);
  });
});

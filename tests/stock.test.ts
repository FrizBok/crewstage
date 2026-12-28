import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditChanges, auditTitle } from '../src/server/audit-texts.ts';
import type { Actor } from '../src/server/stock/shared.ts';
import { type Stock, stockCompany, stockServices } from './setup/stock.ts';
import { appPool, ownerPool } from './setup/tenants.ts';

let owner: Pool;
let app: Pool;
let stock: Stock;
const broken = { title: 'Defekt', blocksUse: '1' };

beforeAll(async () => {
  owner = ownerPool();
  app = appPool();
  stock = await stockServices(app);
});
afterAll(() => Promise.all([owner.end(), app.end()]));

const names = async (actor: Actor, filter: Parameters<Stock['articles']['list']>[1]) =>
  (await stock.articles.list(actor, filter)).articles.map((article) => article.name);

describe('Material anlegen', () => {
  it('beginnt mit den üblichen Gewerken', async () => {
    const { chef } = await stockCompany(owner, stock);
    expect((await stock.categories.list(chef)).map((one) => one.name)).toEqual([
      'Ton',
      'Licht',
      'Video',
      'Bühne',
      'Strom',
    ]);
  });

  it('legt viele gleiche Geräte in einem Schritt an und nummeriert sie fortlaufend', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    const id = await devicesOf('Robe Spiider', { count: '3', serialNumbers: 'A1\n\n A2 \n' });
    const second = await devicesOf('Yamaha DM7', { serialNumbers: 'X1\nX2' });

    const article = (await stock.articles.get(chef, id))!;
    expect(article.stock).toBe(3);
    expect(article.devices.map((d) => [d.inventoryNumber, d.serialNumber])).toEqual([
      [1, 'A1'],
      [2, 'A2'],
      [3, ''],
    ]);
    // Zwei Seriennummern ohne Anzahl ergeben zwei Geräte.
    expect((await stock.articles.get(chef, second))!.devices.map((d) => d.inventoryNumber)).toEqual(
      [4, 5],
    );
  });

  it('vergibt auch gleichzeitig keine Inventarnummer doppelt', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    const id = await devicesOf('Shure SM58');
    await Promise.all(Array.from({ length: 5 }, () => stock.devices.add(chef, id, { count: '4' })));
    const numbers = (await stock.articles.get(chef, id))!.devices.map((d) => d.inventoryNumber);
    expect(numbers).toEqual(Array.from({ length: 21 }, (_, i) => i + 1));
  });

  it('legt beim doppelten Absenden nichts zweimal an', async () => {
    const { chef, quantityOf } = await stockCompany(owner, stock);
    const results = await Promise.allSettled([
      quantityOf('CEE-Kabel 32 A, 25 m', 40),
      quantityOf('cee-kabel 32 a, 25 M', 40),
    ]);
    expect(results.map((one) => one.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((await stock.articles.list(chef)).articles).toHaveLength(1);
  });

  it.each([
    ['name', { name: ' ' }],
    ['categoryId', { categoryId: 'Ton' }],
    ['categoryId', { categoryId: randomUUID() }],
    ['kind', { kind: 'beides' }],
    ['count', { count: '201' }],
    ['serialNumbers', { serialNumbers: 'a1\nA1' }],
    ['dailyPrice', { dailyPrice: 'viel' }],
    ['purchasedOn', { purchasedOn: '2026-02-30' }],
    ['locationId', { locationId: 'irgendwo' }],
    ['newLocation', { locationId: 'neu', newLocation: '' }],
  ])('meldet Fehler am Feld %s und legt nichts an', async (field, input) => {
    const { chef, categoryId } = await stockCompany(owner, stock);
    await expect(
      stock.articles.create(chef, { kind: 'device', name: 'Test', categoryId, ...input }),
    ).rejects.toMatchObject({ field });
    expect((await stock.articles.list(chef)).articles).toEqual([]);
  });

  it('legt einen neuen Lagerort gleich mit an und nimmt ihn beim nächsten Mal wieder', async () => {
    const { chef, devicesOf, quantityOf } = await stockCompany(owner, stock);
    const parent = await stock.locations.create(chef, { name: 'Halle 1', parentId: '' });
    const place = { locationId: 'neu', newLocation: 'Regal A3', newLocationParent: parent };
    const id = await devicesOf('Shure SM58', place);
    await quantityOf('XLR 10 m', 50, { ...place, newLocation: 'regal a3' });
    expect((await stock.articles.get(chef, id))!.location).toBe('Halle 1, Regal A3');
    expect((await stock.locations.list(chef)).map((one) => one.path)).toEqual([
      'Halle 1',
      'Halle 1, Regal A3',
    ]);
  });

  it('speichert ein Foto mit und räumt es bei einem Fehler wieder weg', async () => {
    const { chef, categoryId } = await stockCompany(owner, stock);
    const content = Buffer.from('ffd8ffe0', 'hex');
    const input = { kind: 'quantity', name: 'Gaffa', categoryId, quantity: '5' };
    const id = await stock.articles.create(chef, input, { name: 'foto.jpg', content });
    await expect(
      stock.articles.create(chef, input, { name: 'foto.jpg', content }),
    ).rejects.toMatchObject({ field: 'name' });
    const stored = () => readdir(path.join(stock.directory, chef.companyId));
    expect(await stored()).toEqual([(await stock.articles.get(chef, id))!.photoFileId]);

    await expect(
      stock.articles.setPhoto(chef, id, { name: 'x.jpg', content: Buffer.from('kein Bild') }),
    ).rejects.toMatchObject({ field: 'photo' });
    await stock.articles.remove(chef, id);
    expect(await stored()).toEqual([]);
  });
});

describe('Suche und Filter', () => {
  it('findet Bezeichnung, Seriennummer, Inventarnummer, Gewerk und Lagerort', async () => {
    const { chef, categoryId, devicesOf, quantityOf } = await stockCompany(owner, stock);
    const hall = await stock.locations.create(chef, { name: 'Außenlager', parentId: '' });
    await devicesOf('Shure SM58', { description: 'Gesangsmikrofon', serialNumbers: 'SN_77%' });
    await quantityOf('Traverse F34, 2 m', 60, { locationId: hall });

    const find = (search: string) => names(chef, { search });
    expect(await find('sm58')).toEqual(['Shure SM58']);
    expect(await find('gesang shure')).toEqual(['Shure SM58']);
    expect(await find('sn_77%')).toEqual(['Shure SM58']);
    expect(await find('1')).toEqual(['Shure SM58']);
    expect(await find('außenlager')).toEqual(['Traverse F34, 2 m']);
    expect(await find('ton')).toHaveLength(2);
    // Platzhalter der Datenbank sind gewöhnliche Zeichen.
    expect(await find('%%')).toEqual([]);
    expect(await find('shure außenlager')).toEqual([]);
    expect(await names(chef, { categoryId })).toHaveLength(2);
    expect(await names(chef, { categoryId: 'unsinn' })).toHaveLength(2);
  });

  it('zeigt knappes, defektes und ausgelistetes Material getrennt', async () => {
    const { chef, devicesOf, quantityOf } = await stockCompany(owner, stock);
    await quantityOf('Gaffa schwarz', 3, { minStock: '10' });
    await quantityOf('Gaffa weiß', 10, { minStock: '10' });
    const lamp = await devicesOf('Robe Spiider', { count: '2' });
    const old = await quantityOf('Altes Kabel', 1, { minStock: '5' });
    await stock.articles.setActive(chef, old, false);
    const device = (await stock.articles.get(chef, lamp))!.devices[0]!;
    await stock.repairs.report(chef, { type: 'device', id: device.id }, broken);

    expect(await names(chef, { only: 'low' })).toEqual(['Gaffa schwarz']);
    expect(await names(chef, { only: 'defective' })).toEqual(['Robe Spiider']);
    expect(await names(chef, { only: 'inactive' })).toEqual(['Altes Kabel']);
    expect(await names(chef, {})).toEqual(['Gaffa schwarz', 'Gaffa weiß', 'Robe Spiider']);
    expect(await stock.articles.counts(chef)).toEqual({ all: 4, low: 1 });
  });

  it('sortiert nach Länge, auch wenn die Liste nicht alles zeigt', async () => {
    const { chef, quantityOf } = await stockCompany(owner, stock);
    for (const name of ['HDMI 10 m', 'Übertrager', 'HDMI 5 m', 'hdmi 1,5 m', 'Zarge', 'HDMI 1 m']) {
      await quantityOf(name, 1);
    }
    const sorted = ['HDMI 1 m', 'hdmi 1,5 m', 'HDMI 5 m', 'HDMI 10 m', 'Übertrager', 'Zarge'];
    expect(await names(chef, {})).toEqual(sorted);
    expect(await names(chef, { limit: 3 })).toEqual(sorted.slice(0, 3));
  });

  it('sagt, ob es mehr gibt, als die Liste zeigt', async () => {
    const { chef, quantityOf } = await stockCompany(owner, stock);
    for (const name of ['A', 'B', 'C']) await quantityOf(name, 1);
    expect(await stock.articles.list(chef, { limit: 2 })).toMatchObject({ hasMore: true });
    expect(await stock.articles.list(chef, { limit: 3 })).toMatchObject({ hasMore: false });
  });
});

describe('Bestand', () => {
  it('rechnet Zugang und Entnahme auch gleichzeitig richtig', async () => {
    const { chef, quantityOf } = await stockCompany(owner, stock);
    const id = await quantityOf('XLR 10 m', 100);
    await Promise.all([
      ...Array.from({ length: 5 }, () =>
        stock.articles.changeStock(chef, id, { mode: 'add', amount: '10' }),
      ),
      ...Array.from({ length: 5 }, () =>
        stock.articles.changeStock(chef, id, { mode: 'take', amount: '3' }),
      ),
    ]);
    expect((await stock.articles.get(chef, id))!.stock).toBe(135);
    expect(await stock.articles.changeStock(chef, id, { mode: 'count', amount: '0' })).toBe(0);
    await expect(
      stock.articles.changeStock(chef, id, { mode: 'take', amount: '1' }),
    ).rejects.toMatchObject({ field: 'amount' });
  });

  it('zählt ausgemusterte Geräte nicht mit, defekte schon', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    const id = await devicesOf('Robe Spiider', { count: '3' });
    const [a, b] = (await stock.articles.get(chef, id))!.devices;
    await stock.devices.retire(chef, a!.id);
    await stock.repairs.report(chef, { type: 'device', id: b!.id }, broken);
    expect(await stock.articles.get(chef, id)).toMatchObject({ stock: 2, defective: 1 });
  });

  it('löscht Material nur ohne Geräte', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    const id = await devicesOf('Tippfehler');
    await expect(stock.articles.remove(chef, id)).rejects.toMatchObject({ field: 'form' });
    await stock.devices.remove(chef, (await stock.articles.get(chef, id))!.devices[0]!.id);
    await stock.articles.remove(chef, id);
    expect(await stock.articles.get(chef, id)).toBeNull();
  });
});

describe('Cases', () => {
  async function packed() {
    const company = await stockCompany(owner, stock);
    const { chef, devicesOf } = company;
    const hall = await stock.locations.create(chef, { name: 'Halle 2', parentId: '' });
    const caseId = await stock.cases.create(chef, { name: 'Funkcase 1', locationId: hall });
    const articleId = await devicesOf('Shure ULXD', { count: '2' });
    const [first, second] = (await stock.articles.get(chef, articleId))!.devices;
    return { ...company, caseId, first: first!, second: second! };
  }

  it('ohne eigenen Lagerort lassen sie dem Gerät seinen', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    const hall = await stock.locations.create(chef, { name: 'Halle 1', parentId: '' });
    const articleId = await devicesOf('Shure SM58', { locationId: hall });
    const [device] = (await stock.articles.get(chef, articleId))!.devices;
    const caseId = await stock.cases.create(chef, { name: 'Neues Case' });
    await stock.cases.addDevice(chef, caseId, 'Nr. 1');
    expect((await stock.devices.get(chef, device!.id))!.place).toBe('Halle 1');
  });

  it('nehmen Geräte per Nummer oder QR-Code auf, und die liegen dann dort', async () => {
    const { chef, caseId, first, second } = await packed();
    expect(await stock.cases.addDevice(chef, caseId, 'Nr. 1')).toBe('Shure ULXD, Nr. 1');
    const { code } = (await stock.devices.get(chef, second.id))!;
    await stock.cases.addDevice(chef, caseId, `https://example.com/e/${code}`);
    expect(await stock.devices.get(chef, first.id)).toMatchObject({
      place: 'Halle 2',
      case: { name: 'Funkcase 1' },
    });
    expect(await stock.cases.list(chef)).toMatchObject([{ pieces: 2, defective: 0 }]);
  });

  it('lehnen ab, was nicht hineingehört', async () => {
    const { chef, caseId, second, quantityOf } = await packed();
    const other = await stock.cases.create(chef, { name: 'Funkcase 2' });
    const cable = await quantityOf('XLR 5 m', 10);
    const { code } = (await stock.articles.get(chef, cable))!;
    await stock.cases.addDevice(chef, caseId, '1');
    await stock.devices.retire(chef, second.id);
    for (const [target, text, message] of [
      [caseId, '1', 'steckt schon in diesem Case'],
      [other, '1', 'steckt in Funkcase 1'],
      [other, '2', 'ist ausgemustert'],
      [other, '99', 'gibt es kein Gerät'],
      [other, (await stock.cases.get(chef, caseId))!.code, 'passt nicht in ein anderes Case'],
      [other, code, 'wird als Menge geführt'],
      [randomUUID(), '1', 'steckt in Funkcase 1'],
    ] as const) {
      await expect(stock.cases.addDevice(chef, target, text)).rejects.toThrow(message);
    }
  });

  it('nehmen dasselbe Gerät nicht zweimal, wenn zwei Leute gleichzeitig packen', async () => {
    const { chef, caseId } = await packed();
    const other = await stock.cases.create(chef, { name: 'Funkcase 2' });
    const results = await Promise.allSettled([
      stock.cases.addDevice(chef, caseId, '1'),
      stock.cases.addDevice(chef, other, '1'),
    ]);
    expect(results.map((one) => one.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('enthalten zusammen nie mehr, als da ist', async () => {
    const { chef, caseId, quantityOf } = await packed();
    const other = await stock.cases.create(chef, { name: 'Funkcase 2' });
    const articleId = await quantityOf('XLR 5 m', 10);
    const set = (id: string, quantity: string) =>
      stock.cases.setQuantity(chef, id, { articleId, quantity });
    await set(caseId, '6');
    await expect(set(other, '5')).rejects.toThrow('nur 4 Stück übrig');
    await set(other, '4');
    await set(caseId, '5');
    await expect(
      stock.articles.changeStock(chef, articleId, { mode: 'take', amount: '2' }),
    ).rejects.toThrow('9 Stück stecken');
    await expect(stock.articles.remove(chef, articleId)).rejects.toMatchObject({ field: 'form' });
    await set(other, '0');
    expect((await stock.cases.get(chef, other))!.items).toEqual([]);
    expect((await stock.articles.get(chef, articleId))!.cases).toMatchObject([{ quantity: 5 }]);
  });

  it('verlieren ein ausgemustertes Gerät, und beim Löschen bleibt der Inhalt im Bestand', async () => {
    const { chef, caseId, first, second } = await packed();
    await stock.cases.addDevice(chef, caseId, '1');
    await stock.cases.addDevice(chef, caseId, '2');
    await stock.devices.retire(chef, first.id);
    expect((await stock.cases.get(chef, caseId))!.devices).toHaveLength(1);
    await stock.cases.remove(chef, caseId);
    expect(await stock.devices.get(chef, second.id)).toMatchObject({ case: null, condition: 'ok' });
  });
});

describe('Lagerorte', () => {
  it('liegen nie in sich selbst, auch nicht über Umwege', async () => {
    const { chef } = await stockCompany(owner, stock);
    const hall = await stock.locations.create(chef, { name: 'Halle 1', parentId: '' });
    const shelf = await stock.locations.create(chef, { name: 'Regal A', parentId: hall });
    const board = await stock.locations.create(chef, { name: 'Fach 3', parentId: shelf });
    await expect(
      stock.locations.update(chef, hall, { name: 'Halle 1', parentId: board }),
    ).rejects.toMatchObject({ field: 'parentId' });

    const other = await stock.locations.create(chef, { name: 'Halle 2', parentId: '' });
    const crossed = await Promise.allSettled([
      stock.locations.update(chef, hall, { name: 'Halle 1', parentId: other }),
      stock.locations.update(chef, other, { name: 'Halle 2', parentId: hall }),
    ]);
    expect(crossed.map((one) => one.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('lassen sich nur leer löschen und je Ebene nur einmal anlegen', async () => {
    const { chef, quantityOf } = await stockCompany(owner, stock);
    const hall = await stock.locations.create(chef, { name: 'Halle 1', parentId: '' });
    await expect(
      stock.locations.create(chef, { name: 'halle 1', parentId: '' }),
    ).rejects.toMatchObject({ field: 'name' });
    await quantityOf('Kabel', 1, { locationId: hall });
    await expect(stock.locations.remove(chef, hall)).rejects.toThrow('Hier liegt noch Material');
  });

  it('ordnet Zahlen im Namen wie ein Mensch', async () => {
    const { chef } = await stockCompany(owner, stock);
    for (const name of ['Regal 10', 'Regal 2']) {
      await stock.locations.create(chef, { name, parentId: '' });
    }
    expect((await stock.locations.list(chef)).map((one) => one.name)).toEqual([
      'Regal 2',
      'Regal 10',
    ]);
  });
});

describe('Preise', () => {
  it('sehen nur Chef und Büro, Anschaffungswerte nur der Chef', async () => {
    const { as, chef, devicesOf } = await stockCompany(owner, stock);
    const id = await devicesOf('Yamaha DM7', { dailyPrice: '290', purchaseValue: '24.900,00' });
    const device = (await stock.articles.get(chef, id))!.devices[0]!;
    const seen = async (actor: Actor) => [
      (await stock.articles.get(actor, id))!.dailyPriceCents,
      (await stock.articles.list(actor)).articles[0]!.dailyPriceCents,
      (await stock.devices.get(actor, device.id))!.purchaseValueCents,
    ];
    expect(await seen(as('chef'))).toEqual([29000, 29000, 2490000]);
    expect(await seen(as('buero'))).toEqual([29000, 29000, null]);
    expect(await seen(as('lager'))).toEqual([null, null, null]);
    expect(await seen(as('techniker'))).toEqual([null, null, null]);
  });

  it('bleiben unberührt, wenn das Lager Material ändert oder sie heimlich mitschickt', async () => {
    const { as, chef, categoryId, devicesOf } = await stockCompany(owner, stock);
    const id = await devicesOf('Yamaha DM7', { dailyPrice: '290', purchaseValue: '100' });
    const device = (await stock.articles.get(chef, id))!.devices[0]!;
    const forged = { name: 'DM7', categoryId, dailyPrice: '1', purchaseValue: '1', count: '1' };
    await stock.articles.update(as('lager'), id, forged);
    await stock.devices.update(as('lager'), device.id, { ...forged, note: 'Delle' });
    await stock.articles.create(as('lager'), { ...forged, name: 'Neu', kind: 'device' });
    expect(await stock.articles.get(chef, id)).toMatchObject({
      name: 'DM7',
      dailyPriceCents: 29000,
    });
    expect(await stock.devices.get(chef, device.id)).toMatchObject({
      purchaseValueCents: 10000,
      note: 'Delle',
    });
    const added = (await stock.articles.list(chef, { search: 'Neu' })).articles[0]!;
    expect(added.dailyPriceCents).toBeNull();
  });

  it('eine eigene Staffel ersetzt den Vorschlag und bleibt in sich schlüssig', async () => {
    const { chef } = await stockCompany(owner, stock);
    expect(await stock.scale.get(chef)).toMatchObject({ isSuggestion: true });
    const save = (factors: string[], extraDayFactor = '0,2') =>
      stock.scale.save(chef, { factors, extraDayFactor });
    await save(['1', '1,75']);
    await save(['1', '1,6', '2']);
    expect(await stock.scale.get(chef)).toEqual({
      factors: [1, 1.6, 2],
      extraDayFactor: 0.2,
      isSuggestion: false,
    });
    await expect(save(['1', '0,9'])).rejects.toMatchObject({ field: 'factor-2' });
    await expect(save(['0'])).rejects.toMatchObject({ field: 'factor-1' });
    await expect(save([])).rejects.toMatchObject({ field: 'form' });
  });
});

describe('Scannen', () => {
  it('findet Geräte, Cases und Mengen über alles, was auf dem Etikett steht', async () => {
    const { chef, devicesOf, quantityOf } = await stockCompany(owner, stock);
    const lamp = await devicesOf('Robe Spiider', { serialNumbers: 'RS-0815' });
    const caseId = await stock.cases.create(chef, { name: 'Kabelkiste' });
    const cable = await quantityOf('XLR 5 m', 10);
    const device = { type: 'device', id: (await stock.articles.get(chef, lamp))!.devices[0]!.id };
    const find = (text: string) => stock.lookup.find(chef, text);
    expect(await find('1')).toEqual(device);
    expect(await find('nr. 1')).toEqual(device);
    expect(await find('rs-0815')).toEqual(device);
    expect(await find((await stock.cases.get(chef, caseId))!.code)).toEqual({
      type: 'case',
      id: caseId,
    });
    expect(await find((await stock.articles.get(chef, cable))!.code)).toEqual({
      type: 'article',
      id: cable,
    });
    for (const text of ['', 'https://example.com', 'x'.repeat(600), "' or 1=1 --"]) {
      expect(await find(text)).toBeNull();
    }
  });

  it('fragt nach, wenn eine Seriennummer mehrmals vorkommt', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    await devicesOf('Pult A', { serialNumbers: 'S-1' });
    await devicesOf('Pult B', { serialNumbers: 'S-1' });
    await expect(stock.lookup.find(chef, 's-1')).rejects.toMatchObject({ field: 'text' });
  });
});

describe('Etiketten', () => {
  it('schlägt vor, was noch keins hat, bis es gedruckt ist', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    const id = await devicesOf('Robe Spiider', { count: '3' });
    await stock.cases.create(chef, { name: 'Lichtcase' });
    const retired = (await stock.articles.get(chef, id))!.devices[2]!;
    await stock.devices.retire(chef, retired.id);

    const open = await stock.labels.list(chef, null);
    expect(open.map((label) => [label.title, label.detail])).toEqual([
      ['Lichtcase', 'Case'],
      ['Robe Spiider', 'Nr. 1'],
      ['Robe Spiider', 'Nr. 2'],
    ]);
    await stock.labels.markPrinted(chef, [...open.map((label) => label.id), 'unsinn']);
    expect(await stock.labels.list(chef, null)).toEqual([]);
    expect(await stock.labels.list(chef, { type: 'devicesOf', id })).toHaveLength(2);
    expect(await stock.labels.list(chef, { type: 'device', id: 'unsinn' })).toEqual([]);
  });

  it('lässt sich auf ein Gewerk eingrenzen', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    await stock.categories.create(chef, { name: 'Kabel', shortCode: '' });
    const cables = (await stock.categories.list(chef)).find((one) => one.name === 'Kabel')!.id;
    await devicesOf('Robe Spiider');
    await stock.cases.create(chef, { name: 'Lichtcase' });
    await devicesOf('HDMI-Kabel 5 m', { categoryId: cables, count: '2' });
    const open = () => stock.labels.list(chef, { type: 'category', id: cables });

    expect((await open()).map((label) => label.title)).toEqual([
      'HDMI-Kabel 5 m',
      'HDMI-Kabel 5 m',
    ]);
    await stock.labels.markPrinted(chef, [(await open())[0]!.id]);
    expect(await open()).toHaveLength(1);
  });

  it('unterscheidet Kabel von Geräten, am Gewerk oder weil sie nur gezählt werden', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    await stock.categories.create(chef, { name: 'Stromkabel', shortCode: '' });
    const all = await stock.categories.list(chef);
    const cables = all.find((one) => one.name === 'Stromkabel')!.id;
    await devicesOf('Robe Spiider');
    await devicesOf('Schuko 5 m', { categoryId: cables });
    await devicesOf('Multicore', { countedOnly: '1' });
    await stock.cases.create(chef, { name: 'Kabelcase' });
    const list = await stock.labels.list(chef, null);
    expect(list.map((label) => [label.title, label.isCable])).toEqual([
      ['Kabelcase', false],
      ['Robe Spiider', false],
      ['Schuko 5 m', true],
      ['Multicore', true],
    ]);
  });
});

describe('Geräte-IDs', () => {
  const tagsOf = async (actor: Actor, id: string) =>
    (await stock.articles.get(actor, id))!.devices.map((device) => device.tag);

  it('übernimmt vorhandene und zählt von der höchsten weiter', async () => {
    const { chef, devicesOf, useShortCodes } = await stockCompany(owner, stock);
    await useShortCodes('abc', 'Ton');
    const first = await devicesOf('Shure SM58', { count: '3', tags: 'abc-ton-0011\nAlt 7' });
    expect(await tagsOf(chef, first)).toEqual(['abc-ton-0011', 'Alt 7', 'ABC-TON-0012']);
    expect(await stock.devices.nextTag(chef, first)).toBe('ABC-TON-0013');
    // Die Nummern laufen je Gewerk, nicht je Material.
    expect(await tagsOf(chef, await devicesOf('Yamaha DM7'))).toEqual(['ABC-TON-0013']);
  });

  it('zählt mit so vielen Stellen, wie am Gewerk steht, und lässt vergebene IDs stehen', async () => {
    const { chef, categoryId, devicesOf, useShortCodes } = await stockCompany(owner, stock);
    await useShortCodes('ABC', 'K');
    const id = await devicesOf('Schuko 10 m');
    const category = { name: 'Kabel', shortCode: 'K' };
    await stock.categories.update(chef, categoryId, { ...category, numberDigits: '5' });
    await stock.devices.add(chef, id, {});
    // Eine Seite, die das Feld noch nicht kennt, stellt nichts zurück.
    await stock.categories.update(chef, categoryId, category);
    await stock.devices.add(chef, id, {});
    expect(await tagsOf(chef, id)).toEqual(['ABC-K-0001', 'ABC-K-00002', 'ABC-K-00003']);
    for (const numberDigits of ['2', '7', 'viele']) {
      await expect(
        stock.categories.update(chef, categoryId, { ...category, numberDigits }),
      ).rejects.toMatchObject({ field: 'numberDigits' });
    }
  });

  it('zählt auf Wunsch ab einer ersten ID weiter, auch vor vorhandenen', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    const id = await devicesOf('Schuko 10 m', { tags: 'ABC-K-00500' });
    await stock.devices.add(chef, id, { firstTag: 'ABC-K-00098', count: '3' });
    expect(await tagsOf(chef, id)).toEqual([
      'ABC-K-00500',
      'ABC-K-00098',
      'ABC-K-00099',
      'ABC-K-00100',
    ]);
  });

  it('macht aus einer bloßen Startnummer eine ID des Gewerks', async () => {
    const { chef, categoryId, devicesOf, useShortCodes } = await stockCompany(owner, stock);
    // Ohne Kürzel gibt es kein Muster, dann gilt die Nummer selbst.
    const id = await devicesOf('Schuko 10 m', { firstTag: '7', count: '2' });
    await useShortCodes('ABC', 'K');
    const category = { name: 'Kabel', shortCode: 'K', numberDigits: '5' };
    await stock.categories.update(chef, categoryId, category);
    await stock.devices.add(chef, id, { firstTag: '120', count: '2' });
    expect(await tagsOf(chef, id)).toEqual(['7', '8', 'ABC-K-00120', 'ABC-K-00121']);
  });

  it('nennt die vergebene ID, wenn die Reihe auf eine trifft, und legt dann nichts an', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    const id = await devicesOf('Schuko 10 m', { tags: 'abc-k-00003' });
    await expect(
      stock.devices.add(chef, id, { firstTag: 'ABC-K-00001', count: '5' }),
    ).rejects.toMatchObject({
      field: 'firstTag',
      message: expect.stringContaining('ABC-K-00003'),
    });
    expect(await tagsOf(chef, id)).toEqual(['abc-k-00003']);
  });

  it('weist eine erste ID ab, von der aus sich nicht zählen lässt', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    const id = await devicesOf('Schuko 10 m');
    for (const input of [
      { firstTag: 'ABC-K' },
      { firstTag: 'x'.repeat(21) },
      { firstTag: `${'x'.repeat(18)}99`, count: '2' },
      { firstTag: 'ABC-K-00001', tags: 'ABC-K-00009' },
    ]) {
      await expect(stock.devices.add(chef, id, input)).rejects.toMatchObject({ field: 'firstTag' });
    }
  });

  it('vergibt ohne Kürzel keine und holt es auf Wunsch nach', async () => {
    const { chef, devicesOf, useShortCodes } = await stockCompany(owner, stock);
    const id = await devicesOf('Shure SM58', { count: '3' });
    const [, second, retired] = (await stock.articles.get(chef, id))!.devices;
    await stock.devices.retire(chef, retired!.id);
    await stock.labels.markPrinted(chef, [second!.id]);
    expect(await tagsOf(chef, id)).toEqual(['', '', '']);
    expect(await stock.devices.nextTag(chef, id)).toBeNull();
    expect(await stock.devices.untagged(chef)).toEqual({ all: 2, ready: 0 });
    expect(await stock.devices.assignTags(chef)).toBe(0);

    await useShortCodes('ABC', 'TON');
    expect(await stock.devices.untagged(chef)).toEqual({ all: 2, ready: 2 });
    expect(await stock.devices.assignTags(chef)).toBe(2);
    expect(await tagsOf(chef, id)).toEqual(['ABC-TON-0001', 'ABC-TON-0002', '']);
    // Auf dem alten Etikett fehlt die ID, es kommt also noch einmal dran.
    expect((await stock.labels.list(chef, null)).map((label) => label.detail)).toEqual([
      'ABC-TON-0001',
      'ABC-TON-0002',
    ]);
  });

  it('baut neue IDs nach dem Muster der Firma und lässt vergebene stehen', async () => {
    const { chef, categoryId, devicesOf, useShortCodes } = await stockCompany(owner, stock);
    await useShortCodes('ABC', 'K');
    const id = await devicesOf('Schuko 10 m');
    await useShortCodes('ABC', 'K', '%gewerkkürzel%.%GERÄTENUMMER%');
    await stock.devices.add(chef, id, { count: '2' });
    // Eine Seite, die das Feld noch nicht kennt, stellt nichts zurück.
    await useShortCodes('ABC', 'K');
    await stock.devices.add(chef, id, { firstTag: '9' });
    expect(await tagsOf(chef, id)).toEqual(['ABC-K-0001', 'K.0001', 'K.0002', 'K.0009']);
    expect((await stock.devices.nextTags(chef))[categoryId]).toBe('K.0010');
    // Ohne Platzhalter für die Firma reicht das Kürzel des Gewerks.
    await useShortCodes('', 'K');
    expect(await stock.devices.nextTag(chef, id)).toBe('K.0010');
  });

  it('zählt auch richtig, wenn vor der Nummer eine Ziffer steht', async () => {
    const { chef, devicesOf, useShortCodes } = await stockCompany(owner, stock);
    await useShortCodes('ABC', 'K', 'Lager_2%Gerätenummer%');
    const id = await devicesOf('Schuko 10 m', { firstTag: 'lager_29999', count: '2' });
    expect(await tagsOf(chef, id)).toEqual(['lager_29999', 'lager_210000']);
    expect(await stock.devices.nextTag(chef, id)).toBe('Lager_210001');
  });

  it('nennt je Gewerk die nächste freie ID, wo die Kürzel dafür da sind', async () => {
    const { chef, categoryId, devicesOf, useShortCodes } = await stockCompany(owner, stock);
    await useShortCodes('ABC', 'TON');
    await devicesOf('Shure SM58', { count: '11' });
    const next = await stock.devices.nextTags(chef);
    expect(next[categoryId]).toBe('ABC-TON-0012');
    expect(Object.values(next).filter(Boolean)).toHaveLength(1);
    expect(Object.keys(next)).toHaveLength((await stock.categories.list(chef)).length);
  });

  it.each([
    ['', 'Trag'],
    ['%Kürzelfirma%-%Gewerkkürzel%', 'ganz am Ende'],
    ['%Gerätenummer%-%Gewerkkürzel%', 'ganz am Ende'],
    ['%Gerätenummer%-%Gerätenummer%', 'ganz am Ende'],
    ['%Firma%-%Gerätenummer%', '%Firma%'],
    ['50%-%Gerätenummer%', '%'],
    ['K#%Gerätenummer%', 'Buchstaben'],
    ['Veranstaltung-%Gewerkkürzel%-%Gerätenummer%', 'lang'],
  ])('weist das Muster „%s“ ab', async (pattern, message) => {
    const { useShortCodes } = await stockCompany(owner, stock);
    await expect(useShortCodes('ABC', 'K', pattern)).rejects.toMatchObject({
      field: 'tagPattern',
      message: expect.stringContaining(message),
    });
  });

  it('vergibt auch gleichzeitig keine doppelt', async () => {
    const { chef, devicesOf, useShortCodes } = await stockCompany(owner, stock);
    await useShortCodes('ABC', 'TON');
    const id = await devicesOf('Shure SM58');
    await Promise.all(Array.from({ length: 5 }, () => stock.devices.add(chef, id, { count: '4' })));
    expect(new Set(await tagsOf(chef, id)).size).toBe(21);
  });

  it('weist doppelte, zu lange und unpassende Angaben am richtigen Feld ab', async () => {
    const { chef, categoryId, devicesOf } = await stockCompany(owner, stock);
    const id = await devicesOf('Shure SM58', { tags: 'A-1' });
    const other = await devicesOf('Yamaha DM7');
    const device = (await stock.articles.get(chef, other))!.devices[0]!;
    for (const tags of ['B-1\nb-1', 'a-1', 'x'.repeat(21)]) {
      await expect(stock.devices.add(chef, id, { tags })).rejects.toMatchObject({ field: 'tags' });
    }
    await expect(stock.devices.update(chef, device.id, { tag: 'a-1' })).rejects.toMatchObject({
      field: 'tag',
    });
    for (const shortCode of ['ZULANG', 'A-B', '.*']) {
      await expect(
        stock.categories.update(chef, categoryId, { name: 'Ton', shortCode }),
      ).rejects.toMatchObject({ field: 'shortCode' });
    }
  });

  it('gilt beim Suchen, Scannen, Einpacken und im Verlauf', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    const id = await devicesOf('Shure SM58', { tags: 'ABC-TON-0001' });
    const device = (await stock.articles.get(chef, id))!.devices[0]!;
    expect(await names(chef, { search: 'ton-0001' })).toEqual(['Shure SM58']);
    expect(await stock.lookup.find(chef, ' abc-ton-0001 ')).toEqual({
      type: 'device',
      id: device.id,
    });
    const caseId = await stock.cases.create(chef, { name: 'Funkcase' });
    expect(await stock.cases.addDevice(chef, caseId, 'ABC-TON-0001')).toBe(
      'Shure SM58, ABC-TON-0001',
    );
    await stock.labels.markPrinted(chef, [device.id]);
    await stock.devices.update(chef, device.id, { tag: 'ABC-TON-0009' });
    expect((await stock.devices.get(chef, device.id))!.labelPrinted).toBe(false);
    const [entry] = await stock.audit.history(
      { companyId: chef.companyId, userId: chef.id },
      'devices',
      device.id,
      [],
    );
    expect(auditTitle(entry!)).toContain('das Gerät Shure SM58, ABC-TON-0009 geändert');
    expect(auditChanges(entry!).sort()).toEqual([
      'Etikett muss neu gedruckt werden',
      'Geräte-ID: ABC-TON-0001 → ABC-TON-0009',
    ]);
  });
});

describe('Firmentrennung', () => {
  it('lässt eine andere Firma nichts sehen, finden, ändern oder benutzen', async () => {
    const a = await stockCompany(owner, stock);
    const b = await stockCompany(owner, stock);
    const place = await stock.locations.create(a.chef, { name: 'Halle 1', parentId: '' });
    const articleId = await a.devicesOf('Robe Spiider');
    const cable = await a.quantityOf('Kabel', 5);
    const caseId = await stock.cases.create(a.chef, { name: 'Case A' });
    const device = (await stock.articles.get(a.chef, articleId))!.devices[0]!;
    const { code } = (await stock.devices.get(a.chef, device.id))!;

    expect(await stock.articles.get(b.chef, articleId)).toBeNull();
    expect(await stock.devices.get(b.chef, device.id)).toBeNull();
    expect(await stock.cases.get(b.chef, caseId)).toBeNull();
    expect(await stock.lookup.find(b.chef, code)).toBeNull();
    expect(await stock.lookup.find(b.chef, '1')).toBeNull();
    expect(await stock.locations.list(b.chef)).toEqual([]);
    expect(await stock.labels.list(b.chef, { type: 'devicesOf', id: articleId })).toEqual([]);
    expect(
      await stock.audit.history(
        { companyId: b.chef.companyId, userId: b.chef.id },
        'devices',
        device.id,
        [],
      ),
    ).toEqual([]);

    const fails = [
      () => stock.articles.changeStock(b.chef, cable, { mode: 'add', amount: '1' }),
      () => stock.articles.setActive(b.chef, articleId, false),
      () => stock.devices.retire(b.chef, device.id),
      () => stock.devices.add(b.chef, articleId, { count: '1' }),
      () => b.devicesOf('Fremder Ort', { locationId: place }),
      () => b.devicesOf('Fremdes Gewerk', { categoryId: a.categoryId }),
      () => stock.cases.setQuantity(b.chef, caseId, { articleId: cable, quantity: '1' }),
    ];
    for (const attempt of fails) {
      await expect(attempt()).rejects.toMatchObject({ field: expect.any(String) });
    }
    // Beide Firmen zählen ihre Inventarnummern für sich.
    const own = await b.devicesOf('Robe Spiider');
    expect((await stock.articles.get(b.chef, own))!.devices[0]!.inventoryNumber).toBe(1);
  });
});

describe('Verlauf', () => {
  it('nennt Dinge beim Namen und verbirgt Werte vor anderen Rollen', async () => {
    const { chef, devicesOf } = await stockCompany(owner, stock);
    const articleId = await devicesOf('Yamaha DM7');
    const device = (await stock.articles.get(chef, articleId))!.devices[0]!;
    const caseId = await stock.cases.create(chef, { name: 'Pultcase' });
    await stock.cases.addDevice(chef, caseId, '1');
    await stock.repairs.report(chef, { type: 'device', id: device.id }, broken);
    await stock.devices.update(chef, device.id, { purchaseValue: '24900' });

    const tenant = { companyId: chef.companyId, userId: chef.id };
    const history = async (hidden: string[]) =>
      (await stock.audit.history(tenant, 'devices', device.id, hidden)).map((entry) =>
        auditChanges(entry).map((change) => change.replace(/\s/g, ' ')),
      );
    expect(await history([])).toEqual([
      ['Anschaffungswert: leer → 24.900,00 €'],
      ['Zustand: Einsatzbereit → Defekt'],
      ['Case: keins → Pultcase'],
      [],
    ]);
    expect(await history(['purchase_value_cents'])).toEqual([
      ['Zustand: Einsatzbereit → Defekt'],
      ['Case: keins → Pultcase'],
      [],
    ]);

    const target = { type: 'device', id: device.id } as const;
    const [repair] = await stock.repairs.ofTarget(chef, target);
    await stock.repairs.remove(chef, repair!.id);
    await stock.devices.remove(chef, device.id);
    const [last] = (await stock.audit.list(tenant, {})).entries;
    expect(auditTitle(last!)).toMatch(/hat das Gerät Yamaha DM7, Nr\. 1 gelöscht$/);
  });
});

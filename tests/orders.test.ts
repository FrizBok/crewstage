import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditChanges, auditTitle } from '../src/server/audit-texts.ts';
import type { ItemType } from '../src/server/orders/availability.ts';
import type { ArticleLine, CaseLine, Line } from '../src/server/orders/lines.ts';
import { phaseOf } from '../src/server/orders/orders.ts';
import type { Role } from '../src/server/permissions.ts';
import type { Actor } from '../src/server/stock/shared.ts';
import { type Stock, stockCompany, stockServices } from './setup/stock.ts';
import { appPool, ownerPool } from './setup/tenants.ts';

const monday = '2027-01-04';
let today = monday;
let owner: Pool;
let app: Pool;
let stock: Stock;
const broken = { title: 'Defekt', blocksUse: '1' };

beforeAll(async () => {
  owner = ownerPool();
  app = appPool(10);
  stock = await stockServices(app, () => today);
});
beforeEach(() => {
  today = monday;
});
afterAll(() => Promise.all([owner.end(), app.end()]));

async function company() {
  const base = await stockCompany(owner, stock);
  const { chef } = base;
  const plan = async (name: string, startsOn: string, endsOn: string, more = {}) => {
    const id = await stock.orders.create(chef, {
      name,
      kind: 'event',
      startsOn,
      startsAt: '08:00',
      endsOn,
      endsAt: '18:00',
      ...more,
    });
    return id;
  };
  const book = (
    orderId: string,
    id: string,
    quantity: number,
    { type = 'article' as ItemType, isConfirmed = false } = {},
  ) => stock.bookings.set(chef, orderId, { type, id }, { quantity: String(quantity), isConfirmed });
  const confirm = (orderId: string) => stock.orders.setStatus(chef, orderId, 'confirmed');
  const free = async (articleId: string, from = monday, days = 1) =>
    (await stock.bookings.perDay(chef, [articleId], from, days)).get(articleId)!.free;
  const line = async <T extends Line>(orderId: string, id: string) =>
    (await stock.orders.get(chef, orderId))!.lines.find((one) => one.id === id) as T;
  const devicesIn = async (articleId: string) =>
    (await stock.articles.get(chef, articleId))!.devices;
  return { ...base, plan, book, confirm, free, line, devicesIn };
}

describe('Aufträge anlegen', () => {
  it('nummeriert fortlaufend, auch gleichzeitig, und je Firma für sich', async () => {
    const a = await company();
    const b = await company();
    await Promise.all(
      Array.from({ length: 6 }, (_, i) => a.plan(`Auftrag ${i}`, '2027-01-07', '2027-01-08')),
    );
    const { orders } = await stock.orders.list(a.chef);
    expect(orders.map((one) => one.number).sort()).toEqual([1, 2, 3, 4, 5, 6]);
    const other = await b.plan('Fremd', '2027-01-07', '2027-01-08');
    expect((await stock.orders.get(b.chef, other))!.number).toBe(1);
  });

  it.each([
    ['name', { name: '' }],
    ['kind', { kind: 'party' }],
    ['startsOn', { startsOn: '' }],
    ['startsOn', { startsOn: '2027-02-30' }],
    ['startsAt', { startsAt: '25:00' }],
    ['endsOn', { endsOn: '2027-01-06' }],
    ['endsOn', { endsOn: '2207-01-08' }],
    ['endsAt', { endsOn: '2027-01-07', endsAt: '07:00' }],
    ['customerId', { customerId: 'irgendwer' }],
    ['customerId', { customerId: randomUUID() }],
    ['newCustomer', { customerId: 'neu', newCustomer: ' ' }],
  ])('meldet Fehler am Feld %s', async (field, wrong) => {
    const { chef, plan } = await company();
    await expect(plan('Gala', '2027-01-07', '2027-01-08', wrong)).rejects.toMatchObject({ field });
    expect((await stock.orders.list(chef)).orders).toEqual([]);
    expect(await stock.customers.list(chef)).toEqual([]);
  });

  it('legt einen neuen Kunden gleich mit an und nimmt ihn beim nächsten Mal wieder', async () => {
    const { chef, plan } = await company();
    const input = { customerId: 'neu', newCustomer: 'Stadthalle Musterstadt' };
    const id = await plan('Gala', '2027-01-07', '2027-01-08', input);
    await plan('Ball', '2027-01-09', '2027-01-09', {
      ...input,
      newCustomer: 'stadthalle musterstadt',
    });
    const [customer, ...rest] = await stock.customers.list(chef);
    expect(rest).toEqual([]);
    expect((await stock.orders.get(chef, id))!.customer!.name).toBe('Stadthalle Musterstadt');
    expect(await stock.orders.ofCustomer(chef, customer!.id)).toHaveLength(2);
    await expect(stock.customers.remove(chef, customer!.id)).rejects.toThrow('gibt es Aufträge');
  });

  it('sucht und trennt aktuelle, vergangene und abgesagte', async () => {
    const { chef, plan } = await company();
    await plan('Neujahrsempfang', '2027-01-07', '2027-01-08', { place: 'Stadthalle' });
    await plan('Silvester', '2026-12-31', '2027-01-01');
    await stock.orders.setStatus(
      chef,
      await plan('Ausgefallen', '2027-01-09', '2027-01-09'),
      'cancelled',
    );
    const names = async (filter: Parameters<Stock['orders']['list']>[1]) =>
      (await stock.orders.list(chef, filter)).orders.map((one) => one.name);
    expect(await names({})).toEqual(['Neujahrsempfang']);
    expect(await names({ view: 'past' })).toEqual(['Silvester']);
    expect(await names({ view: 'cancelled' })).toEqual(['Ausgefallen']);
    expect(await names({ search: 'stadt neujahr' })).toEqual(['Neujahrsempfang']);
    expect(await names({ search: '1' })).toEqual(['Neujahrsempfang']);
    expect(await names({ search: '%' })).toEqual([]);
  });
});

describe('Verfügbarkeit', () => {
  it('zieht ab, was gebucht ist, erster und letzter Tag eingeschlossen', async () => {
    const { devicesOf, plan, book, free } = await company();
    const lamp = await devicesOf('Robe Spiider', { count: '16' });
    const gala = await plan('Gala', '2027-01-06', '2027-01-08');
    expect(await book(gala, lamp, 12)).toEqual([]);
    expect(await free(lamp, monday, 7)).toEqual([16, 16, 4, 4, 4, 16, 16]);
  });

  it('meldet einen überzogenen Bestand und bucht erst nach Bestätigung', async () => {
    const { chef, devicesOf, plan, book, free, line } = await company();
    const lamp = await devicesOf('Robe Spiider', { count: '16' });
    const gala = await plan('Gala', '2027-01-05', '2027-01-08');
    const ball = await plan('Ball', '2027-01-08', '2027-01-09');
    await book(gala, lamp, 12);

    expect(await book(ball, lamp, 8)).toMatchObject([
      { name: 'Robe Spiider', day: '2027-01-08', missing: 4 },
    ]);
    expect(await line(ball, lamp)).toBeUndefined();
    expect(await free(lamp, '2027-01-08', 2)).toEqual([4, 16]);

    expect(await book(ball, lamp, 8, { isConfirmed: true })).toEqual([]);
    expect(await free(lamp, '2027-01-08', 2)).toEqual([-4, 8]);
    // Weniger zu buchen fragt nie nach, auch wenn es noch zu viel ist.
    expect(await book(ball, lamp, 6)).toEqual([]);
    // Der Hinweis steht an beiden Aufträgen und unter den Engpässen.
    for (const id of [gala, ball]) {
      expect((await stock.orders.get(chef, id))!.shortages).toMatchObject([{ missing: 2 }]);
    }
    const [short] = await stock.bookings.allShortages(chef);
    expect(short).toMatchObject({ day: '2027-01-08', missing: 2 });
    expect(short!.orders.map((one) => [one.name, one.amount])).toEqual([
      ['Gala', 12],
      ['Ball', 6],
    ]);
    await stock.orders.setStatus(chef, gala, 'cancelled');
    expect(await stock.bookings.allShortages(chef)).toEqual([]);
  });

  it('warnt nach dem Verschieben oder Wiederaufnehmen eines Auftrags', async () => {
    const { chef, quantityOf, plan, book } = await company();
    const cable = await quantityOf('CEE-Kabel', 10);
    const gala = await plan('Gala', '2027-01-07', '2027-01-08');
    const ball = await plan('Ball', '2027-01-09', '2027-01-09');
    await book(gala, cable, 6);
    await book(ball, cable, 6);
    const short = async (id: string) => (await stock.orders.get(chef, id))!.shortages.length;
    expect(await short(gala)).toBe(0);
    const { name, kind, startsAt, endsAt } = (await stock.orders.get(chef, ball))!;
    const moved = { name, kind, startsAt, endsAt, startsOn: '2027-01-08', endsOn: '2027-01-08' };
    await stock.orders.update(chef, ball, moved);
    expect(await short(gala)).toBe(1);
    await stock.orders.setStatus(chef, ball, 'cancelled');
    expect(await short(gala)).toBe(0);
    await stock.orders.setStatus(chef, ball, 'tentative');
    expect(await short(ball)).toBe(1);
  });

  it('zählt defekte und ausgemusterte Geräte nicht als frei', async () => {
    const { chef, devicesOf, devicesIn, free } = await company();
    const lamp = await devicesOf('Robe Spiider', { count: '4' });
    const [a, b] = await devicesIn(lamp);
    await stock.repairs.report(chef, { type: 'device', id: a!.id }, broken);
    await stock.devices.retire(chef, b!.id);
    expect(await free(lamp)).toEqual([2]);
  });

  it('rechnet Material im Case und einzeln zusammen, und das Case selbst zählt einmal', async () => {
    const { chef, devicesOf, devicesIn, quantityOf, plan, book, free } = await company();
    const radio = await devicesOf('Shure ULXD', { count: '4' });
    const cable = await quantityOf('XLR 5 m', 100);
    const box = await stock.cases.create(chef, { name: 'Funkcase 1' });
    for (const number of ['1', '2', '3']) await stock.cases.addDevice(chef, box, number);
    await stock.cases.setQuantity(chef, box, { articleId: cable, quantity: '5' });
    const third = (await devicesIn(radio))[2]!;
    await stock.repairs.report(chef, { type: 'device', id: third.id }, broken);

    const gala = await plan('Gala', '2027-01-07', '2027-01-08');
    await book(gala, box, 1, { type: 'case' });
    // Drei sind einsatzbereit, zwei davon stecken im Case.
    expect(await free(radio, '2027-01-07')).toEqual([1]);
    expect(await free(cable, '2027-01-07')).toEqual([95]);
    expect(await book(gala, radio, 2)).toMatchObject([{ name: 'Shure ULXD', missing: 1 }]);
    expect(await book(gala, radio, 1)).toEqual([]);

    const ball = await plan('Ball', '2027-01-08', '2027-01-09');
    const short = await book(ball, box, 1, { type: 'case' });
    expect(short.map((one) => [one.type, one.missing])).toEqual([
      ['case', 1],
      ['article', 2],
    ]);
    await expect(book(gala, box, 2, { type: 'case' })).rejects.toMatchObject({ field: 'quantity' });
  });

  it('nennt bei der Auswahl, was ohne die eigene Buchung frei wäre', async () => {
    const { chef, quantityOf, plan, book } = await company();
    const cable = await quantityOf('CEE-Kabel', 40);
    const gala = await plan('Gala', '2027-01-07', '2027-01-08');
    await book(gala, cable, 30);
    await book(await plan('Ball', '2027-01-08', '2027-01-09'), cable, 5);
    const choices = (await stock.bookings.choices(chef, gala))!;
    expect(choices.free.get(`article:${cable}`)).toBe(35);
    expect(choices.booked.get(`article:${cable}`)).toBe(30);
  });

  it('nimmt nichts Ausgelistetes oder Fremdes und nichts für Abgesagtes', async () => {
    const a = await company();
    const b = await company();
    const cable = await a.quantityOf('CEE-Kabel', 40);
    const gala = await a.plan('Gala', '2027-01-07', '2027-01-08');
    await expect(a.book(gala, await b.quantityOf('Fremd', 1), 1)).rejects.toMatchObject({
      field: 'form',
    });
    await stock.articles.setActive(a.chef, cable, false);
    await expect(a.book(gala, cable, 1)).rejects.toMatchObject({ field: 'form' });
    await stock.articles.setActive(a.chef, cable, true);
    await stock.orders.setStatus(a.chef, gala, 'cancelled');
    await expect(a.book(gala, cable, 1)).rejects.toThrow('abgesagt');
    for (const quantity of [-1, 1.5]) {
      await expect(a.book(gala, cable, quantity)).rejects.toMatchObject({ field: 'quantity' });
    }
  });
});

describe('Mietpreis', () => {
  it('rechnet je Material mit vollen Tagen oder Staffel, ein Case als Summe seines Inhalts', async () => {
    const { chef, as, devicesOf, quantityOf, plan, book, line } = await company();
    const lamp = await devicesOf('Robe Spiider', { count: '4', dailyPrice: '75' });
    const desk = await devicesOf('Yamaha DM7', { dailyPrice: '290', pricing: 'scale' });
    const cable = await quantityOf('XLR 5 m', 20);
    const box = await stock.cases.create(chef, { name: 'Pultcase' });
    await stock.cases.addDevice(chef, box, '1');
    await stock.cases.addDevice(chef, box, '5');
    // Vom 7. bis zum 9. sind es drei Miettage.
    const gala = await plan('Gala', '2027-01-07', '2027-01-09');
    await book(gala, lamp, 2);
    await book(gala, desk, 1);
    await book(gala, cable, 5);
    await book(gala, box, 1, { type: 'case', isConfirmed: true });
    expect((await line(gala, lamp)).priceCents).toBe(2 * 3 * 7500);
    expect((await line(gala, desk)).priceCents).toBe(2 * 29000);
    expect((await line(gala, cable)).priceCents).toBeNull();
    expect((await line(gala, box)).priceCents).toBe(3 * 7500 + 2 * 29000);
    const seen = async (role: Role) =>
      (await stock.orders.get(as(role), gala))!.lines.some((one) => one.priceCents !== null);
    expect(await seen('buero')).toBe(true);
    expect(await seen('lager')).toBe(false);
  });
});

describe('Laden', () => {
  async function gala() {
    const base = await company();
    const { chef, devicesOf, quantityOf, plan, book, confirm } = base;
    const lamp = await devicesOf('Robe Spiider', { count: '4', serialNumbers: 'RS-1' });
    const cable = await quantityOf('CEE-Kabel', 40);
    const order = await plan('Gala', '2027-01-04', '2027-01-06');
    await book(order, lamp, 2);
    await book(order, cable, 10);
    await confirm(order);
    const load = (text: string, isConfirmed = false) =>
      stock.loading.load(chef, order, text, isConfirmed);
    const back = (text: string) => stock.loading.takeBack(chef, order, text);
    return { ...base, lamp, cable, order, load, back };
  }

  it('geht erst, wenn der Auftrag fest gebucht ist', async () => {
    const { chef, plan, devicesOf } = await company();
    await devicesOf('Robe Spiider');
    const order = await plan('Gala', '2027-01-04', '2027-01-06');
    await expect(stock.loading.load(chef, order, '1')).rejects.toThrow('erst vorgemerkt');
    await stock.orders.setStatus(chef, order, 'cancelled');
    await expect(stock.loading.load(chef, order, '1')).rejects.toThrow('abgesagt');
  });

  it('hakt Geräte ab und fragt nach, wenn etwas nicht auf der Liste steht', async () => {
    const { chef, devicesOf, order, lamp, load, line } = await gala();
    const desk = await devicesOf('Yamaha DM7');
    expect(await load('rs-1')).toEqual({ done: 'Robe Spiider, Nr. 1 geladen' });
    await expect(load('1')).rejects.toThrow('schon geladen');
    await expect(load('99')).rejects.toThrow('nichts');
    await load('2');
    expect((await load('3')).question).toContain('schon alle 2 geladen');
    expect((await load('5')).question).toBe('Yamaha DM7, Nr. 5 ist nicht gebucht.');
    expect(await line(order, desk)).toBeUndefined();
    expect(await load('5', true)).toEqual({ done: 'Yamaha DM7, Nr. 5 geladen' });
    expect(await line<ArticleLine>(order, lamp)).toMatchObject({ booked: 2, loaded: 2 });
    expect(await line<ArticleLine>(order, desk)).toMatchObject({ booked: 0, loaded: 1 });
    expect((await stock.orders.get(chef, order))!.progress).toEqual({
      total: 13,
      loaded: 3,
      open: 3,
    });
  });

  it('lässt Defektes und Ausgemustertes stehen', async () => {
    const { chef, lamp, devicesIn, load } = await gala();
    const [a, b] = await devicesIn(lamp);
    await stock.repairs.report(chef, { type: 'device', id: a!.id }, broken);
    await stock.devices.retire(chef, b!.id);
    await expect(load('1')).rejects.toThrow('defekt');
    await expect(load('2')).rejects.toThrow('ausgemustert');
  });

  it('zählt Mengen und nimmt Teile davon wieder herunter', async () => {
    const { chef, order, cable, load, line } = await gala();
    const { code } = (await stock.articles.get(chef, cable))!;
    expect((await load(code)).amount).toEqual({
      articleId: cable,
      name: 'CEE-Kabel',
      suggested: 10,
    });
    const put = (amount: string, isConfirmed = false) =>
      stock.loading.loadQuantity(chef, order, cable, { amount, isConfirmed });
    await put('6');
    expect((await load(code)).amount!.suggested).toBe(4);
    expect((await put('6')).question).toContain('wären es 12');
    await put('6', true);
    const [piece] = (await line<ArticleLine>(order, cable)).pieces;
    expect(piece).toMatchObject({ quantity: 12 });
    await stock.loading.unload(chef, order, piece!.id, '2');
    await expect(stock.loading.unload(chef, order, piece!.id, '11')).rejects.toThrow('nur 10');
    expect((await line(order, cable)).loaded).toBe(10);
    await stock.loading.unload(chef, order, piece!.id);
    expect((await line(order, cable)).loaded).toBe(0);
  });

  it('zählt richtig, wenn zwei Leute gleichzeitig laden', async () => {
    const { chef, order, cable, load, line } = await gala();
    await Promise.all(
      Array.from({ length: 5 }, () =>
        stock.loading.loadQuantity(chef, order, cable, { amount: '2' }),
      ),
    );
    expect((await line(order, cable)).loaded).toBe(10);
    const twice = await Promise.allSettled([load('1'), load('1')]);
    expect(twice.map((one) => one.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('gibt dasselbe Gerät nie auf zwei Aufträge, auch nicht gleichzeitig', async () => {
    const { chef, lamp, order, load, plan, book, confirm } = await gala();
    const other = await plan('Ball', '2027-01-05', '2027-01-07');
    await book(other, lamp, 2);
    await confirm(other);
    const both = await Promise.allSettled([load('1'), stock.loading.load(chef, other, '1')]);
    expect(both.map((one) => one.status).sort()).toEqual(['fulfilled', 'rejected']);
    const taken = both[0]!.status === 'fulfilled' ? other : order;
    await expect(stock.loading.load(chef, taken, '1')).rejects.toThrow(/noch auf dem Auftrag/);
    await expect(stock.loading.takeBack(chef, taken, '1')).rejects.toThrow(/gehört zum Auftrag/);
  });

  it('nimmt ein Case mit allem, was einsatzbereit darin steckt', async () => {
    const { chef, order, lamp, cable, devicesIn, load, back, line, book, free } = await gala();
    const box = await stock.cases.create(chef, { name: 'Lichtcase' });
    await stock.cases.addDevice(chef, box, '3');
    await stock.cases.addDevice(chef, box, '4');
    await stock.cases.setQuantity(chef, box, { articleId: cable, quantity: '5' });
    await stock.repairs.report(
      chef,
      { type: 'device', id: (await devicesIn(lamp))[3]!.id },
      broken,
    );
    const { code } = (await stock.cases.get(chef, box))!;
    expect((await load(code)).question).toBe('Lichtcase ist nicht gebucht.');
    await book(order, box, 1, { type: 'case' });
    await load('1');
    await load('2');
    await expect(load('3')).rejects.toThrow('steckt in Lichtcase');
    expect((await line<CaseLine>(order, box)).contents.map((one) => one.staysBecause)).toEqual([
      null,
      null,
      'defective',
    ]);
    expect((await load(code)).done).toBe('Lichtcase mit 6 Teilen geladen, 1 Gerät daraus fehlt');
    await expect(load(code)).rejects.toThrow('schon geladen');
    expect(await free(lamp)).toEqual([0]);
    expect(await free(cable)).toEqual([25]);

    expect((await back(code)).done).toBe('Lichtcase mit 6 Teilen zurück');
    const returned = await line<CaseLine>(order, box);
    expect(returned).toMatchObject({ loaded: 1, returned: 1 });
    // Beim Nachsehen fehlt doch eins: Dann ist es weiter unterwegs, das Case nicht.
    const device = returned.pieces.find((one) => one.deviceId)!;
    await stock.loading.settlePiece(chef, order, device.id, 'open');
    expect((await stock.orders.get(chef, order))!.progress.open).toBe(3);
    // Das Case lässt sich noch einmal laden und bringt wieder alles mit.
    await stock.loading.settlePiece(chef, order, device.id, 'back');
    expect((await load(code)).done).toContain('6 Teilen');
    await stock.loading.unload(chef, order, (await line<CaseLine>(order, box)).pieceId!);
    expect(await line<CaseLine>(order, box)).toMatchObject({ loaded: 0, pieces: [] });
  });

  it('nennt am Gerät den Auftrag, auf dem es unterwegs ist', async () => {
    const { chef, devicesOf, devicesIn, plan, book, confirm } = await company();
    const lamp = await devicesOf('Robe Spiider', { count: '1' });
    const [device] = await devicesIn(lamp);
    const order = await plan('Gala', monday, monday);
    await book(order, lamp, 1);
    await confirm(order);
    const where = () => stock.bookings.whereabouts(chef, 'device', device!.id);
    expect(await where()).toBeNull();
    await stock.loading.load(chef, order, String(device!.inventoryNumber));
    expect(await where()).toMatchObject({ id: order, name: 'Gala' });
    await stock.loading.takeBack(chef, order, String(device!.inventoryNumber));
    expect(await where()).toBeNull();
  });

  it('macht Zurückgegebenes sofort frei und hält Überfälliges fest', async () => {
    const { chef, order, lamp, cable, load, back, free } = await gala();
    await load('1');
    await load('2');
    await stock.loading.loadQuantity(chef, order, cable, { amount: '10' });
    expect(await free(lamp, monday, 4)).toEqual([2, 2, 2, 4]);
    expect(await back('1')).toMatchObject({ done: 'Robe Spiider, Nr. 1 zurück' });
    await expect(back('1')).rejects.toThrow('schon zurück');
    await expect(back('3')).rejects.toThrow('war auf diesem Auftrag nicht geladen');
    expect(await free(lamp, monday, 4)).toEqual([3, 3, 3, 4]);

    today = '2027-01-07';
    expect(await free(lamp, today, 2)).toEqual([3, 3]);
    const [row] = (await stock.orders.list(chef)).orders;
    expect(phaseOf(row!, today)).toBe('overdue');
    expect((await stock.orders.agenda(chef)).overdue).toHaveLength(1);
    await stock.loading.takeBackQuantity(chef, order, cable, '4');
    await expect(stock.loading.takeBackQuantity(chef, order, cable, '7')).rejects.toThrow('nur 6');
    await stock.loading.takeBackAll(chef, order);
    expect(await free(lamp, today)).toEqual([4]);
    expect((await stock.orders.list(chef)).orders).toEqual([]);
    const [past] = (await stock.orders.list(chef, { view: 'past' })).orders;
    expect(phaseOf(past!, today)).toBe('back');
  });

  it('nimmt Verlorenes aus dem Bestand', async () => {
    const { chef, order, lamp, cable, load, line, free, devicesIn } = await gala();
    const box = await stock.cases.create(chef, { name: 'Kabelkiste' });
    await stock.cases.setQuantity(chef, box, { articleId: cable, quantity: '20' });
    const { code } = (await stock.cases.get(chef, box))!;
    await load('1');
    await load(code, true);
    await stock.loading.loadQuantity(chef, order, cable, { amount: '10' });
    await stock.loading.takeBackQuantity(chef, order, cable, '7');

    const lose = async (articleId: string) => {
      const [piece] = (await line<ArticleLine>(order, articleId)).pieces;
      await stock.loading.settlePiece(chef, order, piece!.id, 'lost');
    };
    await lose(lamp);
    await lose(cable);
    expect((await devicesIn(lamp)).at(-1)).toMatchObject({
      inventoryNumber: 1,
      condition: 'retired',
    });
    expect((await stock.articles.get(chef, cable))!.stock).toBe(37);
    expect(await line(order, cable)).toMatchObject({ returned: 7, lost: 3 });

    await stock.loading.settlePiece(
      chef,
      order,
      (await line<CaseLine>(order, box)).pieceId!,
      'lost',
    );
    expect((await stock.articles.get(chef, cable))!.stock).toBe(17);
    expect(await stock.cases.get(chef, box)).toBeNull();
    expect((await line(order, box)).name).toBe('Kabelkiste');
    expect(await free(lamp)).toEqual([3]);
    expect(await free(cable)).toEqual([17]);
    expect((await stock.orders.get(chef, order))!.progress.open).toBe(0);
  });

  it('schützt, was schon unterwegs ist, vor Absage und Löschen', async () => {
    const { chef, order, lamp, load, back, devicesIn } = await gala();
    await load('1');
    await expect(stock.orders.setStatus(chef, order, 'cancelled')).rejects.toThrow('unterwegs');
    await expect(stock.orders.setStatus(chef, order, 'tentative')).rejects.toThrow(
      'schon Material',
    );
    await expect(stock.orders.remove(chef, order)).rejects.toThrow('schon Material');
    await expect(stock.devices.remove(chef, (await devicesIn(lamp))[0]!.id)).rejects.toThrow(
      'Muster es aus',
    );
    await back('1');
    await stock.orders.setStatus(chef, order, 'cancelled');
  });
});

describe('Geräte, die beim Verleih nur gezählt werden', () => {
  async function cables() {
    const base = await company();
    const { chef, devicesOf, plan, book, confirm } = base;
    const hdmi = await devicesOf('HDMI 5 m', {
      count: '10',
      firstTag: 'ABC-K-0001',
      countedOnly: '1',
    });
    const order = await plan('Gala', '2027-01-04', '2027-01-06');
    await book(order, hdmi, 5);
    await confirm(order);
    const put = (amount: string, isConfirmed = false) =>
      stock.loading.loadQuantity(chef, order, hdmi, { amount, isConfirmed });
    const back = (amount: string) => stock.loading.takeBackQuantity(chef, order, hdmi, amount);
    return { ...base, hdmi, order, put, back };
  }

  it('gehen nach Stückzahl raus und kommen so zurück', async () => {
    const { order, hdmi, put, back, line, free } = await cables();
    expect(await put('4')).toEqual({ done: '4 Stück HDMI 5 m geladen' });
    expect((await put('2')).question).toContain('wären es 6');
    await put('1');
    expect(await line<ArticleLine>(order, hdmi)).toMatchObject({
      countedOnly: true,
      booked: 5,
      loaded: 5,
      pieces: [{ deviceId: null, quantity: 5 }],
    });
    expect(await free(hdmi)).toEqual([5]);
    expect((await back('3')).done).toBe('3 Stück HDMI 5 m zurück');
    expect(await free(hdmi)).toEqual([8]);
    await expect(back('3')).rejects.toThrow('nur 2');
  });

  it('fragen auch bei getippter Nummer nur nach der Stückzahl', async () => {
    const { chef, order, hdmi, put, devicesIn } = await cables();
    const type = (text: string) => stock.loading.load(chef, order, text);
    const amount = { articleId: hdmi, name: 'HDMI 5 m', suggested: 5 };
    expect(await type('ABC-K-0003')).toEqual({ amount });
    const { code } = (await stock.articles.get(chef, hdmi))!;
    expect(await type(code)).toEqual({ amount });
    await stock.repairs.report(
      chef,
      { type: 'device', id: (await devicesIn(hdmi))[3]!.id },
      broken,
    );
    await expect(type('ABC-K-0004')).rejects.toThrow('defekt');
    await put('5');
    expect(await stock.loading.takeBack(chef, order, 'ABC-K-0003')).toEqual({ amount });
  });

  it('zählen defekte Stücke nicht als frei', async () => {
    const { chef, hdmi, order, put, free, devicesIn } = await cables();
    await put('5');
    await stock.loading.takeBackQuantity(chef, order, hdmi, '5');
    const [first] = await devicesIn(hdmi);
    await stock.repairs.report(chef, { type: 'device', id: first!.id }, broken);
    expect(await free(hdmi, '2027-01-07')).toEqual([9]);
  });

  it('merken sich Verlorenes, bis die Nummer feststeht oder es wieder da ist', async () => {
    const { chef, hdmi, order, put, back, free, line, devicesIn } = await cables();
    await put('5');
    await back('2');
    const [piece] = (await line<ArticleLine>(order, hdmi)).pieces;
    await stock.loading.settlePiece(chef, order, piece!.id, 'lost');
    expect((await stock.orders.get(chef, order))!.progress.open).toBe(0);
    expect(await stock.articles.get(chef, hdmi)).toMatchObject({ stock: 10, missing: 3 });
    expect(await free(hdmi)).toEqual([7]);

    await stock.articles.found(chef, hdmi);
    expect(await free(hdmi)).toEqual([8]);

    // Wer ein einsatzbereites Kabel ausmustert, hat herausgefunden, welches fehlt.
    const [first, second] = await devicesIn(hdmi);
    await stock.devices.retire(chef, first!.id);
    expect(await stock.articles.get(chef, hdmi)).toMatchObject({ stock: 9, missing: 1 });
    expect(await free(hdmi)).toEqual([8]);

    // Ein defektes liegt vor einem, das ist nicht das vermisste.
    await stock.repairs.report(chef, { type: 'device', id: second!.id }, broken);
    await stock.devices.retire(chef, second!.id);
    expect(await stock.articles.get(chef, hdmi)).toMatchObject({ stock: 8, missing: 1 });
    expect(await free(hdmi)).toEqual([7]);

    await stock.articles.found(chef, hdmi);
    await expect(stock.articles.found(chef, hdmi)).rejects.toThrow();
    expect(await free(hdmi)).toEqual([8]);
  });

  it('nennen vor dem Laden die Nummern, deren Prüfung abläuft', async () => {
    const { chef, hdmi, put, devicesIn } = await cables();
    const devices = await devicesIn(hdmi);
    const check = (id: string, dueOn: string) =>
      stock.deadlines.create(
        chef,
        { type: 'device', id },
        { kind: 'electrical', dueOn, interval: '12', remindDays: '30' },
      );
    await check(devices[1]!.id, '2027-01-03');
    await check(devices[2]!.id, '2027-01-05');
    await check(devices[3]!.id, '2027-01-06');
    const { question } = await put('5');
    expect(question).toBe(
      'HDMI 5 m: Bei 2 Stück ist die Prüfung fällig oder läuft vor der Rückkehr ab. Lass diese hier: ABC-K-0002, ABC-K-0003.',
    );
    expect((await put('5', true)).done).toBeTruthy();
  });

  it('lassen sich umstellen, während etwas unterwegs ist', async () => {
    const { chef, categoryId, devicesOf, plan, book, confirm, line, free } = await company();
    const id = await devicesOf('XLR 10 m', { count: '4' });
    const order = await plan('Gala', '2027-01-04', '2027-01-06');
    await book(order, id, 3);
    await confirm(order);
    await stock.loading.load(chef, order, '1');
    const count = (countedOnly?: string) =>
      stock.articles.update(chef, id, { name: 'XLR 10 m', categoryId, countedOnly });

    await count('1');
    await stock.loading.loadQuantity(chef, order, id, { amount: '2' });
    expect(await line<ArticleLine>(order, id)).toMatchObject({ loaded: 3 });
    expect(await free(id)).toEqual([1]);
    // Das vorher gescannte Gerät kommt unter seiner Nummer zurück, die anderen nach Anzahl.
    expect((await stock.loading.takeBack(chef, order, '1')).done).toContain('Nr. 1 zurück');
    expect((await stock.loading.takeBack(chef, order, '2')).amount).toMatchObject({ suggested: 2 });

    await count();
    await stock.loading.takeBackQuantity(chef, order, id, '2');
    expect(await line(order, id)).toMatchObject({ loaded: 3, returned: 3, countedOnly: false });
    expect(await free(id)).toEqual([4]);
  });

  it('gibt es nur bei Einzelgeräten', async () => {
    const { chef, quantityOf } = await company();
    const id = await quantityOf('Schäkel', 5, { countedOnly: '1' });
    expect((await stock.articles.get(chef, id))!.countedOnly).toBe(false);
  });
});

describe('Cases in Aufträgen', () => {
  it('werden aufgelöst statt gelöscht, und der Name wird wieder frei', async () => {
    const { chef, plan, book, line } = await company();
    const box = await stock.cases.create(chef, { name: 'Lichtcase' });
    const { code } = (await stock.cases.get(chef, box))!;
    const gala = await plan('Gala', '2027-01-07', '2027-01-08');
    await book(gala, box, 1, { type: 'case' });
    await expect(stock.cases.remove(chef, box)).rejects.toThrow('für den Auftrag Gala gebucht');
    today = '2027-01-10';
    await stock.cases.remove(chef, box);
    expect(await stock.cases.list(chef)).toEqual([]);
    expect(await stock.lookup.find(chef, code)).toBeNull();
    expect((await stock.labels.list(chef, null)).length).toBe(0);
    expect((await line(gala, box)).name).toBe('Lichtcase');
    await stock.cases.create(chef, { name: 'Lichtcase' });
  });
});

describe('Rechte und Firmentrennung', () => {
  it('Techniker sehen nur eigene Einsätze und keine Kontaktdaten', async () => {
    const { chef, as, plan, confirm, quantityOf, book } = await company();
    const customerId = await stock.customers.create(chef, {
      name: 'Stadthalle',
      email: 'Info@Example.com',
      phone: '0123',
    });
    const cable = await quantityOf('Kabel', 5);
    const gala = await plan('Gala', '2027-01-07', '2027-01-08', { customerId });
    const ball = await plan('Ball', '2027-01-07', '2027-01-08');
    await book(gala, cable, 3);
    await book(ball, cable, 3, { isConfirmed: true });
    const technician = as('techniker');
    expect((await stock.orders.list(technician)).orders).toEqual([]);
    expect(await stock.orders.get(technician, gala)).toBeNull();
    expect(await stock.bookings.ofItem(technician, 'article', cable)).toEqual([]);
    await confirm(gala);
    await confirm(ball);
    const person = { type: 'person', id: technician.id } as const;
    await stock.bookings.set(chef, gala, person, { quantity: '1' });
    expect((await stock.orders.list(technician)).orders.map((one) => one.name)).toEqual(['Gala']);
    expect(await stock.orders.get(technician, gala)).toMatchObject({
      customer: { name: 'Stadthalle', phone: '', email: '' },
      shortages: [],
    });
    expect((await stock.orders.get(as('buero'), gala))!.customer).toMatchObject({
      email: 'info@example.com',
    });
    expect((await stock.orders.list(technician, { view: 'cancelled' })).orders).toEqual([]);
  });

  it('eine andere Firma sieht, bucht und lädt nichts', async () => {
    const a = await company();
    const b = await company();
    const lamp = await a.devicesOf('Robe Spiider');
    const customerId = await stock.customers.create(a.chef, { name: 'Stadthalle' });
    const gala = await a.plan('Gala', '2027-01-04', '2027-01-08', { customerId });
    await a.book(gala, lamp, 1);
    await a.confirm(gala);
    await stock.loading.load(a.chef, gala, '1');
    const piece = (await a.line<ArticleLine>(gala, lamp)).pieces[0]!;

    expect((await stock.orders.list(b.chef)).orders).toEqual([]);
    expect(await stock.orders.get(b.chef, gala)).toBeNull();
    expect(await stock.customers.get(b.chef, customerId)).toBeNull();
    expect(await stock.bookings.allShortages(b.chef)).toEqual([]);
    expect(await stock.bookings.ofItem(b.chef, 'article', lamp)).toEqual([]);
    const own = await b.devicesOf('Robe Spiider');
    const attempts = [
      (actor: Actor) => stock.orders.setStatus(actor, gala, 'cancelled'),
      (actor: Actor) =>
        stock.bookings.set(actor, gala, { type: 'article', id: own }, { quantity: '1' }),
      (actor: Actor) => stock.loading.load(actor, gala, '1'),
      (actor: Actor) => stock.loading.settlePiece(actor, gala, piece.id, 'lost'),
      (actor: Actor) => stock.loading.takeBackAll(actor, gala),
      () => b.plan('Fremder Kunde', '2027-01-07', '2027-01-08', { customerId }),
    ];
    for (const attempt of attempts) {
      await expect(attempt(b.chef)).rejects.toMatchObject({ field: expect.any(String) });
    }
    await stock.orders.remove(b.chef, gala);
    expect(await stock.orders.get(a.chef, gala)).toMatchObject({ status: 'confirmed' });
  });
});

describe('Protokoll', () => {
  it('nennt Aufträge, Buchungen und Ausgaben beim Namen', async () => {
    const { chef, devicesOf, plan, book, confirm } = await company();
    const lamp = await devicesOf('Robe Spiider');
    const gala = await plan('Gala', '2027-01-04', '2027-01-08');
    await book(gala, lamp, 1);
    await confirm(gala);
    await stock.loading.load(chef, gala, '1');
    await stock.loading.takeBack(chef, gala, '1');
    await book(gala, lamp, 0);
    const { entries } = await stock.audit.list({ companyId: chef.companyId, userId: chef.id }, {});
    expect(
      entries.slice(0, 6).map((one) => [auditTitle(one).split(' hat ')[1], ...auditChanges(one)]),
    ).toEqual([
      ['die Buchung Robe Spiider für Gala gelöscht'],
      ['die Ausgabe Robe Spiider, Nr. 1 auf Gala geändert', 'Zurück: 0 → 1'],
      ['die Ausgabe Robe Spiider, Nr. 1 auf Gala angelegt'],
      ['den Auftrag Gala geändert', 'Stand: Vorgemerkt → Fest gebucht'],
      ['die Buchung Robe Spiider für Gala angelegt'],
      ['den Auftrag Gala angelegt'],
    ]);
  });
});

import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditChanges, auditTitle } from '../src/server/audit-texts.ts';
import type { RepairTarget } from '../src/server/workshop/blocking.ts';
import { seenKey } from '../src/server/deadlines/deadlines.ts';
import type { ArticleLine } from '../src/server/orders/lines.ts';
import type { ReportInput } from '../src/server/workshop/repairs.ts';
import { minutesOf } from '../src/server/workshop/entries.ts';
import { type Stock, stockCompany, stockServices } from './setup/stock.ts';
import { appPool, ownerPool } from './setup/tenants.ts';

const monday = '2027-01-04';
let today = monday;
let owner: Pool;
let app: Pool;
let stock: Stock;

beforeAll(async () => {
  owner = ownerPool();
  app = appPool(10);
  stock = await stockServices(app, () => today);
});
beforeEach(() => {
  today = monday;
});
afterAll(() => Promise.all([owner.end(), app.end()]));

// Ein Bild mit einem einzigen Punkt.
const photo = {
  name: 'riss.png',
  content: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  ),
};
const pdf = { name: 'rechnung.pdf', content: Buffer.from('%PDF-1.7 Rechnung') };

async function company() {
  const base = await stockCompany(owner, stock);
  const { chef } = base;
  const vehicle = (name: string) => stock.vehicles.create(chef, { name, kind: 'van' });
  const devicesIn = async (articleId: string) =>
    (await stock.articles.get(chef, articleId))!.devices;
  /** Ein einzelnes neues Gerät. */
  const device = async (name = 'Shure SM58'): Promise<RepairTarget> => {
    const id = await base.devicesOf(name);
    return { type: 'device', id: (await devicesIn(id))[0]!.id };
  };
  const report = (target: RepairTarget, more: ReportInput = {}) =>
    stock.repairs.report(chef, target, { title: 'Wackelkontakt', blocksUse: '1', ...more });
  const get = async (id: string) => (await stock.repairs.get(chef, id))!;
  const conditionOf = async ({ type, id }: RepairTarget) =>
    (await (type === 'vehicle' ? stock.vehicles.get(chef, id) : stock.devices.get(chef, id)))!
      .condition;
  const free = async (articleId: string) =>
    (await stock.bookings.perDay(chef, [articleId], today, 1)).get(articleId)!.free[0];
  const plan = async (name: string, status: 'tentative' | 'confirmed' = 'confirmed') => {
    const id = await stock.orders.create(chef, {
      name,
      kind: 'event',
      startsOn: monday,
      startsAt: '08:00',
      endsOn: monday,
      endsAt: '18:00',
    });
    if (status === 'confirmed') await stock.orders.setStatus(chef, id, status);
    return id;
  };
  const stored = () => readdir(path.join(stock.directory, chef.companyId)).catch(() => []);
  return {
    ...base,
    vehicle,
    device,
    devicesIn,
    report,
    get,
    conditionOf,
    free,
    plan,
    stored,
  };
}

describe('Melden und freigeben', () => {
  it('sperrt von der Meldung bis zur Freigabe', async () => {
    const { chef, device, report, get, conditionOf } = await company();
    const mic = await device();
    const id = await report(mic, { description: 'Knackt beim Bewegen' });
    expect(await get(id)).toMatchObject({
      number: 1,
      status: 'reported',
      reportedOn: monday,
      name: 'Shure SM58',
      detail: 'Nr. 1',
      description: 'Knackt beim Bewegen',
      condition: 'defective',
    });
    for (const status of ['in_progress', 'waiting', 'done', 'reported', 'done']) {
      await stock.repairs.setStatus(chef, id, status);
      expect(await conditionOf(mic)).toBe('defective');
    }
    today = '2027-01-06';
    await stock.repairs.release(chef, id);
    expect(await conditionOf(mic)).toBe('ok');
    expect(await get(id)).toMatchObject({ status: 'released', closedOn: '2027-01-06' });
    await expect(stock.repairs.setStatus(chef, id, 'waiting')).rejects.toThrow('abgeschlossen');
    await expect(stock.repairs.release(chef, id)).rejects.toThrow('abgeschlossen');

    await stock.repairs.reopen(chef, id);
    expect(await get(id)).toMatchObject({ status: 'in_progress', closedOn: null });
    expect(await conditionOf(mic)).toBe('defective');
  });

  it('kennt nur die Stände, die man wählen kann', async () => {
    const { chef, device, report } = await company();
    const id = await report(await device());
    for (const status of ['released', 'scrapped', 'kaputt', undefined]) {
      await expect(stock.repairs.setStatus(chef, id, status)).rejects.toMatchObject({
        field: 'form',
      });
    }
  });

  it('gibt erst frei, wenn kein anderer Auftrag mehr sperrt', async () => {
    const { chef, vehicle, report, conditionOf } = await company();
    const van: RepairTarget = { type: 'vehicle', id: await vehicle('Sprinter 1') };
    const scratch = await report(van, { title: 'Kratzer', blocksUse: undefined });
    expect(await conditionOf(van)).toBe('ok');
    const [brakes, light] = [await report(van), await report(van, { title: 'Licht' })];
    await stock.repairs.release(chef, brakes);
    expect(await conditionOf(van)).toBe('defective');
    // Nachträglich als einsatzfähig eingestuft.
    await stock.repairs.update(chef, light, { title: 'Licht' });
    expect(await conditionOf(van)).toBe('ok');
    await stock.repairs.update(chef, scratch, { title: 'Delle', blocksUse: '1' });
    expect(await conditionOf(van)).toBe('defective');
  });

  it('von Hand lässt sich Defektes nicht freigeben', async () => {
    const { chef, vehicle, device, report, conditionOf } = await company();
    const van: RepairTarget = { type: 'vehicle', id: await vehicle('Sprinter 1') };
    const mic = await device();
    await report(van);
    await report(mic);
    await stock.vehicles.reinstate(chef, van.id);
    await stock.devices.reinstate(chef, mic.id);
    expect([await conditionOf(van), await conditionOf(mic)]).toEqual(['defective', 'defective']);
  });

  it('vergibt die Nummern der Reihe nach, auch wenn viele gleichzeitig melden', async () => {
    const { chef, device, report } = await company();
    const mic = await device();
    await Promise.all(Array.from({ length: 8 }, () => report(mic)));
    const { repairs } = await stock.repairs.list(chef);
    expect(repairs.map((one) => one.number).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const other = await company();
    await other.report(await other.device());
    expect((await stock.repairs.list(other.chef)).repairs[0]!.number).toBe(1);
  });

  it('sagt, was in der Meldung fehlt', async () => {
    const { chef, device, devicesOf, report } = await company();
    const mic = await device();
    await expect(report(mic, { title: ' ' })).rejects.toMatchObject({ field: 'title' });
    const lamp = await devicesOf('Lampe');
    await expect(report({ type: 'article', id: lamp }, { quantity: '1' })).rejects.toThrow(
      'jedes Gerät einzeln',
    );
    await stock.devices.retire(chef, mic.id);
    await expect(report(mic)).rejects.toThrow('ausgemustert');
    await expect(report({ type: 'device', id: 'quatsch' })).rejects.toMatchObject({
      field: 'form',
    });
  });

  it('nimmt ein Foto an, tauscht und entfernt es', async () => {
    const { chef, device, get, stored } = await company();
    const id = await stock.repairs.report(chef, await device(), { title: 'Riss' }, photo);
    const first = (await get(id)).photoFileId;
    expect(await stock.repairs.photo(chef, id)).toBe(first);
    expect(await stored()).toEqual([first]);
    await stock.repairs.setPhoto(chef, id, photo);
    expect(await stored()).toEqual([(await get(id)).photoFileId]);
    await stock.repairs.setPhoto(chef, id, null);
    expect(await stored()).toEqual([]);
    await expect(
      stock.repairs.report(chef, await device('Kabel'), { title: 'Riss' }, pdf),
    ).rejects.toMatchObject({ field: 'photo' });
  });
});

describe('Mengen', () => {
  it('zählen weiter zum Bestand, aber nicht als frei', async () => {
    const { chef, quantityOf, report, get, free } = await company();
    const cable = await quantityOf('Schuko 10 m', 20);
    const target: RepairTarget = { type: 'article', id: cable };
    const id = await report(target, { quantity: '3' });
    await report(target, { quantity: '4', blocksUse: undefined });
    expect(await get(id)).toMatchObject({ detail: '3 Stück', condition: null });
    expect(await free(cable)).toBe(17);
    expect(await stock.articles.get(chef, cable)).toMatchObject({ stock: 20, defective: 3 });
    const { articles } = await stock.articles.list(chef, { only: 'defective' });
    expect(articles.map((one) => one.id)).toEqual([cable]);

    await stock.repairs.update(chef, id, { title: 'Isolierung', blocksUse: '1', quantity: '5' });
    expect(await free(cable)).toBe(15);
    await stock.repairs.release(chef, id);
    expect(await free(cable)).toBe(20);
  });

  it('es können nicht mehr kaputt sein, als da sind', async () => {
    const { chef, quantityOf, report } = await company();
    const cable = await quantityOf('Schuko 10 m', 5);
    const target: RepairTarget = { type: 'article', id: cable };
    for (const quantity of ['0', '6', 'viele', '']) {
      await expect(report(target, { quantity })).rejects.toMatchObject({ field: 'quantity' });
    }
    const id = await report(target, { quantity: '3' });
    await expect(report(target, { quantity: '3' })).rejects.toThrow('schon 3 in der Werkstatt');
    await stock.repairs.update(chef, id, { title: 'Alle', blocksUse: '1', quantity: '5' });
    await expect(
      stock.articles.changeStock(chef, cable, { mode: 'count', amount: '4' }),
    ).rejects.toMatchObject({ field: 'amount' });

    await stock.repairs.release(chef, id);
    await stock.articles.changeStock(chef, cable, { mode: 'count', amount: '4' });
    await expect(stock.repairs.reopen(chef, id)).rejects.toMatchObject({ field: 'quantity' });
    await expect(
      stock.repairs.update(chef, id, { title: 'Alle', quantity: '1' }),
    ).rejects.toMatchObject({ field: 'quantity' });
  });

  it('gleichzeitige Meldungen überziehen den Bestand nicht', async () => {
    const { quantityOf, report, free } = await company();
    const cable = await quantityOf('Schuko 10 m', 5);
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () => report({ type: 'article', id: cable }, { quantity: '2' })),
    );
    expect(results.filter((one) => one.status === 'fulfilled')).toHaveLength(2);
    expect(await free(cable)).toBe(1);
  });
});

describe('Ausmustern', () => {
  it('schließt den Auftrag und nimmt das Teil aus dem Bestand', async () => {
    const { chef, vehicle, device, report, get, conditionOf } = await company();
    const van: RepairTarget = { type: 'vehicle', id: await vehicle('Sprinter 1') };
    const mic = await device();
    const caseId = await stock.cases.create(chef, { name: 'Funkcase' });
    const { inventoryNumber } = (await stock.devices.get(chef, mic.id))!;
    await stock.cases.addDevice(chef, caseId, String(inventoryNumber));
    for (const target of [van, mic]) {
      const [first, second] = [await report(target), await report(target)];
      await stock.repairs.scrap(chef, first);
      expect(await conditionOf(target)).toBe('retired');
      for (const id of [first, second]) {
        expect(await get(id)).toMatchObject({ status: 'scrapped', closedOn: monday });
      }
      await expect(stock.repairs.reopen(chef, first)).rejects.toMatchObject({ field: 'form' });
      await expect(stock.repairs.remove(chef, first)).rejects.toThrow('ausgemustert');
    }
    expect((await stock.devices.get(chef, mic.id))!.case).toBeNull();
  });

  it('zieht bei Mengen die Stückzahl ab, außer sie steckt laut Liste in Cases', async () => {
    const { chef, quantityOf, report, free } = await company();
    const cable = await quantityOf('Schuko 10 m', 10);
    const id = await report({ type: 'article', id: cable }, { quantity: '4' });
    const caseId = await stock.cases.create(chef, { name: 'Kabelcase' });
    await stock.cases.setQuantity(chef, caseId, { articleId: cable, quantity: '7' });
    await expect(stock.repairs.scrap(chef, id)).rejects.toThrow('Prüf zuerst die Cases');
    await stock.cases.setQuantity(chef, caseId, { articleId: cable, quantity: '6' });
    await stock.repairs.scrap(chef, id);
    expect(await stock.articles.get(chef, cable)).toMatchObject({ stock: 6, defective: 0 });
    expect(await free(cable)).toBe(6);
  });

  it('auf der Seite des Teils oder als verloren schließt es offene Aufträge auch', async () => {
    const { chef, vehicle, device, report, get, plan } = await company();
    const van: RepairTarget = { type: 'vehicle', id: await vehicle('Sprinter 1') };
    const [mic, lost] = [await device(), await device('Lampe')];
    const ids = [await report(van), await report(mic)];
    await stock.vehicles.retire(chef, van.id);
    await stock.devices.retire(chef, mic.id);

    const order = await plan('Gala');
    const { code } = (await stock.devices.get(chef, lost.id))!;
    await stock.loading.load(chef, order, code, true);
    ids.push(await report(lost));
    const lines = (await stock.orders.get(chef, order))!.lines as ArticleLine[];
    await stock.loading.settlePiece(chef, order, lines[0]!.pieces[0]!.id, 'lost');
    for (const id of ids) expect((await get(id)).status).toBe('scrapped');

    await stock.vehicles.reinstate(chef, van.id);
    expect((await stock.vehicles.get(chef, van.id))!.condition).toBe('ok');
  });

  it('Freigegebenes lässt sich nicht wieder öffnen, wenn es ausgemustert ist', async () => {
    const { chef, device, report } = await company();
    const mic = await device();
    const id = await report(mic);
    await stock.repairs.release(chef, id);
    await stock.devices.retire(chef, mic.id);
    await expect(stock.repairs.reopen(chef, id)).rejects.toThrow('wieder auf');
  });
});

describe('Zeiten und Kosten', () => {
  it('summiert je Auftrag, auch nach der Freigabe', async () => {
    const { chef, device, report, get, stored } = await company();
    const mic = await device();
    const id = await report(mic);
    const add = (input: Record<string, string>, file?: typeof pdf) =>
      stock.repairEntries.add(chef, id, { enteredOn: monday, ...input }, file);
    await add({ kind: 'labor', duration: '1,5' });
    await add({ kind: 'labor', duration: '0:45' });
    await add({ kind: 'part', amount: '12,90', note: 'Kapsel' });
    await stock.repairs.release(chef, id);
    await add({ kind: 'service', amount: '80' }, pdf);
    expect(await get(id)).toMatchObject({ minutes: 135, costCents: 9290 });
    expect(await stock.repairs.ofTarget(chef, mic)).toMatchObject([{ costCents: 9290 }]);

    const [service] = await stock.repairEntries.list(chef, id);
    expect(service).toMatchObject({ kind: 'service', amountCents: 8000 });
    expect(await stored()).toEqual([await stock.repairEntries.receipt(chef, service!.id)]);
    await stock.repairEntries.remove(chef, service!.id);
    expect(await stored()).toEqual([]);
    expect(await get(id)).toMatchObject({ costCents: 1290 });
  });

  it.each([
    ['kind', { kind: 'quatsch' }],
    ['duration', { kind: 'labor', duration: '' }],
    ['duration', { kind: 'labor', duration: '25' }],
    ['amount', { kind: 'service', amount: '' }],
    ['note', { kind: 'part', amount: '5', note: '' }],
    ['enteredOn', { kind: 'labor', duration: '1', enteredOn: '2027-01-05' }],
  ])('meldet Fehler bei %s: %j', async (field, input) => {
    const { chef, device, report } = await company();
    const id = await report(await device());
    await expect(
      stock.repairEntries.add(chef, id, { enteredOn: monday, ...input }),
    ).rejects.toMatchObject({ field });
  });

  it.each([
    ['1,5', 90],
    ['1.5', 90],
    ['1:30', 90],
    ['0,25 h', 15],
    ['2 Std.', 120],
  ])('versteht %s als %i Minuten', (text, minutes) => {
    expect(minutesOf(text)).toBe(minutes);
  });

  it('zählen beim Fahrzeug als Reparatur mit', async () => {
    const { chef, vehicle, report } = await company();
    const van = await vehicle('Sprinter 1');
    const id = await report({ type: 'vehicle', id: van });
    const year = async () => (await stock.entries.list(chef, van)).year;
    await stock.entries.add(chef, van, { kind: 'fuel', enteredOn: monday, amount: '90' });
    expect(await year()).toEqual([{ kind: 'fuel', amountCents: 9000 }]);
    await stock.repairEntries.add(chef, id, {
      kind: 'service',
      enteredOn: monday,
      amount: '400',
    });
    await stock.repairEntries.add(chef, id, {
      kind: 'part',
      enteredOn: '2026-12-30',
      amount: '50',
      note: 'Bremsscheibe',
    });
    expect(await year()).toEqual([
      { kind: 'repair', amountCents: 40000 },
      { kind: 'fuel', amountCents: 9000 },
    ]);
    await stock.entries.add(chef, van, { kind: 'repair', enteredOn: monday, amount: '20' });
    expect((await year())[0]).toEqual({ kind: 'repair', amountCents: 42000 });
  });
});

describe('Prüfungen', () => {
  async function due() {
    const base = await company();
    const { chef } = base;
    const add = (target: RepairTarget, kind = 'electrical') =>
      stock.deadlines.create(chef, target, {
        kind,
        dueOn: monday,
        interval: '12',
        remindDays: '30',
      });
    const open = async (target: RepairTarget) =>
      (await stock.deadlines.ofTarget(chef, target)).open;
    const fail = async (targets: RepairTarget[], note = '') => {
      const rows = (await Promise.all(targets.map(open))).flat();
      await stock.deadlines.check(chef, {
        seen: rows.map(seenKey),
        doneOn: monday,
        result: 'failed',
        note,
      });
    };
    return { ...base, add, open, fail };
  }

  it('nicht bestanden legt je Gerät einen Auftrag an, der sperrt', async () => {
    const { chef, devicesOf, devicesIn, add, open, fail, get, conditionOf } = await due();
    const lamp = await devicesOf('Lampe', { count: '3' });
    await add({ type: 'article', id: lamp });
    const targets = (await devicesIn(lamp)).map((one): RepairTarget => ({
      type: 'device',
      id: one.id,
    }));
    await fail(targets.slice(0, 2), 'Schutzleiter ab');
    const { repairs } = await stock.repairs.list(chef);
    expect(repairs).toHaveLength(2);
    expect(await get(repairs[0]!.id)).toMatchObject({
      title: expect.stringMatching(/ nicht bestanden$/),
      description: 'Schutzleiter ab',
      blocksUse: true,
      deadline: { state: expect.anything() },
    });
    expect(await Promise.all(targets.map(conditionOf))).toEqual(['defective', 'defective', 'ok']);

    // Ein zweiter Fehlversuch macht keinen zweiten Auftrag.
    await fail(targets.slice(0, 1));
    expect((await stock.repairs.list(chef)).repairs).toHaveLength(2);
    // Eine überfällige Prüfung allein sperrt nichts.
    today = '2027-03-01';
    expect(await conditionOf(targets[2]!)).toBe('ok');
    expect(await open(targets[2]!)).toHaveLength(1);
  });

  it('ein Auftrag aus einer Frist verschwindet aus dem, was ansteht', async () => {
    const { chef, vehicle, add, open, report, get, conditionOf } = await due();
    const van: RepairTarget = { type: 'vehicle', id: await vehicle('Sprinter 1') };
    await add(van, 'hu');
    const [row] = await open(van);
    expect(await stock.repairs.deadlineTitle(chef, row!.id, van)).toBe('Hauptuntersuchung');
    const dueWork = async () => (await stock.deadlines.dueWork(chef)).map((one) => one.label);
    await add(van, 'insurance');
    // Eine Versicherung ist zwar fällig, aber keine Arbeit für die Werkstatt.
    expect(await dueWork()).toEqual(['Hauptuntersuchung']);
    expect(await stock.deadlines.dueWork(chef, 'stock')).toEqual([]);
    const id = await report(van, {
      title: 'Hauptuntersuchung',
      blocksUse: undefined,
      deadlineId: row!.id,
    });
    expect(await dueWork()).toEqual([]);
    expect((await get(id)).deadline).toMatchObject({ id: row!.id, label: 'Hauptuntersuchung' });
    expect(await conditionOf(van)).toBe('ok');
    // Fällt sie dann durch, sperrt genau dieser Auftrag.
    const hu = (await open(van)).find((one) => one.kind === 'hu');
    await stock.deadlines.check(chef, {
      seen: [seenKey(hu!)],
      doneOn: monday,
      result: 'failed',
    });
    expect(await get(id)).toMatchObject({ blocksUse: true, condition: 'defective' });
    expect(await stock.repairs.list(chef)).toMatchObject({ repairs: [{ id }] });
    await stock.repairs.release(chef, id);
    expect(await dueWork()).toEqual(['Hauptuntersuchung']);
  });

  it('die Frist muss zum Teil gehören und bleibt stehen, wenn es einen Auftrag gibt', async () => {
    const { chef, vehicle, add, open, report, get } = await due();
    const [van, other] = [
      { type: 'vehicle', id: await vehicle('Sprinter 1') } as const,
      { type: 'vehicle', id: await vehicle('Sprinter 2') } as const,
    ];
    await add(van, 'uvv');
    const [row] = await open(van);
    for (const deadlineId of [randomUUID(), 'quatsch']) {
      await expect(report(van, { deadlineId })).rejects.toMatchObject({ field: 'form' });
    }
    await expect(report(other, { deadlineId: row!.id })).rejects.toMatchObject({ field: 'form' });
    expect(await stock.repairs.deadlineTitle(chef, row!.id, other)).toBeNull();
    const id = await report(van, { deadlineId: row!.id });
    await stock.deadlines.remove(chef, row!.id);
    expect(await open(van)).toEqual([]);
    expect((await get(id)).deadline).toBeNull();
  });
});

describe('Aufträge', () => {
  it('behalten, was bei ihnen kaputtging', async () => {
    const { chef, as, device, quantityOf, plan, report } = await company();
    const mic = await device();
    const cable = await quantityOf('Schuko 10 m', 10);
    const order = await plan('Gala');
    const { code } = (await stock.devices.get(chef, mic.id))!;
    await stock.loading.load(chef, order, code, true);
    await stock.loading.loadQuantity(chef, order, cable, { amount: '5', isConfirmed: true });
    expect((await stock.loading.takeBack(chef, order, code)).returned).toEqual({
      ...mic,
      name: 'Shure SM58, Nr. 1',
    });
    expect((await stock.loading.takeBackQuantity(chef, order, cable, '5')).returned).toEqual({
      type: 'article',
      id: cable,
      name: 'Schuko 10 m',
    });
    await report(mic, { orderId: order });
    await report({ type: 'article', id: cable }, { orderId: order, quantity: '2' });
    expect(await stock.repairs.ofOrder(as('techniker'), order)).toMatchObject([
      { name: 'Shure SM58', costCents: null, minutes: null },
      { name: 'Schuko 10 m', quantity: 2 },
    ]);
    const empty = await plan('Messe');
    await report(mic, { orderId: empty });
    await expect(stock.orders.remove(chef, empty)).rejects.toThrow('Sag den Auftrag ab');
  });

  it('Techniker melden nur zu Aufträgen, die sie sehen', async () => {
    const { as, device, plan } = await company();
    const mic = await device();
    const tentative = await plan('Geheim', 'tentative');
    await expect(
      stock.repairs.report(as('techniker'), mic, { title: 'Riss', orderId: tentative }),
    ).rejects.toMatchObject({ field: 'form' });
  });
});

describe('Listen', () => {
  it('trennen offen und abgeschlossen, Gesperrtes zuerst, und lassen sich durchsuchen', async () => {
    const { chef, as, vehicle, device, report } = await company();
    const van: RepairTarget = { type: 'vehicle', id: await vehicle('Sprinter 1') };
    const mic = await device();
    const scratch = await report(van, { title: 'Kratzer', blocksUse: undefined });
    const brakes = await report(van, { title: 'Bremse', workshop: 'Autohaus' });
    const cable = await report(mic, { title: 'Kabelbruch' });
    const done = await report(mic, { title: 'Korb verbogen' });
    await stock.repairs.release(chef, done);
    const ids = async (filter: Parameters<typeof stock.repairs.list>[1] = {}) =>
      (await stock.repairs.list(chef, filter)).repairs.map((one) => one.id);
    expect(await ids()).toEqual([brakes, cable, scratch]);
    expect(await ids({ view: 'closed' })).toEqual([done]);
    expect(await ids({ only: 'vehicle' })).toEqual([brakes, scratch]);
    expect(await ids({ only: 'stock' })).toEqual([cable]);
    expect(await ids({ search: 'autohaus' })).toEqual([brakes]);
    expect(await ids({ search: 'sprinter kratz' })).toEqual([scratch]);
    expect(await ids({ search: 'Nr. 3' })).toEqual([cable]);
    expect(await ids({ search: '100%' })).toEqual([]);
    expect(await stock.repairs.list(chef, { limit: 2 })).toMatchObject({ hasMore: true });
    expect(await stock.repairs.counts(chef)).toEqual({ open: 3, closed: 1 });
    expect(await stock.repairEntries.knownWorkshops(chef)).toEqual(['Autohaus']);

    // Die ganze Historie am Teil sehen nur die Rollen, die Werkstattaufträge lesen dürfen.
    const historyOf = async (actor: typeof chef) =>
      (await stock.repairs.ofTarget(actor, mic)).map((one) => one.id);
    expect(await historyOf(chef)).toEqual([cable, done]);
    expect(await historyOf(as('techniker'))).toEqual([cable]);
  });
});

describe('Löschen', () => {
  it('geht nur ohne Einträge und gibt das Teil wieder frei', async () => {
    const { chef, device, report, conditionOf, stored } = await company();
    const mic = await device();
    const wrong = await stock.repairs.report(chef, mic, { title: 'X', blocksUse: '1' }, photo);
    await stock.repairs.remove(chef, wrong);
    expect(await conditionOf(mic)).toBe('ok');
    expect(await stored()).toEqual([]);
    const id = await report(mic);
    await stock.repairEntries.add(chef, id, {
      kind: 'labor',
      enteredOn: monday,
      duration: '1',
    });
    await expect(stock.repairs.remove(chef, id)).rejects.toThrow('Zeiten oder Kosten');
  });

  it('von Material, Gerät und Fahrzeug geht nicht mehr, wenn es Aufträge gibt', async () => {
    const { chef, vehicle, device, quantityOf, report } = await company();
    const van = await vehicle('Sprinter 1');
    const mic = await device();
    const cable = await quantityOf('Schuko 10 m', 10);
    await report({ type: 'vehicle', id: van });
    await report(mic);
    await report({ type: 'article', id: cable }, { quantity: '1' });
    for (const attempt of [
      () => stock.vehicles.remove(chef, van),
      () => stock.devices.remove(chef, mic.id),
      () => stock.articles.remove(chef, cable),
    ]) {
      await expect(attempt()).rejects.toThrow('Werkstattaufträge');
    }
  });
});

it('nennt beim Melden, worum es geht', async () => {
  const { chef, vehicle, device, devicesOf, quantityOf, report } = await company();
  const mic = await device();
  const cable = await quantityOf('Schuko 10 m', 10);
  await report({ type: 'article', id: cable }, { quantity: '3' });
  await stock.devices.retire(chef, mic.id);
  const subject = (type: RepairTarget['type'], id: string) =>
    stock.repairs.subject(chef, { type, id });
  expect(await subject('vehicle', await vehicle('Sprinter 1'))).toMatchObject({
    name: 'Sprinter 1',
    isRetired: false,
  });
  expect(await subject('device', mic.id)).toEqual({
    name: 'Shure SM58',
    detail: 'Nr. 1',
    isRetired: true,
  });
  expect(await subject('article', cable)).toMatchObject({ available: 7 });
  expect(await subject('article', await devicesOf('Lampe'))).toMatchObject({ available: null });
  expect(await subject('device', randomUUID())).toBeFalsy();
});

it('eine andere Firma sieht und ändert nichts in der Werkstatt', async () => {
  const [mine, other] = [await company(), await company()];
  const mic = await mine.device();
  const id = await stock.repairs.report(mine.chef, mic, { title: 'Riss', blocksUse: '1' }, photo);
  await stock.repairEntries.add(
    mine.chef,
    id,
    { kind: 'service', enteredOn: monday, amount: '5' },
    pdf,
  );
  const [entry] = await stock.repairEntries.list(mine.chef, id);
  const theirs = other.chef;
  expect((await stock.repairs.list(theirs)).repairs).toEqual([]);
  expect(await stock.repairs.get(theirs, id)).toBeNull();
  expect(await stock.repairs.photo(theirs, id)).toBeNull();
  expect(await stock.repairs.ofTarget(theirs, mic)).toEqual([]);
  expect(await stock.repairEntries.list(theirs, id)).toEqual([]);
  expect(await stock.repairEntries.receipt(theirs, entry!.id)).toBeNull();
  const own = await other.device();
  const order = await mine.plan('Gala');
  for (const attempt of [
    () => stock.repairs.report(theirs, mic, { title: 'Riss' }),
    () => stock.repairs.report(theirs, own, { title: 'Riss', orderId: order }),
    () => stock.repairs.update(theirs, id, { title: 'Riss' }),
    () => stock.repairs.setStatus(theirs, id, 'done'),
    () => stock.repairs.release(theirs, id),
    () => stock.repairs.scrap(theirs, id),
    () => stock.repairs.setPhoto(theirs, id, null),
    () => stock.repairs.remove(theirs, id),
    () => stock.repairEntries.add(theirs, id, { kind: 'labor', enteredOn: monday, duration: '1' }),
    () => stock.repairEntries.remove(theirs, entry!.id),
  ]) {
    await expect(attempt()).rejects.toMatchObject({ field: 'form' });
  }
  expect(await mine.get(id)).toMatchObject({ status: 'reported', costCents: 500 });
});

it('das Protokoll nennt Werkstattaufträge beim Namen', async () => {
  const { chef, device, report } = await company();
  const id = await report(await device());
  await stock.repairs.setStatus(chef, id, 'waiting');
  await stock.repairs.update(chef, id, { title: 'Wackelkontakt', workshop: 'Funkservice' });
  await stock.repairEntries.add(chef, id, { kind: 'labor', enteredOn: monday, duration: '1' });
  const tenant = { companyId: chef.companyId, userId: chef.id };
  const { entries } = await stock.audit.list(tenant, {});
  const texts = entries.flatMap((one) => [auditTitle(one), ...auditChanges(one)]).join('\n');
  for (const text of [
    'hat Zeit oder Kosten für den Werkstattauftrag Wackelkontakt, Shure SM58, Nr. 1 angelegt',
    'hat den Werkstattauftrag Wackelkontakt, Shure SM58, Nr. 1 geändert',
    'Stand: Gemeldet → Wartet auf Teile',
    'Einsatz: gesperrt → einsatzfähig',
    'Werkstatt: im eigenen Haus → Funkservice',
  ]) {
    expect(texts).toContain(text);
  }
});

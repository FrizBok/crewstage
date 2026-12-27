import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMonths, endOfMonth } from '../src/server/dates.ts';
import { seenKey, type Target } from '../src/server/deadlines/deadlines.ts';
import { type DeadlineKind, kindsFor, stateOf } from '../src/server/deadlines/kinds.ts';
import { findNumber } from '../src/server/deadlines/find-number.ts';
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

const report = { name: 'bericht.pdf', content: Buffer.from('%PDF-1.7 Bericht') };

async function company() {
  const base = await stockCompany(owner, stock);
  const { chef } = base;
  const vehicle = (name: string) => stock.vehicles.create(chef, { name, kind: 'van' });
  const add = (target: Target, kind: DeadlineKind, dueOn: string, more = {}) =>
    stock.deadlines.create(chef, target, {
      kind,
      dueOn,
      interval: '12',
      remindDays: '30',
      ...more,
    });
  const open = async (target: Target) => (await stock.deadlines.ofTarget(chef, target)).open;
  const checks = async (target: Target) => (await stock.deadlines.ofTarget(chef, target)).checks;
  const check = (
    rows: { id: string; dueOn: string }[],
    more = {},
    file = null as typeof report | null,
  ) =>
    stock.deadlines.check(
      chef,
      { seen: rows.map(seenKey), doneOn: today, result: 'passed', ...more },
      file,
    );
  const devicesIn = async (articleId: string) =>
    (await stock.articles.get(chef, articleId))!.devices;
  const stored = () => readdir(path.join(stock.directory, chef.companyId)).catch(() => []);
  return { ...base, vehicle, add, open, checks, check, devicesIn, stored };
}

describe('Rechnen mit Monaten', () => {
  it.each([
    ['2027-01-31', 1, '2027-02-28'],
    ['2028-01-31', 1, '2028-02-29'],
    ['2028-02-29', 12, '2029-02-28'],
    ['2026-12-15', 1, '2027-01-15'],
    ['2027-08-31', 6, '2028-02-29'],
    ['2027-03-10', 24, '2029-03-10'],
  ])('%s plus %i Monate ist %s', (day, months, expected) => {
    expect(addMonths(day, months)).toBe(expected);
  });
  it('findet das Ende des Monats', () => {
    expect(['2027-02-01', '2028-02-29', '2027-12-31'].map(endOfMonth)).toEqual([
      '2027-02-28',
      '2028-02-29',
      '2027-12-31',
    ]);
  });
  it('ist erst am Tag nach der Fälligkeit überfällig', () => {
    const state = (day: string) => stateOf({ dueOn: '2027-02-10', remindFrom: '2027-01-11' }, day);
    expect(['2027-01-10', '2027-01-11', '2027-02-10', '2027-02-11'].map(state)).toEqual([
      'ok',
      'due',
      'due',
      'overdue',
    ]);
  });
});

describe('Geräte über ihre Nummer finden', () => {
  const numbers = ['ABC-K-00012', 'ABC-K-00120', 'ABC-K-00003', 'Nr. 7', 'alt/12b'];
  it.each([
    ['ABC-K-00012', 0],
    [' abc-k-00120 ', 1],
    ['12', 0],
    ['0012', 0],
    ['3', 2],
    ['7', 3],
    ['nr 7', 3],
    ['ALT/12B', 4],
  ])('%s', (text, index) => {
    expect(findNumber(text, numbers)).toEqual({ index });
  });
  it('sagt, warum es nichts findet', () => {
    expect(findNumber('', numbers)).toEqual({ problem: 'empty' });
    expect(findNumber('99', numbers)).toEqual({ problem: 'unknown' });
    expect(findNumber('2', ['ABC-K-0002', 'ABC-T-0002'])).toEqual({ problem: 'ambiguous' });
  });
});

describe('Fristen anlegen', () => {
  it('bietet je Ziel nur passende Arten an', async () => {
    const { chef, vehicle, add } = await company();
    expect(kindsFor('vehicle')).toContain('hu');
    expect(kindsFor('device')).not.toContain('hu');
    const van = { type: 'vehicle', id: await vehicle('Sprinter 1') } as const;
    await expect(add(van, 'electrical', monday)).rejects.toMatchObject({ field: 'kind' });
    await expect(add(van, 'other', monday)).rejects.toMatchObject({ field: 'title' });
    await expect(add(van, 'uvv', '')).rejects.toMatchObject({ field: 'dueOn' });
    await expect(add(van, 'uvv', monday, { interval: '0,5' })).rejects.toMatchObject({
      field: 'interval',
    });
    await add(van, 'uvv', monday);
    await expect(add(van, 'uvv', monday)).rejects.toMatchObject({ field: 'kind' });
    await add(van, 'other', monday, { title: 'Feuerlöscher' });
    await add(van, 'other', monday, { title: 'Verbandkasten' });
    await expect(add(van, 'other', monday, { title: 'feuerlöscher' })).rejects.toMatchObject({
      field: 'kind',
    });
    expect((await stock.deadlines.list(chef)).map((one) => one.label)).toEqual([
      'Feuerlöscher',
      'UVV-Prüfung',
      'Verbandkasten',
    ]);
  });

  it('gibt allen Geräten eines Materials ihre Frist und füllt später Lücken', async () => {
    const { chef, devicesOf, add, devicesIn } = await company();
    const id = await devicesOf('Robe Spiider', { count: '3' });
    const article = { type: 'article', id } as const;
    const [first, , last] = await devicesIn(id);
    await stock.devices.retire(chef, last!.id);
    expect(await add({ type: 'device', id: first!.id }, 'electrical', '2027-05-01')).toBe(1);
    expect(await add(article, 'electrical', '2027-06-01')).toBe(1);
    await expect(add(article, 'electrical', '2027-06-01')).rejects.toMatchObject({
      field: 'kind',
    });
    expect(await stock.deadlines.subject(chef, article)).toMatchObject({
      name: 'Robe Spiider',
      devices: 2,
    });
    await stock.devices.add(chef, id, { count: '4' });
    expect(await stock.deadlines.coverage(chef, id)).toMatchObject([
      { label: 'Elektrische Prüfung', dueOn: '2027-05-01', count: 2, missing: 4 },
    ]);
    expect(await add(article, 'electrical', '2027-07-01')).toBe(4);
    expect(await stock.deadlines.coverage(chef, id)).toMatchObject([{ count: 6, missing: 0 }]);
  });

  it('führt bei einer Menge eine Frist für alles zusammen', async () => {
    const { quantityOf, add, open } = await company();
    const article = { type: 'article', id: await quantityOf('Schäkel', 40) } as const;
    expect(await add(article, 'rigging', '2027-03-01')).toBe(1);
    expect(await open(article)).toMatchObject([{ type: 'article', name: 'Schäkel', detail: '' }]);
  });
});

describe('Die Fristenliste', () => {
  it('fasst gleiche Geräte zusammen, sucht und trennt Fahrzeuge von Material', async () => {
    const { chef, devicesOf, vehicle, add, devicesIn } = await company();
    const lamps = await devicesOf('Robe Spiider', { count: '100' });
    const van = { type: 'vehicle', id: await vehicle('Sprinter 1') } as const;
    await add({ type: 'article', id: lamps }, 'electrical', '2027-01-20');
    await add(van, 'hu', '2027-01-10');
    await add(van, 'uvv', '2027-01-03');
    const list = await stock.deadlines.list(chef);
    expect(list.map((one) => [one.name, one.dueOn, one.state, one.items.length])).toEqual([
      ['Sprinter 1', '2027-01-03', 'overdue', 1],
      ['Robe Spiider', '2027-01-20', 'due', 100],
      ['Sprinter 1', '2027-01-31', 'due', 1],
    ]);
    expect(await stock.deadlines.list(chef, { only: 'vehicle' })).toHaveLength(2);
    expect(await stock.deadlines.list(chef, { only: 'stock' })).toHaveLength(1);
    expect(await stock.deadlines.list(chef, { search: 'sprinter haupt' })).toHaveLength(1);
    expect((await stock.deadlines.nextPerVehicle(chef)).get(van.id)).toMatchObject({
      label: 'UVV-Prüfung',
    });

    const number = (await devicesIn(lamps))[0]!.inventoryNumber;
    expect(
      (await stock.deadlines.list(chef, { search: `nr. ${number}` }))[0]!.items.length,
    ).toBeLessThan(100);
  });

  it('zeigt auf der Startseite nur, was der Vorlauf schon erreicht hat', async () => {
    const { chef, vehicle, add } = await company();
    const van = { type: 'vehicle', id: await vehicle('Sprinter 1') } as const;
    await add(van, 'uvv', '2027-02-04', { remindDays: '30' });
    await add(van, 'service', '2027-02-04', { remindDays: '60' });
    const labels = async () => (await stock.deadlines.due(chef)).map((one) => one.label);
    expect(await labels()).toEqual(['Inspektion']);
    today = '2027-01-05';
    expect(await labels()).toEqual(['Inspektion', 'UVV-Prüfung']);
  });

  it('lässt Ausgemustertes und Ausgelistetes weg', async () => {
    const { chef, devicesOf, quantityOf, vehicle, add, devicesIn } = await company();
    const van = await vehicle('Sprinter 1');
    const lamp = await devicesOf('Lampe');
    const cable = await quantityOf('Kabel', 5);
    await add({ type: 'vehicle', id: van }, 'uvv', monday);
    await add({ type: 'article', id: lamp }, 'electrical', monday);
    await add({ type: 'article', id: cable }, 'electrical', monday);
    expect(await stock.deadlines.list(chef)).toHaveLength(3);
    await stock.vehicles.retire(chef, van);
    await stock.devices.retire(chef, (await devicesIn(lamp))[0]!.id);
    await stock.articles.setActive(chef, cable, false);
    expect(await stock.deadlines.list(chef)).toEqual([]);
  });
});

describe('Erledigen', () => {
  it('rückt ab dem Tag der Prüfung weiter, bei der HU bis zum Monatsende', async () => {
    const { vehicle, add, open, check, checks } = await company();
    const van = { type: 'vehicle', id: await vehicle('Sprinter 1') } as const;
    await add(van, 'hu', '2027-01-10', { interval: '24' });
    await add(van, 'uvv', '2027-01-20');
    today = '2027-01-12';
    const [uvv, hu] = await open(van);
    await check([hu!], { inspector: 'TÜV Süd' });
    await check([uvv!], { nextDueOn: '2027-12-01' });
    expect((await open(van)).map((one) => [one.kind, one.dueOn])).toEqual([
      ['uvv', '2027-12-01'],
      ['hu', '2029-01-31'],
    ]);
    expect(await checks(van)).toMatchObject([
      { label: 'UVV-Prüfung', dueOn: '2027-01-20', doneOn: '2027-01-12', passed: true },
      { label: 'Hauptuntersuchung', dueOn: '2027-01-31', inspector: 'TÜV Süd', isLatest: true },
    ]);
  });

  it('schließt Einmaliges ab', async () => {
    const { chef, vehicle, add, open, check, checks } = await company();
    const van = { type: 'vehicle', id: await vehicle('Miet-Lkw') } as const;
    await add(van, 'rental_end', '2027-01-10', { interval: '' });
    const rows = await open(van);
    // Ein Mietende hat kein Prüfergebnis.
    await check(rows, { result: undefined });
    expect(await open(van)).toEqual([]);
    expect(await checks(van)).toMatchObject([{ passed: true, isInspection: false }]);
    await stock.deadlines.undoCheck(chef, (await checks(van))[0]!.id);
    expect(await open(van)).toMatchObject([{ dueOn: '2027-01-10' }]);
  });

  it('lässt Nichtbestandenes offen und setzt das Teil auf defekt', async () => {
    const { chef, devicesOf, vehicle, add, open, check, devicesIn } = await company();
    const lamp = await devicesOf('Lampe', { count: '2' });
    const [device] = await devicesIn(lamp);
    const target = { type: 'device', id: device!.id } as const;
    const van = { type: 'vehicle', id: await vehicle('Sprinter 1') } as const;
    await add({ type: 'article', id: lamp }, 'electrical', monday);
    await add(van, 'uvv', monday);
    await expect(check(await open(target), { result: '' })).rejects.toMatchObject({
      field: 'result',
    });
    await check(await open(target), { result: 'failed' });
    await check(await open(van), { result: 'failed' });
    expect(await open(target)).toMatchObject([{ dueOn: monday }]);
    expect((await devicesIn(lamp)).map((one) => one.condition)).toEqual(['defective', 'ok']);
    expect((await stock.vehicles.get(chef, van.id))!.condition).toBe('defective');
  });

  it('hakt viele Geräte auf einmal ab, mit einem gemeinsamen Bericht', async () => {
    const { chef, devicesOf, add, check, checks, devicesIn, stored } = await company();
    const lamp = await devicesOf('Lampe', { count: '3' });
    await add({ type: 'article', id: lamp }, 'electrical', monday);
    const [group] = await stock.deadlines.list(chef);
    const [a, b, c] = group!.items;
    expect(await check([a!, b!], {}, report)).toBe(2);
    expect((await stock.deadlines.list(chef)).map((one) => [one.dueOn, one.items.length])).toEqual([
      [monday, 1],
      ['2028-01-04', 2],
    ]);
    expect((await stock.deadlines.get(chef, c!.id))!.same).toHaveLength(3);

    // Die gemeinsame Datei verschwindet erst mit dem letzten Nachweis.
    const checkOf = async (row: typeof a) =>
      (await checks({ type: 'device', id: row!.targetId }))[0]!;
    const [first, second] = [await checkOf(a), await checkOf(b)];
    const fileId = await stock.deadlines.report(chef, first.id);
    expect(await stored()).toEqual([fileId]);
    expect(await stock.deadlines.report(chef, second.id)).toBe(fileId);
    await Promise.all([first, second].map((one) => stock.deadlines.undoCheck(chef, one.id)));
    expect(await stored()).toEqual([]);
    expect(await stock.deadlines.list(chef)).toHaveLength(1);
    expect(await devicesIn(lamp)).toHaveLength(3);
  });

  it('zeigt, welche Geräte schon geprüft sind und welche noch offen', async () => {
    const { chef, devicesOf, add, check } = await company();
    const cable = await devicesOf('HDMI 5 m', { count: '4' });
    await add({ type: 'article', id: cable }, 'electrical', monday);
    const [row] = await stock.deadlines.coverage(chef, cable);
    expect(row).toMatchObject({ count: 4, due: 4 });
    const before = (await stock.deadlines.get(chef, row!.id))!.same;
    expect(before.map((one) => one.lastCheck)).toEqual([null, null, null, null]);

    await check(before.slice(0, 2));
    await check(before.slice(2, 3), { result: 'failed' });
    expect(await stock.deadlines.coverage(chef, cable)).toMatchObject([{ count: 4, due: 2 }]);
    const after = (await stock.deadlines.get(chef, before[3]!.id))!.same;
    // Offenes zuerst.
    expect(after.map((one) => [one.detail, one.state, one.lastCheck])).toEqual([
      ['Nr. 3', 'due', { doneOn: monday, passed: false }],
      ['Nr. 4', 'due', null],
      ['Nr. 1', 'ok', { doneOn: monday, passed: true }],
      ['Nr. 2', 'ok', { doneOn: monday, passed: true }],
    ]);
  });

  it('rückt nur einmal weiter, wenn zwei Leute gleichzeitig abhaken', async () => {
    const { vehicle, add, open, check, checks, stored } = await company();
    const van = { type: 'vehicle', id: await vehicle('Sprinter 1') } as const;
    await add(van, 'uvv', monday);
    const rows = await open(van);
    const results = await Promise.allSettled([
      check(rows, {}, report),
      check(rows, {}, report),
      check(rows, {}, report),
    ]);
    expect(results.filter((one) => one.status === 'fulfilled')).toHaveLength(1);
    expect(await open(van)).toMatchObject([{ dueOn: '2028-01-04' }]);
    expect(await checks(van)).toHaveLength(1);
    expect(await stored()).toHaveLength(1);
  });

  it('nimmt nur die letzte Erledigung zurück', async () => {
    const { chef, vehicle, add, open, check, checks } = await company();
    const van = { type: 'vehicle', id: await vehicle('Sprinter 1') } as const;
    await add(van, 'uvv', monday);
    await check(await open(van));
    today = '2027-12-20';
    await check(await open(van));
    const [newer, older] = await checks(van);
    expect([newer!.isLatest, older!.isLatest]).toEqual([true, false]);
    await expect(stock.deadlines.undoCheck(chef, older!.id)).rejects.toMatchObject({
      field: 'form',
    });
    await stock.deadlines.undoCheck(chef, newer!.id);
    expect(await open(van)).toMatchObject([{ dueOn: '2028-01-04' }]);
  });

  it('weist Unsinn ab', async () => {
    const { vehicle, add, open, check } = await company();
    const van = { type: 'vehicle', id: await vehicle('Sprinter 1') } as const;
    await add(van, 'uvv', monday);
    await add(van, 'hu', monday);
    const rows = await open(van);
    const only = [rows[0]!];
    await expect(check([])).rejects.toMatchObject({ field: 'seen' });
    await expect(check(rows)).rejects.toMatchObject({ field: 'form' });
    await expect(check(only, { doneOn: '2027-01-05' })).rejects.toMatchObject({ field: 'doneOn' });
    await expect(check(only, { nextDueOn: monday })).rejects.toMatchObject({ field: 'nextDueOn' });
    await expect(
      check(only, {}, { name: 'x.pdf', content: Buffer.from('MZ') }),
    ).rejects.toMatchObject({ field: 'file' });
  });
});

describe('Ändern und Beenden', () => {
  it('gilt auf Wunsch für alle gleichen Geräte am selben Tag', async () => {
    const { chef, devicesOf, add, check } = await company();
    const lamp = await devicesOf('Lampe', { count: '3' });
    await add({ type: 'article', id: lamp }, 'electrical', monday);
    const [group] = await stock.deadlines.list(chef);
    const [a, b, c] = group!.items;
    await check([c!]);
    const input = { dueOn: '2027-04-01', interval: '6', remindDays: '14' };
    await stock.deadlines.update(chef, a!.id, input, { wholeGroup: true });
    const now = async () =>
      (await stock.deadlines.list(chef)).map((one) => [one.dueOn, one.items.length]);
    expect(await now()).toEqual([
      ['2027-04-01', 2],
      ['2028-01-04', 1],
    ]);
    await stock.deadlines.update(chef, b!.id, { ...input, dueOn: '2027-05-01' });
    expect(await now()).toHaveLength(3);
  });

  it('löscht Undokumentiertes, beendet Dokumentiertes und schützt das Gerät', async () => {
    const { chef, devicesOf, add, open, check, checks, devicesIn } = await company();
    const lamp = await devicesOf('Lampe', { count: '2' });
    const [tested, fresh] = (await devicesIn(lamp)).map(
      (one) => ({ type: 'device', id: one.id }) as const,
    );
    await add({ type: 'article', id: lamp }, 'electrical', monday);
    await check(await open(tested!));
    await expect(stock.devices.remove(chef, tested!.id)).rejects.toThrow('dokumentiert');
    await stock.deadlines.remove(chef, (await open(tested!))[0]!.id);
    await stock.deadlines.remove(chef, (await open(fresh!))[0]!.id);
    expect(await open(tested!)).toEqual([]);
    expect(await checks(tested!)).toHaveLength(1);
    // Danach darf dieselbe Frist neu beginnen.
    expect(await add({ type: 'article', id: lamp }, 'electrical', monday)).toBe(2);
    await stock.devices.remove(chef, fresh!.id);
    expect(await devicesIn(lamp)).toHaveLength(1);
  });
});

describe('Laden mit abgelaufener Prüfung', () => {
  async function loading() {
    const base = await company();
    const { chef } = base;
    const orderId = await stock.orders.create(chef, {
      name: 'Gala',
      kind: 'event',
      startsOn: monday,
      startsAt: '08:00',
      endsOn: '2027-01-08',
      endsAt: '18:00',
    });
    const book = (type: 'article' | 'case', id: string, quantity: number) =>
      stock.bookings.set(chef, orderId, { type, id }, { quantity: String(quantity) });
    const confirm = () => stock.orders.setStatus(chef, orderId, 'confirmed');
    return { ...base, orderId, book, confirm };
  }

  it('fragt bei Gerät und Menge nach und lädt nach Bestätigung', async () => {
    const { chef, devicesOf, quantityOf, add, devicesIn, orderId, book, confirm } = await loading();
    const lamp = await devicesOf('Lampe', { serialNumbers: 'L-1\nL-2\nL-3' });
    const shackle = await quantityOf('Schäkel', 10);
    const [first, second, third] = await devicesIn(lamp);
    await add({ type: 'device', id: first!.id }, 'electrical', '2027-01-03');
    await add({ type: 'device', id: second!.id }, 'electrical', '2027-01-07');
    await add({ type: 'device', id: second!.id }, 'maintenance', '2027-01-01');
    await add({ type: 'device', id: third!.id }, 'electrical', '2027-01-08');
    await add({ type: 'article', id: shackle }, 'rigging', '2027-01-01');
    await book('article', lamp, 3);
    await book('article', shackle, 5);
    await confirm();
    const load = (text: string, isConfirmed = false) =>
      stock.loading.load(chef, orderId, text, isConfirmed);
    expect((await load('L-1')).question).toMatch(/Elektrische Prüfung war am 3. Januar fällig\.$/);
    expect((await load('L-2')).question).toMatch(
      /Elektrische Prüfung läuft am 7. Januar ab, also vor der Rückkehr\.$/,
    );
    expect((await load('L-3')).done).toBeTruthy();
    expect((await load('L-1', true)).done).toBeTruthy();
    const quantity = await stock.loading.loadQuantity(chef, orderId, shackle, { amount: '6' });
    expect(quantity.question).toMatch(/^Gebucht sind 5 Stück .* war am 1. Januar fällig\.$/);
    expect((await stock.orders.get(chef, orderId))!.progress.loaded).toBe(2);
  });

  it('nennt beim Case, was darin abgelaufen ist', async () => {
    const { chef, devicesOf, add, orderId, book, confirm, devicesIn } = await loading();
    const lamp = await devicesOf('Lampe', { count: '5' });
    const rack = await stock.cases.create(chef, { name: 'Rack' });
    for (const device of await devicesIn(lamp)) {
      await stock.cases.addDevice(chef, rack, `Nr. ${device.inventoryNumber}`);
    }
    await add({ type: 'article', id: lamp }, 'electrical', '2027-01-03');
    await book('case', rack, 1);
    await confirm();
    const { code } = (await stock.cases.get(chef, rack))!;
    expect((await stock.loading.load(chef, orderId, code)).question).toMatch(/Dazu 2 weitere\.$/);
    expect((await stock.loading.load(chef, orderId, code, true)).done).toBe(
      'Rack mit 5 Teilen geladen',
    );
  });
});

it('eine andere Firma sieht und ändert keine Frist', async () => {
  const [mine, other] = [await company(), await company()];
  const van = { type: 'vehicle', id: await mine.vehicle('Sprinter 1') } as const;
  await mine.add(van, 'uvv', monday);
  await mine.check(await mine.open(van), {}, report);
  const [row] = await mine.open(van);
  const [check] = await mine.checks(van);
  expect(await stock.deadlines.list(other.chef)).toEqual([]);
  expect(await other.open(van)).toEqual([]);
  expect(await stock.deadlines.get(other.chef, row!.id)).toBeNull();
  expect(await stock.deadlines.subject(other.chef, van)).toBeNull();
  expect(await stock.deadlines.report(other.chef, check!.id)).toBeNull();
  const lamp = await mine.devicesOf('Lampe');
  for (const attempt of [
    () => other.add(van, 'hu', monday),
    () => other.add({ type: 'article', id: lamp }, 'electrical', monday),
    () => other.check([row!]),
    () => stock.deadlines.update(other.chef, row!.id, { dueOn: monday, remindDays: '1' }),
    () => stock.deadlines.remove(other.chef, row!.id),
    () => stock.deadlines.undoCheck(other.chef, check!.id),
  ]) {
    await expect(attempt()).rejects.toMatchObject({ field: 'form' });
  }
  expect(await mine.open(van)).toHaveLength(1);
});

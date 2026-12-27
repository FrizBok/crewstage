import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditChanges, auditTitle } from '../src/server/audit-texts.ts';
import { maxImageBytes } from '../src/server/files.ts';
import { type Stock, stockCompany, stockServices } from './setup/stock.ts';
import { appPool, newCompany, ownerPool } from './setup/tenants.ts';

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

const pdf = { name: 'schein.pdf', content: Buffer.from('%PDF-1.7 Schein') };

async function company() {
  const base = await stockCompany(owner, stock);
  const { chef } = base;
  const vehicle = (name: string, more = {}) =>
    stock.vehicles.create(chef, { name, kind: 'van', ...more });
  const plan = (name: string, startsOn: string, endsOn: string) =>
    stock.orders.create(chef, {
      name,
      kind: 'event',
      startsOn,
      startsAt: '08:00',
      endsOn,
      endsAt: '18:00',
    });
  const book = (orderId: string, id: string, { quantity = 1, isConfirmed = false } = {}) =>
    stock.bookings.set(
      chef,
      orderId,
      { type: 'vehicle', id },
      { quantity: String(quantity), isConfirmed },
    );
  const stored = () => readdir(path.join(stock.directory, chef.companyId)).catch(() => []);
  return { ...base, vehicle, plan, book, stored };
}

describe('Fahrzeuge', () => {
  it('nehmen Maße an und schreiben Kennzeichen einheitlich', async () => {
    const { chef, vehicle } = await company();
    const id = await vehicle('Sprinter 1', {
      licensePlate: ' ab-c  123 ',
      ownership: 'leased',
      payload: '1.200',
      loadLength: '430',
      licenseClass: 'B',
    });
    expect(await stock.vehicles.get(chef, id)).toMatchObject({
      licensePlate: 'AB-C 123',
      ownership: 'leased',
      payloadKg: 1200,
      loadLengthCm: 430,
      loadWidthCm: null,
      condition: 'ok',
    });
    await expect(vehicle('Sprinter 2', { licensePlate: 'AB-C 123' })).rejects.toMatchObject({
      field: 'licensePlate',
    });
    await expect(vehicle('sprinter 1')).rejects.toMatchObject({ field: 'name' });
    await expect(vehicle('X', { payload: 'viel' })).rejects.toMatchObject({ field: 'payload' });
    await expect(vehicle('X', { kind: 'boot' })).rejects.toMatchObject({ field: 'kind' });
    await expect(vehicle('X', { licenseClass: 'Z' })).rejects.toMatchObject({
      field: 'licenseClass',
    });
  });

  it('geben Namen und Kennzeichen frei, sobald sie ausgemustert sind', async () => {
    const { chef, vehicle } = await company();
    const old = await vehicle('Sprinter 1', { licensePlate: 'AB-C 1' });
    await stock.vehicles.retire(chef, old);
    await vehicle('Sprinter 1', { licensePlate: 'AB-C 1' });
    await expect(stock.vehicles.reinstate(chef, old)).rejects.toMatchObject({
      field: 'form',
    });
    expect(await stock.vehicles.counts(chef)).toEqual({ active: 1, retired: 1 });
    expect((await stock.vehicles.list(chef, { retired: true })).map((one) => one.id)).toEqual([
      old,
    ]);
  });

  it('bewahren den Schein als PDF oder Bild auf, aber nichts anderes', async () => {
    const { chef, vehicle, stored } = await company();
    const id = await vehicle('Sprinter 1');
    const tenant = { companyId: chef.companyId, userId: chef.id };
    await stock.vehicles.setRegistration(chef, id, pdf);
    const first = (await stock.vehicles.get(chef, id))!.registrationFileId!;
    expect(await stock.files.open(tenant, first)).toEqual({
      mimeType: 'application/pdf',
      content: pdf.content,
    });
    const jpg = { name: 'schein.jpg', content: Buffer.from('ffd8ffe0', 'hex') };
    await stock.vehicles.setRegistration(chef, id, jpg);
    const second = (await stock.vehicles.get(chef, id))!.registrationFileId!;
    expect(await stored()).toEqual([second]);
    for (const content of [
      Buffer.from('<html>%PDF-1.7</html>'),
      Buffer.concat([pdf.content, Buffer.alloc(maxImageBytes)]),
    ]) {
      await expect(
        stock.vehicles.setRegistration(chef, id, { name: 'schein.pdf', content }),
      ).rejects.toMatchObject({ field: 'file' });
    }
    // Fotos vom Material bleiben Bilder.
    await expect(
      stock.articles.create(chef, { kind: 'device', name: 'X', categoryId: '' }, pdf),
    ).rejects.toMatchObject({ field: 'categoryId' });
    await stock.vehicles.remove(chef, id);
    expect(await stored()).toEqual([]);
  });

  it('werden ausgemustert statt gelöscht, wenn etwas dranhängt', async () => {
    const { chef, vehicle, plan, book } = await company();
    const [booked, driven, empty] = [await vehicle('A'), await vehicle('B'), await vehicle('C')];
    await book(await plan('Gala', monday, monday), booked);
    await stock.entries.add(chef, driven, {
      kind: 'odometer',
      enteredOn: monday,
      odometer: '10',
    });
    await expect(stock.vehicles.remove(chef, booked)).rejects.toThrow('Aufträge');
    await expect(stock.vehicles.remove(chef, driven)).rejects.toThrow('Kilometer');
    await stock.vehicles.remove(chef, empty);
    expect(await stock.vehicles.get(chef, empty)).toBeNull();
  });
});

describe('Kilometer und Kosten', () => {
  it('nehmen nur Kilometerstände an, die zu den Tagen davor und danach passen', async () => {
    const { chef, vehicle } = await company();
    const id = await vehicle('Sprinter 1');
    const read = (enteredOn: string, odometer: string) =>
      stock.entries.add(chef, id, { kind: 'odometer', enteredOn, odometer });
    await read('2026-12-28', '120.000');
    await read('2027-01-03', '120.900');
    await expect(read('2027-01-04', '12.100')).rejects.toMatchObject({
      field: 'odometer',
      message: 'Am 3. Januar waren es 120.900 km. Prüf die Zahl.',
    });
    // Ein nachgetragener Beleg muss dazwischen passen.
    await expect(read('2026-12-30', '121.000')).rejects.toThrow('120.900');
    await read('2026-12-30', '120.500');
    await expect(read('2027-01-05', '121.000')).rejects.toMatchObject({ field: 'enteredOn' });
    expect((await stock.entries.list(chef, id)).odometerKm).toBe(120_900);
    expect((await stock.vehicles.list(chef))[0]!.odometerKm).toBe(120_900);
  });

  it('halten Belege fest und rechnen das laufende Jahr zusammen', async () => {
    const { chef, vehicle, stored } = await company();
    const id = await vehicle('Sprinter 1');
    const cost = (kind: string, enteredOn: string, amount: string, more = {}) =>
      stock.entries.add(chef, id, { kind, enteredOn, amount, ...more }, null);
    await stock.entries.add(
      chef,
      id,
      {
        kind: 'fuel',
        enteredOn: '2027-01-02',
        amount: '98,40',
        liters: '62,5',
        odometer: '1000',
      },
      pdf,
    );
    await cost('fuel', '2027-01-03', '50');
    await cost('insurance', '2027-01-01', '1.290,00');
    await cost('tax', '2026-12-31', '400', { liters: '5' });
    const { entries, year, odometerKm } = await stock.entries.list(chef, id);
    expect(entries.map((one) => [one.kind, one.amountCents, one.liters])).toEqual([
      ['fuel', 5000, null],
      ['fuel', 9840, 62.5],
      ['insurance', 129_000, null],
      ['tax', 40_000, null],
    ]);
    expect(year).toEqual([
      { kind: 'insurance', amountCents: 129_000 },
      { kind: 'fuel', amountCents: 14_840 },
    ]);
    expect(odometerKm).toBe(1000);

    const withReceipt = entries[1]!;
    expect(await stock.entries.receipt(chef, withReceipt.id)).toBe((await stored())[0]);
    await stock.entries.remove(chef, withReceipt.id);
    expect(await stored()).toEqual([]);
    await expect(stock.entries.remove(chef, withReceipt.id)).rejects.toMatchObject({
      field: 'form',
    });

    await expect(cost('fuel', monday, '')).rejects.toMatchObject({ field: 'amount' });
    await expect(cost('fuel', monday, '5', { liters: 'voll' })).rejects.toMatchObject({
      field: 'liters',
    });
    await expect(cost('odometer', monday, '5')).rejects.toMatchObject({ field: 'odometer' });
  });
});

describe('Fahrzeuge auf Aufträgen', () => {
  it('warnen vor Doppelbuchung und lassen sie nach Bestätigung zu', async () => {
    const { chef, vehicle, plan, book } = await company();
    const van = await vehicle('Sprinter 1');
    const gala = await plan('Gala', '2027-01-07', '2027-01-09');
    const messe = await plan('Messe', '2027-01-09', '2027-01-10');
    const later = await plan('Später', '2027-01-11', '2027-01-11');
    expect(await book(gala, van)).toEqual([]);
    expect(await book(later, van)).toEqual([]);

    const [choice] = await stock.orderVehicles.choices(chef, messe);
    expect(choice).toMatchObject({ isBooked: false, conflicts: [{ name: 'Gala' }] });
    expect(await book(messe, van)).toMatchObject([
      { type: 'vehicle', name: 'Sprinter 1', day: '2027-01-09', missing: 1 },
    ]);
    expect((await stock.orders.get(chef, messe))!.vehicles).toEqual([]);

    expect(await book(messe, van, { isConfirmed: true })).toEqual([]);
    expect((await stock.orders.get(chef, messe))!).toMatchObject({
      vehicles: [{ id: van }],
      lines: [],
      shortages: [{ type: 'vehicle', capacity: 1, missing: 1 }],
    });
    expect(await stock.bookings.allShortages(chef)).toMatchObject([
      { name: 'Sprinter 1', orders: [{ name: 'Gala' }, { name: 'Messe' }] },
    ]);
    expect((await stock.vehicles.list(chef))[0]!.trip).toMatchObject({ name: 'Gala' });

    await book(messe, van, { quantity: 0 });
    expect(await stock.bookings.allShortages(chef)).toEqual([]);
    await expect(book(messe, van, { quantity: 2 })).rejects.toMatchObject({ field: 'quantity' });
  });

  it('bucht dasselbe Fahrzeug auch bei gleichzeitigen Klicks nur einmal je Auftrag', async () => {
    const { chef, vehicle, plan, book } = await company();
    const van = await vehicle('Sprinter 1');
    const gala = await plan('Gala', monday, monday);
    await Promise.all([book(gala, van), book(gala, van), book(gala, van)]);
    expect((await stock.orders.get(chef, gala))!.vehicles).toHaveLength(1);
  });

  it('zählt Defektes als nicht frei und nimmt Ausgemustertes nicht mehr an', async () => {
    const { chef, vehicle, plan, book } = await company();
    const van = await vehicle('Sprinter 1');
    const gala = await plan('Gala', '2027-01-07', '2027-01-07');
    await book(gala, van);
    await stock.repairs.report(chef, { type: 'vehicle', id: van }, broken);
    expect((await stock.orders.get(chef, gala))!.shortages).toMatchObject([
      { type: 'vehicle', capacity: 0, missing: 1 },
    ]);
    await stock.vehicles.retire(chef, van);
    // Gebucht bleibt es sichtbar, damit jemand Ersatz sucht.
    expect(await stock.orderVehicles.choices(chef, gala)).toMatchObject([{ isBooked: true }]);
    const messe = await plan('Messe', '2027-01-09', '2027-01-09');
    expect(await stock.orderVehicles.choices(chef, messe)).toEqual([]);
    await expect(book(messe, van)).rejects.toMatchObject({ field: 'form' });
  });

  it('merkt sich den Fahrer, aber nur aus der eigenen Firma', async () => {
    const { chef, as, vehicle, plan, book } = await company();
    const van = await vehicle('Sprinter 1');
    const gala = await plan('Gala', monday, monday);
    await expect(stock.orderVehicles.setDriver(chef, gala, van, chef.id)).rejects.toMatchObject({
      field: 'form',
    });
    await book(gala, van);
    await stock.orderVehicles.setDriver(chef, gala, van, chef.id);
    await stock.orders.setStatus(chef, gala, 'confirmed');
    // Auch Techniker sehen, womit und mit wem es losgeht.
    expect((await stock.orders.get(as('techniker'), gala))!.vehicles).toMatchObject([
      { name: 'Sprinter 1', driver: { id: chef.id } },
    ]);
    const stranger = await newCompany(owner);
    for (const driver of [stranger.userId, randomUUID(), 'jemand']) {
      await expect(stock.orderVehicles.setDriver(chef, gala, van, driver)).rejects.toMatchObject({
        field: 'driverId',
      });
    }
    await stock.orderVehicles.setDriver(chef, gala, van, '');
    expect((await stock.orders.get(chef, gala))!.vehicles[0]!.driver).toBeNull();
  });

  it('nennt Fristen, die vor dem Ende des Auftrags ablaufen', async () => {
    const { chef, vehicle, plan, book } = await company();
    const van = await vehicle('Sprinter 1');
    const add = (kind: string, dueOn: string) =>
      stock.deadlines.create(chef, { type: 'vehicle', id: van }, { kind, dueOn, remindDays: '30' });
    await add('uvv', '2027-01-08');
    await add('rental_end', '2027-01-09');
    const gala = await plan('Gala', '2027-01-07', '2027-01-09');
    await book(gala, van);
    const expected = [{ label: 'UVV-Prüfung', dueOn: '2027-01-08' }];
    expect((await stock.orders.get(chef, gala))!.vehicles[0]!.expiring).toMatchObject(expected);
    expect((await stock.orderVehicles.choices(chef, gala))[0]!.expiring).toMatchObject(expected);
  });
});

it('eine andere Firma sieht und ändert nichts am Fuhrpark', async () => {
  const [mine, other] = [await company(), await company()];
  const van = await mine.vehicle('Sprinter 1');
  await stock.vehicles.setRegistration(mine.chef, van, pdf);
  await stock.entries.add(
    mine.chef,
    van,
    { kind: 'fuel', enteredOn: monday, amount: '5', odometer: '10' },
    pdf,
  );
  const [entry] = (await stock.entries.list(mine.chef, van)).entries;
  const theirs = await other.plan('Fremd', monday, monday);

  expect(await stock.vehicles.list(other.chef)).toEqual([]);
  expect(await stock.vehicles.get(other.chef, van)).toBeNull();
  expect((await stock.entries.list(other.chef, van)).entries).toEqual([]);
  expect(await stock.entries.receipt(other.chef, entry!.id)).toBeNull();
  expect(await stock.orderVehicles.choices(other.chef, theirs)).toEqual([]);
  for (const attempt of [
    () => stock.vehicles.update(other.chef, van, { name: 'Meins', kind: 'van' }),
    () => stock.vehicles.retire(other.chef, van),
    () => stock.vehicles.setRegistration(other.chef, van, null),
    () => stock.vehicles.remove(other.chef, van),
    () => stock.entries.add(other.chef, van, { kind: 'fuel', enteredOn: monday, amount: '5' }),
    () => stock.entries.remove(other.chef, entry!.id),
    () => other.book(theirs, van),
  ]) {
    await expect(attempt()).rejects.toMatchObject({ field: 'form' });
  }
  expect(await stock.vehicles.get(mine.chef, van)).toMatchObject({
    name: 'Sprinter 1',
    condition: 'ok',
  });
});

it('das Protokoll nennt Fahrzeuge, Einträge und Fristen beim Namen', async () => {
  const { chef, vehicle, plan, book } = await company();
  const van = await vehicle('Sprinter 1');
  await stock.vehicles.update(chef, van, { name: 'Sprinter 1', kind: 'truck', payload: '1200' });
  await stock.entries.add(chef, van, { kind: 'fuel', enteredOn: monday, amount: '5' });
  const gala = await plan('Gala', monday, monday);
  await book(gala, van);
  await stock.orderVehicles.setDriver(chef, gala, van, chef.id);
  await stock.deadlines.create(
    chef,
    { type: 'vehicle', id: van },
    { kind: 'hu', dueOn: '2027-01-15', interval: '24', remindDays: '30' },
  );
  const [open] = (await stock.deadlines.ofTarget(chef, { type: 'vehicle', id: van })).open;
  await stock.deadlines.update(chef, open!.id, { dueOn: '2027-02-01', remindDays: '14' });
  const { entries } = await stock.audit.list({ companyId: chef.companyId, userId: chef.id }, {});
  expect(
    entries.slice(0, 8).map((one) => [auditTitle(one).split(' hat ')[1], ...auditChanges(one)]),
  ).toEqual([
    [
      'die Frist Hauptuntersuchung, Sprinter 1 geändert',
      'Fällig am: 31.01.2027 → 28.02.2027',
      'Erinnerung: 30 Tage vorher → 14 Tage vorher',
      'Wiederholung: Alle 2 Jahre → Einmalig',
    ],
    ['die Frist Hauptuntersuchung, Sprinter 1 angelegt'],
    ['die Buchung Sprinter 1 für Gala geändert', 'Fahrer: leer → Chef von Testfirma'],
    ['die Buchung Sprinter 1 für Gala angelegt'],
    ['den Auftrag Gala angelegt'],
    ['den Kilometer- oder Kosteneintrag für Sprinter 1 angelegt'],
    ['das Fahrzeug Sprinter 1 geändert', 'Art: Transporter → Lkw', 'Nutzlast: leer → 1.200 kg'],
    ['das Fahrzeug Sprinter 1 angelegt'],
  ]);
});

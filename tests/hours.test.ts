import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { instantAt } from '../src/server/staff/worktime.ts';
import { type Stock, stockCompany, stockServices } from './setup/stock.ts';
import { appPool, ownerPool } from './setup/tenants.ts';

const monday = '2027-01-04';
const tuesday = '2027-01-05';
let now = instantAt(monday, '12:00');
let owner: Pool;
let app: Pool;
let stock: Stock;

beforeAll(async () => {
  owner = ownerPool();
  app = appPool(10);
  stock = await stockServices(
    app,
    () => monday,
    () => now,
  );
});
beforeEach(() => at('12:00'));
afterAll(() => Promise.all([owner.end(), app.end()]));

const at = (time: string, day = monday) => {
  now = instantAt(day, time);
};
const input = (start: string, end: string, more: Record<string, string> = {}) => ({
  day: monday,
  start,
  end,
  breakMinutes: '0',
  ...more,
});

async function company() {
  const base = await stockCompany(owner, stock);
  const { chef, member } = base;
  const tech = await member('Jo Technik', 'techniker');
  const office = await member('Kim Büro', 'buero');
  const entriesOf = async (userId = tech.id, month = '2027-01') =>
    (await stock.hours.month(chef, userId, month))!.days.flatMap((day) => day.entries);
  const plan = async (name: string, isConfirmed = true) => {
    const id = await stock.orders.create(chef, {
      name,
      kind: 'event',
      startsOn: monday,
      startsAt: '08:00',
      endsOn: tuesday,
      endsAt: '18:00',
    });
    if (isConfirmed) await stock.orders.setStatus(chef, id, 'confirmed');
    return id;
  };
  /** Ein Eintrag von Jo, wie ihn das Büro beim Freigeben sieht. */
  const entry = async (start = '08:00', end = '11:00', more: Record<string, string> = {}) => {
    const id = await stock.hours.create(tech, tech.id, input(start, end, more));
    return (await stock.hours.get(tech, id))!;
  };
  return { ...base, tech, office, entriesOf, plan, entry };
}

describe('Uhr', () => {
  it('misst von Beginnen bis Feierabend und zieht Pausen ab', async () => {
    const { tech, entriesOf } = await company();
    at('08:00');
    await stock.hours.start(tech, '');
    at('12:00');
    await stock.hours.pause(tech);
    at('12:30');
    expect(await stock.hours.running(tech)).toMatchObject({
      start: '08:00',
      pausedSince: '12:00',
      minutes: 240,
    });
    await stock.hours.resume(tech);
    at('16:30');
    expect(await stock.hours.stop(tech)).toBe('saved');
    expect(await stock.hours.running(tech)).toBeNull();
    expect(await entriesOf()).toEqual([
      expect.objectContaining({
        day: monday,
        start: '08:00',
        end: '16:30',
        breakMinutes: 30,
        minutes: 480,
      }),
    ]);
  });

  it('endet mit dem Beginn der Pause, wenn danach niemand weiterarbeitet', async () => {
    const { tech, entriesOf } = await company();
    at('08:00');
    await stock.hours.start(tech, '');
    at('12:00');
    await stock.hours.pause(tech);
    at('13:00');
    await stock.hours.stop(tech);
    expect((await entriesOf())[0]).toMatchObject({ end: '12:00', breakMinutes: 0, minutes: 240 });
  });

  it('läuft je Person nur einmal, auch bei zwei Fingertipps gleichzeitig', async () => {
    const { tech, chef } = await company();
    const taps = await Promise.allSettled([
      stock.hours.start(tech, ''),
      stock.hours.start(tech, ''),
    ]);
    expect(taps.map((tap) => tap.status).sort()).toEqual(['fulfilled', 'rejected']);
    await expect(stock.hours.start(tech, '')).rejects.toThrow('Die Uhr läuft schon.');
    await stock.hours.start(chef, '');
  });

  it('speichert nichts, wenn keine ganze Minute zusammenkommt', async () => {
    const { tech, entriesOf } = await company();
    await stock.hours.start(tech, '');
    expect(await stock.hours.stop(tech)).toBe('discarded');
    expect(await entriesOf()).toEqual([]);
  });

  it('nimmt nach 24 Stunden das Ende nur noch von Hand', async () => {
    const { tech, entriesOf } = await company();
    at('08:00');
    await stock.hours.start(tech, '');
    at('08:01', tuesday);
    const running = (await stock.hours.running(tech))!;
    expect(running.isForgotten).toBe(true);
    await expect(stock.hours.stop(tech)).rejects.toThrow('Trag das Ende selbst ein.');
    await stock.hours.update(tech, running.id, input('08:00', '17:00', { breakMinutes: '45' }));
    expect((await entriesOf())[0]).toMatchObject({ end: '17:00', minutes: 495, isRunning: false });
  });

  it('lässt sich beim Laufen berichtigen', async () => {
    const { tech } = await company();
    await stock.hours.start(tech, '');
    const { id } = (await stock.hours.running(tech))!;
    await stock.hours.update(tech, id, input('07:30', ''));
    expect(await stock.hours.running(tech)).toMatchObject({ start: '07:30', minutes: 270 });
    await expect(stock.hours.update(tech, id, input('12:01', ''))).rejects.toMatchObject({
      field: 'start',
    });
  });

  it('beginnt nicht in einer schon eingetragenen Zeit', async () => {
    const { tech, entry } = await company();
    await entry('08:00', '12:00');
    at('11:59');
    await expect(stock.hours.start(tech, '')).rejects.toThrow('schon etwas eingetragen');
  });
});

describe('Nachtragen', () => {
  it('rechnet über Mitternacht und zählt zum ersten Tag', async () => {
    const { tech, entriesOf } = await company();
    at('12:00', '2027-02-02');
    await stock.hours.create(tech, tech.id, input('22:00', '04:00', { day: '2027-01-31' }));
    expect(await entriesOf()).toEqual([
      expect.objectContaining({ day: '2027-01-31', endsNextDay: true, minutes: 360 }),
    ]);
    expect(await entriesOf(tech.id, '2027-02')).toEqual([]);
  });

  it.each([
    ['08:00', '08:00', {}, 'end'],
    ['08:00', '12:16', {}, 'end'],
    ['08:00', '10:00', { breakMinutes: '120' }, 'breakMinutes'],
    ['08:00', '', {}, 'end'],
    ['', '10:00', {}, 'start'],
    ['08:00', '10:00', { day: '' }, 'day'],
    ['08:00', '10:00', { purpose: 'order:quatsch' }, 'purpose'],
  ])('lehnt %s bis %s %j ab', async (start, end, more, field) => {
    const { tech } = await company();
    await expect(stock.hours.create(tech, tech.id, input(start, end, more))).rejects.toMatchObject({
      field,
    });
  });

  it('lässt keine Überschneidung zu, aber nahtlose Zeiten', async () => {
    const { tech, chef, entry } = await company();
    await entry('08:00', '10:00');
    await expect(entry('09:59', '11:00')).rejects.toMatchObject({ field: 'start' });
    await expect(entry('07:00', '11:00')).rejects.toMatchObject({ field: 'start' });
    const { id } = await entry('10:00', '11:00');
    await stock.hours.update(tech, id, input('10:00', '11:30'));
    await stock.hours.create(chef, chef.id, input('08:00', '10:00'));
  });

  it('verhindert die Überschneidung auch, wenn zwei gleichzeitig speichern', async () => {
    const { entry, entriesOf } = await company();
    const saves = await Promise.allSettled([entry('08:00', '10:00'), entry('09:00', '11:00')]);
    expect(saves.filter((one) => one.status === 'fulfilled')).toHaveLength(1);
    expect(await entriesOf()).toHaveLength(1);
  });

  it('behält beim Ändern der Notiz in der doppelten Stunde den wirklichen Zeitpunkt', async () => {
    const { tech } = await company();
    now = new Date('2027-10-30T20:00:00Z');
    await stock.hours.start(tech, '');
    // 2:30 Uhr zum zweiten Mal.
    now = new Date('2027-10-31T01:30:00Z');
    await stock.hours.stop(tech);
    const [one] = (await stock.hours.month(tech, tech.id, '2027-10'))!.days[0]!.entries;
    expect(one).toMatchObject({ start: '22:00', end: '02:30', minutes: 330 });
    await stock.hours.update(
      tech,
      one!.id,
      input('22:00', '02:30', { day: '2027-10-30', note: 'Abbau' }),
    );
    expect(await stock.hours.get(tech, one!.id)).toMatchObject({ minutes: 330, note: 'Abbau' });
  });
});

describe('Wofür', () => {
  it('bietet Technikern nur eigene Einsätze an', async () => {
    const { chef, tech, office, plan, entry } = await company();
    const mine = await plan('Stadtfest');
    const other = await plan('Messe');
    await stock.bookings.set(chef, mine, { type: 'person', id: tech.id }, { quantity: '1' });
    expect((await stock.hours.purposes(tech, monday)).orders.map((one) => one.name)).toEqual([
      'Stadtfest',
    ]);
    expect((await stock.hours.purposes(office, monday)).orders).toHaveLength(2);
    expect(await entry('08:00', '09:00', { purpose: `order:${mine}` })).toMatchObject({
      purpose: { type: 'order', id: mine, name: 'Stadtfest' },
    });
    await expect(entry('09:00', '10:00', { purpose: `order:${other}` })).rejects.toMatchObject({
      field: 'purpose',
    });
  });

  it('behält den Auftrag, auch wenn er inzwischen abgesagt ist', async () => {
    const { chef, tech, plan, entry } = await company();
    const id = await plan('Stadtfest');
    await stock.bookings.set(chef, id, { type: 'person', id: tech.id }, { quantity: '1' });
    const purpose = `order:${id}`;
    const saved = await entry('08:00', '09:00', { purpose });
    await stock.orders.setStatus(chef, id, 'cancelled');
    await stock.hours.update(tech, saved.id, input('08:00', '09:30', { purpose }));
    expect(await stock.hours.get(tech, saved.id)).toMatchObject({ minutes: 90, purpose: { id } });
  });

  it('zählt auf dem Werkstattauftrag mit und schützt ihn vor dem Löschen', async () => {
    const { chef, member, devicesOf } = await company();
    const lager = await member('Alex Lager', 'lager');
    const article = await stock.articles.get(chef, await devicesOf('Shure SM58'));
    const repair = await stock.repairs.report(
      chef,
      { type: 'device', id: article!.devices[0]!.id },
      { title: 'Wackelkontakt' },
    );
    await stock.repairEntries.add(chef, repair, {
      kind: 'labor',
      enteredOn: monday,
      duration: '1,5',
    });
    await stock.hours.create(
      lager,
      lager.id,
      input('08:00', '10:00', { purpose: `repair:${repair}`, breakMinutes: '15' }),
    );
    expect((await stock.repairs.get(chef, repair))!.minutes).toBe(90 + 105);
    expect(await stock.repairEntries.workedOn(lager, repair)).toEqual([
      expect.objectContaining({ user: 'Alex Lager', day: monday, minutes: 105 }),
    ]);
    await expect(stock.repairs.remove(chef, repair)).rejects.toThrow('Zeiten');
  });

  it('schützt den Auftrag vor dem Löschen', async () => {
    const { chef, plan } = await company();
    const id = await plan('Stadtfest');
    await stock.hours.create(chef, chef.id, input('08:00', '10:00', { purpose: `order:${id}` }));
    await expect(stock.orders.remove(chef, id)).rejects.toThrow('Stunden');
  });
});

describe('Freigeben', () => {
  it('sperrt den Eintrag für alle, bis die Freigabe zurückgenommen ist', async () => {
    const { chef, tech, office, entry } = await company();
    const one = await entry();
    expect(await stock.hours.approve(office, [one.key])).toBe(1);
    expect(await stock.hours.get(tech, one.id)).toMatchObject({
      approvedBy: 'Kim Büro',
      canEdit: false,
    });
    for (const actor of [tech, office, chef]) {
      await expect(stock.hours.update(actor, one.id, input('08:00', '09:00'))).rejects.toThrow(
        'freigegeben',
      );
      await expect(stock.hours.remove(actor, one.id)).rejects.toThrow('freigegeben');
    }
    await expect(stock.hours.withdraw(tech, one.id)).rejects.toThrow();
    await stock.hours.withdraw(office, one.id);
    await stock.hours.remove(tech, one.id);
    expect(await stock.hours.get(tech, one.id)).toBeNull();
  });

  it('gilt nur für das, was man gesehen hat', async () => {
    const { tech, office, entry } = await company();
    const [seen, other] = [await entry('08:00', '09:00'), await entry('09:00', '10:00')];
    await stock.hours.update(tech, seen.id, input('07:00', '09:00'));
    await expect(stock.hours.approve(office, [seen.key, other.key])).rejects.toThrow('geändert');
    expect((await stock.hours.get(tech, other.id))!.approvedBy).toBeNull();
    await expect(stock.hours.approve(office, [])).rejects.toMatchObject({ field: 'seen' });
  });

  it('nimmt keine laufende Uhr an', async () => {
    const { tech, office } = await company();
    await stock.hours.start(tech, '');
    const running = (await stock.hours.get(tech, (await stock.hours.running(tech))!.id))!;
    await expect(stock.hours.approve(office, [running.key])).rejects.toThrow();
    expect(await stock.hours.pending(office)).toEqual([]);
  });

  it('entscheidet das Büro nicht für sich, andere im Büro und den Chef', async () => {
    const { chef, office, member, entry } = await company();
    const colleague = await member('Sam Büro', 'buero', 'techniker');
    await entry();
    const keys = await Promise.all(
      [office, colleague, chef].map(async (person) => {
        const id = await stock.hours.create(person, person.id, input('08:00', '09:00'));
        return (await stock.hours.get(person, id))!.key;
      }),
    );
    for (const key of keys) await expect(stock.hours.approve(office, [key])).rejects.toThrow();
    expect((await stock.hours.pending(office)).map((one) => one.name)).toEqual(['Jo Technik']);
    expect(await stock.hours.pending(chef)).toHaveLength(4);
    expect(await stock.hours.approve(chef, keys)).toBe(3);
  });
});

describe('Fremde Stunden', () => {
  it('sehen und ändern Techniker und Lager nicht', async () => {
    const { chef, tech, member } = await company();
    const lager = await member('Alex Lager', 'lager');
    const id = await stock.hours.create(chef, chef.id, input('08:00', '09:00'));
    for (const actor of [tech, lager]) {
      expect(await stock.hours.get(actor, id)).toBeNull();
      expect(await stock.hours.month(actor, chef.id, '2027-01')).toBeNull();
      await expect(stock.hours.update(actor, id, input('08:00', '10:00'))).rejects.toThrow();
      await expect(stock.hours.remove(actor, id)).rejects.toThrow();
      await expect(stock.hours.create(actor, chef.id, input('10:00', '11:00'))).rejects.toThrow();
      expect(await stock.hours.overview(actor, '2027-01')).toEqual([]);
      expect(await stock.hours.pending(actor)).toEqual([]);
    }
  });

  it('trägt das Büro für andere ein und berichtigt sie, die des Chefs nicht', async () => {
    const { chef, tech, office } = await company();
    const id = await stock.hours.create(office, tech.id, input('08:00', '09:00'));
    await stock.hours.update(office, id, input('08:00', '10:00'));
    expect((await stock.hours.get(tech, id))!.minutes).toBe(120);
    const other = await stock.hours.create(chef, chef.id, input('08:00', '09:00'));
    expect(await stock.hours.get(office, other)).toMatchObject({ canEdit: false });
    await expect(stock.hours.update(office, other, input('08:00', '10:00'))).rejects.toThrow();
  });

  it('bleiben bei der eigenen Firma', async () => {
    const [ours, theirs] = [await company(), await company()];
    const one = await theirs.entry();
    expect(await stock.hours.get(ours.chef, one.id)).toBeNull();
    expect(await stock.hours.month(ours.chef, theirs.tech.id, '2027-01')).toBeNull();
    await expect(stock.hours.approve(ours.chef, [one.key])).rejects.toThrow();
    await expect(
      stock.hours.create(ours.chef, theirs.tech.id, input('09:00', '10:00')),
    ).rejects.toThrow();
  });
});

describe('Monatsübersicht', () => {
  it('zählt Stunden, Freigaben und Abwesenheiten zusammen', async () => {
    const { chef, tech, office, entry } = await company();
    const first = await entry('06:00', '08:00');
    await entry('08:00', '09:30');
    await stock.hours.approve(office, [first.key]);
    await stock.absences.request(tech, tech.id, {
      kind: 'sick',
      startsOn: '2027-01-07',
      endsOn: '2027-01-08',
    });
    await stock.absences.request(tech, tech.id, {
      kind: 'vacation',
      startsOn: '2027-01-11',
      endsOn: '2027-01-15',
    });
    const rows = await stock.hours.overview(office, '2027-01');
    expect(rows.map((row) => row.name)).toEqual([
      expect.stringContaining('Chef von'),
      'Jo Technik',
      'Kim Büro',
    ]);
    expect(rows[1]).toMatchObject({
      minutes: 210,
      openCount: 1,
      absent: { sick: 2, vacation: 0, other: 0 },
    });
    expect(await stock.hours.month(chef, tech.id, '2027-01')).toMatchObject({
      minutes: 210,
      approvedMinutes: 120,
      openCount: 1,
      absent: { sick: 2, vacation: 0 },
    });
    expect((await stock.hours.overview(office, '2027-02'))[1]).toMatchObject({ minutes: 0 });
  });

  it('gibt Hinweise nur bei Angestellten und Aushilfen', async () => {
    const { chef, tech, entry } = await company();
    await entry('05:00', '11:30');
    const hints = async () => (await stock.hours.month(chef, tech.id, '2027-01'))!.days[0]!.hints;
    expect(await hints()).toEqual(['break']);
    await stock.people.update(chef, tech.id, { employment: 'freelance' });
    expect(await hints()).toEqual([]);
  });

  it('versteht einen kaputten Monat in der Adresse nicht falsch', async () => {
    const { tech } = await company();
    expect(await stock.hours.month(tech, tech.id, '2027-13')).toBeNull();
  });
});

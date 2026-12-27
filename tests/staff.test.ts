import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditChanges, auditTitle } from '../src/server/audit-texts.ts';
import { seenKey } from '../src/server/deadlines/deadlines.ts';
import type { AbsenceInput } from '../src/server/staff/absences.ts';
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

const pdf = { name: 'nachweis.pdf', content: Buffer.from('%PDF-1.7 Nachweis') };
const vacation = (startsOn = '2027-02-01', endsOn = '2027-02-05'): AbsenceInput => ({
  kind: 'vacation',
  startsOn,
  endsOn,
});
const sick = (startsOn = monday, endsOn = '2027-01-06'): AbsenceInput => ({
  kind: 'sick',
  startsOn,
  endsOn,
});

async function company() {
  const base = await stockCompany(owner, stock);
  const { chef, member } = base;
  const tech = await member('Jo Technik', 'techniker');
  const office = await member('Kim Büro', 'buero');
  const lager = await member('Alex Lager', 'lager');
  const plan = async (name: string, startsOn = monday, endsOn = startsOn, isConfirmed = true) => {
    const id = await stock.orders.create(chef, {
      name,
      kind: 'event',
      startsOn,
      startsAt: '08:00',
      endsOn,
      endsAt: '18:00',
    });
    if (isConfirmed) await stock.orders.setStatus(chef, id, 'confirmed');
    return id;
  };
  const book = (orderId: string, id = tech.id, isConfirmed = false) =>
    stock.bookings.set(chef, orderId, { type: 'person', id }, { quantity: '1', isConfirmed });
  const vehicle = (name: string, licenseClass = '') =>
    stock.vehicles.create(chef, { name, kind: 'truck', licenseClass });
  return { ...base, tech, office, lager, plan, book, vehicle };
}

describe('Personalangaben', () => {
  it('gibt es für jeden mit Zugang, auch bevor etwas eingetragen ist', async () => {
    const { chef, tech } = await company();
    expect((await stock.people.list(chef)).map((one) => one.name)).toContain('Jo Technik');
    expect(await stock.people.get(chef, tech.id)).toMatchObject({
      name: 'Jo Technik',
      employment: 'employee',
      phone: '',
      licenseClasses: [],
      rateCents: null,
    });
  });

  it('speichert und ändert der Chef', async () => {
    const { chef, tech } = await company();
    const input = {
      employment: 'freelance',
      phone: '0151 234',
      city: 'Musterstadt',
      startedOn: '2026-05-01',
      licenseClasses: ['CE', 'B'],
      rate: '45,50',
      rateUnit: 'hour',
    };
    await stock.people.update(chef, tech.id, input);
    await stock.people.update(chef, tech.id, { ...input, rate: '380', rateUnit: 'day' });
    expect(await stock.people.get(chef, tech.id)).toMatchObject({
      employment: 'freelance',
      phone: '0151 234',
      city: 'Musterstadt',
      startedOn: '2026-05-01',
      licenseClasses: ['B', 'CE'],
      rateCents: 38000,
      rateUnit: 'day',
    });
  });

  it.each([
    [{ employment: 'praktikant' }, 'employment'],
    [{ rate: 'viel' }, 'rate'],
    [{ startedOn: '2027-01-02', endedOn: '2027-01-01' }, 'endedOn'],
    [{ licenseClasses: ['Z'] }, 'licenseClasses'],
  ])('lehnt %j ab', async (more, field) => {
    const { chef, tech } = await company();
    await expect(
      stock.people.update(chef, tech.id, { employment: 'employee', ...more }),
    ).rejects.toMatchObject({ field });
  });

  it('zeigt dem Büro nichts Vertrauliches und den anderen gar nichts', async () => {
    const { chef, tech, office, lager } = await company();
    await stock.people.update(chef, tech.id, {
      employment: 'employee',
      phone: '0151 234',
      street: 'Musterweg 1',
      postalCode: '12345',
      city: 'Musterstadt',
      emergencyContact: 'Toni, 0151 999',
      rate: '25',
      note: 'Allergie',
    });
    const seen = (await stock.people.get(office, tech.id))!;
    expect(seen).toMatchObject({
      phone: '0151 234',
      street: '',
      postalCode: '',
      city: '',
      emergencyContact: '',
      rateCents: null,
      note: '',
    });
    for (const actor of [lager, tech]) {
      expect(await stock.people.list(actor)).toEqual([]);
      expect(await stock.people.get(actor, tech.id)).toBeNull();
    }
    for (const actor of [office, lager, tech]) {
      await expect(
        stock.people.update(actor, tech.id, { employment: 'employee' }),
      ).rejects.toThrow();
    }
  });

  it('bleiben bei der eigenen Firma', async () => {
    const [ours, theirs] = [await company(), await company()];
    expect(await stock.people.get(ours.chef, theirs.tech.id)).toBeNull();
    await expect(
      stock.people.update(ours.chef, theirs.tech.id, { employment: 'employee' }),
    ).rejects.toThrow();
    await expect(stock.absences.request(ours.chef, theirs.tech.id, vacation())).rejects.toThrow();
    const orderId = await ours.plan('Stadtfest');
    await expect(ours.book(orderId, theirs.tech.id)).rejects.toThrow();
  });
});

describe('Qualifikationen', () => {
  it('erinnern über die Fristenliste, bevor sie ablaufen', async () => {
    const { chef, tech, office, lager } = await company();
    await stock.people.addQualification(
      chef,
      tech.id,
      { name: 'Staplerschein', validUntil: '2027-01-20' },
      pdf,
    );
    await stock.people.addQualification(chef, tech.id, { name: 'Rigging', validUntil: '' });
    expect((await stock.people.get(chef, tech.id))!.qualifications).toEqual([
      expect.objectContaining({ name: 'Rigging', validUntil: null, hasProof: false }),
      expect.objectContaining({ name: 'Staplerschein', validUntil: '2027-01-20', hasProof: true }),
    ]);
    for (const actor of [chef, office]) {
      expect(await stock.deadlines.due(actor)).toEqual([
        expect.objectContaining({
          type: 'person',
          targetId: tech.id,
          name: 'Jo Technik',
          label: 'Staplerschein',
        }),
      ]);
    }
    expect(await stock.deadlines.due(lager)).toEqual([]);
    expect(await stock.deadlines.list(lager)).toEqual([]);
    expect(await stock.deadlines.dueWork(chef)).toEqual([]);
  });

  it('werden mit einem neuen Ablaufdatum verlängert', async () => {
    const { chef, tech } = await company();
    await stock.people.addQualification(chef, tech.id, {
      name: 'Staplerschein',
      validUntil: '2027-01-20',
    });
    const [deadline] = await stock.deadlines.due(chef);
    const renew = { seen: [seenKey(deadline!)], doneOn: monday };
    await expect(stock.deadlines.check(chef, renew)).rejects.toMatchObject({ field: 'nextDueOn' });
    await stock.deadlines.check(chef, { ...renew, nextDueOn: '2028-01-20' });
    expect((await stock.people.get(chef, tech.id))!.qualifications[0]).toMatchObject({
      validUntil: '2028-01-20',
    });
  });

  it('gibt es je Person nur einmal', async () => {
    const { chef, tech, office } = await company();
    const add = (id: string) =>
      stock.people.addQualification(chef, id, { name: 'Rigging', validUntil: '2028-01-01' });
    await add(tech.id);
    await expect(add(tech.id)).rejects.toMatchObject({ field: 'name' });
    await add(office.id);
  });

  it('verschwinden mit Frist und Datei, der Nachweis bleibt beim Chef', async () => {
    const { chef, tech, office } = await company();
    await stock.people.addQualification(
      chef,
      tech.id,
      { name: 'Staplerschein', validUntil: '2027-01-20' },
      pdf,
    );
    const { id } = (await stock.people.get(chef, tech.id))!.qualifications[0]!;
    expect(await stock.people.proof(chef, id)).toEqual(expect.any(String));
    expect(await stock.people.proof(office, id)).toBeNull();
    await expect(stock.people.removeQualification(office, id)).rejects.toThrow();
    await stock.people.removeQualification(chef, id);
    expect(await stock.deadlines.list(chef)).toEqual([]);
    expect(await readdir(path.join(stock.directory, chef.companyId))).toEqual([]);
  });

  it('nehmen beim Löschen auch die Nachweise der Verlängerungen mit', async () => {
    const { chef, tech } = await company();
    await stock.people.addQualification(chef, tech.id, {
      name: 'Staplerschein',
      validUntil: '2027-01-20',
    });
    const [deadline] = await stock.deadlines.due(chef);
    await stock.deadlines.check(
      chef,
      { seen: [seenKey(deadline!)], doneOn: monday, nextDueOn: '2028-01-20' },
      pdf,
    );
    const { id } = (await stock.people.get(chef, tech.id))!.qualifications[0]!;
    await stock.people.removeQualification(chef, id);
    expect(await readdir(path.join(stock.directory, chef.companyId))).toEqual([]);
  });
});

describe('Fristen einer Person', () => {
  const instruction = { kind: 'briefing', dueOn: '2027-01-20', interval: '12', remindDays: '30' };

  it('legt nur der Chef an und erledigt nur er', async () => {
    const { chef, tech, lager, office, member } = await company();
    const both = await member('Sam Beides', 'buero', 'lager');
    const target = { type: 'person', id: tech.id } as const;
    for (const actor of [lager, office, both]) {
      await expect(stock.deadlines.create(actor, target, instruction)).rejects.toThrow();
    }
    await stock.deadlines.create(chef, target, instruction);
    const [row] = await stock.deadlines.due(chef);
    expect(row).toMatchObject({ label: 'Unterweisung', name: 'Jo Technik' });
    const check = { seen: [seenKey(row!)], doneOn: monday };
    for (const actor of [lager, both]) {
      await expect(stock.deadlines.check(actor, check)).rejects.toThrow();
      await expect(stock.deadlines.update(actor, row!.id, instruction)).rejects.toThrow();
      await expect(stock.deadlines.remove(actor, row!.id)).rejects.toThrow();
    }
    expect(await stock.deadlines.get(lager, row!.id)).toBeNull();
    expect((await stock.deadlines.ofTarget(lager, target)).open).toEqual([]);
    await stock.deadlines.check(chef, check);
    const { open, checks } = await stock.deadlines.ofTarget(chef, target);
    expect(open[0]!.dueOn).toBe('2028-01-04');
    expect(checks).toHaveLength(1);
    await expect(stock.deadlines.undoCheck(lager, checks[0]!.id)).rejects.toThrow();
  });

  it('kennt nur Arten für Personen, und die nur dort', async () => {
    const { chef, tech, vehicle } = await company();
    await expect(
      stock.deadlines.create(chef, { type: 'person', id: tech.id }, { ...instruction, kind: 'hu' }),
    ).rejects.toMatchObject({ field: 'kind' });
    await expect(
      stock.deadlines.create(
        chef,
        { type: 'vehicle', id: await vehicle('Lkw') },
        { ...instruction, kind: 'briefing' },
      ),
    ).rejects.toMatchObject({ field: 'kind' });
  });

  it('ruhen, solange jemand gesperrt ist', async () => {
    const { chef, tech } = await company();
    await stock.deadlines.create(chef, { type: 'person', id: tech.id }, instruction);
    await owner.query('begin');
    await owner.query("select set_config('app.company_id', $1, true)", [chef.companyId]);
    await owner.query('update users set active = false where id = $1', [tech.id]);
    await owner.query('commit');
    expect(await stock.deadlines.due(chef)).toEqual([]);
  });
});

describe('Abwesenheiten', () => {
  it('beantragt man, das Büro genehmigt', async () => {
    const { tech, office } = await company();
    await stock.absences.request(tech, tech.id, { ...vacation(), note: 'Skifahren' });
    const [mine] = await stock.absences.of(tech, tech.id);
    expect(mine).toMatchObject({ status: 'requested', note: 'Skifahren', days: 5 });
    expect(await stock.absences.requests(office)).toHaveLength(1);
    await stock.absences.decide(office, mine!.id, 'approved', '');
    expect((await stock.absences.of(tech, tech.id))[0]).toMatchObject({
      status: 'approved',
      decidedBy: 'Kim Büro',
    });
    await expect(stock.absences.decide(office, mine!.id, 'rejected', '')).rejects.toThrow(
      'inzwischen',
    );
  });

  it('gilt bei Krankheit sofort', async () => {
    const { tech, office } = await company();
    await stock.absences.request(tech, tech.id, sick());
    expect(await stock.absences.requests(office)).toEqual([]);
    expect(await stock.absences.today(office)).toEqual([
      expect.objectContaining({ name: 'Jo Technik', kind: 'sick' }),
    ]);
  });

  it('entscheidet das Büro nicht über sich selbst, der Chef schon', async () => {
    const { chef, office } = await company();
    await stock.absences.request(office, office.id, vacation());
    const [own] = await stock.absences.of(office, office.id);
    expect(own).toMatchObject({ status: 'requested' });
    expect(await stock.absences.requests(office)).toEqual([]);
    await expect(stock.absences.decide(office, own!.id, 'approved', '')).rejects.toThrow();
    await stock.absences.decide(chef, own!.id, 'approved', '');
    await stock.absences.request(chef, chef.id, vacation());
    expect((await stock.absences.of(chef, chef.id))[0]).toMatchObject({ status: 'approved' });
  });

  it('trägt das Büro für andere direkt genehmigt ein, Lager gar nicht', async () => {
    const { tech, office, lager } = await company();
    await stock.absences.request(office, tech.id, vacation());
    expect((await stock.absences.of(tech, tech.id))[0]).toMatchObject({ status: 'approved' });
    await expect(stock.absences.request(lager, tech.id, vacation())).rejects.toThrow();
    expect(await stock.absences.of(lager, tech.id)).toEqual([]);
    expect(await stock.absences.requests(lager)).toEqual([]);
    expect(await stock.absences.today(lager)).toEqual([]);
  });

  it('lässt sich zurückziehen, solange nichts entschieden ist', async () => {
    const { tech, office, lager } = await company();
    await stock.absences.request(tech, tech.id, vacation());
    const [first] = await stock.absences.of(tech, tech.id);
    await expect(stock.absences.remove(lager, first!.id)).rejects.toThrow();
    await stock.absences.remove(tech, first!.id);
    await stock.absences.request(tech, tech.id, vacation());
    const [second] = await stock.absences.of(tech, tech.id);
    await stock.absences.decide(office, second!.id, 'approved', '');
    await expect(stock.absences.remove(tech, second!.id)).rejects.toThrow('Büro');
    await stock.absences.remove(office, second!.id);
    expect(await stock.absences.of(tech, tech.id)).toEqual([]);
  });

  it('überschneidet sich nicht, außer krank im Urlaub', async () => {
    const { tech, office } = await company();
    await stock.absences.request(tech, tech.id, vacation());
    await expect(
      stock.absences.request(tech, tech.id, vacation('2027-02-05', '2027-02-08')),
    ).rejects.toMatchObject({ field: 'startsOn' });
    await stock.absences.request(tech, tech.id, sick('2027-02-03', '2027-02-04'));
    await expect(
      stock.absences.request(tech, tech.id, sick('2027-02-04', '2027-02-05')),
    ).rejects.toMatchObject({ field: 'startsOn' });
    const [request] = await stock.absences.requests(office);
    await stock.absences.decide(office, request!.id, 'rejected', 'Stadtfest');
    await stock.absences.request(tech, tech.id, vacation());
  });

  it.each([
    [{ kind: 'kur' }, 'kind'],
    [{ startsOn: '' }, 'startsOn'],
    [{ endsOn: '2027-01-31' }, 'endsOn'],
    [{ endsOn: '2028-03-01' }, 'endsOn'],
  ])('lehnt %j ab', async (more, field) => {
    const { tech } = await company();
    await expect(
      stock.absences.request(tech, tech.id, { ...vacation(), ...more }),
    ).rejects.toMatchObject({ field });
  });

  it('zeigt beim Entscheiden, wofür jemand eingeplant ist', async () => {
    const { tech, office, plan, book } = await company();
    await book(await plan('Stadtfest', '2027-02-05', '2027-02-07'));
    await book(await plan('Messe', '2027-02-06', '2027-02-07'), tech.id, true);
    await stock.absences.request(tech, tech.id, vacation());
    expect((await stock.absences.requests(office))[0]!.orders.map((one) => one.name)).toEqual([
      'Stadtfest',
    ]);
  });
});

describe('Einplanen', () => {
  it('nennt Aufgabe und Einsatz am Auftrag', async () => {
    const { chef, tech, plan, book } = await company();
    const id = await plan('Stadtfest');
    expect(await book(id)).toEqual([]);
    await stock.crew.setJob(chef, id, tech.id, ' Licht ');
    expect((await stock.orders.get(chef, id))!.crew).toEqual([
      expect.objectContaining({ id: tech.id, name: 'Jo Technik', job: 'Licht' }),
    ]);
    expect(await stock.crew.assignments(chef, tech.id)).toEqual([
      expect.objectContaining({ name: 'Stadtfest', job: 'Licht', isDriver: false }),
    ]);
    await stock.bookings.set(chef, id, { type: 'person', id: tech.id }, { quantity: '0' });
    expect((await stock.orders.get(chef, id))!.crew).toEqual([]);
  });

  it('meldet, wer schon woanders ist, und plant erst nach Rückfrage ein', async () => {
    const { chef, office, tech, plan, book } = await company();
    const [first, second] = [await plan('Stadtfest'), await plan('Messe')];
    await book(first);
    const [short] = await book(second);
    expect(short).toMatchObject({ type: 'person', name: 'Jo Technik', day: monday });
    expect((await stock.orders.get(chef, second))!.crew).toEqual([]);
    const choice = (await stock.crew.choices(office, second)).find((one) => one.id === tech.id);
    expect(choice).toMatchObject({
      isBooked: false,
      conflicts: [expect.objectContaining({ name: 'Stadtfest' })],
    });
    await book(second, tech.id, true);
    expect(await stock.bookings.allShortages(chef)).toEqual([
      expect.objectContaining({
        type: 'person',
        name: 'Jo Technik',
        orders: [
          expect.objectContaining({ name: 'Stadtfest' }),
          expect.objectContaining({ name: 'Messe' }),
        ],
      }),
    ]);
  });

  it('zählt genehmigte Abwesenheit, beantragte und abgelehnte nicht', async () => {
    const { chef, tech, office, plan, book } = await company();
    const id = await plan('Stadtfest', '2027-02-03', '2027-02-03');
    await stock.absences.request(tech, tech.id, vacation());
    expect(await book(id)).toEqual([]);
    const [request] = await stock.absences.requests(office);
    await stock.absences.decide(office, request!.id, 'approved', '');
    const [short] = (await stock.orders.get(chef, id))!.shortages;
    expect(short).toMatchObject({ type: 'person', name: 'Jo Technik', missing: 1 });
    // Krank im Urlaub ist trotzdem nur einmal abwesend.
    await stock.absences.request(tech, tech.id, sick('2027-02-03', '2027-02-04'));
    expect((await stock.orders.get(chef, id))!.shortages[0]).toMatchObject({ missing: 1 });
    expect((await stock.crew.choices(chef, id)).find((one) => one.id === tech.id)).toMatchObject({
      absent: ['vacation', 'sick'],
    });
  });

  it('meldet niemanden, der nur abwesend ist', async () => {
    const { chef, tech } = await company();
    await stock.absences.request(tech, tech.id, sick());
    expect(await stock.bookings.allShortages(chef)).toEqual([]);
  });

  it('wechselt mit dem Zeitraum des Auftrags', async () => {
    const { chef, plan, book } = await company();
    const id = await plan('Stadtfest', '2027-02-08');
    await book(id);
    await stock.orders.setStatus(chef, id, 'cancelled');
    await book(await plan('Messe', '2027-02-08'));
    expect(await stock.bookings.allShortages(chef)).toEqual([]);
  });
});

describe('Techniker', () => {
  it('sehen nur fest gebuchte Aufträge, für die sie eingeplant sind oder fahren', async () => {
    const { chef, tech, lager, plan, book, vehicle } = await company();
    const [crew, driving, other, tentative] = [
      await plan('Stadtfest'),
      await plan('Verleih'),
      await plan('Messe'),
      await plan('Hochzeit', monday, monday, false),
    ];
    await book(crew);
    await book(tentative, tech.id, true);
    const truck = await vehicle('Lkw');
    await stock.bookings.set(chef, driving, { type: 'vehicle', id: truck }, { quantity: '1' });
    await stock.orderVehicles.setDriver(chef, driving, truck, tech.id);

    const seen = (await stock.orders.list(tech)).orders.map((one) => one.name);
    expect(seen).toEqual(['Stadtfest', 'Verleih']);
    expect(await stock.orders.get(tech, other)).toBeNull();
    expect(await stock.orders.get(tech, tentative)).toBeNull();
    expect((await stock.orders.agenda(tech)).leaving).toHaveLength(2);
    expect((await stock.orders.list(lager)).orders).toHaveLength(4);
  });

  it('bekommen keinen Verweis auf fremde Aufträge', async () => {
    const { chef, tech, devicesOf, plan, book } = await company();
    const article = await devicesOf('Shure SM58', { serialNumbers: 'S-1' });
    const { id } = (await stock.articles.get(chef, article))!.devices[0]!;
    const orderId = await plan('Messe');
    await stock.loading.load(chef, orderId, 'S-1', true);
    expect(await stock.bookings.whereabouts(tech, 'device', id)).toMatchObject({ canOpen: false });
    expect(await stock.bookings.whereabouts(chef, 'device', id)).toMatchObject({ canOpen: true });
    await book(orderId);
    expect(await stock.bookings.whereabouts(tech, 'device', id)).toMatchObject({ canOpen: true });
  });
});

describe('Fahrer', () => {
  it('ohne die nötige Klasse fallen auf', async () => {
    const { chef, tech, plan, vehicle } = await company();
    const id = await plan('Stadtfest');
    const truck = await vehicle('Lkw', 'C1');
    await stock.bookings.set(chef, id, { type: 'vehicle', id: truck }, { quantity: '1' });
    await stock.orderVehicles.setDriver(chef, id, truck, tech.id);
    const driver = async () => (await stock.orders.get(chef, id))!.vehicles[0]!.driver;
    expect(await driver()).toMatchObject({ name: 'Jo Technik', lacksLicense: true });
    await stock.people.update(chef, tech.id, { employment: 'employee', licenseClasses: ['C'] });
    expect(await driver()).toMatchObject({ lacksLicense: false });
  });
});

describe('Protokoll', () => {
  it('nennt Personen und Einträge beim Namen', async () => {
    const { chef, tenant, tech, office } = await company();
    await stock.people.update(chef, tech.id, { employment: 'employee' });
    await stock.people.update(chef, tech.id, { employment: 'freelance', licenseClasses: ['B'] });
    await stock.people.addQualification(chef, tech.id, { name: 'Rigging', validUntil: '' });
    await stock.absences.request(tech, tech.id, vacation());
    const [request] = await stock.absences.requests(office);
    await stock.absences.decide(office, request!.id, 'approved', '');
    const id = await stock.hours.create(tech, tech.id, {
      day: monday,
      start: '08:00',
      end: '09:00',
      breakMinutes: '0',
    });
    const { key } = (await stock.hours.get(office, id))!;
    await stock.hours.approve(office, [key]);
    const { entries } = await stock.audit.list(tenant, {});
    const lines = entries.flatMap((entry) => [auditTitle(entry), ...auditChanges(entry)]);
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/hat die Personalangaben von Jo Technik geändert$/),
        'Beschäftigung: Angestellt → Freie Mitarbeit',
        'Führerschein: leer → B',
        expect.stringMatching(/hat die Qualifikation Rigging, Jo Technik angelegt$/),
        'Jo Technik hat die Abwesenheit von Jo Technik angelegt',
        'Stand: Beantragt → Genehmigt',
        'Entschieden von: leer → Kim Büro',
        'Kim Büro hat den Stundeneintrag von Jo Technik geändert',
        'Freigegeben von: leer → Kim Büro',
      ]),
    );
  });
});

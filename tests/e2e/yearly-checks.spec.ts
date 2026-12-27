import { devices, expect, type Page, test } from '@playwright/test';

/* Fuhrpark und Fristen. Braucht Firma, Chef und Techniker Jo aus first-day.spec.ts. */

const password = 'Traverse und Käse 42';
const pdf = {
  name: 'Beleg vom Ämtchen.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.7 Beleg'),
};

test.describe.configure({ mode: 'serial' });

let chef: Page;
let technician: Page;
let van: string;
let mixer: string;
let concert: string;

const isoDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
const inDays = (count: number) => isoDay.format(Date.now() + count * 86_400_000);

async function login(page: Page, email: string) {
  await page.goto('/anmelden');
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Heute', exact: true })).toBeVisible();
}

const section = (page: Page, title: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });

async function order(name: string, from: number, to: number): Promise<string> {
  await chef.goto('/auftraege/neu');
  await chef.getByLabel('Name', { exact: true }).fill(name);
  await chef.getByLabel('Abfahrt, Datum').fill(inDays(from));
  await chef.getByLabel('Rückkehr, Datum').fill(inDays(to));
  await chef.getByRole('button', { name: 'Auftrag anlegen' }).click();
  await expect(chef.getByRole('heading', { name })).toBeVisible();
  return new URL(chef.url()).pathname;
}

test.beforeAll(async ({ browser }) => {
  chef = await browser.newPage();
  await login(chef, process.env.E2E_EMAIL!);
  const { viewport, userAgent, isMobile, hasTouch } = devices['Pixel 7'];
  const phone = await browser.newContext({ viewport, userAgent, isMobile, hasTouch });
  technician = await phone.newPage();
  await login(technician, 'jo@example.com');
});

test('ohne Anmeldung sind Fuhrpark, Fristen und Papiere zu', async ({ page }) => {
  for (const path of ['/fuhrpark', '/fuhrpark/neu', '/fristen', '/fristen/neu']) {
    await page.goto(path);
    await expect(page).toHaveURL('/anmelden');
  }
  const id = '00000000-0000-7000-8000-000000000000';
  for (const kind of ['fahrzeugschein', 'beleg', 'pruefbericht']) {
    expect((await page.request.get(`/api/datei/${kind}/${id}`)).status()).toBe(401);
  }
  expect((await page.request.get(`/api/datei/constructor/${id}`)).status()).toBe(404);
});

test('ein Fahrzeug entsteht, und nach einem Fehler bleibt die Eingabe stehen', async () => {
  await chef.getByRole('link', { name: 'Fuhrpark' }).click();
  await chef.getByRole('link', { name: 'Fahrzeug anlegen' }).click();
  await chef.getByLabel('Name', { exact: true }).fill('Crafter 1');
  await chef.getByLabel('Kennzeichen').fill('ab-c 123');
  await chef.getByLabel('Wem gehört es?').selectOption('Geleast');
  await chef.getByLabel('Nutzlast').fill('viel');
  await chef.getByRole('button', { name: 'Fahrzeug anlegen' }).click();
  await expect(chef.getByText('Trag eine ganze Zahl')).toBeVisible();
  await expect(chef.getByLabel('Wem gehört es?')).toHaveValue('leased');
  await chef.getByLabel('Nutzlast').fill('1.100');
  await chef.getByRole('button', { name: 'Fahrzeug anlegen' }).click();
  await expect(chef.getByRole('heading', { name: 'Crafter 1' })).toBeVisible();
  await expect(chef.getByText('AB-C 123')).toBeVisible();
  await expect(chef.getByText('1.100 kg')).toBeVisible();
  van = new URL(chef.url()).pathname;
});

test('Kilometer und Tankbeleg werden eingetragen, ein Zahlendreher fällt auf', async () => {
  const entry = section(chef, 'Eintragen');
  await entry.getByLabel('Kilometerstand').fill('80.000');
  await entry.getByLabel('Tag').fill(inDays(-3));
  await entry.getByRole('button', { name: 'Eintragen' }).click();
  await expect(entry.getByText('Eingetragen')).toBeVisible();

  await entry.getByLabel('Was?').selectOption('Tanken');
  await entry.getByLabel('Betrag').fill('98,40');
  await entry.getByLabel('Liter').fill('62,5');
  await entry.getByLabel('Kilometerstand').fill('8.500');
  await entry.locator('input[type=file]').setInputFiles(pdf);
  await expect(entry.getByText(pdf.name)).toBeVisible();
  await entry.getByRole('button', { name: 'Eintragen' }).click();
  await expect(entry.getByText('waren es 80.000 km')).toBeVisible();
  await entry.getByLabel('Kilometerstand').fill('80.500');
  await entry.getByRole('button', { name: 'Eintragen' }).click();

  const book = section(chef, 'Kilometer und Kosten');
  const row = book.getByRole('row').filter({ hasText: 'Tanken' });
  await expect(row).toContainText('98,40');
  await expect(entry.getByText(pdf.name)).toHaveCount(0);
  // Der Beleg überlebt den Fehler davor und kommt als PDF zurück.
  const link = (await row.getByRole('link', { name: /Beleg/ }).getAttribute('href'))!;
  const receipt = await chef.request.get(link);
  expect(receipt.headers()['content-type']).toBe('application/pdf');
  expect(receipt.headers()['cache-control']).toContain('no-store');
  expect(await receipt.text()).toBe('%PDF-1.7 Beleg');
  expect((await technician.request.get(link)).status()).toBe(401);
});

test('der Fahrzeugschein lässt sich hinterlegen und ersetzen', async () => {
  const paper = section(chef, 'Fahrzeugschein');
  await expect(paper.getByText('Noch nicht hinterlegt')).toBeVisible();
  const file = paper.locator('input[type=file]');
  await file.setInputFiles({ ...pdf, buffer: Buffer.from('kein PDF') });
  await expect(paper.getByText('Nimm ein PDF oder ein Bild')).toBeVisible();
  await file.setInputFiles(pdf);
  await expect(paper.getByRole('link', { name: 'Ansehen' })).toBeVisible();
  await expect(paper.getByText('Ersetzen')).toBeVisible();
});

test('eine fällige Prüfung steht auf Heute, rückt beim Erledigen weiter und lässt sich zurücknehmen', async () => {
  await chef.goto(van);
  await chef.getByRole('link', { name: 'Frist anlegen' }).click();
  await chef.getByLabel('Art', { exact: true }).selectOption('UVV-Prüfung');
  await expect(chef.getByLabel('Wiederholung')).toHaveValue('12');
  await chef.getByRole('button', { name: 'Frist anlegen' }).click();
  await expect(chef.getByText('Wähl ein Datum.')).toBeVisible();
  await expect(chef.getByLabel('Art', { exact: true })).toHaveValue('uvv');
  await chef.getByLabel('Fällig am').fill(inDays(-1));
  await chef.getByRole('button', { name: 'Frist anlegen' }).click();
  await expect(chef).toHaveURL(van);

  await chef.goto('/');
  await section(chef, 'Fristen')
    .getByRole('link', { name: /UVV-Prüfung.*überfällig/ })
    .click();
  await chef.getByRole('button', { name: 'Abhaken' }).click();
  await expect(chef.getByText('Wähl das Ergebnis der Prüfung.')).toBeVisible();
  await chef.getByRole('radio', { name: 'Bestanden', exact: true }).check();
  await chef.getByLabel('Wer hat geprüft?').fill('Werkstatt Muster');
  await chef.locator('input[type=file]').setInputFiles(pdf);
  await expect(chef.getByText(pdf.name)).toBeVisible();
  await chef.getByRole('button', { name: 'Abhaken' }).click();
  await expect(chef).toHaveURL('/fristen');
  await expect(chef.getByText('überfällig')).toHaveCount(0);

  await chef.goto(van);
  const proof = section(chef, 'Nachweise');
  await expect(proof.getByText('Werkstatt Muster')).toBeVisible();
  const link = (await proof.getByRole('link', { name: /Bericht/ }).getAttribute('href'))!;
  expect((await chef.request.get(link)).status()).toBe(200);
  expect((await technician.request.get(link)).status()).toBe(401);
  await proof.getByRole('button', { name: 'Zurücknehmen' }).click();
  await chef.getByRole('dialog').getByRole('button', { name: 'Zurücknehmen' }).click();
  await expect(proof).toHaveCount(0);
  await expect(section(chef, 'Fristen').getByText('überfällig')).toBeVisible();
});

test('viele gleiche Geräte sind eine Zeile und werden zusammen abgehakt', async () => {
  await chef.goto('/lager/neu');
  await chef.getByLabel('Bezeichnung').fill('Allen & Heath SQ-5');
  await chef.getByLabel('Seriennummern').fill('SQ-1\nSQ-2\nSQ-3');
  await chef.getByRole('button', { name: 'Material anlegen' }).click();
  await chef.getByRole('link', { name: 'Ansehen' }).click();
  await expect(chef.getByRole('heading', { name: 'Allen & Heath SQ-5' })).toBeVisible();
  mixer = new URL(chef.url()).pathname;

  await chef.goto('/fristen');
  await chef.getByRole('link', { name: 'Frist anlegen' }).click();
  await chef.getByLabel('Fahrzeug oder Material suchen').fill('SQ-5');
  await chef.getByRole('link', { name: /Allen & Heath SQ-5/ }).click();
  await expect(chef.getByText('Jedes der 3 Geräte')).toBeVisible();
  await chef.getByLabel('Fällig am').fill(inDays(10));
  await chef.getByRole('button', { name: 'Frist anlegen' }).click();
  await expect(section(chef, 'Fristen').getByText('Jedes Jahr, 3 Geräte')).toBeVisible();

  await chef.goto('/fristen?bereich=material');
  const row = chef.getByRole('row').filter({ hasText: 'SQ-5' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('3 Geräte');
  await row.getByRole('link', { name: /erledigen/ }).click();
  await chef.getByRole('checkbox').last().uncheck();
  await chef.getByRole('radio', { name: 'Bestanden', exact: true }).check();
  await chef.getByRole('button', { name: '2 Geräte abhaken' }).click();
  await expect(chef).toHaveURL('/fristen');
  await expect(chef.getByRole('row').filter({ hasText: 'SQ-5' })).toHaveCount(2);

  // Das dritte fällt durch: Es ist defekt, die Frist bleibt.
  await section(chef, 'Fällig')
    .getByRole('link', { name: /erledigen: Allen/ })
    .click();
  await chef.getByRole('radio', { name: 'Nicht bestanden' }).check();
  await expect(chef.getByText('gelten danach als defekt')).toBeVisible();
  await chef.getByRole('button', { name: '1 Gerät abhaken' }).click();
  await expect(chef).toHaveURL('/fristen');
  await chef.goto(mixer);
  await expect(section(chef, 'Geräte').getByText('Defekt')).toHaveCount(1);
  await chef.goto('/werkstatt');
  await expect(
    chef.getByRole('row').filter({ hasText: 'Elektrische Prüfung nicht bestanden' }),
  ).toContainText('Nicht einsatzfähig');
});

test('ein Fahrzeug kommt mit Fahrer auf den Auftrag, doppelt nur nach einer Meldung', async () => {
  concert = await order('Konzert im Park', 20, 22);
  await chef.getByRole('link', { name: 'Fahrzeug buchen' }).click();
  await expect(chef.getByText('UVV-Prüfung war am')).toBeVisible();
  await chef.getByRole('button', { name: 'Buchen', exact: true }).click();
  const driver = chef.getByLabel('Fahrer für Crafter 1');
  await driver.selectOption({ index: 1 });
  await expect(chef.getByText('Gespeichert')).toBeVisible();
  const name = await driver.locator('option:checked').innerText();
  await chef.getByRole('link', { name: 'Fertig' }).click();
  await expect(section(chef, 'Fahrzeuge').getByText(name)).toBeVisible();
  // Auch ohne Material lässt sich der Auftrag fest buchen.
  await chef.getByRole('button', { name: 'Fest buchen' }).click();
  await expect(chef.getByText('Fest gebucht', { exact: true })).toBeVisible();
  await chef.goto(`${concert}/packliste`);
  await expect(chef.getByText(`AB-C 123, Fahrer: ${name}`)).toBeVisible();

  const second = await order('Stadtfest', 22, 23);
  await chef.goto(`${second}/fahrzeuge`);
  await expect(chef.getByText('Gebucht für Konzert im Park')).toBeVisible();
  await chef.getByRole('button', { name: 'Buchen', exact: true }).click();
  await expect(chef.getByText('ist es nicht frei')).toBeVisible();
  await chef.getByRole('button', { name: 'Trotzdem buchen' }).click();
  await expect(chef.getByRole('button', { name: 'Herunternehmen' })).toBeVisible();
  await chef.goto('/auftraege/engpaesse');
  await expect(chef.getByText('Das Fahrzeug ist doppelt gebucht')).toBeVisible();
  await chef.goto(`${second}/fahrzeuge`);
  await chef.getByRole('button', { name: 'Herunternehmen' }).click();
  await expect(chef.getByRole('button', { name: 'Buchen', exact: true })).toBeVisible();
});

test('der Techniker sieht Fahrzeug und gültige Prüfung, aber keinen Fuhrpark', async () => {
  await chef.goto(`${concert}/personal`);
  await chef
    .getByRole('listitem')
    .filter({ hasText: 'Jo Techniker' })
    .getByRole('button', { name: 'Einplanen' })
    .click();
  await expect(chef.getByLabel('Aufgabe von Jo Techniker')).toBeVisible();
  await technician.goto(concert);
  await expect(section(technician, 'Fahrzeuge').getByText('Crafter 1')).toBeVisible();
  await expect(technician.getByRole('link', { name: 'Crafter 1', exact: true })).toHaveCount(0);
  await technician.goto(mixer);
  await technician.getByRole('link', { name: /SQ-1/ }).click();
  await expect(technician.getByText('Elektrische Prüfung gültig bis')).toBeVisible();
  await expect(technician.getByRole('heading', { name: 'Fristen' })).toHaveCount(0);
  await expect(technician.getByRole('link', { name: 'Fristen' })).toHaveCount(0);
  for (const path of [van, '/fuhrpark', '/fristen']) {
    await technician.goto(path);
    await expect(technician.getByText('Crafter 1')).toHaveCount(0);
  }
});

test('nichts ragt seitlich heraus, und Datumsfelder sind so hoch wie andere Felder', async ({
  browser,
}) => {
  await chef.goto(van);
  const check = section(chef, 'Fristen').getByRole('link', { name: 'UVV-Prüfung erledigen' });
  const checkVan = (await check.getAttribute('href'))!;
  await chef.goto(mixer);
  const checkAll = (await section(chef, 'Fristen')
    .getByRole('link', { name: /erledigen/ })
    .getAttribute('href'))!;
  const context = await browser.newContext();
  await context.addCookies(await chef.context().cookies());
  const page = await context.newPage();
  for (const width of [320, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/mehr', '/fuhrpark', '/fuhrpark/neu', van, `${van}/bearbeiten`]
      .concat(['/fristen', '/fristen/neu', `/fristen/neu?fahrzeug=${van.split('/').at(-1)}`])
      .concat([checkVan, checkVan.replace('/erledigen', ''), checkAll])
      .concat([mixer, concert, `${concert}/fahrzeuge`, `${concert}/packliste`])) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect([width, path, overflow]).toEqual([width, path, 0]);
    }
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(checkVan);
  for (const label of ['Geprüft am', 'Nächster Termin']) {
    const box = await page.getByLabel(label).boundingBox();
    expect(box!.height).toBe(44);
    expect(box!.width).toBeLessThanOrEqual(208);
  }
  await context.close();
});

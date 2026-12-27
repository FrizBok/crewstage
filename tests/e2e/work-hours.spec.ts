import { devices, expect, type Page, test } from '@playwright/test';

/* Personal und Stunden. Braucht Firma, Chef und Techniker Jo aus first-day.spec.ts. */

const password = 'Traverse und Käse 42';
const pdf = {
  name: 'Schein.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.7 Schein'),
};

test.describe.configure({ mode: 'serial' });

let chef: Page;
let technician: Page;
let person: string;
let trip: string;

const isoDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
const inDays = (count: number) => isoDay.format(Date.now() + count * 86_400_000);
const pathOf = (page: Page) => new URL(page.url()).pathname;
const section = (page: Page, title: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const row = (page: Page, text: string) => page.getByRole('listitem').filter({ hasText: text });

async function login(page: Page, email: string) {
  await page.goto('/anmelden');
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Heute', exact: true })).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  chef = await browser.newPage();
  await login(chef, process.env.E2E_EMAIL!);
  const { viewport, userAgent, isMobile, hasTouch } = devices['Pixel 7'];
  const phone = await browser.newContext({ viewport, userAgent, isMobile, hasTouch });
  technician = await phone.newPage();
  await login(technician, 'jo@example.com');
});

test('ohne Anmeldung sind Personal und Stunden zu', async ({ page }) => {
  for (const path of ['/personal', '/stunden', '/stunden/freigeben', '/stunden/abwesend']) {
    await page.goto(path);
    await expect(page).toHaveURL('/anmelden');
  }
  const id = '00000000-0000-7000-8000-000000000000';
  expect((await page.request.get(`/api/datei/qualifikation/${id}`)).status()).toBe(401);
});

test('der Chef trägt Personalangaben und eine Qualifikation mit Nachweis ein', async () => {
  await chef.goto('/personal');
  await chef.getByRole('link', { name: /Jo Techniker/ }).click();
  await expect(chef.getByRole('heading', { name: 'Jo Techniker' })).toBeVisible();
  person = pathOf(chef);
  await chef.getByRole('link', { name: 'Bearbeiten' }).click();
  await chef.getByLabel('Beschäftigung').selectOption('Aushilfe');
  await chef.getByLabel('Satz in Euro').fill('viel');
  await chef.getByRole('checkbox', { name: 'BE', exact: true }).check();
  await chef.getByRole('button', { name: 'Speichern' }).click();
  // Nach einem Fehler steht alles noch da.
  await expect(chef.locator('.cs-field__error')).toBeVisible();
  await expect(chef.getByRole('checkbox', { name: 'BE', exact: true })).toBeChecked();
  await chef.getByLabel('Satz in Euro').fill('350');
  await chef.getByLabel('Je', { exact: true }).selectOption('Tag');
  await chef.getByRole('button', { name: 'Speichern' }).click();
  await expect(chef).toHaveURL(person);
  await expect(chef.getByText('350,00 € je Tag')).toBeVisible();
  await expect(chef.getByText('Aushilfe')).toBeVisible();

  await chef.locator('input[type=file]').setInputFiles(pdf);
  await chef.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(chef.getByText('Trag ein, was es ist.')).toBeVisible();
  await chef.getByLabel('Qualifikation', { exact: true }).fill('Höhenarbeit');
  await chef.getByLabel('Gültig bis (freiwillig)').fill(inDays(30));
  await chef.getByRole('button', { name: 'Eintragen', exact: true }).click();
  const list = section(chef, 'Qualifikationen');
  await expect(list.getByText('Höhenarbeit', { exact: true })).toBeVisible();
  const proof = await list.getByRole('link', { name: /Nachweis ansehen/ }).getAttribute('href');
  expect((await chef.request.get(proof!)).status()).toBe(200);
  expect((await technician.request.get(proof!)).status()).toBe(401);

  // Läuft in 30 Tagen ab, also steht es schon auf „Heute“ und unter den Fristen.
  await chef.goto('/fristen?bereich=personal');
  await chef.getByRole('link', { name: 'Höhenarbeit erledigen: Jo Techniker' }).click();
  await chef.getByRole('button', { name: 'Verlängern' }).click();
  await expect(chef.getByText('Trag ein, bis wann es jetzt gilt.')).toBeVisible();
  await chef.getByLabel('Gültig bis').fill(inDays(400));
  await chef.getByRole('button', { name: 'Verlängern' }).click();
  await expect(chef).toHaveURL('/fristen');
  await chef.goto(person);
  await expect(section(chef, 'Nachweise').getByText('Höhenarbeit', { exact: true })).toBeVisible();
});

test('Jo stempelt am Handy, macht Pause und Feierabend', async () => {
  await technician.goto('/');
  const clock = technician.getByRole('region', { name: 'Meine Uhr' });
  await expect(clock.getByRole('link', { name: 'Meine Stunden' })).toBeVisible();
  await clock.getByRole('button', { name: 'Arbeit beginnen' }).click();
  await expect(clock.getByText(/^Seit /)).toBeVisible();
  await clock.getByRole('button', { name: 'Pause' }).click();
  await expect(clock.getByText(/^Pause seit /)).toBeVisible();
  await clock.getByRole('button', { name: 'Weiter' }).click();
  await expect(clock.getByRole('button', { name: 'Pause' })).toBeVisible();
  // Unter einer Minute bleibt nichts stehen.
  await clock.getByRole('button', { name: 'Feierabend' }).click();
  await expect(clock.getByRole('button', { name: 'Arbeit beginnen' })).toBeVisible();
});

test('Jo trägt Stunden nach, und Überschneidungen fallen auf', async () => {
  await technician.goto('/stunden');
  const form = section(technician, 'Nachtragen');
  await form.getByLabel('Tag').fill(inDays(-1));
  await form.getByLabel('Beginn').fill('08:00');
  await form.getByLabel('Ende').fill('18:45');
  await form.getByLabel('Pause (Min.)').fill('10');
  await form.getByLabel('Notiz (freiwillig)').fill('Aufbau Halle');
  await form.getByRole('button', { name: 'Eintragen' }).click();
  await expect(form.getByText('Eingetragen')).toBeVisible();
  await form.getByLabel('Tag').fill(inDays(-1));
  await form.getByLabel('Beginn').fill('18:00');
  await form.getByLabel('Ende').fill('19:00');
  await form.getByRole('button', { name: 'Eintragen' }).click();
  await expect(form.locator('.cs-field__error')).toBeVisible();

  await technician.goto(`/stunden?monat=${inDays(-1).slice(0, 7)}`);
  const entry = technician.getByRole('row').filter({ hasText: 'Aufbau Halle' });
  await expect(entry.getByText('10:35 Std.')).toBeVisible();
  await expect(entry.getByText('Pause zu kurz')).toBeVisible();
  await expect(entry.getByText('Mehr als 10 Stunden')).toBeVisible();
});

test('das Büro gibt frei, danach ist der Eintrag gesperrt', async () => {
  await chef.goto('/');
  await chef.getByRole('link', { name: 'Freigeben' }).click();
  await expect(chef).toHaveURL('/stunden/freigeben');
  const jo = section(chef, 'Jo Techniker');
  await expect(jo.getByText('Aufbau Halle')).toBeVisible();
  await jo.getByRole('checkbox').uncheck();
  await expect(jo.getByRole('button')).toHaveCount(0);
  await jo.getByRole('checkbox').check();
  await jo.getByRole('button', { name: '1 Eintrag freigeben' }).click();
  await expect(chef.getByText('Alles freigegeben')).toBeVisible();

  const month = inDays(-1).slice(0, 7);
  await technician.goto(`/stunden?monat=${month}`);
  await technician.getByRole('link', { name: /Aufbau Halle/ }).click();
  await expect(technician.getByText(/Freigegebene Stunden sind gesperrt/)).toBeVisible();
  await expect(technician.getByRole('button', { name: 'Speichern' })).toHaveCount(0);

  await chef.goto(`/stunden/uebersicht?monat=${month}`);
  await expect(chef.getByRole('row', { name: /Jo Techniker/ })).toContainText('10:35 Std.');
  await chef.getByRole('link', { name: /Jo Techniker/ }).click();
  await chef.getByRole('link', { name: /,/ }).filter({ hasNotText: 'Übersicht' }).last().click();
  await chef.getByRole('button', { name: 'Freigabe zurücknehmen' }).click();
  await expect(chef.getByRole('button', { name: 'Speichern' })).toBeVisible();
});

test('wer Urlaub beantragt und eingeplant ist, fällt beim Entscheiden auf', async () => {
  await chef.goto('/auftraege/neu');
  await chef.getByLabel('Name', { exact: true }).fill('Messe Halle 4');
  await chef.getByLabel('Abfahrt, Datum').fill(inDays(61));
  await chef.getByLabel('Rückkehr, Datum').fill(inDays(62));
  await chef.getByRole('button', { name: 'Auftrag anlegen' }).click();
  await chef.getByRole('link', { name: 'Personal einplanen' }).click();
  trip = pathOf(chef).replace(/\/personal$/, '');
  await row(chef, 'Jo Techniker').getByRole('button', { name: 'Einplanen' }).click();
  await chef.getByLabel('Aufgabe von Jo Techniker').fill('Licht');
  await row(chef, 'Jo Techniker').getByRole('button', { name: 'Speichern' }).click();
  await expect(chef.getByText('Gespeichert')).toBeVisible();
  await expect(chef.getByLabel('Aufgabe von Jo Techniker')).toHaveValue('Licht');

  await technician.goto('/stunden/abwesend');
  await technician.getByLabel('Erster Tag').fill(inDays(60));
  await technician.getByLabel('Letzter Tag').fill(inDays(64));
  await technician.getByRole('button', { name: 'Beantragen' }).click();
  await expect(technician.getByText('Beantragt', { exact: true })).toBeVisible();

  await chef.goto('/stunden/freigeben');
  await expect(section(chef, 'Anträge').getByText('Messe Halle 4')).toBeVisible();
  await chef.getByRole('button', { name: 'Genehmigen' }).click();
  await expect(chef.getByRole('heading', { name: 'Anträge' })).toHaveCount(0);

  await chef.goto(trip);
  await expect(chef.getByText('Jemand vom Personal ist nicht frei')).toBeVisible();
  await expect(section(chef, 'Personal').getByText('Licht')).toBeVisible();
  await chef.goto(`${trip}/personal`);
  await expect(row(chef, 'Jo Techniker').getByText('Abwesend, Urlaub')).toBeVisible();
  await row(chef, 'Jo Techniker').getByRole('button', { name: 'Herunternehmen' }).click();
  await row(chef, 'Jo Techniker').getByRole('button', { name: 'Einplanen' }).click();
  await expect(chef.getByText('geht es nicht')).toBeVisible();
  await expect(chef.getByLabel('Aufgabe von Jo Techniker')).toHaveCount(0);

  await technician.reload();
  await expect(technician.getByText(/Genehmigt von/)).toBeVisible();
});

test('Ablehnen geht mit Grund, und eigene Anträge lassen sich zurückziehen', async () => {
  for (const from of [90, 100]) {
    await technician.goto('/stunden/abwesend');
    await technician.getByLabel('Erster Tag').fill(inDays(from));
    await technician.getByLabel('Letzter Tag').fill(inDays(from + 2));
    await technician.getByRole('button', { name: 'Beantragen' }).click();
    await expect(technician.getByText('Gespeichert')).toBeVisible();
  }
  await technician.getByRole('button', { name: 'Zurückziehen' }).first().click();
  await technician.getByRole('dialog').getByRole('button', { name: 'Zurückziehen' }).click();
  await expect(technician.getByText('Beantragt', { exact: true })).toHaveCount(1);

  await chef.goto('/stunden/freigeben');
  await chef.getByRole('button', { name: 'Ablehnen' }).click();
  await chef.getByLabel('Grund (freiwillig)').fill('Da ist Messe');
  await chef.getByRole('dialog').getByRole('button', { name: 'Ablehnen' }).click();
  await expect(chef.getByRole('heading', { name: 'Anträge' })).toHaveCount(0);
  await technician.reload();
  await expect(technician.getByText('Da ist Messe')).toBeVisible();
});

test('der Techniker kommt nicht an Personal, Freigabe und Übersicht', async () => {
  for (const path of [person, '/personal', '/stunden/freigeben', '/stunden/uebersicht']) {
    expect((await technician.goto(path))!.status()).toBe(404);
  }
});

test('nichts ragt am Handy heraus, und Uhrzeiten sind normal groß', async ({ browser }) => {
  const small = await browser.newContext({ viewport: { width: 320, height: 640 } });
  const page = await small.newPage();
  await small.addCookies(await chef.context().cookies());
  for (const path of ['/', '/personal', person, `${person}/bearbeiten`, `${trip}/personal`]
    .concat(['/stunden', '/stunden/abwesend', '/stunden/freigeben', '/stunden/uebersicht'])
    .concat([person.replace('/personal/', '/stunden/person/')])) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect([path, overflow]).toEqual([path, 0]);
  }
  await page.goto('/stunden');
  for (const label of ['Tag', 'Beginn', 'Ende']) {
    const box = await page.getByLabel(label, { exact: true }).boundingBox();
    expect(box!.height).toBe(44);
    expect(box!.width).toBeLessThanOrEqual(208);
  }
  await small.close();
});

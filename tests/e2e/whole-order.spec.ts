import { devices, expect, type Page, test } from '@playwright/test';

/* Ein Auftrag von der Buchung bis zur Rückgabe. Braucht Firma, Chef und Techniker Jo aus first-day.spec.ts. */

const password = 'Traverse und Käse 42';

test.describe.configure({ mode: 'serial' });

let chef: Page;
let technician: Page;
/** Adresse des Auftrags, der alles durchläuft. */
let gala: string;

const isoDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
const inDays = (count: number) => isoDay.format(Date.now() + count * 86_400_000);

async function login(page: Page, email: string) {
  await page.goto('/anmelden');
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Heute', exact: true })).toBeVisible();
}

/** Zeile auf der Packliste, bei der Rücknahme oder beim Buchen. */
const row = (page: Page, name: string) =>
  page.locator('.app-book > li, .app-pack > li').filter({ hasText: name });

const scan = async (text: string) => {
  await chef.getByLabel('Nummer oder Handscanner').fill(text);
  await chef.getByLabel('Nummer oder Handscanner').press('Enter');
};

test.beforeAll(async ({ browser }) => {
  chef = await browser.newPage();
  await login(chef, process.env.E2E_EMAIL!);
  const { viewport, userAgent, isMobile, hasTouch } = devices['Pixel 7'];
  const phone = await browser.newContext({ viewport, userAgent, isMobile, hasTouch });
  technician = await phone.newPage();
  await login(technician, 'jo@example.com');

  await chef.goto('/lager/neu');
  await chef.getByLabel('Bezeichnung').fill('Ayrton Diablo');
  await chef.getByLabel('Miete pro Tag').fill('50,00');
  await chef.getByLabel('Seriennummern').fill('AD-1\nAD-2\nAD-3\nAD-4');
  await chef.getByRole('button', { name: 'Material anlegen' }).click();
  await expect(chef.getByText('Ayrton Diablo angelegt')).toBeVisible();
  await chef.getByRole('radio', { name: /Als Menge/ }).check();
  await chef.getByLabel('Bezeichnung').fill('Schäkel 2 t');
  await chef.getByLabel('Stückzahl', { exact: true }).fill('20');
  await chef.getByRole('button', { name: 'Material anlegen' }).click();
  await expect(chef.getByText('Schäkel 2 t angelegt')).toBeVisible();
});

test('ohne Anmeldung sind die Aufträge zu', async ({ page }) => {
  for (const path of ['/auftraege', '/auftraege/neu', '/auftraege/kunden', '/lager/frei']) {
    await page.goto(path);
    await expect(page).toHaveURL('/anmelden');
  }
});

test('ein Auftrag entsteht mit neuem Kunden, und ein falsches Ende fällt auf', async () => {
  await chef.goto('/auftraege');
  await chef.getByRole('link', { name: 'Auftrag anlegen' }).click();
  await chef.getByLabel('Name', { exact: true }).fill('Gala im Kurhaus');
  await chef.getByLabel('Abfahrt, Datum').fill(inDays(1));
  // Das Ende zieht mit und liegt nie vor dem Anfang.
  await expect(chef.getByLabel('Rückkehr, Datum')).toHaveValue(inDays(1));
  await chef.getByLabel('Rückkehr, Uhrzeit').fill('06:00');
  await chef.getByLabel('Kunde', { exact: true }).selectOption('Neuer Kunde …');
  await chef.getByLabel('Name des neuen Kunden').fill('Kurhaus Betriebe');
  await chef.getByRole('button', { name: 'Auftrag anlegen' }).click();
  await expect(chef.getByText('Wähl eine spätere Uhrzeit.')).toBeVisible();
  await expect(chef.getByLabel('Name des neuen Kunden')).toHaveValue('Kurhaus Betriebe');

  await chef.getByLabel('Abfahrt, Datum').fill(inDays(0));
  await chef.getByLabel('Rückkehr, Datum').fill(inDays(2));
  await chef.getByRole('button', { name: 'Auftrag anlegen' }).click();
  await expect(chef.getByRole('heading', { name: 'Gala im Kurhaus' })).toBeVisible();
  await expect(chef.getByText('Vorgemerkt')).toBeVisible();
  await expect(chef.getByText('3 Tage')).toBeVisible();
  await expect(chef.getByRole('link', { name: 'Kurhaus Betriebe' })).toBeVisible();
  gala = new URL(chef.url()).pathname;
});

test('Material wird gebucht, und die Miete steht am Auftrag', async () => {
  await chef.getByRole('link', { name: 'Material buchen' }).click();
  await chef.getByLabel('Material suchen').fill('diablo');
  await expect(row(chef, 'Schäkel 2 t')).toHaveCount(0);
  const lamp = row(chef, 'Ayrton Diablo');
  await expect(lamp.getByText('4 von 4 frei')).toBeVisible();
  await lamp.getByLabel('Stückzahl').fill('drei');
  await lamp.getByRole('button', { name: 'Buchen' }).click();
  await expect(lamp.locator('.cs-field__error')).toBeVisible();
  await lamp.getByLabel('Stückzahl').fill('3');
  await lamp.getByRole('button', { name: 'Buchen' }).click();
  await expect(lamp.getByRole('button', { name: 'Ändern' })).toBeVisible();
  await expect(lamp.getByLabel('Stückzahl')).toHaveValue('3');

  await chef.getByLabel('Material suchen').fill('schäkel');
  await row(chef, 'Schäkel 2 t').getByLabel('Stückzahl').fill('12');
  await row(chef, 'Schäkel 2 t').getByRole('button', { name: 'Buchen' }).click();
  await expect(row(chef, 'Schäkel 2 t').getByRole('button', { name: 'Ändern' })).toBeVisible();
  await chef.getByRole('link', { name: 'Fertig' }).click();
  // 3 Stück, 3 Tage zu je 50 Euro
  await expect(chef.getByRole('cell', { name: '450,00 €' }).first()).toBeVisible();
  await expect(chef.getByRole('row', { name: 'Umsatzsteuer 19 %' })).toContainText('85,50 €');
  await expect(chef.getByRole('row', { name: 'Gesamt, brutto' })).toContainText('535,50 €');
  await chef.getByRole('button', { name: 'Fest buchen' }).click();
  await expect(chef.getByText('Fest gebucht').first()).toBeVisible();
});

test('als Kleinunternehmer fällt die Umsatzsteuer weg, die Preise bleiben gleich', async () => {
  const choose = async (taxation: string) => {
    await chef.goto('/einstellungen/firma');
    await chef.getByLabel('Besteuerung').selectOption({ label: taxation });
    await chef.getByRole('button', { name: 'Speichern' }).click();
    await expect(chef.getByText('Gespeichert')).toBeVisible();
    await expect(chef.getByLabel('Besteuerung').locator('option:checked')).toHaveText(taxation);
  };
  await choose('Kleinunternehmerregelung (0 %)');
  await chef.goto(gala);
  await expect(chef.getByRole('row', { name: 'Endpreis ohne Umsatzsteuer' })).toContainText(
    '450,00 €',
  );
  await expect(chef.getByText('19 %')).toHaveCount(0);
  await chef.getByRole('link', { name: /Ayrton Diablo/ }).click();
  await expect(chef.getByLabel('Miete pro Tag, Endpreis')).toHaveValue('50,00');

  await choose('Normale Besteuerung (19 %)');
  await chef.goto('/lager/neu');
  await expect(chef.getByLabel('Miete pro Tag, netto')).toBeVisible();
});

test('zu viel gebucht ergibt eine Meldung und geht trotzdem', async () => {
  await chef.goto('/auftraege/neu');
  await chef.getByRole('radio', { name: /Verleih/ }).check();
  await chef.getByLabel('Name', { exact: true }).fill('Verleih an die Schule');
  await chef.getByLabel('Abholung, Datum').fill(inDays(1));
  await chef.getByLabel('Rückgabe, Datum').fill(inDays(1));
  await chef.getByRole('button', { name: 'Auftrag anlegen' }).click();
  await chef.getByRole('link', { name: 'Material buchen' }).click();
  await chef.getByLabel('Material suchen').fill('diablo');
  const lamp = row(chef, 'Ayrton Diablo');
  await expect(lamp.getByText('1 von 4 frei')).toBeVisible();
  await lamp.getByLabel('Stückzahl').fill('2');
  await lamp.getByRole('button', { name: 'Buchen' }).click();
  await expect(lamp.getByText('fehlt dann 1')).toBeVisible();
  await expect(chef.getByText('Der Bestand ist überzogen')).toHaveCount(0);
  await lamp.getByRole('button', { name: 'Trotzdem buchen' }).click();
  await expect(chef.getByText('Der Bestand ist überzogen')).toBeVisible();
  await expect(lamp.getByRole('button', { name: 'Trotzdem buchen' })).toHaveCount(0);

  await chef.goto('/auftraege/engpaesse');
  await expect(chef.getByRole('heading', { name: 'Ayrton Diablo' })).toBeVisible();
  await expect(chef.getByRole('link', { name: /Gala im Kurhaus/ })).toBeVisible();
  await expect(chef.getByRole('link', { name: /Verleih an die Schule.*Vorgemerkt/ })).toBeVisible();

  await chef.goto('/lager/frei?suche=diablo');
  const days = chef.getByRole('row', { name: /Ayrton Diablo/ }).getByRole('cell');
  await expect(days.nth(0)).toHaveText('1');
  await expect(days.nth(1)).toHaveText('−1');
  await expect(days.nth(2)).toHaveText('1');
  await expect(days.nth(3)).toHaveText('4');
  await chef.getByRole('link', { name: 'Eine Woche weiter' }).click();
  await expect(days.nth(0)).toHaveText('4');
});

test('der Techniker sieht nur, wofür er fest eingeplant ist, ohne Preise und Knöpfe', async () => {
  await technician.goto('/auftraege');
  await expect(technician.getByText('Noch keine Aufträge')).toBeVisible();
  await chef.goto(`${gala}/personal`);
  await row(chef, 'Jo Techniker').getByRole('button', { name: 'Einplanen' }).click();
  await expect(chef.getByLabel('Aufgabe von Jo Techniker')).toBeVisible();

  await technician.goto('/');
  await technician.getByRole('link', { name: /Gala im Kurhaus/ }).click();
  await expect(technician.getByRole('heading', { name: 'Gala im Kurhaus' })).toBeVisible();
  await expect(technician.getByText(/€|Miete/)).toHaveCount(0);
  await expect(technician.getByRole('button')).toHaveCount(0);
  await technician.getByRole('link', { name: 'Packliste' }).click();
  await expect(row(technician, 'Ayrton Diablo').getByText('0 von 3')).toBeVisible();
  await expect(technician.getByLabel('Nummer oder Handscanner')).toHaveCount(0);

  await technician.goto('/auftraege');
  await expect(technician.getByText('Gala im Kurhaus')).toBeVisible();
  await expect(technician.getByText('Verleih an die Schule')).toHaveCount(0);
  for (const path of ['neu', 'engpaesse', 'kunden', `${gala.split('/').at(-1)}/material`].concat(
    `${gala.split('/').at(-1)}/personal`,
  )) {
    await technician.goto(`/auftraege/${path}`);
    await expect(
      technician.getByRole('heading', { name: 'Diese Seite gibt es nicht' }),
    ).toBeVisible();
  }
});

test('beim Laden zählt jeder Scan, und was nicht gebucht ist, fragt nach', async () => {
  await chef.goto(gala);
  await chef.getByRole('link', { name: 'Laden' }).click();
  const lamps = row(chef, 'Ayrton Diablo');
  for (const number of [1, 2, 3]) {
    await scan(`AD-${number}`);
    await expect(lamps.getByText(`${number} von 3`)).toBeVisible();
    await expect(chef.getByLabel('Nummer oder Handscanner')).toHaveValue('');
  }
  await scan('AD-2');
  await expect(chef.getByText('ist schon geladen')).toBeVisible();
  await scan('AD-4');
  await expect(chef.getByText('wäre eins zu viel')).toBeVisible();
  await expect(lamps.getByText('3 von 3')).toBeVisible();
  await chef.getByRole('button', { name: 'Trotzdem laden' }).click();
  await expect(lamps.getByText('4 von 4')).toBeVisible();
  await lamps.locator('summary').click();
  await lamps.getByRole('button', { name: 'Wieder ausladen' }).last().click();
  await expect(lamps.getByText('3 von 3')).toBeVisible();

  const shackles = row(chef, 'Schäkel 2 t');
  await shackles.getByLabel('Stückzahl').fill('8');
  await shackles.getByRole('button', { name: 'Laden' }).click();
  await expect(shackles.getByText('8 von 12')).toBeVisible();
  await expect(shackles.getByLabel('Stückzahl')).toHaveValue('4');
  await shackles.getByRole('button', { name: 'Laden' }).click();
  await expect(chef.getByText('Alles ist geladen')).toBeVisible();
});

test('gedruckt bleibt von der Packliste nur die Liste zum Abhaken', async () => {
  await chef.emulateMedia({ media: 'print' });
  await expect(chef.getByRole('heading', { name: 'Packliste Gala im Kurhaus' })).toBeVisible();
  await expect(chef.locator('.app-box').first()).toBeVisible();
  await expect(chef.getByLabel('Nummer oder Handscanner')).toBeHidden();
  await expect(chef.getByRole('navigation').first()).toBeHidden();
  await chef.emulateMedia({ media: null });
});

test('bei der Rücknahme fällt auf, was fehlt, defekt oder verloren ist', async () => {
  await chef.goto(gala);
  await expect(chef.getByText('Unterwegs')).toBeVisible();
  await chef.getByRole('link', { name: 'Zurücknehmen' }).click();
  await scan('AD-1');
  await expect(chef.getByText(/Ayrton Diablo, Nr\. \d+ zurück/)).toBeVisible();
  await chef.getByRole('button', { name: 'Defekt melden' }).click();
  await chef.getByRole('button', { name: 'Defekt melden' }).click();
  await expect(chef.getByText('Schreib kurz, was kaputt')).toBeVisible();
  await chef.getByLabel(/^Was ist an Ayrton Diablo/).fill('Pan klemmt');
  await chef.getByRole('button', { name: 'Defekt melden' }).click();
  await expect(chef.getByText('Defekt gemeldet')).toBeVisible();
  await scan('AD-4');
  await expect(chef.getByText('war auf diesem Auftrag nicht geladen')).toBeVisible();

  const lamps = row(chef, 'Ayrton Diablo');
  await lamps.getByRole('button', { name: 'Verloren' }).first().click();
  await chef.getByRole('button', { name: 'Ausbuchen' }).click();
  await expect(lamps.getByText('1 verloren')).toBeVisible();

  const shackles = row(chef, 'Schäkel 2 t');
  await shackles.getByLabel('Stückzahl').fill('13');
  await shackles.getByRole('button', { name: 'Zurück', exact: true }).click();
  await expect(shackles.getByText('Davon sind nur 12 Stück unterwegs.')).toBeVisible();
  await shackles.getByLabel('Stückzahl').fill('10');
  await shackles.getByRole('button', { name: 'Zurück', exact: true }).click();
  await expect(shackles.getByText('10 von 12')).toBeVisible();

  await chef.getByRole('button', { name: 'Ohne Scannen: Alles ist zurück' }).click();
  await chef.getByRole('dialog').getByRole('button', { name: 'Alles ist zurück' }).click();
  await expect(chef.getByText('Von diesem Auftrag ist nichts mehr weg')).toBeVisible();
  await chef.getByRole('link', { name: 'Zum Auftrag' }).click();
  await expect(chef.getByText('Zurück', { exact: true })).toBeVisible();
  await expect(chef.getByRole('link', { name: /Pan klemmt/ })).toBeVisible();

  // Von vier sind eins defekt und eins verloren.
  await chef.goto('/lager/frei?suche=diablo');
  await expect(chef.getByText('2 einsatzbereit')).toBeVisible();
});

test('nichts ragt seitlich heraus, und Datum und Uhrzeit sind so hoch wie andere Felder', async ({
  browser,
}) => {
  await chef.goto('/auftraege/kunden');
  const customer = await chef.getByRole('link', { name: /Kurhaus Betriebe/ }).getAttribute('href');
  const context = await browser.newContext();
  await context.addCookies(await chef.context().cookies());
  const page = await context.newPage();
  for (const width of [320, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/auftraege', '/auftraege/neu', '/auftraege/engpaesse', '/lager/frei']
      .concat(['/auftraege/kunden', '/auftraege/kunden/neu', customer!, gala])
      .concat(['bearbeiten', 'material', 'packliste', 'ruecknahme'].map((p) => `${gala}/${p}`))) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect([width, path, overflow]).toEqual([width, path, 0]);
    }
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/auftraege/neu');
  const date = await page.getByLabel('Abfahrt, Datum').boundingBox();
  const time = await page.getByLabel('Abfahrt, Uhrzeit').boundingBox();
  expect([date!.height, time!.height]).toEqual([44, 44]);
  expect(time!.y).toBe(date!.y);
  expect(time!.x + time!.width).toBeLessThanOrEqual(304);
  await context.close();
});

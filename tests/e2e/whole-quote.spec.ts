import { devices, expect, type Page, test } from '@playwright/test';

/* Vom Auftrag zum Angebot im eigenen Design, bis zu Auftragsbestätigung und Lieferschein. Braucht Firma
   und Chef aus first-day.spec.ts und das Material aus whole-order.spec.ts. */

const password = 'Traverse und Käse 42';

test.describe.configure({ mode: 'serial' });

let chef: Page;
/** Adressen von Auftrag und Angebot. */
let order: string;
let quote: string;

const isoDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
const inDays = (count: number) => isoDay.format(Date.now() + count * 86_400_000);

const paper = () => chef.locator('.doc-paper');

test.beforeAll(async ({ browser }) => {
  chef = await browser.newPage();
  await chef.goto('/anmelden');
  await chef.getByLabel('E-Mail').fill(process.env.E2E_EMAIL!);
  await chef.getByLabel('Passwort', { exact: true }).fill(password);
  await chef.getByRole('button', { name: 'Anmelden' }).click();
  await expect(chef.getByRole('heading', { name: 'Heute', exact: true })).toBeVisible();

  await chef.goto('/auftraege/neu');
  await chef.getByLabel('Name', { exact: true }).fill('Stadtfest');
  await chef.getByLabel('Abfahrt, Datum').fill(inDays(40));
  await chef.getByLabel('Rückkehr, Datum').fill(inDays(41));
  await chef.getByLabel('Kunde', { exact: true }).selectOption('Neuer Kunde …');
  await chef.getByLabel('Name des neuen Kunden').fill('Stadt Musterheim');
  await chef.getByRole('button', { name: 'Auftrag anlegen' }).click();
  await expect(chef.getByRole('heading', { name: 'Stadtfest' })).toBeVisible();
  order = new URL(chef.url()).pathname;
  await chef.goto(`${order}/material?suche=diablo`);
  const lamp = chef.locator('.app-book > li').filter({ hasText: 'Ayrton Diablo' });
  await lamp.getByLabel('Stückzahl').fill('2');
  await lamp.getByRole('button', { name: 'Buchen' }).click();
  await expect(lamp.getByRole('button', { name: 'Ändern' })).toBeVisible();
});

test('ohne Anmeldung sind Belege und PDF zu', async ({ page }) => {
  for (const path of ['/angebote', '/angebote/vorlagen', '/einstellungen/belege']) {
    await page.goto(path);
    await expect(page).toHaveURL('/anmelden');
  }
  const pdf = `/api/belege/${crypto.randomUUID()}/pdf`;
  expect((await page.request.get(pdf)).status()).toBe(401);
  expect((await page.request.post('/api/belege/vorschau', { data: {} })).status()).toBe(401);
});

test('der Chef trägt Firmenangaben ein und eine Leistung in die Preisliste', async () => {
  await chef.goto('/einstellungen/belege');
  await chef.getByLabel('Inhaber oder Geschäftsführung').fill('Geschäftsführung: Kim Probe');
  await chef.getByLabel('IBAN').fill('DE00 1234');
  await chef.getByRole('button', { name: 'Speichern' }).first().click();
  await expect(chef.getByLabel('IBAN')).toHaveAttribute('aria-invalid', 'true');
  await chef.getByLabel('IBAN').fill('DE89 3704 0044 0532 0130 00');
  await chef.getByRole('button', { name: 'Speichern' }).first().click();
  await expect(chef.getByText('Gespeichert', { exact: true })).toBeVisible();

  await chef.goto('/angebote');
  await chef.getByRole('link', { name: 'Preisliste' }).click();
  await chef.getByRole('link', { name: 'Leistung anlegen' }).first().click();
  await chef.getByLabel('Name', { exact: true }).fill('Techniker');
  await chef.getByLabel('Einheit').selectOption('Tag');
  await chef.getByLabel('Preis in Euro').fill('320');
  await chef.getByRole('button', { name: 'Leistung anlegen' }).click();
  await expect(chef.getByRole('link', { name: /Techniker/ })).toBeVisible();
});

test('eine Vorlage bekommt Farbe und Texte, die Vorschau zeigt es gleich', async () => {
  await chef.goto('/angebote/vorlagen');
  await chef.getByRole('link', { name: 'Vorlage anlegen' }).click();
  await expect(paper().getByText('Angebot').first()).toBeVisible();
  await chef.getByLabel('Name der Vorlage').fill('Unser Design');
  await chef.getByLabel('Farbe als Code', { exact: true }).fill('#a3264b');
  await expect(paper().locator('[fill="#a3264b"]').first()).toBeVisible();
  await chef.getByLabel('Einleitung, Angebot').fill('{anrede}\n\nhier kommt unser Vorschlag.');
  await expect(paper().getByText('hier kommt unser Vorschlag.')).toBeVisible();
  await chef.getByLabel('Standard für neue Belege').check();
  await chef.getByRole('button', { name: 'Speichern' }).click();
  await expect(chef.getByRole('heading', { name: 'Unser Design' })).toBeVisible();
  await chef.reload();
  await expect(chef.getByLabel('Farbe als Code', { exact: true })).toHaveValue('#a3264b');
});

test('aus dem Auftrag wird ein Angebot mit Material, Leistung und Rabatt', async () => {
  await chef.goto(order);
  await chef.getByRole('button', { name: 'Angebot', exact: true }).click();
  await expect(chef.getByRole('heading', { name: /^Angebot/ })).toBeVisible();
  quote = new URL(chef.url()).pathname;
  // 2 Stück, 2 Tage zu je 50 Euro
  await expect(paper().getByText('238,00 €')).toBeVisible();
  await expect(paper().getByText('hier kommt unser Vorschlag.')).toBeVisible();

  await chef.getByRole('button', { name: 'Gruppe', exact: true }).click();
  await chef.getByPlaceholder('Gruppe ohne Überschrift').last().fill('Personal');
  await chef.getByLabel('Leistung in Personal einfügen').selectOption({ index: 1 });
  await chef.getByLabel('Rabatt auf alles in Prozent').fill('10');
  // 200 + 640 = 840, minus 10 % = 756, plus 19 % = 899,64
  await expect(paper().getByText('899,64 €')).toBeVisible();
  await expect(chef.getByText('Nicht gespeichert')).toBeVisible();
  await chef.getByRole('button', { name: 'Speichern' }).click();
  await expect(chef.getByText('Gespeichert', { exact: true })).toBeVisible();
  await chef.reload();
  await expect(chef.locator('.doc-totals')).toContainText('899,64 €');
});

test('ändert sich der Auftrag, zieht das Angebot auf Wunsch nach', async () => {
  await chef.goto(`${order}/material?suche=diablo`);
  const lamp = chef.locator('.app-book > li').filter({ hasText: 'Ayrton Diablo' });
  await lamp.getByLabel('Stückzahl').fill('1');
  await lamp.getByRole('button', { name: 'Ändern' }).click();
  await expect(lamp.getByLabel('Stückzahl')).toHaveValue('1');
  await chef.goto(quote);
  await expect(chef.getByText('Der Auftrag hat sich geändert')).toBeVisible();
  await chef.getByRole('button', { name: 'Übernehmen' }).click();
  // 100 + 640 = 740, minus 10 % = 666, plus 19 % = 792,54
  await expect(chef.locator('.doc-totals')).toContainText('792,54 €');
  await expect(chef.getByText('Der Auftrag hat sich geändert')).toHaveCount(0);
});

test('fertig ist es ein PDF mit Nummer, das eine neue Steuerwahl nicht mehr ändert', async () => {
  await chef.getByRole('button', { name: 'Fertigstellen' }).click();
  await chef.getByRole('dialog').getByRole('button', { name: 'Fertigstellen' }).click();
  await expect(chef.getByRole('button', { name: 'Neue Version' })).toBeVisible();
  await expect(chef.getByRole('heading', { name: /^Angebot AN-/ })).toBeVisible();
  const pdf = await chef.evaluate(
    async (url) => {
      const response = await fetch(url);
      return [response.headers.get('content-type'), (await response.text()).slice(0, 5)];
    },
    `/api${quote.replace('angebote', 'belege')}/pdf`,
  );
  expect(pdf).toEqual(['application/pdf', '%PDF-']);

  const choose = async (taxation: string) => {
    await chef.goto('/einstellungen/firma');
    await chef.getByLabel('Besteuerung').selectOption({ label: taxation });
    await chef.getByRole('button', { name: 'Speichern' }).click();
    await expect(chef.getByText('Gespeichert', { exact: true })).toBeVisible();
  };
  await choose('Kleinunternehmerregelung (0 %)');
  await chef.goto(quote);
  await expect(paper().getByText('792,54 €')).toBeVisible();

  await chef.getByRole('button', { name: 'Neue Version' }).click();
  await expect(chef.getByRole('button', { name: 'Fertigstellen' })).toBeVisible();
  await expect(paper().getByText('666,00 €').first()).toBeVisible();
  await expect(paper().getByText(/§ 19 UStG/)).toBeVisible();
  await expect(paper().getByText(/19 %/)).toHaveCount(0);
  await chef.getByRole('button', { name: 'Entwurf löschen' }).click();
  await chef.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
  await expect(chef.getByRole('heading', { name: 'Stadtfest' })).toBeVisible();
  await choose('Normale Besteuerung (19 %)');
});

test('ohne eingerichteten Versand sagt die Seite, woran es liegt', async () => {
  await chef.goto(quote);
  await chef.getByRole('link', { name: 'Per E-Mail senden' }).click();
  await chef.getByRole('button', { name: 'Senden' }).click();
  await expect(chef.getByLabel('E-Mail des Kunden')).toHaveAttribute('aria-invalid', 'true');
  await chef.getByLabel('E-Mail des Kunden').fill('kunde@example.com');
  await chef.getByRole('button', { name: 'Senden' }).click();
  await expect(chef.getByText(/Versand .* noch nicht eingerichtet/)).toBeVisible();
  await expect(chef.getByLabel('E-Mail des Kunden')).toHaveValue('kunde@example.com');
});

test('angenommen bucht fest, danach kommen Auftragsbestätigung und Lieferschein', async () => {
  await chef.goto(quote);
  await chef.getByRole('button', { name: 'Angenommen' }).click();
  await expect(chef.getByRole('heading', { name: /^Auftragsbestätigung/ }).first()).toBeVisible();
  await chef.goto(order);
  await expect(chef.getByText('Fest gebucht').first()).toBeVisible();
  await chef.getByRole('button', { name: 'Lieferschein' }).click();
  await expect(chef.getByRole('heading', { name: /^Lieferschein/ })).toBeVisible();
  await expect(paper().getByText('Ayrton Diablo')).toBeVisible();
  await expect(paper().getByText('€')).toHaveCount(0);
  await chef.goto('/angebote/lieferscheine');
  await expect(chef.getByRole('link', { name: /Stadtfest/ })).toBeVisible();
});

test('nichts ragt seitlich heraus, auch nicht am Handy', async ({ browser }) => {
  const confirmation = await (async () => {
    await chef.goto('/angebote/bestaetigungen');
    return chef.getByRole('link', { name: /Stadtfest/ }).getAttribute('href');
  })();
  const { userAgent, isMobile, hasTouch } = devices['Pixel 7'];
  const context = await browser.newContext({ userAgent, isMobile, hasTouch });
  await context.addCookies(await chef.context().cookies());
  const page = await context.newPage();
  for (const width of [320, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/angebote', '/angebote/neu', '/angebote/preisliste', '/angebote/vorlagen']
      .concat(['/angebote/vorlagen/neu', '/angebote/lieferscheine', '/einstellungen/belege'])
      .concat([order, quote, `${quote}/senden`, confirmation!])) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect([width, path, overflow]).toEqual([width, path, 0]);
    }
  }
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(confirmation!);
  await page.getByRole('button', { name: 'Vorschau' }).click();
  await expect(page.locator('.doc-paper').getByText('Stadtfest').first()).toBeVisible();
  await context.close();
});

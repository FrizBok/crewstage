import { devices, expect, type Page, test } from '@playwright/test';

/* Kabel: beim Verleih zählt die Anzahl, bei der Prüfung die Nummer. Braucht den Chef aus first-day.spec.ts. */

test.describe.configure({ mode: 'serial' });

let page: Page;
let cable: string;
let order: string;

const isoDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
const inDays = (count: number) => isoDay.format(Date.now() + count * 86_400_000);
const section = (title: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });

test.beforeAll(async ({ browser }) => {
  const { viewport, userAgent, isMobile, hasTouch } = devices['Pixel 7'];
  const phone = await browser.newContext({ viewport, userAgent, isMobile, hasTouch });
  page = await phone.newPage();
  await page.goto('/anmelden');
  await page.getByLabel('E-Mail').fill(process.env.E2E_EMAIL!);
  await page.getByLabel('Passwort', { exact: true }).fill('Traverse und Käse 42');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Heute', exact: true })).toBeVisible();
});

test('die Einstellung bleibt nach einem Fehler angehakt und lässt sich später ändern', async () => {
  await page.goto('/lager/neu');
  const counted = page.getByRole('checkbox', { name: /Beim Verleih nur zählen/ });
  await counted.check();
  await page.getByRole('button', { name: 'Material anlegen' }).click();
  await expect(page.getByText('Trag eine Bezeichnung ein')).toBeVisible();
  await expect(counted).toBeChecked();
  await page.getByLabel('Bezeichnung').fill('HDMI 7,5 m');
  await page.getByLabel('Anzahl Geräte').fill('6');
  await page.getByLabel('Erste Geräte-ID').fill('QZ-HD-00001');
  await page.getByRole('button', { name: 'Material anlegen' }).click();
  await expect(page.getByText('HDMI 7,5 m angelegt')).toBeVisible();
  // Für das nächste Kabel.
  await expect(counted).toBeChecked();
  await page.getByRole('radio', { name: /Als Menge/ }).check();
  await expect(counted).toHaveCount(0);

  await page.getByRole('link', { name: 'Ansehen' }).click();
  await expect(page.getByText('Nur nach Stückzahl')).toBeVisible();
  cable = new URL(page.url()).pathname;
  await page.getByRole('link', { name: 'Bearbeiten' }).click();
  await counted.uncheck();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL(cable);
  await expect(page.getByText('Nur nach Stückzahl')).toHaveCount(0);
  await page.getByRole('link', { name: 'Bearbeiten' }).click();
  await expect(counted).not.toBeChecked();
  await counted.check();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Nur nach Stückzahl')).toBeVisible();
});

test('geprüfte Kabel werden über ihre Nummer abgehakt, offene stehen oben', async () => {
  await section('Fristen').getByRole('link', { name: 'Frist anlegen' }).click();
  await page.getByLabel('Fällig am').fill(inDays(0));
  await page.getByRole('button', { name: 'Frist anlegen' }).click();
  await expect(section('Fristen').getByText('6 Geräte, alle offen')).toBeVisible();

  await section('Fristen')
    .getByRole('link', { name: /erledigen/ })
    .click();
  await expect(page.getByText('0 von 6 ausgewählt')).toBeVisible();
  const number = page.getByLabel('Nummer eintippen');
  await number.fill('2');
  await number.press('Enter');
  await expect(page.getByText('QZ-HD-00002 angehakt.')).toBeVisible();
  await expect(number).toHaveValue('');
  await number.fill('qz-hd-00005');
  await page.getByRole('button', { name: 'Anhaken', exact: true }).click();
  await number.fill('77');
  await number.press('Enter');
  await expect(page.getByText('Diese Nummer gibt es hier nicht.')).toBeVisible();
  await number.fill('5');
  await number.press('Enter');
  await expect(page.getByText('QZ-HD-00005 ist schon angehakt.')).toBeVisible();
  await expect(page.getByText('2 von 6 ausgewählt')).toBeVisible();
  await page.getByRole('radio', { name: 'Bestanden', exact: true }).check();
  await page.getByRole('button', { name: '2 Geräte abhaken' }).click();

  await expect(page).toHaveURL(cable);
  await expect(section('Fristen').getByText('6 Geräte, 4 davon offen')).toBeVisible();
  await section('Fristen')
    .getByRole('link', { name: /erledigen/ })
    .click();
  await expect(page.getByText('Noch offen (4)')).toBeVisible();
  await expect(page.getByText('Schon geprüft (2)')).toBeVisible();
  await number.fill('2');
  await number.press('Enter');
  await expect(page.getByText(/QZ-HD-00002: Am .* geprüft, wieder fällig/)).toBeVisible();
  await expect(page.getByText('0 von 6 ausgewählt')).toBeVisible();
});

test('beim Laden zählt die Anzahl, und CrewStage nennt die ungeprüften', async () => {
  await page.goto('/auftraege/neu');
  await page.getByLabel('Name', { exact: true }).fill('Messe mit Kabeln');
  await page.getByLabel('Abfahrt, Datum').fill(inDays(0));
  await page.getByLabel('Rückkehr, Datum').fill(inDays(1));
  await page.getByRole('button', { name: 'Auftrag anlegen' }).click();
  await expect(page.getByRole('heading', { name: 'Messe mit Kabeln' })).toBeVisible();
  order = new URL(page.url()).pathname;
  await page.goto(`${order}/material`);
  await page.getByLabel('Material suchen').fill('HDMI 7,5');
  const found = page.getByRole('listitem').filter({ hasText: 'HDMI 7,5 m' });
  await found.getByLabel('Stückzahl').fill('4');
  await found.getByRole('button', { name: 'Buchen' }).click();
  await expect(found.getByRole('button', { name: 'Ändern' })).toBeVisible();
  await page.goto(order);
  await page.getByRole('button', { name: 'Fest buchen' }).click();
  await expect(page.getByText('Fest gebucht').first()).toBeVisible();

  await page.goto(`${order}/packliste`);
  const row = page.getByRole('listitem').filter({ hasText: 'HDMI 7,5 m' });
  await expect(row.getByLabel('Stückzahl HDMI 7,5 m')).toHaveValue('4');
  await row.getByRole('button', { name: 'Laden', exact: true }).click();
  await expect(
    row.getByText('Lass diese hier: QZ-HD-00001, QZ-HD-00003, QZ-HD-00004, QZ-HD-00006.'),
  ).toBeVisible();
  await row.getByRole('button', { name: 'Trotzdem laden' }).click();
  await expect(row.getByText('4 von 4')).toBeVisible();
});

test('zurück kommt eine Anzahl, der Rest gilt als vermisst', async () => {
  await page.goto(`${order}/ruecknahme`);
  const row = page.getByRole('listitem').filter({ hasText: 'HDMI 7,5 m' });
  await row.getByLabel('Stückzahl HDMI 7,5 m').fill('3');
  await row.getByRole('button', { name: 'Zurück', exact: true }).click();
  await expect(row.getByText('3 von 4')).toBeVisible();

  // Ein defektes davon: Erst jetzt zählt die Nummer, und der Auftrag steht dabei.
  await page.getByLabel('Nummer oder Handscanner').fill('QZ-HD-00003');
  await page.getByRole('button', { name: 'Zurück', exact: true }).first().click();
  await expect(page.getByText('Wie viele Stück HDMI 7,5 m?')).toBeVisible();
  const orderId = order.split('/').at(-1);
  await page.goto(
    `/werkstatt/neu?material=${cable.split('/').at(-1)}&auftrag=${orderId}&von=ruecknahme`,
  );
  await page.getByRole('link', { name: 'QZ-HD-00003' }).click();
  await expect(page.getByText('Auftrag Messe mit Kabeln')).toBeVisible();

  await page.goto(`${order}/ruecknahme`);
  await row.getByRole('button', { name: 'Verloren' }).click();
  await expect(page.getByText('wie viele vermisst werden')).toBeVisible();
  await page.getByRole('button', { name: 'Ausbuchen' }).click();
  await expect(page.getByText('Alles abgehakt')).toBeVisible();

  await page.goto(cable);
  await expect(page.getByText('1 Stück vermisst.')).toBeVisible();
  await page.getByRole('link', { name: /QZ-HD-00004/ }).click();
  await page.getByRole('button', { name: 'Ausmustern' }).click();
  await expect(page.getByText('CrewStage nimmt an, dass es dieses ist')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Ausmustern' }).click();
  await expect(page.getByText('Ausgemustert').first()).toBeVisible();
  await page.goto(cable);
  await expect(page.getByText('Stück vermisst')).toHaveCount(0);
});

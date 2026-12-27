import { crc32, deflateSync } from 'node:zlib';
import { devices, expect, type Page, test } from '@playwright/test';

/* Werkstatt. Braucht Firma, Chef und Techniker Jo aus first-day.spec.ts. */

const password = 'Traverse und Käse 42';
const pdf = {
  name: 'Rechnung.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.7 Rechnung'),
};
/** Einfarbiges Bild, so breit wie ein echtes Foto. Ein winziges zeigt nicht, ob es herausragt. */
function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  // 8 Bit je Pixel, Graustufen.
  header[8] = 8;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc((width + 1) * height))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const photo = {
  name: 'riss.png',
  mimeType: 'image/png',
  buffer: png(1600, 1200),
};

test.describe.configure({ mode: 'serial' });

let chef: Page;
let technician: Page;
let van: string;
let monitor: string;
let cable: string;
let repair: string;
let job: string;

const isoDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
const inDays = (count: number) => isoDay.format(Date.now() + count * 86_400_000);
const pathOf = (page: Page) => new URL(page.url()).pathname;

async function login(page: Page, email: string) {
  await page.goto('/anmelden');
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Heute', exact: true })).toBeVisible();
}

const section = (page: Page, title: string) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });

/** Legt Material an und gibt die Adresse seiner Seite zurück. */
async function material(name: string, amount: { serials: string } | { quantity: string }) {
  await chef.goto('/lager/neu');
  if ('quantity' in amount) {
    await chef.getByRole('radio', { name: /Als Menge/ }).check();
    await chef.getByLabel('Stückzahl', { exact: true }).fill(amount.quantity);
  } else await chef.getByLabel('Seriennummern').fill(amount.serials);
  await chef.getByLabel('Bezeichnung').fill(name);
  await chef.getByRole('button', { name: 'Material anlegen' }).click();
  await chef.getByRole('link', { name: 'Ansehen' }).click();
  await expect(chef.getByRole('heading', { name })).toBeVisible();
  return pathOf(chef);
}

test.beforeAll(async ({ browser }) => {
  chef = await browser.newPage();
  await login(chef, process.env.E2E_EMAIL!);
  const { viewport, userAgent, isMobile, hasTouch } = devices['Pixel 7'];
  const phone = await browser.newContext({ viewport, userAgent, isMobile, hasTouch });
  technician = await phone.newPage();
  await login(technician, 'jo@example.com');
});

test('ohne Anmeldung ist die Werkstatt zu', async ({ page }) => {
  for (const path of ['/werkstatt', '/werkstatt/neu']) {
    await page.goto(path);
    await expect(page).toHaveURL('/anmelden');
  }
  const id = '00000000-0000-7000-8000-000000000000';
  for (const kind of ['werkstattfoto', 'werkstattbeleg']) {
    expect((await page.request.get(`/api/datei/${kind}/${id}`)).status()).toBe(401);
  }
});

test('ein Techniker meldet am Handy einen Defekt mit Foto', async () => {
  monitor = await material('Nexo P12', { serials: 'NX-1\nNX-2' });
  await technician.goto(monitor);
  // Je nach Firmenkürzel heißt das Gerät „Nr. 1“ oder trägt eine Geräte-ID.
  await technician.locator('a[href^="/lager/geraete/"]').first().click();
  await expect(technician.getByText('Kein Defekt gemeldet.')).toBeVisible();
  const device = pathOf(technician);
  await technician.getByRole('link', { name: 'Defekt melden' }).click();
  await expect(technician.getByLabel('Fremde Werkstatt')).toHaveCount(0);
  await technician.locator('input[type=file]').setInputFiles(photo);
  await expect(technician.getByRole('img', { name: 'Gewähltes Foto' })).toBeVisible();
  await technician.getByRole('button', { name: 'Melden' }).click();
  await expect(technician.getByText('Schreib kurz, was kaputt')).toBeVisible();
  await technician.getByLabel('Was ist kaputt oder zu tun?').fill('Hochtöner tot');
  await technician.getByRole('button', { name: 'Melden' }).click();
  await expect(technician).toHaveURL(device);
  await expect(technician.getByText('Nicht einsatzfähig')).toBeVisible();
  await expect(technician.getByText('Hochtöner tot')).toBeVisible();
  // Den Auftrag selbst mit Kosten und Zeiten sieht er nicht.
  await expect(technician.getByRole('link', { name: /Hochtöner/ })).toHaveCount(0);
  expect((await technician.goto('/werkstatt'))!.status()).toBe(404);
});

test('das Foto überlebt den ersten Fehlversuch, und der Auftrag läuft bis zur Freigabe', async () => {
  await chef.goto('/werkstatt');
  await chef.getByRole('link', { name: /Hochtöner tot/ }).click();
  await expect(chef.getByRole('heading', { name: 'Hochtöner tot' })).toBeVisible();
  repair = pathOf(chef);
  const image = chef.getByRole('img', { name: 'Foto: Hochtöner tot' });
  await expect
    .poll(() => image.evaluate((one: HTMLImageElement) => one.naturalWidth))
    .toBeGreaterThan(400);

  const stage = (name: string) => chef.getByRole('button', { name, exact: true });
  await stage('Wartet auf Teile').click();
  await expect(stage('Wartet auf Teile')).toHaveAttribute('aria-pressed', 'true');
  await expect(chef.getByText('Stand: Gemeldet → Wartet auf Teile')).toBeVisible();

  const entry = section(chef, 'Eintragen');
  await entry.getByLabel('Stunden').fill('1:30');
  await entry.getByRole('button', { name: 'Eintragen' }).click();
  await expect(entry.getByText('Eingetragen')).toBeVisible();
  await entry.getByLabel('Was?').selectOption('Ersatzteil');
  await entry.getByLabel('Betrag').fill('89,90');
  await entry.locator('input[type=file]').setInputFiles(pdf);
  await entry.getByRole('button', { name: 'Eintragen' }).click();
  await expect(entry.getByText('welches Teil es war')).toBeVisible();
  await entry.getByLabel('Welches Teil?').fill('Hochtöner');
  await entry.getByRole('button', { name: 'Eintragen' }).click();
  const costs = section(chef, 'Zeiten und Kosten');
  await expect(costs.getByRole('row').filter({ hasText: 'Ersatzteil' })).toContainText('89,90');
  await expect(costs.getByText('und 1:30 Std. Arbeit')).toBeVisible();
  const receipt = costs.getByRole('link', { name: /Beleg ansehen/ });
  const href = (await receipt.getAttribute('href'))!;
  expect((await chef.request.get(href)).headers()['content-type']).toBe('application/pdf');
  expect((await technician.request.get(href)).status()).toBe(401);

  await chef.getByRole('button', { name: 'Freigeben' }).click();
  await expect(chef.getByText('Freigegeben', { exact: true })).toBeVisible();
  await chef.getByRole('link', { name: /^Nexo P12, / }).click();
  await expect(chef.getByText('Einsatzbereit', { exact: true })).toBeVisible();
  await expect(chef.getByText(/Zusammen 89,90.€, 1:30 Std\./)).toBeVisible();
});

test('bei Mengen zählt nur die kaputte Stückzahl nicht als frei', async () => {
  cable = await material('Harting 25 m', { quantity: '20' });
  await chef.getByRole('link', { name: 'Defekt melden' }).click();
  await chef.getByLabel('Was ist kaputt oder zu tun?').fill('Pins verbogen');
  await chef.getByLabel('Wie viele Stück?').fill('21');
  await chef.getByRole('button', { name: 'Melden' }).click();
  await expect(chef.getByText('Es sind nur 20 Stück da.')).toBeVisible();
  // Was nicht falsch war, bleibt stehen.
  await expect(chef.getByLabel('Nicht einsatzfähig')).toBeChecked();
  await chef.getByLabel('Wie viele Stück?').fill('3');
  await chef.getByRole('button', { name: 'Melden' }).click();
  await expect(chef.getByRole('link', { name: 'Harting 25 m, 3 Stück' })).toBeVisible();
  await chef.goto(cable);
  await expect(chef.getByText('davon 3 defekt')).toBeVisible();
  await chef.goto('/lager/frei?suche=harting');
  await expect(chef.getByText('17 einsatzbereit')).toBeVisible();

  await chef.goto('/werkstatt?suche=harting');
  await chef.getByRole('link', { name: /Pins verbogen/ }).click();
  await chef.getByRole('button', { name: 'Nicht zu retten' }).click();
  await expect(chef.getByRole('dialog')).toContainText('3 Stück werden vom Bestand abgezogen');
  await chef.getByRole('button', { name: 'Ausmustern' }).click();
  await expect(chef.getByText('Ausgemustert', { exact: true })).toBeVisible();
  await chef.goto(cable);
  await expect(section(chef, 'Frei pro Tag')).toBeVisible();
  await expect(chef.locator('.app-facts').first()).toContainText('17');
});

test('ein Techniker meldet vom Auftrag aus einen Schaden am Fahrzeug', async () => {
  await chef.goto('/fuhrpark/neu');
  await chef.getByLabel('Name', { exact: true }).fill('Vito 2');
  await chef.getByRole('button', { name: 'Fahrzeug anlegen' }).click();
  await expect(chef.getByRole('heading', { name: 'Vito 2' })).toBeVisible();
  van = pathOf(chef);

  await chef.goto('/auftraege/neu');
  await chef.getByLabel('Name', { exact: true }).fill('Firmenfeier');
  await chef.getByLabel('Abfahrt, Datum').fill(inDays(40));
  await chef.getByLabel('Rückkehr, Datum').fill(inDays(41));
  await chef.getByRole('button', { name: 'Auftrag anlegen' }).click();
  await expect(chef.getByRole('heading', { name: 'Firmenfeier' })).toBeVisible();
  job = pathOf(chef);
  await chef.goto(`${job}/fahrzeuge`);
  await chef
    .getByRole('listitem')
    .filter({ hasText: 'Vito 2' })
    .getByRole('button', { name: 'Buchen', exact: true })
    .click();
  await expect(chef.getByLabel('Fahrer für Vito 2')).toBeVisible();
  // Erst damit sieht der Techniker den Auftrag.
  await chef.getByLabel('Fahrer für Vito 2').selectOption('Jo Techniker');
  await expect(chef.getByText('Gespeichert')).toBeVisible();
  await chef.goto(job);
  await chef.getByRole('button', { name: 'Fest buchen' }).click();
  await expect(chef.getByText('Fest gebucht', { exact: true })).toBeVisible();

  await technician.goto(job);
  await technician.getByRole('link', { name: 'Schaden melden: Vito 2' }).click();
  await technician.getByLabel('Was ist kaputt oder zu tun?').fill('Spiegel ab');
  await technician.getByRole('button', { name: 'Melden' }).click();
  await expect(technician).toHaveURL(job);
  await expect(section(technician, 'Schäden').getByText('Spiegel ab')).toBeVisible();

  await chef.goto('/');
  await expect(section(chef, 'Werkstatt').getByText('Spiegel ab')).toBeVisible();
  await chef.goto(job);
  await expect(chef.getByText('Nicht einsatzbereit', { exact: true })).toBeVisible();
  await chef.getByRole('link', { name: /Spiegel ab/ }).click();
  await expect(chef.getByRole('link', { name: 'Firmenfeier' })).toBeVisible();
  // Was in der Werkstatt anfällt, steht auch beim Fahrzeug.
  const entry = section(chef, 'Eintragen');
  await entry.getByLabel('Was?').selectOption('Fremde Werkstatt');
  await entry.getByLabel('Betrag').fill('240');
  await entry.getByRole('button', { name: 'Eintragen' }).click();
  await expect(entry.getByText('Eingetragen')).toBeVisible();
  await chef.goto(van);
  await expect(section(chef, `Kosten ${inDays(0).slice(0, 4)}`)).toContainText('240,00');
});

test('fällige Prüfungen stehen von selbst in der Werkstatt', async () => {
  await chef.goto(van);
  await section(chef, 'Fristen').getByRole('link', { name: 'Frist anlegen' }).click();
  await chef.getByLabel('Art', { exact: true }).selectOption('UVV-Prüfung');
  await chef.getByLabel('Fällig am').fill(inDays(5));
  await chef.getByRole('button', { name: 'Frist anlegen' }).click();
  await expect(section(chef, 'Fristen').getByText('UVV-Prüfung')).toBeVisible();

  await chef.goto('/werkstatt');
  const due = section(chef, 'Prüfungen und Wartungen');
  await due.getByRole('link', { name: 'Werkstattauftrag anlegen: UVV-Prüfung, Vito 2' }).click();
  await expect(chef.getByLabel('Was ist kaputt oder zu tun?')).toHaveValue('UVV-Prüfung');
  await expect(chef.getByLabel('Nicht einsatzfähig')).not.toBeChecked();
  await chef.getByRole('button', { name: 'Auftrag anlegen' }).click();
  await expect(chef.getByRole('heading', { name: 'UVV-Prüfung' })).toBeVisible();
  await chef.getByRole('button', { name: 'Freigeben' }).click();
  await expect(chef.getByText('UVV-Prüfung ist noch nicht abgehakt.')).toBeVisible();
  await chef.getByRole('link', { name: 'Abhaken' }).click();
  await chef.getByRole('radio', { name: 'Bestanden', exact: true }).check();
  await chef.getByRole('button', { name: 'Abhaken' }).click();
  await expect(chef.getByRole('heading', { name: 'Vito 2' })).toBeVisible();
  await expect(section(chef, 'Nachweise').getByText('Bestanden')).toBeVisible();
});

test('fällt eine Menge durch, fragt CrewStage nach der Stückzahl', async () => {
  await chef.goto(cable);
  await section(chef, 'Fristen').getByRole('link', { name: 'Frist anlegen' }).click();
  await chef.getByLabel('Fällig am').fill(inDays(0));
  await chef.getByRole('button', { name: 'Frist anlegen' }).click();
  await section(chef, 'Fristen')
    .getByRole('link', { name: /erledigen/ })
    .click();
  await chef.getByRole('radio', { name: 'Nicht bestanden' }).check();
  await expect(chef.getByText('wie viele Stück in die Werkstatt müssen')).toBeVisible();
  await chef.getByRole('button', { name: 'Abhaken' }).click();
  await expect(chef.getByLabel('Was ist kaputt oder zu tun?')).toHaveValue(/ nicht bestanden$/);
  await expect(chef.getByLabel('Wie viele Stück?')).toBeVisible();
  await expect(chef.getByLabel('Nicht einsatzfähig')).toBeChecked();
});

test('nichts ragt seitlich heraus, und das Datum ist so hoch wie andere Felder', async ({
  browser,
}) => {
  const context = await browser.newContext();
  await context.addCookies(await chef.context().cookies());
  const page = await context.newPage();
  const deviceId = monitor.split('/').at(-1);
  for (const width of [320, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      '/',
      '/werkstatt',
      '/werkstatt?zeigen=abgeschlossen',
      '/werkstatt/neu',
      `/werkstatt/neu?material=${deviceId}`,
      `/werkstatt/neu?fahrzeug=${van.split('/').at(-1)}`,
      repair,
      `${repair}/bearbeiten`,
      monitor,
      cable,
      van,
      job,
    ]) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect([width, path, overflow]).toEqual([width, path, 0]);
    }
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(repair);
  const date = (await section(page, 'Eintragen').getByLabel('Tag').boundingBox())!;
  const other = (await page.getByLabel('Stunden').boundingBox())!;
  expect([date.height, other.height]).toEqual([44, 44]);
  await context.close();
});

test('wer ein Fahrzeug ausmustert, schließt damit seine Werkstattaufträge', async () => {
  await chef.goto(van);
  await chef.getByRole('button', { name: 'Ausmustern' }).click();
  await chef.getByRole('dialog').getByRole('button', { name: 'Ausmustern' }).click();
  await expect(chef.getByRole('button', { name: 'Wieder aufnehmen' })).toBeVisible();
  await expect(chef.getByRole('link', { name: 'Schaden melden' })).toHaveCount(0);
  const damage = section(chef, 'Werkstatt').getByRole('link', { name: /Spiegel ab/ });
  await expect(damage).toContainText('Ausgemustert');
  await chef.goto('/werkstatt');
  await expect(chef.getByRole('link', { name: /Spiegel ab/ })).toHaveCount(0);
});

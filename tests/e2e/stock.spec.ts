import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, devices, expect, type Page, test } from '@playwright/test';
import decodeQR from 'qr/decode.js';

/* Setzt auf first-day.spec.ts auf: Firma, Chef und der Techniker Jo sind schon da. */

const password = 'Traverse und Käse 42';
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

test.describe.configure({ mode: 'serial' });

let chef: Page;
let technician: Page;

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

test('ohne Anmeldung ist das Lager zu', async ({ page }) => {
  for (const path of [
    '/lager',
    '/lager/neu',
    '/scannen',
    '/e/0123456789',
    '/E/0123456789',
    '/mehr',
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL('/anmelden');
  }
  expect((await page.request.get('/api/foto/x')).status()).toBe(401);
});

test('Schnellerfassung legt mehrere Geräte mit Foto und neuem Lagerort an', async () => {
  await chef.goto('/lager');
  await chef.getByRole('link', { name: 'Material anlegen' }).click();
  await chef.getByLabel('Foto aufnehmen').setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(chef.getByRole('img', { name: 'Gewähltes Foto' })).toBeVisible();
  await chef.getByLabel('Bezeichnung').fill('Robe Spiider');
  await chef.getByLabel('Gewerk').selectOption('Licht');
  await chef.getByLabel('Lagerort').selectOption('Neuer Lagerort …');
  await chef.getByLabel('Name des neuen Orts').fill('Halle 2');
  await chef.getByLabel('Miete pro Tag').fill('viel');
  await chef.getByLabel('Seriennummern').fill('RS-1\nRS-2\nRS-3');
  await chef.getByRole('button', { name: 'Material anlegen' }).click();

  // Nach einem Fehler steht alles noch da, auch das Foto.
  await expect(chef.getByText('Trag den Betrag als Zahl ein')).toBeVisible();
  await expect(chef.getByLabel('Bezeichnung')).toHaveValue('Robe Spiider');
  await expect(chef.getByLabel('Name des neuen Orts')).toHaveValue('Halle 2');
  await expect(chef.getByRole('img', { name: 'Gewähltes Foto' })).toBeVisible();
  await chef.getByLabel('Miete pro Tag').fill('75,00');
  await chef.getByLabel('Mehrere Tage').selectOption('Nach Staffel');
  await chef.getByRole('button', { name: 'Material anlegen' }).click();
  await expect(chef.getByText('Robe Spiider angelegt')).toBeVisible();
  await expect(chef.getByText('3 Geräte.')).toBeVisible();
});

test('Gewerk und Lagerort bleiben für das nächste Teil stehen', async () => {
  await expect(chef.getByLabel('Bezeichnung')).toHaveValue('');
  await expect(chef.getByRole('img', { name: 'Gewähltes Foto' })).toHaveCount(0);
  await expect(chef.getByLabel('Gewerk').locator('option:checked')).toHaveText('Licht');
  await expect(chef.getByLabel('Lagerort').locator('option:checked')).toHaveText('Halle 2');

  await chef.getByRole('radio', { name: /Als Menge/ }).check();
  await chef.getByLabel('Bezeichnung').fill('CEE-Kabel 32 A, 25 m');
  await chef.getByLabel('Gewerk').selectOption('Strom');
  await chef.getByLabel('Mindestbestand').fill('50');
  await chef.getByLabel('Stückzahl', { exact: true }).fill('40');
  await chef.getByRole('button', { name: 'Material anlegen' }).click();
  await expect(chef.getByText('CEE-Kabel 32 A, 25 m angelegt')).toBeVisible();
  await expect(chef.getByRole('radio', { name: /Als Menge/ })).toBeChecked();

  await chef.getByLabel('Bezeichnung').fill('cee-kabel 32 a, 25 m');
  await chef.getByLabel('Stückzahl', { exact: true }).fill('1');
  await chef.getByRole('button', { name: 'Material anlegen' }).click();
  await expect(chef.getByText('Material mit dieser Bezeichnung gibt es schon.')).toBeVisible();
});

test('die Übersicht sucht beim Tippen, filtert und warnt', async () => {
  await chef
    .getByRole('link', { name: 'Fertig' })
    .or(chef.getByRole('link', { name: 'Abbrechen' }))
    .click();
  await expect(chef.getByText('1 Artikel ist unter dem Mindestbestand')).toBeVisible();
  const lamp = chef.getByRole('link', { name: /Robe Spiider/ });
  const cable = chef.getByRole('link', { name: /CEE-Kabel/ });
  await expect(lamp).toBeVisible();
  await chef.getByLabel('Material suchen').pressSequentially('rs-2');
  await expect(cable).toHaveCount(0);
  await expect(lamp).toBeVisible();
  await expect(chef).toHaveURL(/suche=rs-2/);
  await chef.getByLabel('Material suchen').fill('');
  await chef.getByRole('button', { name: 'Strom' }).click();
  await expect(lamp).toHaveCount(0);
  await expect(cable).toBeVisible();
  await chef.getByRole('button', { name: 'Alles' }).click();
  await expect(chef.getByRole('row', { name: /Robe Spiider.*Halle 2.*3.*75,00/ })).toBeVisible();
});

test('Zugang, Entnahme und Zählung ändern den Bestand', async () => {
  await chef.getByRole('link', { name: /CEE-Kabel/ }).click();
  const book = async (amount: string, button: string) => {
    await chef.getByLabel('Stück', { exact: true }).fill(amount);
    await chef.getByRole('button', { name: button }).click();
  };
  await book('20', 'Zugang');
  await expect(chef.getByText('Zugang gebucht, jetzt 60 Stück')).toBeVisible();
  await book('70', 'Entnahme');
  await expect(chef.getByText('Es sind nur 60 Stück da.')).toBeVisible();
  await book('55', 'Gezählt');
  await expect(chef.getByText('Zählung übernommen, jetzt 55 Stück')).toBeVisible();
  await expect(chef.getByText('Stückzahl: 60 → 55')).toBeVisible();
});

test('ein Gerät hat Zustand, Angaben und Verlauf', async () => {
  await chef.goto('/lager');
  await chef.getByRole('link', { name: /Robe Spiider/ }).click();
  const photo = chef.getByRole('img', { name: 'Robe Spiider' });
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  await expect(chef.getByText('150,00 € für 3 Tage')).toBeVisible();

  await chef.getByRole('link', { name: /Nr\. 2/ }).click();
  await expect(chef.getByRole('heading', { name: 'Robe Spiider, Nr. 2' })).toBeVisible();
  await chef.getByRole('link', { name: 'Defekt melden' }).click();
  await chef.getByLabel('Was ist kaputt oder zu tun?').fill('Lüfter schleift');
  await chef.getByRole('button', { name: 'Melden' }).click();
  await expect(chef.getByRole('heading', { name: 'Lüfter schleift' })).toBeVisible();
  await chef.getByRole('link', { name: 'Robe Spiider, Nr. 2' }).click();
  await expect(chef.getByText('Zustand: Einsatzbereit → Defekt')).toBeVisible();
  await chef.getByLabel('Kaufdatum').fill('2024-03-01');
  await chef.getByLabel('Wert je Stück').fill('4.900,00');
  await chef.getByRole('button', { name: 'Speichern' }).click();
  await expect(chef.getByText('Kaufdatum: leer → 01.03.2024')).toBeVisible();
  await expect(chef.getByText(/Anschaffungswert: leer → 4\.900,00/)).toBeVisible();
});

test('ein Case wird gepackt und nimmt nichts doppelt', async () => {
  await chef.goto('/lager/cases');
  await chef.getByRole('link', { name: 'Case anlegen' }).click();
  await chef.getByLabel('Name', { exact: true }).fill('Lichtcase 1');
  await chef.getByRole('button', { name: 'Case anlegen' }).click();
  await expect(chef.getByRole('heading', { name: 'Lichtcase 1' })).toBeVisible();
  const pack = async (text: string) => {
    await chef.getByLabel('Inventarnummer oder Seriennummer').fill(text);
    await chef.getByRole('button', { name: 'Einpacken' }).click();
  };
  await pack('1');
  await expect(chef.getByText('Robe Spiider, Nr. 1 eingepackt')).toBeVisible();
  await pack('rs-1');
  await expect(chef.getByText('steckt schon in diesem Case')).toBeVisible();
  await chef.getByLabel('Stück im Case').fill('56');
  await chef.getByRole('button', { name: 'Menge eintragen' }).click();
  await expect(chef.getByText('nur 55 Stück übrig')).toBeVisible();
  await chef.getByLabel('Stück im Case').fill('5');
  await chef.getByRole('button', { name: 'Menge eintragen' }).click();
  await expect(chef.getByText('5 Stück', { exact: true })).toBeVisible();
});

test('Etiketten haben die richtige Größe, und die Kamera liest sie', async ({ baseURL }) => {
  await chef.goto('/lager/etiketten');
  await expect(chef.getByRole('heading', { name: 'Noch nicht gedruckt: 4' })).toBeVisible();
  await expect(chef.locator('canvas[data-ready]')).toHaveCount(4);
  expect(await pdfPages()).toEqual(Array(4).fill([50, 30]));

  await chef.getByLabel('Vorlage').selectOption('Case, hochkant, 50 × 80 mm');
  await expect(chef).toHaveURL(/vorlage=case/);
  await expect(chef.locator('canvas[data-ready]')).toHaveCount(4);
  await expect.poll(pdfPages).toEqual(Array(4).fill([50, 80]));

  await chef.getByLabel('Vorlage').selectOption('A4-Bogen, 24 Stück zu 70 × 37 mm');
  await chef.getByLabel('Erstes freies Etikett').fill('22');
  await chef.getByLabel('Erstes freies Etikett').blur();
  await expect(chef).toHaveURL(/ab=22/);
  await expect(chef.locator('.app-sheet')).toHaveCount(2);
  expect(await pdfPages()).toEqual([
    [210, 297],
    [210, 297],
  ]);

  const film = await filmLabel('Nr. 3', baseURL!);
  const browser = await chromium.launch({
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${film}`,
    ],
  });
  try {
    const context = await browser.newContext({ baseURL });
    await context.addCookies(await technician.context().cookies());
    const phone = await context.newPage();
    await phone.goto('/scannen');
    await expect(phone.getByRole('heading', { name: 'Robe Spiider, Nr. 3' })).toBeVisible();
  } finally {
    await browser.close();
  }

  await chef.evaluate(() => {
    window.print = () => {};
  });
  await chef.getByRole('button', { name: 'Drucken' }).click();
  await chef.getByRole('button', { name: 'Ja, als gedruckt abhaken' }).click();
  await expect(chef.getByText('Alle Geräte und Cases haben ihr Etikett.')).toBeVisible();
});

/** Hochkantes Kamerabild mit dem Etikett, leicht schräg am oberen Rand des sichtbaren Quadrats. */
async function filmLabel(text: string, baseURL: string) {
  const context = await chef.context().browser()!.newContext({ baseURL, deviceScaleFactor: 4 });
  await context.addCookies(await chef.context().cookies());
  const page = await context.newPage();
  await page.goto('/lager/etiketten');
  const picture = page.getByRole('img', { name: text });
  await expect(picture).toHaveAttribute('data-ready');
  const label = await picture.screenshot();
  await page.setViewportSize({ width: 180, height: 320 });
  await page.setContent(
    `<body style="margin:0;background:#666">
      <img style="position:absolute;top:80px;left:6px;width:125px;rotate:7deg" src="data:image/png;base64,${label.toString('base64')}">`,
  );
  // Nicht in outputPath(): Der Testname hat ein „ß“, und damit findet Chromium die Datei nicht.
  const film = join(test.info().project.outputDir, 'kamera.mjpeg');
  await mkdir(test.info().project.outputDir, { recursive: true });
  await writeFile(film, await page.screenshot({ type: 'jpeg', quality: 85 }));
  await context.close();
  return film;
}

/** Seitengrößen des Ausdrucks in ganzen Millimetern. */
async function pdfPages(): Promise<[number, number][]> {
  const pdf = (await chef.pdf({ preferCSSPageSize: true })).toString('latin1');
  return [...pdf.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map(([, w, h]) => [
    Math.round((Number(w) * 25.4) / 72),
    Math.round((Number(h) * 25.4) / 72),
  ]);
}

test('der Techniker findet Material am Handy, sieht aber keine Preise und ändert nichts', async () => {
  await technician.getByRole('link', { name: 'Scannen' }).click();
  await technician.getByLabel('Oder Nummer eintippen').fill('gibt es nicht');
  await technician.getByRole('button', { name: 'Suchen' }).click();
  await expect(technician.getByText('Dazu gibt es in eurem Lager nichts.')).toBeVisible();
  await technician.getByLabel('Oder Nummer eintippen').fill('RS-2');
  await technician.getByRole('button', { name: 'Suchen' }).click();
  await expect(technician.getByRole('heading', { name: 'Robe Spiider, Nr. 2' })).toBeVisible();
  await expect(technician.getByText('Halle 2')).toBeVisible();
  await expect(technician.getByText('Zustand: Einsatzbereit → Defekt')).toBeVisible();
  await expect(technician.getByText(/Anschaffungswert|4\.900/)).toHaveCount(0);
  await expect(technician.getByRole('button')).toHaveCount(0);
  const device = technician.url();

  await technician.getByRole('link', { name: 'Robe Spiider' }).first().click();
  await expect(technician.getByRole('heading', { name: 'Robe Spiider' })).toBeVisible();
  await expect(technician.getByText(/75,00|Miete/)).toHaveCount(0);
  for (const path of ['neu', 'etiketten', 'orte', 'gewerke', 'staffel', 'cases/neu']) {
    await technician.goto(`/lager/${path}`);
    await expect(
      technician.getByRole('heading', { name: 'Diese Seite gibt es nicht' }),
    ).toBeVisible();
  }
  await technician.goto(`${device}x`);
  await expect(
    technician.getByRole('heading', { name: 'Diese Seite gibt es nicht' }),
  ).toBeVisible();
});

test('die Mietstaffel lässt sich ändern und wirkt auf den Preis', async () => {
  await chef.goto('/lager/staffel');
  await expect(chef.getByText('Das ist ein Vorschlag.')).toBeVisible();
  await chef.getByLabel('3 Tage').fill('1,2');
  await chef.getByRole('button', { name: 'Staffel speichern' }).click();
  await expect(chef.getByText('Mehr Tage dürfen nicht billiger sein')).toBeVisible();
  await chef.getByLabel('3 Tage').fill('1,8');
  await chef.getByRole('button', { name: 'Staffel speichern' }).click();
  await expect(chef.getByText('Gespeichert')).toBeVisible();
  await chef.goto('/lager?suche=spiider');
  await chef.getByRole('link', { name: /Robe Spiider/ }).click();
  await expect(chef.getByText('135,00 € für 3 Tage')).toBeVisible();
});

test('keine Seite im Lager lässt sich am Handy seitlich verschieben', async ({ browser }) => {
  await chef.goto('/lager');
  const article = await chef.getByRole('link', { name: /Robe Spiider/ }).getAttribute('href');
  await chef.goto(article!);
  const device = await chef.getByRole('link', { name: /Nr\. 1/ }).getAttribute('href');
  await chef.goto('/lager/cases');
  const packed = await chef.getByRole('link', { name: /Lichtcase/ }).getAttribute('href');

  const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
  await context.addCookies(await chef.context().cookies());
  const page = await context.newPage();
  for (const path of ['/lager', '/lager/neu', '/lager/cases', '/lager/cases/neu', '/lager/orte']
    .concat(['/lager/gewerke', '/lager/staffel', '/lager/etiketten?vorlage=bogen', '/scannen'])
    .concat([article!, `${article}/bearbeiten`, `${article}/geraete`, device!, packed!, '/mehr'])
    .concat(['/lager/etiketten/vorlagen'])
    .concat([`/lager/etiketten?vorlage=bogen&geraete=${article!.split('/').at(-1)}`])) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect([path, overflow]).toEqual([path, 0]);
  }
  // Der Betreiber mit eigener Firma hat mehr Bereiche, als in die Leiste passen.
  await page.goto('/');
  await page.getByRole('link', { name: 'Mehr' }).click();
  await expect(page.getByRole('link', { name: 'Einstellungen' })).toBeVisible();

  await page.goto(`${article}/geraete`);
  const date = await page.getByLabel('Kaufdatum').boundingBox();
  expect(date!.height).toBe(44);
  await context.close();
});

test('am großen Bildschirm steht die Übersicht in zwei Spalten, und nichts ragt heraus', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await context.addCookies(await chef.context().cookies());
  const page = await context.newPage();
  await page.goto('/lager');
  const alerts = page.getByRole('complementary', { name: 'Braucht Aufmerksamkeit' });
  await expect(alerts.getByRole('link', { name: /Robe Spiider/ })).toBeVisible();
  const list = await page.getByRole('table').boundingBox();
  const side = await alerts.boundingBox();
  expect(side!.x).toBeGreaterThan(list!.x + list!.width);
  expect(side!.x + side!.width).toBeGreaterThan(1850);

  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['', '/neu', '/cases', '/orte', '/gewerke', '/staffel', '/etiketten'].concat(
      ['/etiketten/vorlagen'],
    )) {
      await page.goto(`/lager${path}`);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect([width, path, overflow]).toEqual([width, path, 0]);
    }
  }
  await context.close();
});

test('Geräte bekommen IDs mit den Kürzeln der Firma, und Etiketten gibt es als Bild', async () => {
  await chef.goto('/einstellungen/firma');
  await chef.getByLabel('Telefon').fill('030 23125 000');
  await chef.getByLabel('Kürzel für Geräte-IDs').fill('abc');
  await chef.getByRole('button', { name: 'Speichern' }).click();
  await expect(chef.getByText('Gespeichert', { exact: true })).toBeVisible();
  await chef.goto('/lager/gewerke');
  await chef.getByRole('link', { name: 'Licht' }).click();
  // Auch die Übersicht hat dieses Feld, zum Anlegen.
  await expect(chef.getByRole('heading', { name: 'Licht' })).toBeVisible();
  await chef.getByLabel('Kürzel für Geräte-IDs').fill('LI');
  await chef.getByRole('button', { name: 'Speichern' }).click();
  await expect(chef.getByText('Gespeichert', { exact: true })).toBeVisible();

  await chef.goto('/lager');
  await chef.getByRole('link', { name: 'Robe Spiider' }).filter({ visible: true }).first().click();
  await chef.getByRole('link', { name: 'Etiketten drucken' }).click();
  await chef.getByRole('button', { name: 'IDs vergeben' }).click();
  const label = chef.getByRole('img', { name: 'ABC-LI-0001' });
  await expect(label).toHaveAttribute('data-ready');

  await chef.goto('/lager');
  await chef.getByLabel('Suche').fill('ABC-LI-0001');
  await chef.getByRole('link', { name: 'Robe Spiider' }).filter({ visible: true }).first().click();
  await chef.getByRole('link', { name: 'ABC-LI-0001' }).click();
  await chef.getByRole('link', { name: 'Etikett drucken' }).click();
  const download = chef.waitForEvent('download');
  await chef.getByRole('button', { name: 'Als PNG herunterladen' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('ABC-LI-0001 Robe Spiider.png');
  // Breite und Höhe stehen im Kopf der PNG-Datei: 50 × 30 mm bei 300 Punkten je Zoll.
  const png = await readFile(await file.path());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([591, 354]);
  expect(png.includes('pHYs')).toBe(true);
});

test('viele Kabel entstehen auf einmal, mit fortlaufenden IDs ab einer Startnummer', async () => {
  await chef.goto('/lager/gewerke');
  await chef.getByLabel('Name', { exact: true }).fill('Kabel');
  await chef.getByLabel('Kürzel für Geräte-IDs').fill('K');
  await chef.getByLabel('Stellen der laufenden Nummer').selectOption('5');
  await chef.getByRole('button', { name: 'Gewerk anlegen' }).click();
  await expect(chef.getByRole('link', { name: 'Kabel K' })).toBeVisible();

  await chef.goto('/lager/neu');
  await chef.getByLabel('Bezeichnung').fill('Schuko 10 m');
  await chef.getByLabel('Gewerk').selectOption('Kabel');
  await chef.getByLabel('Anzahl Geräte').fill('50');
  await chef.getByLabel('Erste Geräte-ID').fill('ABC-K-00120');
  await chef.getByRole('button', { name: 'Material anlegen' }).click();
  await expect(chef.getByText('50 Geräte, ABC-K-00120 bis ABC-K-00169.')).toBeVisible();
  await chef.getByRole('link', { name: 'Ansehen' }).click();
  await expect(chef.getByRole('link', { name: 'ABC-K-00169' })).toBeVisible();

  // Trifft die Reihe auf eine vergebene ID, bleiben die Eingaben stehen.
  await chef.getByRole('link', { name: 'Geräte anlegen' }).click();
  await expect(chef.getByLabel('Geräte-ID', { exact: true })).toHaveValue('ABC-K-00170');
  await chef.getByLabel('Anzahl Geräte').fill('3');
  await chef.getByLabel('Erste Geräte-ID').fill('118');
  await chef.getByRole('button', { name: 'Geräte anlegen' }).click();
  await expect(chef.getByText('ABC-K-00120 gibt es schon.')).toBeVisible();
  await expect(chef.getByLabel('Erste Geräte-ID')).toHaveValue('118');
  await chef.getByLabel('Anzahl Geräte').fill('2');
  await chef.getByRole('button', { name: 'Geräte anlegen' }).click();
  await expect(chef.getByText('2 Geräte angelegt')).toBeVisible();
});

test('die Wahl des Gewerks trägt die nächste freie ID ein, änderbar von Hand', async () => {
  await chef.goto('/lager/neu');
  const tag = chef.getByLabel('Geräte-ID', { exact: true });
  await expect(tag).toHaveValue('');
  await chef.getByLabel('Gewerk').selectOption('Kabel');
  await expect(tag).toHaveValue('ABC-K-00170');
  await chef.getByLabel('Gewerk').selectOption('Licht');
  await expect(tag).toHaveValue(/^ABC-LI-\d{4}$/);
  await chef.getByLabel('Gewerk').selectOption('Kabel');
  await chef.getByLabel('Anzahl Geräte').fill('3');
  await chef.getByLabel('Gewerk').selectOption('Licht');
  await chef.getByLabel('Gewerk').selectOption('Kabel');
  await expect(chef.getByLabel('Anzahl Geräte')).toHaveValue('3');
  await expect(chef.getByText('Bei 3 Geräten geht es bis ABC-K-00172.')).toBeVisible();

  // Nach einem Fehler bleibt die eigene ID stehen.
  await chef.getByLabel('Erste Geräte-ID').fill('ABC-K-00169');
  await chef.getByLabel('Bezeichnung').fill('Schuko 3 m');
  await chef.getByRole('button', { name: 'Material anlegen' }).click();
  await expect(chef.getByText('ABC-K-00169 gibt es schon.')).toBeVisible();
  await expect(chef.getByLabel('Erste Geräte-ID')).toHaveValue('ABC-K-00169');
  await expect(chef.getByLabel('Gewerk').locator('option:checked')).toHaveText('Kabel');
  await chef.getByLabel('Erste Geräte-ID').fill('ABC-K-00170');
  await chef.getByRole('button', { name: 'Material anlegen' }).click();
  await expect(chef.getByText('3 Geräte, ABC-K-00170 bis ABC-K-00172.')).toBeVisible();
  // Der nächste Vorschlag steht schon bereit.
  await expect(tag).toHaveValue('ABC-K-00173');
  await expect(chef.getByLabel('Gewerk').locator('option:checked')).toHaveText('Kabel');

  // Hat inzwischen jemand anders angelegt, gibt es statt eines Fehlers die dann freie.
  const storageState = await chef.context().storageState();
  const context = await chef.context().browser()!.newContext({ storageState });
  const other = await context.newPage();
  await other.goto('/lager/neu');
  await other.getByLabel('Gewerk').selectOption('Kabel');
  await other.getByLabel('Bezeichnung').fill('Schuko 2 m');
  await other.getByRole('button', { name: 'Material anlegen' }).click();
  await expect(other.getByText('1 Gerät, ABC-K-00173.')).toBeVisible();
  await context.close();
  await chef.getByLabel('Bezeichnung').fill('Schuko 1 m');
  await chef.getByRole('button', { name: 'Material anlegen' }).click();
  await expect(chef.getByText('1 Gerät, ABC-K-00174.')).toBeVisible();
});

test('die Firma legt den Aufbau der Geräte-IDs selbst fest', async () => {
  await chef.goto('/einstellungen/firma');
  const pattern = chef.getByLabel('Aufbau der Geräte-IDs');
  const standard = '%Kürzelfirma%-%Gewerkkürzel%-%Gerätenummer%';
  await expect(pattern).toHaveValue(standard);
  await expect(chef.getByText('Ergibt zum Beispiel ABC-TON-0001.')).toBeVisible();
  await pattern.fill('%Gewerkkürzel%');
  await chef.getByRole('button', { name: 'Speichern' }).click();
  await expect(chef.getByRole('main').getByText('ganz am Ende').first()).toBeVisible();
  await expect(pattern).toHaveValue('%Gewerkkürzel%');

  await pattern.fill('');
  await chef.getByRole('button', { name: '%Gewerkkürzel% einfügen' }).click();
  await chef.keyboard.type('.');
  await chef.getByRole('button', { name: '%Gerätenummer% einfügen' }).click();
  await expect(chef.getByText('Ergibt zum Beispiel TON.0001.')).toBeVisible();
  await chef.getByRole('button', { name: 'Speichern' }).click();
  await expect(chef.getByText('Gespeichert', { exact: true })).toBeVisible();
  await chef.goto('/lager/neu');
  await chef.getByLabel('Gewerk').selectOption('Kabel');
  await expect(chef.getByLabel('Geräte-ID', { exact: true })).toHaveValue('K.00001');

  await chef.goto('/einstellungen/firma');
  await chef.getByRole('button', { name: 'Vorgabe' }).click();
  await chef.getByRole('button', { name: 'Speichern' }).click();
  await expect(chef.getByText('Gespeichert', { exact: true })).toBeVisible();
  await chef.reload();
  await expect(pattern).toHaveValue(standard);
});

test('für Kabel gibt es ein kleines Etikett ohne QR-Code, auf den anderen ist er lesbar', async () => {
  await chef.goto('/lager/etiketten');
  await chef.getByLabel('Gewerk').selectOption('Kabel');
  await expect(chef.getByRole('heading', { name: 'Noch nicht gedruckt: 57' })).toBeVisible();
  const label = chef.getByRole('img', { name: 'Etikett Schuko 10 m, ABC-K-00120' });
  // Kabel bekommen ihre Vorlage von selbst, auch neben anderem. 30 mm sind bei 300 dpi 354 Punkte.
  await expect(chef.getByLabel('Vorlage').locator('option:checked')).toHaveText(
    'Kabel, 30 × 15 mm',
  );
  await expect(label).toHaveAttribute('width', '354');
  await chef.getByLabel('Gewerk').selectOption('Alles, auch Cases');
  await expect(chef.getByLabel('Vorlage').locator('option:checked')).toHaveText(
    'Gerät, 50 × 30 mm',
  );
  await expect(label).toHaveCount(0);
  await chef.getByRole('button', { name: 'Kabel: 57' }).click();
  await expect(chef.getByLabel('Vorlage').locator('option:checked')).toHaveText(
    'Kabel, 30 × 15 mm',
  );
  await expect(label).toHaveAttribute('data-ready');
  await expect(chef.getByText('Mit dieser Vorlage passt nicht alles.')).toHaveCount(0);
  await chef.getByLabel('Vorlage').selectOption({ label: 'Klein, nur ID und Code, 40 × 20 mm' });
  await expect(label).toHaveAttribute('width', '472');
  // Gelesen wird das gezeichnete Etikett, mit etwas Weiß darum wie auf dem Trägerband.
  const photo = await label.evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas;
    const context = new OffscreenCanvas(width + 40, height + 40).getContext('2d')!;
    context.fillStyle = 'white';
    context.fillRect(0, 0, width + 40, height + 40);
    context.drawImage(canvas, 20, 20);
    const { data } = context.getImageData(0, 0, width + 40, height + 40);
    return { width: width + 40, height: height + 40, data: [...data] };
  });
  const address = decodeQR({ ...photo, data: Uint8Array.from(photo.data) });
  expect(address).toMatch(/^HTTP.*\/E\/[0-9A-Z]{10}$/);
  await chef.goto(address);
  await expect(chef).toHaveURL(/\/lager\/geraete\//);
  await expect(chef.getByText('ABC-K-00120').first()).toBeVisible();
});

test('Etiketten lassen sich aus Bausteinen selbst gestalten', async () => {
  await chef.goto('/lager/etiketten');
  await chef.getByRole('link', { name: 'Vorlagen bearbeiten' }).click();
  const preview = chef.getByRole('region', { name: 'Vorschau' });
  const save = chef.getByRole('button', { name: 'Speichern' });
  await expect(preview.locator('canvas[data-ready]')).toBeVisible();
  await expect(save).toBeDisabled();

  // Ohne QR-Code warnt die Vorschau, „Rückgängig“ holt ihn zurück.
  await preview.getByRole('button', { name: 'QR-Code bearbeiten' }).click();
  await chef.getByRole('button', { name: 'Entfernen' }).click();
  await expect(preview.getByText('Ohne QR-Code lässt sich')).toBeVisible();
  await preview.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(preview.getByRole('button', { name: 'QR-Code bearbeiten' })).toBeVisible();

  await chef.getByRole('button', { name: 'Freier Text' }).click();
  await chef.getByLabel('Text', { exact: true }).fill('Nur mit Fehlerstromschutz');
  await showArea('Etikett');
  await chef.getByRole('button', { name: 'Eigene Größe anlegen' }).click();
  await chef.getByLabel('Name', { exact: true }).fill('Kabelrolle');
  await chef.getByLabel('Breite in mm').fill('5');
  await chef.getByLabel('Höhe in mm').fill('45,5');
  await chef.getByRole('button', { name: 'Größe anlegen' }).click();
  await expect(chef.getByText('Trag ein Maß von 10 bis 150 mm ein.')).toBeVisible();
  await chef.getByLabel('Breite in mm').fill('60');
  await chef.getByRole('button', { name: 'Größe anlegen' }).click();
  await expect(chef.getByRole('button', { name: /Kabelrolle/ }).first()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await chef.getByLabel('Name der Vorlage').fill('Stromverteiler');

  // Wer jetzt geht, wird gefragt.
  await chef.getByRole('link', { name: 'Etiketten' }).first().click();
  await expect(chef.getByRole('heading', { name: 'Ohne Speichern verlassen?' })).toBeVisible();
  await chef.getByRole('button', { name: 'Hier bleiben' }).click();
  await save.click();
  await expect(chef.getByText('Gespeichert', { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();

  await chef.getByRole('link', { name: 'Etiketten' }).first().click();
  await chef
    .getByRole('combobox', { name: 'Vorlage' })
    .selectOption('Stromverteiler, 60 × 45,5 mm');
  await chef.goto('/lager');
  await chef.getByRole('link', { name: 'Robe Spiider' }).filter({ visible: true }).first().click();
  await chef.getByRole('link', { name: 'Etiketten drucken' }).click();
  // Die geänderte Vorlage war der Standard und gilt deshalb ohne Auswahl.
  await expect(chef.locator('canvas[data-ready]').first()).toBeVisible();
  const labels = await chef.locator('canvas').count();
  // Auf ganze Millimeter gerundet, jedes Etikett auf genau einer Seite.
  expect(await pdfPages()).toEqual(Array(labels).fill([60, 46]));
  await chef.getByRole('link', { name: 'Vorlagen bearbeiten' }).click();
  await expect(chef.getByRole('button', { name: /Freier Text Nur mit/ })).toBeVisible();

  // Auch mit langem Namen und Warnungen bleibt am Handy alles im Bild.
  await chef.setViewportSize({ width: 320, height: 640 });
  await showArea('Etikett');
  await chef.getByRole('button', { name: '40 × 20', exact: true }).click();
  await chef.getByLabel('Name der Vorlage').fill('Stromverteiler mit Fehlerstromschutz');
  await expect(preview.getByText('Passt nicht mehr aufs Etikett.').first()).toBeVisible();
  const { width, height } = (await preview.boundingBox())!;
  expect(width).toBe(320);
  // Unter der Vorschau muss Platz für die Einstellungen bleiben.
  expect(height).toBeLessThan(400);
  await expect(save).toBeInViewport({ ratio: 1 });
});

/** Auf kleineren Bildschirmen liegen Bausteine, Etikett und Vorlagen hinter Reitern. */
async function showArea(name: string) {
  const tab = chef.getByRole('group', { name: 'Bereiche' }).getByRole('button', { name });
  if (await tab.isVisible()) await tab.click();
}

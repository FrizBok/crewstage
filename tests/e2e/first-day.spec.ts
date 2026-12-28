import { type Browser, devices, expect, type Page, test } from '@playwright/test';

const password = 'Traverse und Käse 42';

test.describe.configure({ mode: 'serial' });

let chef: Page;
let technician: Page;

test.beforeAll(async ({ browser }) => {
  chef = await browser.newPage();
  technician = await phone(browser);
});

async function phone(browser: Browser): Promise<Page> {
  const { viewport, userAgent, isMobile, hasTouch } = devices['Pixel 7'];
  const context = await browser.newContext({ viewport, userAgent, isMobile, hasTouch });
  return context.newPage();
}

test('ohne Anmeldung führt jede Seite zur Anmeldung', async ({ page }) => {
  for (const path of ['/', '/profil', '/einstellungen/nutzer', '/betreiber/firmen']) {
    await page.goto(path);
    await expect(page).toHaveURL('/anmelden');
  }
  expect((await page.request.get('/api/logo/x')).status()).toBe(401);
});

test('der Betreiber nimmt seinen Link an und landet in seinem Bereich', async () => {
  await chef.goto(process.env.E2E_LINK!);
  await chef.getByLabel('Neues Passwort').fill('kurz');
  await chef.getByRole('button', { name: 'Loslegen' }).click();
  await expect(chef.getByText('Nimm mindestens 10 Zeichen.')).toBeVisible();
  await chef.getByLabel('Neues Passwort').fill(password);
  await chef.getByRole('button', { name: 'Loslegen' }).click();
  await expect(chef).toHaveURL('/betreiber/firmen');

  await chef.goto(process.env.E2E_LINK!);
  await expect(chef.getByRole('heading', { name: 'Der Link gilt nicht mehr' })).toBeVisible();
  await chef.goto('/einstellungen/firma');
  await expect(chef).toHaveURL('/betreiber/firmen');
});

test('er legt seine eigene Firma an und wechselt hin und her', async () => {
  await chef.getByRole('link', { name: /Eigene Firma anlegen/ }).click();
  await chef.getByLabel('Name der Firma').fill('Probe GmbH');
  await chef.getByRole('button', { name: 'Eigene Firma anlegen' }).click();
  await expect(chef.getByRole('heading', { name: 'Heute', exact: true })).toBeVisible();
  await chef.getByRole('link', { name: 'Betreiber' }).click();
  await expect(chef.getByRole('link', { name: /Probe GmbH.*Deine Firma/ })).toBeVisible();
  await chef.getByRole('link', { name: 'Meine Firma' }).click();
  await expect(chef.getByRole('heading', { name: 'Heute', exact: true })).toBeVisible();
});

test('der Chef trägt Firmendaten und Logo ein', async () => {
  await chef.goto('/einstellungen/firma');
  await chef.getByLabel('Straße und Hausnummer').fill('Hafenstraße 5');
  await chef.getByLabel('PLZ').fill('01067');
  await chef.getByLabel('Ort').fill('Dresden');
  await chef.getByLabel('E-Mail').fill('keine Adresse');
  await chef.getByRole('button', { name: 'Speichern' }).click();
  await expect(chef.getByLabel('E-Mail')).toHaveAttribute('aria-invalid', 'true');
  await expect(chef.getByLabel('Ort')).toHaveValue('Dresden');

  await chef.getByLabel('E-Mail').fill('info@example.com');
  await chef.getByRole('button', { name: 'Speichern' }).click();
  await expect(chef.getByText('Gespeichert')).toBeVisible();

  await chef.getByLabel('Logo wählen').setInputFiles({
    name: 'falsch.png',
    mimeType: 'image/png',
    buffer: Buffer.from('kein Bild'),
  });
  await expect(chef.getByText('Nimm ein Bild als PNG, JPG oder WebP.')).toBeVisible();
  for (const [width, height] of [
    [900, 900],
    [1600, 300],
    [300, 1600],
  ] as const) {
    await chef.getByLabel('Logo wählen').setInputFiles({
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: await image(width, height),
    });
    const logo = chef.getByRole('img', { name: 'Aktuelles Logo' });
    await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(width);
    const overflow = await logo.evaluate((img) => {
      const [inner, outer] = [img, img.parentElement!].map((e) => e.getBoundingClientRect());
      return Math.max(inner!.bottom - outer!.bottom, inner!.right - outer!.right);
    });
    expect(overflow, `Logo ${width} x ${height} bleibt im Rahmen`).toBeLessThanOrEqual(0);
  }
});

function image(width: number, height: number): Promise<Buffer> {
  return chef
    .evaluate(
      ([w, h]) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
        canvas.getContext('2d')!.fillRect(0, 0, w!, h!);
        return canvas.toDataURL('image/png').split(',')[1]!;
      },
      [width, height],
    )
    .then((data) => Buffer.from(data, 'base64'));
}

test('der Chef lädt jemanden ein, der am Handy beitritt', async () => {
  await chef.goto('/einstellungen/nutzer');
  await chef.getByRole('link', { name: 'Person einladen' }).click();
  await chef.getByLabel('Name').fill('Jo Techniker');
  await chef.getByLabel('E-Mail').fill('jo@example.com');
  await chef.getByLabel('Techniker').uncheck();
  await chef.getByRole('button', { name: 'Einladen' }).click();
  await expect(chef.getByText('Wähl mindestens eine Rolle.')).toBeVisible();
  await expect(chef.getByLabel('Techniker')).not.toBeChecked();
  await chef.getByLabel('Techniker').check();
  await chef.getByRole('button', { name: 'Einladen' }).click();
  await chef.getByRole('button', { name: 'Link kopieren' }).click();
  await expect(chef.getByRole('button', { name: 'Link kopiert' })).toBeVisible();
  const link = await chef.evaluate(() => navigator.clipboard.readText());

  await technician.goto(link);
  await expect(technician.getByRole('heading', { name: 'Hallo Jo Techniker' })).toBeVisible();
  await technician.getByLabel('Neues Passwort').fill(password);
  await technician.getByRole('button', { name: 'Loslegen' }).click();
  await expect(technician.getByRole('heading', { name: 'Heute', exact: true })).toBeVisible();
});

test('er legt eine zweite Firma an, deren Chef nur die eigene sieht', async ({ browser }) => {
  await chef.goto('/betreiber/firmen');
  await chef.getByRole('link', { name: 'Firma anlegen', exact: true }).click();
  await chef.getByLabel('Name der Firma').fill('Klangwerk Nord');
  await chef.getByLabel('Name des Chefs').fill('Robin Neu');
  await chef.getByLabel('E-Mail des Chefs').fill(process.env.E2E_EMAIL!);
  await chef.getByRole('button', { name: 'Firma anlegen' }).click();
  await expect(chef.getByText('Das ist deine eigene E-Mail.')).toBeVisible();
  await expect(chef.getByLabel('Name der Firma')).toHaveValue('Klangwerk Nord');
  await chef.getByLabel('E-Mail des Chefs').fill('robin@example.com');
  await chef.getByRole('button', { name: 'Firma anlegen' }).click();
  await expect(chef.getByText('Gib Robin Neu diesen Link')).toBeVisible();
  await chef.getByRole('link', { name: 'Fertig' }).click();
  await chef.getByRole('link', { name: /Klangwerk Nord.*Eingeladen/ }).click();
  await chef.getByRole('button', { name: 'Neuen Link erstellen' }).click();
  const link = await chef.locator('.app-link-box').textContent();

  const robin = await phone(browser);
  await robin.goto(link!);
  await robin.getByLabel('Neues Passwort').fill(password);
  await robin.getByRole('button', { name: 'Loslegen' }).click();
  await expect(robin.getByRole('heading', { name: 'Erste Schritte' })).toBeVisible();
  await robin.goto('/einstellungen/nutzer');
  await expect(robin.getByRole('link', { name: /Robin Neu/ })).toBeVisible();
  await expect(robin.getByText('Jo Techniker')).toHaveCount(0);
  for (const page of ['firmen', 'firmen/neu', 'firmen/eigene', 'versand', 'profil']) {
    await robin.goto(`/betreiber/${page}`);
    await expect(robin.getByRole('heading', { name: 'Diese Seite gibt es nicht' })).toBeVisible();
  }
  await robin.context().close();
  await chef.goto('/betreiber/firmen');
  await expect(chef.getByRole('link', { name: /Klangwerk Nord.*Aktiv/ })).toBeVisible();
});

test('ein Techniker sieht keine Einstellungen', async () => {
  await technician.getByRole('link', { name: 'Mehr', exact: true }).click();
  await expect(technician.getByRole('link', { name: 'Profil' })).toBeVisible();
  await expect(technician.getByRole('link', { name: 'Einstellungen' })).toHaveCount(0);
  for (const page of ['nutzer', 'firma', 'e-mail', 'protokoll']
    .map((page) => `/einstellungen/${page}`)
    .concat('/betreiber/firmen')) {
    await technician.goto(page);
    await expect(
      technician.getByRole('heading', { name: 'Diese Seite gibt es nicht' }),
    ).toBeVisible();
  }
});

test('die Darstellung bleibt nach dem Neuladen', async () => {
  await technician.goto('/profil');
  const background = () =>
    technician.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  await technician.getByRole('button', { name: 'Dunkel' }).click();
  expect(await background()).toBe('rgb(10, 15, 29)');
  await technician.reload();
  expect(await background()).toBe('rgb(10, 15, 29)');
  await technician.getByRole('button', { name: 'Hell' }).click();
  expect(await background()).toBe('rgb(255, 255, 255)');
});

test('keine Seite lässt sich am Handy seitlich verschieben, und Datumsfelder sind normal groß', async ({
  browser,
}) => {
  const page = await phone(browser);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.context().addCookies(await chef.context().cookies());
  for (const path of ['/', '/profil', '/einstellungen/nutzer', '/einstellungen/nutzer/neu']
    .concat(['/einstellungen/firma', '/einstellungen/e-mail', '/einstellungen/protokoll'])
    .concat([
      '/betreiber/firmen',
      '/betreiber/firmen/neu',
      '/betreiber/versand',
      '/betreiber/sicherung',
    ])
    .concat(['/anmelden', '/passwort-vergessen'])) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect([path, overflow]).toEqual([path, 0]);
  }
  await page.goto('/einstellungen/protokoll');
  for (const label of ['Von', 'Bis']) {
    const box = await page.getByLabel(label, { exact: true }).boundingBox();
    expect(box!.height).toBe(44);
    expect(box!.width).toBeLessThanOrEqual(208);
  }
  await page.context().close();
});

test('Sperren beendet die Anmeldung sofort', async () => {
  await chef.goto('/einstellungen/nutzer');
  await chef.getByRole('link', { name: /Jo Techniker/ }).click();
  await chef.getByRole('button', { name: 'Zugang sperren' }).click();
  await chef.getByRole('dialog').getByRole('button', { name: 'Sperren' }).click();
  await expect(chef.getByText('Ist gesperrt')).toBeVisible();
  await technician.goto('/');
  await expect(technician).toHaveURL('/anmelden');
  await chef.getByRole('button', { name: 'Entsperren' }).click();
  await expect(chef.getByText('Ist aktiv')).toBeVisible();
});

test('das Protokoll nennt, wer was geändert hat', async () => {
  await chef.goto('/einstellungen/protokoll');
  await expect(chef.getByText('Zugang: aktiv → gesperrt')).toBeVisible();
  await expect(chef.getByText('Ort: leer → Dresden')).toBeVisible();
  await chef.getByLabel('Von').fill('2020-01-01');
  await chef.getByLabel('Bis').fill('2020-01-02');
  await chef.getByRole('button', { name: 'Anzeigen' }).click();
  await expect(chef.getByText('In diesem Zeitraum hat niemand etwas geändert.')).toBeVisible();
});

test('abmelden und wieder anmelden', async () => {
  await chef.goto('/profil');
  await chef.getByRole('button', { name: 'Abmelden' }).click();
  await expect(chef).toHaveURL('/anmelden');
  await chef.getByLabel('E-Mail').fill(process.env.E2E_EMAIL!);
  await chef.getByLabel('Passwort', { exact: true }).fill('falsches Passwort');
  await chef.getByRole('button', { name: 'Anmelden' }).click();
  await expect(chef.getByText('E-Mail oder Passwort stimmt nicht.')).toBeVisible();
  await expect(chef.getByLabel('E-Mail')).toHaveValue(process.env.E2E_EMAIL!);
  await chef.getByLabel('Passwort', { exact: true }).fill(password);
  await chef.getByRole('button', { name: 'Anmelden' }).click();
  await expect(chef.getByRole('heading', { name: 'Heute', exact: true })).toBeVisible();
});

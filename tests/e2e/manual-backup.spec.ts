import { devices, expect, test } from '@playwright/test';

/* Sicherung von Hand. Braucht den Betreiber und Techniker Jo aus first-day.spec.ts. */

const password = 'Traverse und Käse 42';

test('der Betreiber erstellt eine Sicherung und lädt sie herunter', async ({ page }) => {
  await page.goto('/anmelden');
  await page.getByLabel('E-Mail').fill(process.env.E2E_EMAIL!);
  await page.getByLabel('Passwort').fill(password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByRole('link', { name: 'Betreiber' }).click();
  await page.getByRole('link', { name: 'Sicherung' }).click();
  await expect(page.getByText('Noch keine Sicherung.')).toBeVisible();

  // Mit diesem Passwort spielt tests/smoke.sh die Datei danach zurück.
  const secret = 'Sicherung für später 7';
  await page.getByLabel('Passwort für diese Sicherung').fill(secret);
  await page.getByLabel('Passwort wiederholen').fill('vertippt');
  await page.getByRole('button', { name: 'Sicherung erstellen' }).click();
  await expect(page.getByText('Die beiden Passwörter sind verschieden.')).toBeVisible();

  await page.getByLabel('Passwort für diese Sicherung').fill(secret);
  await page.getByLabel('Passwort wiederholen').fill(secret);
  await page.getByRole('button', { name: 'Sicherung erstellen' }).click();
  await expect(page.getByText('Die Sicherung wird erstellt.')).toBeVisible();
  const link = page.getByRole('link', { name: /Herunterladen/ });
  await expect(link).toBeVisible({ timeout: 25_000 });

  const waiting = page.waitForEvent('download');
  await link.click();
  const download = await waiting;
  expect(download.suggestedFilename()).toMatch(/^crewstage-.+\.tar$/);
  await download.saveAs('test-results/sicherung.tar');
  await expect(page.getByText(/^Test Chef, .* MB$/)).toBeVisible();
});

test('sonst kommt niemand an die Sicherung', async ({ browser }) => {
  const stranger = await browser.newContext({
    ...devices['Pixel 7'],
    baseURL: test.info().project.use.baseURL,
  });
  expect((await stranger.request.get('/api/sicherung')).status()).toBe(401);
  const page = await stranger.newPage();
  await page.goto('/anmelden');
  await page.getByLabel('E-Mail').fill('jo@example.com');
  await page.getByLabel('Passwort').fill(password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Heute', exact: true })).toBeVisible();
  expect((await stranger.request.get('/api/sicherung')).status()).toBe(401);
  await page.goto('/betreiber/sicherung');
  await expect(page.getByRole('heading', { name: 'Diese Seite gibt es nicht' })).toBeVisible();
  await stranger.close();
});

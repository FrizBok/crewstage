import { defineConfig, devices } from '@playwright/test';

/** Läuft gegen eine frische, laufende Instanz. Gestartet von tests/smoke.sh mit E2E=1. */
export default defineConfig({
  testDir: 'tests/e2e',
  // Die Schritte bauen aufeinander auf wie bei einer echten Firma am ersten Tag.
  workers: 1,
  forbidOnly: true,
  reporter: 'line',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    ...devices['Desktop Chrome'],
    locale: 'de-DE',
    permissions: ['clipboard-read', 'clipboard-write'],
    screenshot: 'only-on-failure',
  },
});

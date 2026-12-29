const { defineConfig } = require('@playwright/test');

const PORT = process.env.E2E_PORT || '3100';
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true };

module.exports = defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0, // A test that only passes sometimes needs fixing.
  workers: process.env.CI ? 2 : undefined,
  reporter: 'list',
  use: {
    actionTimeout: 8000,
    baseURL: `http://localhost:${PORT}`,
    locale: 'en-US',
    timezoneId: 'Europe/Amsterdam',
    ...phone,
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: {
    command: 'node e2e/serve.js',
    env: { PORT },
    url: `http://localhost:${PORT}`,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
  },
});

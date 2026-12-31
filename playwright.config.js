const { defineConfig } = require('@playwright/test');

const PORT = process.env.E2E_PORT || '3100';
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true };

module.exports = defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0, // A test that only passes sometimes needs fixing.
  workers: process.env.CI ? 2 : undefined, // The browsers and the app keep all four processors busy. With 4, each test takes twice as long.
  reporter: 'list',
  use: {
    actionTimeout: 8000,
    baseURL: `http://localhost:${PORT}`,
    locale: 'en-US',
    timezoneId: 'Europe/Amsterdam',
    ...phone,
  },
  // Most people play on an iPhone, so WebKit runs the tests. Chromium only gets the ones tagged @both, for what browsers do
  // in their own way and what's used most, and @chromium, for what only happens there.
  projects: [
    { name: 'webkit', use: { browserName: 'webkit' }, grepInvert: /@chromium/ },
    { name: 'chromium', use: { browserName: 'chromium' }, grep: /@both|@chromium/ },
  ],
  webServer: {
    command: 'node e2e/serve.js',
    env: { PORT },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: Boolean(process.env.CI), // screens.yml starts it ahead of time.
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
  },
});

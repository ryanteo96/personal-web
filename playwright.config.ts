import { defineConfig, devices } from '@playwright/test';

// Tests run against `dist/`, so run `npm run build` first.
// PORT moves both servers, for when something else holds these.
const port = Number(process.env.PORT ?? 4321);
const site = `http://localhost:${port}`;
/** Life with every section filled from test data, built to a folder that is never deployed. */
export const filled = `http://localhost:${port + 1}`;
// Without --ignore-lock, Astro moves preview to the background when a coding agent runs it.
const preview = 'npm run preview -- --ignore-lock';
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: { baseURL: site },
  webServer: [
    { command: `${preview} --port ${port}`, url: site },
    {
      command: `npx astro build --outDir dist-filled && ${preview} --port ${port + 1} --outDir dist-filled`,
      url: filled,
      env: { LIFE_CONTENT: 'tests/fixtures/life' },
    },
  ],
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'phone', use: devices['Pixel 7'] },
  ],
});

import { defineConfig, devices } from '@playwright/test';

// Tests run against `dist/`, so run `npm run build` first.
// PORT moves both servers, for when something else holds these.
const port = Number(process.env.PORT ?? 4321);
const site = `http://localhost:${port}`;
/** Every Life section filled from test data, the CV links on and a made-up Analytics ID, built to a folder that is never deployed. */
export const filled = `http://localhost:${port + 1}`;
// Without --ignore-lock, Astro moves preview to the background when a coding agent runs it.
const preview = 'npm run preview -- --ignore-lock';
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // The default is half the cores. The site's tests mostly wait, so CI can use all four.
  workers: process.env.CI ? '100%' : undefined,
  use: { baseURL: site },
  webServer: [
    {
      // Not `npm run preview`, which serves whichever folder was built last. This runs the Worker
      // with a local D1 database.
      command:
        `npx wrangler d1 migrations apply DB --local && ` +
        `npx wrangler dev -c dist/server/wrangler.json --persist-to .wrangler/state --port ${port} --inspector-port 0`,
      url: site,
    },
    {
      command: `npx astro build --outDir dist-filled && ${preview} --port ${port + 1} --outDir dist-filled`,
      url: filled,
      // Any existing file turns the CV links on; see src/cv.ts.
      env: {
        LIFE_CONTENT: 'tests/fixtures/life',
        CV_FILE: 'package.json',
        PUBLIC_GA_MEASUREMENT_ID: 'G-TEST000000',
      },
    },
  ],
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'phone', use: devices['Pixel 7'] },
  ],
});

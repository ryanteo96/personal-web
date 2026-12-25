import { defineConfig, devices } from '@playwright/test';

// Tests run against `dist/`, so run `npm run build` first.
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: { baseURL: 'http://localhost:4321' },
  webServer: {
    // Without --ignore-lock, Astro moves preview to the background when a coding agent runs it.
    command: 'npm run preview -- --ignore-lock',
    url: 'http://localhost:4321',
  },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'phone', use: devices['Pixel 7'] },
  ],
});

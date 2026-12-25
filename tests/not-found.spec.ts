import { expect, test } from '@playwright/test';

// `astro preview` here. In production, `not_found_handling` in wrangler.jsonc does the same.
test('an unknown URL returns the torn-out page with HTTP 404', async ({ page }) => {
  const response = await page.goto('/no-such-page/');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page was torn out');
  await page.getByRole('link', { name: 'Back to home' }).click();
  await expect(page).toHaveURL('/');
});

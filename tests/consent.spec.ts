import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { filled } from '../playwright.config';
import { openLid } from './lid';

// The filled build has a made-up measurement ID. Nothing here reaches Google: every request is answered locally.
let google: string[] = [];
test.use({ baseURL: filled });
test.beforeEach(async ({ context }) => {
  google = [];
  await context.route(/google|doubleclick/, (route) => {
    google.push(route.request().url());
    return route.fulfill({ contentType: 'text/javascript', body: '' });
  });
});

const slip = (page: Page) => page.getByRole('region', { name: 'May I count your visit?' });
const views = (page: Page) =>
  page.evaluate(() =>
    (window.dataLayer ?? [])
      .filter((entry) => entry[1] === 'page_view')
      .map((entry) => new URL(entry[2].page_location).pathname),
  );
const turnTo = async (page: Page, label: string, path: string) => {
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: label }).click();
  await expect(page).toHaveURL(path);
  await expect(page.locator('html')).not.toHaveClass(/turning/);
};

test('nothing is asked of Google while the slip is ignored or after it is declined', async ({
  page,
}) => {
  await page.goto('/');
  await turnTo(page, 'Experience', '/experience/');
  await expect(slip(page)).toBeVisible();
  await slip(page).getByRole('button', { name: 'Decline' }).click();
  await expect(slip(page)).toBeHidden();
  await turnTo(page, 'Life', '/life/');
  await page.reload();
  await expect(slip(page)).toBeHidden();
  expect(google).toEqual([]);
});

test('after Accept, each page counts once, and the choice can be taken back', async ({ page }) => {
  await page.goto('/');
  await openLid(page);
  await slip(page).getByRole('button', { name: 'Accept' }).click();
  await turnTo(page, 'Experience', '/experience/');
  await turnTo(page, 'Contact', '/contact/');
  await expect.poll(() => views(page)).toEqual(['/', '/experience/', '/contact/']);
  expect(google).toEqual(['https://www.googletagmanager.com/gtag/js?id=G-TEST000000']);

  await page.reload();
  await expect(slip(page)).toBeHidden();
  await expect.poll(() => views(page)).toEqual(['/contact/']);

  await page.evaluate(() => (document.cookie = '_ga=1; path=/'));
  const reopen = page.getByRole('button', { name: 'Analytics choice' });
  await reopen.click();
  await expect(slip(page)).toBeFocused();
  await slip(page).getByRole('button', { name: 'Decline' }).click();
  await expect(reopen).toBeFocused();
  await turnTo(page, 'Home', '/');
  expect(await views(page)).toEqual(['/contact/']);
  expect(await page.evaluate(() => document.cookie)).not.toContain('_ga');
});

test('accepting before the page has finished loading counts it once', async ({ page }) => {
  let finish!: () => void;
  const held = new Promise<void>((resolve) => (finish = resolve));
  await page.route(/\.woff2$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await openLid(page);
  await slip(page).getByRole('button', { name: 'Accept' }).click();
  expect(await page.evaluate(() => document.readyState)).not.toBe('complete');
  finish();
  await page.waitForLoadState('load');
  await turnTo(page, 'Experience', '/experience/');
  await expect.poll(() => views(page)).toEqual(['/', '/experience/']);
});

test('declining in one tab stops page views in another that is already open', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await openLid(page);
  await slip(page).getByRole('button', { name: 'Accept' }).click();
  const other = await context.newPage();
  await other.goto('/');
  await expect.poll(() => views(other)).toEqual(['/']);

  await turnTo(page, 'Contact', '/contact/');
  await page.getByRole('button', { name: 'Analytics choice' }).click();
  await slip(page).getByRole('button', { name: 'Decline' }).click();
  await other.bringToFront();
  await turnTo(other, 'Experience', '/experience/');
  await expect
    .poll(() => other.evaluate(() => (window as any)['ga-disable-G-TEST000000']))
    .toBe(true);
  expect(await views(other)).toEqual(['/']);
});

test('the slip comes first by keyboard, passes axe and lets focus leave', async ({ page }) => {
  await page.goto('/experience/');
  await expect(slip(page)).toBeVisible();
  expect((await new AxeBuilder({ page }).include('.consent').analyze()).violations).toEqual([]);
  for (const name of ['Accept', 'Decline']) {
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name })).toBeFocused();
  }
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('.consent'))).toBe(false);
});

test('a build without a measurement ID has no slip', async ({ page, baseURL }) => {
  await page.goto(baseURL!.replace(/\d+$/, (port) => `${Number(port) - 1}`));
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('[data-consent], .consent')).toHaveCount(0);
});

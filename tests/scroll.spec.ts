import { expect, test, type Page } from '@playwright/test';
import { filled } from '../playwright.config';
import { paper, scrolled, scrollPaper } from './paper';

const items = '.spread > .page .life :is(.photos .photo, .passport li, .tickets li, .insert)';
const opacities = (page: Page) =>
  page.locator(items).evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).opacity)));
// Both Pages of a desktop's spread scroll, each by itself.
const toEnd = (page: Page) =>
  page
    .locator('.hold > .book > .spread, .hold > .book > .spread > .page')
    .evaluateAll((els) => els.forEach((el) => (el.scrollTop = el.scrollHeight)));
const allShown = (page: Page) =>
  expect.poll(async () => Math.min(...(await opacities(page)))).toBe(1);

test.describe('with every section filled', () => {
  test.use({ baseURL: filled });

  test('items stay on when scrolled back past, and on the next visit', async ({ page }) => {
    await page.goto('/life/');
    await toEnd(page);
    await allShown(page);
    await scrollPaper(page, 0);
    await page.waitForTimeout(1100);
    expect(Math.min(...(await opacities(page)))).toBe(1);
    for (const [label, path] of [
      ['Contact', /contact/],
      ['Life', /life/],
    ] as const) {
      await page.getByRole('link', { name: label }).click();
      await expect(page).toHaveURL(path);
      await expect(page.locator('html')).not.toHaveClass(/turning/);
    }
    await allShown(page);
  });

  test('items are scrubbed in as the paper scrolls, and the window stays put', async ({ page }) => {
    await page.goto('/life/');
    expect(Math.min(...(await opacities(page)))).toBe(0);
    await toEnd(page);
    await allShown(page);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test('turning to and from Life leaves no stuck scroll', async ({ page }) => {
    await page.goto('/contact/');
    const tab = (name: string) => page.getByRole('link', { name });
    for (let i = 0; i < 3; i++) {
      await tab('Life').click();
      await expect(page.locator('.curl')).toHaveCount(0);
      await expect(page).toHaveURL(/life/);
      await expect(tab('Life')).toBeFocused();
      await toEnd(page);
      await allShown(page);
      await tab('Contact').click();
      await expect(page.locator('.curl')).toHaveCount(0);
      await expect(page).toHaveURL(/contact/);
      expect(await scrolled(page)).toBe(0);
    }
  });

  test('going back to Life returns to where it was scrolled', async ({ page }) => {
    await page.goto('/life/');
    await paper(page).hover();
    await page.mouse.wheel(0, 900);
    await expect.poll(() => scrolled(page)).toBeGreaterThan(200);
    // Read where the scroll comes to rest, not a point on the way.
    let left = 0;
    await expect
      .poll(async () => left - (left = await scrolled(page)), { intervals: [300] })
      .toBe(0);
    await page.getByRole('link', { name: 'Contact' }).click();
    await expect(page).toHaveURL(/contact/);
    await expect(page.locator('.curl')).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/life/);
    await expect.poll(async () => Math.abs((await scrolled(page)) - left)).toBeLessThan(10);
  });

  test('going back a second time returns to the latest place, not the first', async ({ page }) => {
    await page.goto('/life/');
    const wheel = async (by: number) => {
      const from = await scrolled(page);
      await paper(page).hover();
      await page.mouse.wheel(0, by);
      // The wheel lands a few frames later, so wait for it to move before reading where it rests.
      await expect.poll(() => scrolled(page)).toBeGreaterThan(from + 100);
      let at = 0;
      await expect.poll(async () => at - (at = await scrolled(page)), { intervals: [300] }).toBe(0);
      return at;
    };
    const landed = async (path: RegExp) => {
      await expect(page).toHaveURL(path);
      await expect(page.locator('html')).not.toHaveClass(/turning/);
    };
    const near = (y: number) =>
      expect.poll(async () => Math.abs((await scrolled(page)) - y)).toBeLessThan(10);

    const first = await wheel(150);
    await page.getByRole('link', { name: 'Contact' }).click();
    await landed(/contact/);
    await page.goBack();
    await landed(/life/);
    await near(first);
    const second = await wheel(150);
    expect(second - first).toBeGreaterThan(100);
    await page.goForward();
    await landed(/contact/);
    await page.goBack();
    await landed(/life/);
    await near(second);
  });

  test('nothing that tapes on can take keyboard focus', async ({ page }) => {
    await page.goto('/life/');
    await expect(page.locator(items).locator('a, button, input, [tabindex]')).toHaveCount(0);
  });

  test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('items are in place', async ({ page }) => {
      await page.goto('/life/');
      expect(Math.min(...(await opacities(page)))).toBe(1);
    });
  });
});

import { expect, test, type Page } from '@playwright/test';
import { filled } from '../playwright.config';

const items = '.spread > .page .life :is(.photos .photo, .passport li, .tickets li, .insert)';
const opacities = (page: Page) =>
  page.locator(items).evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).opacity)));
const toEnd = (page: Page) =>
  page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
const allShown = (page: Page) =>
  expect.poll(async () => Math.min(...(await opacities(page)))).toBe(1);
const desktopOnly = () => test.skip(test.info().project.name !== 'desktop');

test('with only the run log, nothing pins', async ({ page }) => {
  await page.goto('/life/');
  await expect(page.locator('.pin-spacer')).toHaveCount(0);
});

test.describe('with every section filled', () => {
  test.use({ baseURL: filled });

  // The short window is where the book is much taller than the screen, so items can leave the top early.
  for (const height of [720, 600])
    test(`desktop holds the book while items tape on, each one on screen (${height}px tall)`, async ({
      page,
    }) => {
      desktopOnly();
      await page.setViewportSize({ width: height === 600 ? 800 : 1280, height });
      await page.goto('/life/');
      await expect(page.locator('.pin-spacer')).toHaveCount(1);
      expect(Math.max(...(await opacities(page)))).toBe(0);
      const unseen = new Set((await opacities(page)).keys());
      for (let y = 100; y <= 2000; y += 100) {
        await page.evaluate((y) => scrollTo(0, y), y);
        await page.waitForTimeout(1100); // scrub takes 1 s to catch up
        expect(
          await page.locator('.hold').evaluate((el) => el.getBoundingClientRect().top),
        ).toBeCloseTo(0, 1);
        const onScreen = await page.locator(items).evaluateAll((els) =>
          els.map((el) => {
            const box = el.getBoundingClientRect();
            return (
              Number(getComputedStyle(el).opacity) > 0.5 && box.top < innerHeight && box.bottom > 0
            );
          }),
        );
        onScreen.forEach((seen, i) => seen && unseen.delete(i));
      }
      expect([...unseen]).toEqual([]);
      await allShown(page);
      for (const tab of await page.locator('.tabs a').all())
        await expect(tab).toBeInViewport({ ratio: 1 });
    });

  test('items stay on when scrolled back past, and on the next visit', async ({ page }) => {
    await page.goto('/life/');
    await toEnd(page);
    await allShown(page);
    await page.evaluate(() => scrollTo(0, 0));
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
    await expect(page.locator('.pin-spacer')).toHaveCount(0);
  });

  test('a phone scrubs items in without pinning', async ({ page }) => {
    test.skip(test.info().project.name !== 'phone');
    await page.goto('/life/');
    await expect(page.locator('.pin-spacer')).toHaveCount(0);
    expect(Math.min(...(await opacities(page)))).toBe(0);
    await toEnd(page);
    await allShown(page);
  });

  test('turning to and from Life leaves one pin and no stuck scroll', async ({ page }) => {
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
      await expect(page.locator('.pin-spacer')).toHaveCount(0);
      expect(await page.evaluate(() => scrollY)).toBe(0);
    }
  });

  test('going back to Life returns to where it was scrolled', async ({ page }) => {
    await page.goto('/life/');
    await page.mouse.wheel(0, 900);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
    // Read where the scroll comes to rest, not a point on the way.
    let left = 0;
    await expect
      .poll(async () => left - (left = await page.evaluate(() => scrollY)), { intervals: [300] })
      .toBe(0);
    await page.getByRole('link', { name: 'Contact' }).click();
    await expect(page).toHaveURL(/contact/);
    await expect(page.locator('.curl')).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/life/);
    await expect
      .poll(async () => Math.abs((await page.evaluate(() => scrollY)) - left))
      .toBeLessThan(10);
  });

  test('going back a second time returns to the latest place, not the first', async ({ page }) => {
    await page.goto('/life/');
    const scrolled = async (by: number) => {
      const from = await page.evaluate(() => scrollY);
      await page.mouse.wheel(0, by);
      // The wheel lands a few frames later, so wait for it to move before reading where it rests.
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(from + 100);
      let at = 0;
      await expect
        .poll(async () => at - (at = await page.evaluate(() => scrollY)), { intervals: [300] })
        .toBe(0);
      return at;
    };
    const landed = async (path: RegExp) => {
      await expect(page).toHaveURL(path);
      await expect(page.locator('html')).not.toHaveClass(/turning/);
    };
    const near = (y: number) =>
      expect.poll(async () => Math.abs((await page.evaluate(() => scrollY)) - y)).toBeLessThan(10);

    const first = await scrolled(400);
    await page.getByRole('link', { name: 'Contact' }).click();
    await landed(/contact/);
    await page.goBack();
    await landed(/life/);
    await near(first);
    const second = await scrolled(500);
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

    test('items are in place, with no pin', async ({ page }) => {
      await page.goto('/life/');
      expect(Math.min(...(await opacities(page)))).toBe(1);
      await expect(page.locator('.pin-spacer')).toHaveCount(0);
    });
  });
});

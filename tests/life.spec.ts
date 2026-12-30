import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { filled } from '../playwright.config';

const headings = (page: import('@playwright/test').Page) => page.locator('main h2');

// The real content. It grows without code changes, so only what must always hold is checked.
test('no section or photo on Life is empty', async ({ page }) => {
  await page.goto('/life/');
  await expect(page.getByRole('heading', { name: 'Run log' })).toBeVisible();
  const empty = await page
    .locator('main section, main figure, main table, main ul')
    .evaluateAll((els) =>
      els.filter((el) => !el.querySelector('p, img, td, li')).map((el) => el.outerHTML),
    );
  expect(empty).toEqual([]);
});

test('the turning sheet draws Life with its styles', async ({ page }) => {
  await page.goto('/contact/');
  await page.getByRole('link', { name: 'Life' }).click();
  await expect(page.locator('.curl .life h2').first()).toHaveCSS('text-transform', 'uppercase');
});

// Test data from tests/fixtures/life, in a second build that is never deployed.
test.describe('with every section filled', () => {
  test.use({ baseURL: filled });

  test('the six sections show in order', async ({ page }) => {
    await page.goto('/life/');
    await expect(headings(page)).toHaveText([
      'Run log',
      'Photography and travel',
      'Passport',
      'Dive log',
      'Now showing',
      'Reading log',
    ]);
  });

  test('a run with no name or time still shows', async ({ page }) => {
    await page.goto('/life/');
    const row = page
      .getByRole('table', { name: 'Races' })
      .getByRole('row')
      .filter({ hasText: '21 km' });
    await expect(row.getByRole('cell')).toHaveText(['', 'Jul 2029', '21 km', '']);
  });

  test('photos are AVIF and WebP with sizes, and only the headline one loads eagerly', async ({
    page,
  }) => {
    await page.goto('/life/');
    const images = page.locator('main picture img');
    await expect(images).toHaveCount(8);
    for (const [i, img] of (await images.all()).entries()) {
      for (const name of ['alt', 'width', 'height']) await expect(img).toHaveAttribute(name, /.+/);
      await expect(img).toHaveAttribute('loading', i ? 'lazy' : 'eager');
    }
    for (const type of ['image/avif', 'image/webp'])
      await expect(page.locator(`main source[type="${type}"][srcset*=" 240w"]`)).toHaveCount(8);
  });

  test('passes axe and does not scroll sideways', async ({ page }) => {
    await page.goto('/life/');
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
  });
});

test('the run log stays clear of the elastic band', async ({ page }) => {
  for (const width of [761, 820, 961]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/life/');
    const table = (await page.getByRole('table', { name: 'Races' }).boundingBox())!;
    const spread = (await page.locator('.spread').boundingBox())!;
    // The band's left edge is 30px in from the spread's right.
    expect(table.x + table.width, `at ${width}px`).toBeLessThan(spread.x + spread.width - 30);
  }
});

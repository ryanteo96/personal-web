import { expect, test } from '@playwright/test';
import { pages } from '../src/site';

test.use({ javaScriptEnabled: false });

test('the tabs reach every page, and each page is its own', async ({ page }) => {
  const seen = new Set<string>();
  await page.goto('/');
  for (const { href, label } of pages) {
    const nav = page.getByRole('navigation', { name: 'Pages' });
    await nav.getByRole('link', { name: label }).click();
    await expect(page).toHaveURL(href);
    await expect(nav.locator('[aria-current="page"]')).toHaveText(new RegExp(label));
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page).toHaveTitle(`${label} — Ryan Teo`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      new RegExp(`^https://[^/]+${href}$`),
    );
    seen.add((await page.locator('meta[name="description"]').getAttribute('content'))!);
  }
  expect(seen.size).toBe(pages.length);
});

test('nothing around the spread clips a turning page, and nothing scrolls sideways', async ({
  page,
}) => {
  await page.goto('/');
  const clipping = await page.locator('.spread').evaluate((spread) => {
    const clipped: string[] = [];
    // The turning sheet is drawn on the book; the paper inside it scrolls.
    for (let el: Element | null = spread.parentElement; el; el = el.parentElement) {
      const { overflowY, clipPath } = getComputedStyle(el);
      if (overflowY !== 'visible' || clipPath !== 'none') clipped.push(el.tagName);
    }
    return clipped;
  });
  expect(clipping).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
});

test('the notebook is one size on every page, and the window has nothing to scroll', async ({
  page,
}) => {
  const sizes = new Set<string>();
  for (const path of ['/', '/experience/', '/life/', '/contact/']) {
    await page.goto(path);
    sizes.add(
      await page
        .locator('.book')
        .evaluate(
          (book: HTMLElement) =>
            `${book.offsetHeight} ${document.documentElement.scrollHeight - innerHeight}`,
        ),
    );
  }
  expect([...sizes]).toEqual([expect.stringMatching(/ 0$/)]);
});

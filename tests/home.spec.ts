import { expect, test } from '@playwright/test';
import { openLid } from './lid';

test('the name stays on its Page and the Aside clears what follows, at every width', async ({
  page,
}) => {
  await page.goto('/');
  await openLid(page);
  for (const width of [360, 761, 900, 1024, 1280, 1600]) {
    await page.setViewportSize({ width, height: 800 });
    const { spare, gap } = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const name = document.querySelector('.hero h1')!;
      return {
        spare: name.clientWidth - name.scrollWidth,
        // Where the slip runs over to the next page, there is nothing to clear.
        gap:
          box('.slip').left < box('.hero').right
            ? box('.slip').top - box('.hero .aside').bottom
            : Infinity,
      };
    });
    expect(spare, `name at ${width}px`).toBeGreaterThanOrEqual(0);
    expect(gap, `Aside at ${width}px`).toBeGreaterThan(0);
  }
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the name is in place at once', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.hero h1 span')).toHaveCSS('animation-name', 'none');
  });
});

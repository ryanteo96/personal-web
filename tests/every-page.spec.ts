import { globSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Request } from '@playwright/test';

const KB = 1024;

// Every built page is checked, so a new page needs no change here.
const paths = globSync('**/*.html', { cwd: 'dist/client' }).map(
  (file) => '/' + file.replace(/(^|\/)index\.html$/, '$1'),
);
if (!paths.includes('/')) throw new Error('No home page in dist/. Run `npm run build` first.');

for (const path of paths) {
  test(`${path} passes axe`, async ({ page }) => {
    // Tall enough for one page: axe reads writing on a page not yet turned to as lying on the desk.
    await page.setViewportSize({ width: page.viewportSize()!.width, height: 1800 });
    await page.goto(path);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations).toEqual([]);
  });

  // WCAG 1.4.10: no sideways scrolling at 320 CSS px, which is also a 1280px window at 400% zoom.
  test(`${path} reflows at 320px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  });

  // The limits Lighthouse CI can't assert. The rest are in lighthouserc.json.
  test(`${path} meets the image, script and font limits`, async ({ page, baseURL }) => {
    const images: Request[] = [];
    const fonts: string[] = [];
    page.on('requestfinished', (request) => {
      if (request.resourceType() === 'image') images.push(request);
      if (request.resourceType() === 'font') fonts.push(request.url());
    });

    // Turnstile is outside the budget, and never lets the network go idle.
    await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
    await page.goto(path);
    // Scroll to the end so lazy images load too.
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) {
        scrollTo(0, y);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    });
    await page.waitForLoadState('networkidle');

    const sizes = await Promise.all(
      images.map(async (request) => ({
        url: request.url(),
        size: (await request.sizes()).responseBodySize,
      })),
    );
    expect(
      sizes.filter(({ size }) => size > 200 * KB),
      'images over 200 KB',
    ).toEqual([]);
    const total = sizes.reduce((sum, { size }) => sum + size, 0);
    expect(total, 'all images').toBeLessThanOrEqual((path.startsWith('/life') ? 1024 : 400) * KB);

    const blocking = await page
      .locator('script[src]:not([async], [defer], [type="module"])')
      .evaluateAll((scripts) => scripts.map((script) => script.getAttribute('src')));
    expect(blocking, 'render-blocking scripts').toEqual([]);

    expect(
      fonts.filter((url) => !url.startsWith(baseURL!)),
      'fonts not self-hosted',
    ).toEqual([]);
    const preloaded = await page
      .locator('link[rel="preload"][as="font"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
    expect(
      preloaded.filter((href) => !/inter-?tight/i.test(href)),
      'preloaded fonts',
    ).toEqual([]);
  });
}

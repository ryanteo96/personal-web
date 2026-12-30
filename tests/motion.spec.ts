import { expect, test, type Page } from '@playwright/test';

const aside = (page: Page) => page.locator('.hold > .book > .spread .page > .aside');
const stamp = (page: Page) => page.locator('.hold > .book > .spread .page > .stamp');
const opacity = (page: Page) => stamp(page).evaluate((el) => getComputedStyle(el).opacity);
const animation = (page: Page) => aside(page).evaluate((el) => getComputedStyle(el).animationName);

// No page has either yet, so they are written into the Life page as the components would.
// Tall enough that every section is one page, so a turn is always to the section beside it.
test.beforeEach(({ page }) =>
  page.setViewportSize({ width: page.viewportSize()!.width, height: 1800 }),
);

test.beforeEach(async ({ page }) => {
  await page.route('**/life/', async (route) => {
    const response = await route.fetch();
    const extra =
      '<p class="aside">and keep notes on everything else</p><p class="stamp">Open for<br>freelance</p>';
    // Into the leaf, which ends where the flow's end marker begins.
    const body = (await response.text()).replace(/<\/div>(\s*<i class="end")/, `${extra}</div>$1`);
    await route.fulfill({ response, body });
  });
});

test('after a turn the sheet lands, then the handwriting plays, then the Stamp', async ({
  page,
}) => {
  await page.goto('/experience/');
  await page.evaluate(() => {
    const seen = { sheetShowed: false, landed: 0, pressed: 0, dip: 0, blurred: false };
    Object.assign(window, { seen });
    const watch = () => {
      for (const el of document.querySelectorAll('.curl-fresh .aside, .curl-fresh .stamp'))
        if (getComputedStyle(el).visibility !== 'hidden') seen.sheetShowed = true;
      const el = document.querySelector<HTMLElement>('.hold > .book > .spread .page > .stamp');
      if (el) {
        seen.landed ||= performance.now();
        if (Number(getComputedStyle(el).opacity) > 0) seen.pressed ||= performance.now();
        seen.blurred ||= getComputedStyle(el).filter.includes('blur');
        const dipped = el.closest('.window')!;
        seen.dip = Math.max(seen.dip, new DOMMatrix(getComputedStyle(dipped).transform).m42);
      }
      requestAnimationFrame(watch);
    };
    watch();
  });
  await page.getByRole('link', { name: 'Life' }).click();
  await expect(page.locator('.curl-fresh .stamp').first()).toBeAttached();
  await expect.poll(() => opacity(page)).toBe('0.88');
  expect(await animation(page)).toBe('aside-wipe');
  await page.waitForTimeout(600);
  const seen = await page.evaluate(() => (window as any).seen);
  expect(seen.sheetShowed).toBe(false);
  expect(seen.pressed - seen.landed).toBeGreaterThan(700);
  expect(seen.dip).toBeGreaterThan(0);
  expect(seen.blurred).toBe(test.info().project.name === 'desktop');
  await expect(aside(page)).toHaveCSS('animation-duration', '1.2s');
  expect(await stamp(page).evaluate((el) => el.style.filter)).toBe('');
  // The dip leaves no transform behind.
  expect(
    await page
      .locator('.spread, .window, .spread .page')
      .evaluateAll((els) => els.map((el) => (el as HTMLElement).style.transform).join('')),
  ).toBe('');
});

test('both are real text, waiting to play on a first load', async ({ page }) => {
  await page.goto('/life/');
  await expect(page.getByRole('paragraph').filter({ hasText: 'keep notes' })).toHaveCount(1);
  await expect(page.getByRole('paragraph').filter({ hasText: 'freelance' })).toHaveCount(1);
  await expect(aside(page)).toHaveCSS('animation-timing-function', 'steps(22)');
});

for (const [name, use] of [
  ['reduced motion', { reducedMotion: 'reduce' }],
  ['JS off', { javaScriptEnabled: false }],
] as const) {
  test.describe(name, () => {
    test.use(use);

    test('both are complete at first paint, with no dip', async ({ page }) => {
      await page.goto('/life/');
      expect(await animation(page)).toBe('none');
      expect(await opacity(page)).toBe('0.88');
      await page.waitForTimeout(1200);
      expect(
        await page
          .locator('.spread, .window, .page')
          .evaluateAll((els) => els.filter((el) => el.style.transform).length),
      ).toBe(0);
    });
  });
}

test('a page seen before is drawn finished, until a reload', async ({ page }) => {
  const settled = async (label: string, path: RegExp) => {
    await page.getByRole('link', { name: label }).click();
    await expect(page).toHaveURL(path);
    await expect(page.locator('html')).not.toHaveClass(/turning/);
    await expect(page.locator('.hold > .book > .spread .page h1')).toContainText(label);
  };
  await page.goto('/life/');
  await settled('Experience', /experience/);
  await settled('Life', /life/);
  expect(await animation(page)).toBe('none');
  await expect(stamp(page)).toHaveCSS('opacity', '0.88');
  await page.reload();
  expect(await animation(page)).toBe('aside-wipe');
});

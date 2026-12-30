import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { lid } from './lid';

test('Home loads shut, opens by keyboard, and a reload shuts it again', async ({ page }) => {
  await page.goto('/');
  await lid(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.spread h1')).toBeFocused();
  await expect(lid(page)).toBeHidden();
  await expect(page.getByRole('link', { name: 'Ask about a project' })).toBeVisible();
  await expect(page.locator('.spread .stamp')).toHaveCSS('opacity', '0.88');
  // Nothing is left on the layers that moved, or a phone's tabs would no longer be fixed.
  for (const name of ['.spread', '.tabs'])
    expect(
      await page.locator(name).evaluate((el) => {
        const { rotate, scale, transform, clipPath } = getComputedStyle(el);
        return [rotate, scale, transform, clipPath];
      }),
    ).toEqual(['none', 'none', 'none', 'none']);
  // Tall enough for one page: axe reads writing on a page not yet turned to as lying on the desk.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 1800 });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.evaluate(() => scrollTo(0, 300));
  await page.reload();
  await expect(lid(page)).toBeInViewport({ ratio: 1 });
});

test('the keyboard reaching a link under the Lid opens it', async ({ page }) => {
  await page.goto('/');
  const link = page.getByRole('link', { name: 'Ask about a project' });
  await link.focus();
  await expect(lid(page)).toBeHidden();
  await expect(link).toBeFocused();
});

test('a tab opens the Lid before it turns the page, and Home is open on the way back', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(() =>
    new MutationObserver(() => {
      if (document.querySelector('.shut') && document.querySelector('.curl'))
        Object.assign(window, { curledShut: true });
    }).observe(document, { childList: true, subtree: true }),
  );
  const tab = (name: string) => page.locator('.tabs').getByRole('link', { name });
  await tab('Life').click();
  await expect(page).toHaveURL('/life/');
  await expect(page.locator('html')).not.toHaveClass(/turning/);
  await tab('Home').click();
  await expect(page).toHaveURL('/');
  await expect(page.locator('html')).not.toHaveClass(/turning/);
  await expect(page.getByRole('link', { name: 'Ask about a project' })).toBeVisible();
  await expect(lid(page)).toBeHidden();
  expect(await page.evaluate(() => 'curledShut' in window)).toBe(false);
});

test('swiping the Lid turns no page', async ({ page }) => {
  await page.goto('/');
  const box = (await lid(page).boundingBox())!;
  const y = box.y + box.height / 2;
  const x = box.x + box.width / 2;
  if (test.info().project.name === 'phone') {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at, y }] : [] });
    await touch('touchStart', x);
    for (const by of [20, 60, 100]) await touch('touchMove', x - by);
    await touch('touchEnd');
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 200, y, { steps: 5 });
    await page.mouse.up();
  }
  await page.waitForTimeout(500);
  await expect(page.locator('.curl')).toHaveCount(0);
  await expect(page).toHaveURL('/');
});

test('the book opens by itself when its script never arrives', async ({ page }) => {
  await page.route(/\/_astro\/.*\.js$/, (route) => route.abort());
  await page.goto('/');
  await expect(lid(page)).toBeVisible();
  await expect(lid(page)).toBeHidden({ timeout: 8000 });
  await expect(page.getByRole('link', { name: 'Ask about a project' })).toBeVisible();
});

test('only Home has a Lid', async ({ page }) => {
  await page.goto('/experience/');
  await expect(page.locator('.lid')).toHaveCount(0);
});

for (const [name, use] of [
  ['reduced motion', { reducedMotion: 'reduce' }],
  ['JS off', { javaScriptEnabled: false }],
] as const)
  test.describe(name, () => {
    test.use(use);

    test('Home is open from the start', async ({ page }) => {
      await page.goto('/');
      await expect(lid(page)).toBeHidden();
      await expect(page.getByRole('link', { name: 'Ask about a project' })).toBeVisible();
      await expect(page.locator('.spread')).toHaveCSS('rotate', 'none');
    });
  });

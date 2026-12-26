import { expect, test, type Page } from '@playwright/test';

const curl = (page: Page) => page.locator('.curl');

async function open(page: Page, path = '/experience/') {
  await page.goto(path);
  await page.evaluate(() => Object.assign(window, { sameDocument: true, entries: history.length }));
}
const sameDocument = (page: Page) => page.evaluate(() => 'sameDocument' in window);
const newEntries = (page: Page) => page.evaluate(() => history.length - (window as any).entries);

// A point just inside an outer edge, on bare paper below the print.
async function edge(page: Page, side: 'left' | 'right') {
  const box = (await page.locator('.spread').boundingBox())!;
  return { x: side === 'left' ? box.x + 12 : box.x + box.width - 12, y: Math.min(box.y + box.height, page.viewportSize()!.height - 80) - 60, width: box.width };
}

// A finger on phones, a mouse on desktop.
async function drag(page: Page, from: { x: number; y: number }, dx: number, dy = 0) {
  const phone = test.info().project.name === 'phone';
  const cdp = phone ? await page.context().newCDPSession(page) : undefined;
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp!.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  if (cdp) await touch('touchStart', from.x, from.y);
  else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
  }
  for (let i = 1; i <= 10; i++) {
    const [x, y] = [from.x + (dx * i) / 10, from.y + (dy * i) / 10];
    if (cdp) await touch('touchMove', x, y);
    else await page.mouse.move(x, y);
    await page.waitForTimeout(30);
  }
  return () => (cdp ? touch('touchEnd', 0, 0) : page.mouse.up());
}

async function tap(page: Page, side: 'left' | 'right') {
  const { x, y } = await edge(page, side);
  if (test.info().project.name === 'phone') await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

test('a tap on either outer edge turns the page', async ({ page }) => {
  await open(page);
  await tap(page, 'right');
  await expect(curl(page)).toHaveCount(1);
  await expect(page).toHaveURL('/life/');
  await expect(curl(page)).toHaveCount(0);
  await tap(page, 'left');
  await expect(page).toHaveURL('/experience/');
  await expect(curl(page)).toHaveCount(0);
  expect(await sameDocument(page)).toBe(true);
});

test('there is nothing to turn past the first and last pages', async ({ page }) => {
  await open(page, '/');
  await tap(page, 'left');
  await page.goto('/contact/');
  await tap(page, 'right');
  await page.waitForTimeout(300);
  await expect(curl(page)).toHaveCount(0);
  await expect(page).toHaveURL('/contact/');
});

for (const [side, path] of [['right', '/life/'], ['left', '/']] as const) {
  test(`a drag from the ${side} edge past the spine completes the turn`, async ({ page }) => {
    await open(page);
    const from = await edge(page, side);
    const release = await drag(page, from, (side === 'right' ? -0.7 : 0.7) * from.width);
    await expect(curl(page)).toHaveCount(1);
    await expect(page).toHaveURL('/experience/');
    await release();
    await expect(page).toHaveURL(path);
    await expect(curl(page)).toHaveCount(0);
    expect(await sameDocument(page)).toBe(true);
    expect(await newEntries(page)).toBe(1);
  });
}

test('a short drag falls back, with no navigation and no history entry', async ({ page }) => {
  await open(page);
  const from = await edge(page, 'right');
  const release = await drag(page, from, -0.15 * from.width);
  await expect(curl(page)).toHaveCount(1);
  await release();
  await expect(curl(page)).toHaveCount(0);
  await expect(page).toHaveURL('/experience/');
  expect(await newEntries(page)).toBe(0);
  await tap(page, 'right');
  await expect(page).toHaveURL('/life/');
});

test('a vertical drag, a link and text at the edge do not turn the page', async ({ page }) => {
  await open(page);
  await (await drag(page, await edge(page, 'right'), -10, -200))();
  const { x } = await edge(page, 'right');
  await page.locator('.leaf').evaluate((leaf) => {
    leaf.style.padding = '0';
    leaf.innerHTML = '<p style="height:100%;margin:0">text to the edge <a href="#x" style="display:block;height:100%">link</a></p>';
  });
  // Click where the link landed: a phone's lower half can start below the screen.
  const link = page.locator('.leaf a');
  await link.evaluate((a) => a.scrollIntoView({ block: 'center' }));
  const box = (await link.boundingBox())!;
  await page.mouse.click(x, box.y + box.height / 2);
  await expect(page).toHaveURL('/experience/#x');
  await expect(curl(page)).toHaveCount(0);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('an edge tap or swipe just navigates', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      new MutationObserver(() => {
        if (document.querySelector('.curl')) Object.assign(window, { curled: true });
      }).observe(document, { childList: true, subtree: true });
    });
    // The crossfade covers the page while it runs, so wait for it to finish before swiping.
    await page.evaluate(() => {
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = ((update: ViewTransitionUpdateCallback) => {
        const transition = start(update);
        transition.finished.then(() => Object.assign(window, { faded: true }));
        return transition;
      }) as typeof document.startViewTransition;
    });
    await tap(page, 'right');
    await expect(page).toHaveURL('/life/');
    await page.waitForFunction(() => 'faded' in window);
    await (await drag(page, await edge(page, 'left'), 100))();
    await expect(page).toHaveURL('/experience/');
    expect(await page.evaluate(() => 'curled' in window)).toBe(false);
  });
});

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
  return {
    x: side === 'left' ? box.x + 12 : box.x + box.width - 12,
    y: Math.min(box.y + box.height, page.viewportSize()!.height - 80) - 60,
    width: box.width,
  };
}

// A finger on phones, a mouse on desktop.
async function drag(page: Page, from: { x: number; y: number }, dx: number, dy = 0) {
  const phone = test.info().project.name === 'phone';
  const cdp = phone ? await page.context().newCDPSession(page) : undefined;
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp!.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });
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

for (const [side, path] of [
  ['right', '/life/'],
  ['left', '/'],
] as const) {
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
  await (
    await drag(page, await edge(page, 'right'), -10, -200)
  )();
  const { x } = await edge(page, 'right');
  await page.locator('.leaf').evaluate((leaf) => {
    leaf.style.padding = '0';
    leaf.innerHTML =
      '<p style="height:100%;margin:0">text to the edge <a href="#x" style="display:block;height:100%">link</a></p>';
  });
  // Click where the link landed: a phone's lower half can start below the screen.
  const link = page.locator('.leaf a');
  await link.evaluate((a) => a.scrollIntoView({ block: 'center' }));
  const box = (await link.boundingBox())!;
  await page.mouse.click(x, box.y + box.height / 2);
  await expect(page).toHaveURL('/experience/#x');
  await expect(curl(page)).toHaveCount(0);
});

// Holds every request for `path` until released. Routed before `goto`, which also turns the HTTP
// cache off, so the router's prefetch can't answer the navigation.
async function slow(page: Page, path: string) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let requests = 0;
  await page.route(`**${path}`, async (route) => {
    requests++;
    await gate;
    await route.continue();
  });
  return { release, requests: () => requests };
}

// Clicks the Life tab on Experience and waits until its page is being fetched.
async function loadingLife(page: Page) {
  const life = await slow(page, '/life/');
  await open(page);
  // The prefetch on load is the first request; the navigation's own is the second.
  await expect.poll(life.requests).toBe(1);
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Life' }).click();
  await expect.poll(life.requests).toBe(2);
  return life;
}

async function landed(page: Page, path: string) {
  await expect(page).toHaveURL(path);
  await expect(curl(page)).toHaveCount(0);
  await expect(page.locator(`.tabs a[href="${path}"]`)).toHaveAttribute('aria-current', 'page');
}

// The most sheets ever in the document at once.
const countSheets = (page: Page) =>
  page.evaluate(() => {
    Object.assign(window, { sheets: 0 });
    new MutationObserver(() => {
      (window as any).sheets = Math.max(
        (window as any).sheets,
        document.querySelectorAll('.curl').length,
      );
    }).observe(document, { childList: true, subtree: true });
  });

test('a drag from an edge is ignored while a clicked page loads', async ({ page }) => {
  const life = await loadingLife(page);
  await countSheets(page);
  const from = await edge(page, 'left');
  await (
    await drag(page, from, 0.7 * from.width)
  )();
  life.release();
  await landed(page, '/life/');
  expect(await page.evaluate(() => (window as any).sheets)).toBe(1);
  expect(await sameDocument(page)).toBe(true);
});

test('an edge tap is ignored while a clicked page loads', async ({ page }) => {
  const life = await loadingLife(page);
  await tap(page, 'left');
  life.release();
  await landed(page, '/life/');
  expect(await sameDocument(page)).toBe(true);
});

test('the newest tab wins while a page loads', async ({ page }) => {
  const life = await loadingLife(page);
  await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: 'Contact' })
    .click();
  await landed(page, '/contact/');
  life.release();
  await landed(page, '/contact/');
});

test('a link under the moving sheet is ignored', async ({ page }) => {
  await open(page, '/');
  // Clicked the moment the sheet appears, so the sheet is certainly still moving.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('.curl')) return;
      observer.disconnect();
      document.querySelector<HTMLAnchorElement>('.spread > .page a[href="/contact/"]')!.click();
      Object.assign(window, { clicked: true });
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: 'Experience' })
    .click();
  await page.waitForFunction(() => 'clicked' in window);
  await landed(page, '/experience/');
  expect(await sameDocument(page)).toBe(true);
});

test('an edge still turns after a navigation that never leaves the page', async ({ page }) => {
  await page.route('**/contact/', (route) =>
    route.fulfill({
      contentType: 'application/octet-stream',
      headers: { 'content-disposition': 'attachment' },
      body: 'x',
    }),
  );
  await open(page);
  const download = page.waitForEvent('download');
  await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: 'Contact' })
    .click();
  await download;
  await tap(page, 'left');
  await landed(page, '/');
  expect(await sameDocument(page)).toBe(true);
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
    await (
      await drag(page, await edge(page, 'left'), 100)
    )();
    await expect(page).toHaveURL('/experience/');
    expect(await page.evaluate(() => 'curled' in window)).toBe(false);
  });
});

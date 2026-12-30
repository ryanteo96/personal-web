import { expect, test, type Page } from '@playwright/test';
import { openLid } from './lid';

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
  await openLid(page);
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

test.describe('a finger', () => {
  test.beforeEach(() => test.skip(test.info().project.name !== 'phone'));
  const middle = { x: 200, y: 300 };

  // A thumb drifts up or down as it goes, which used to hand the swipe to the browser.
  for (const [name, dx, path] of [
    ['left', -190, '/life/'],
    ['right', 190, '/'],
  ] as const)
    test(`swiping ${name} anywhere turns the page, even over text`, async ({ page }) => {
      await open(page);
      const release = await drag(page, middle, dx, 25);
      await expect(curl(page)).toHaveCount(1);
      await release();
      await landed(page, path);
      expect(await sameDocument(page)).toBe(true);
      expect(await newEntries(page)).toBe(1);
    });

  test('a swipe back folds the paper under the finger, like a swipe forward', async ({ page }) => {
    for (const dx of [-100, 100]) {
      await open(page);
      const { x, width } = (await page.locator('.spread').boundingBox())!;
      await drag(page, middle, dx);
      // The arriving page is uncovered from the side the finger came from, as far as it has moved.
      const shown = () =>
        page
          .locator('.curl-scene')
          .first()
          .evaluate((scene) => {
            const points = (scene as HTMLElement).style.clipPath.matchAll(/([-\d.]+)px [-\d.]+px/g);
            return [...points].map((point) => Number(point[1]));
          });
      const xs = await shown();
      if (dx < 0) expect(Math.min(...xs)).toBeCloseTo(x + width + dx, -1);
      else expect(Math.max(...xs)).toBeCloseTo(x + dx, -1);
      await expect(page.locator('.curl-bleed')).toBeVisible();
    }
  });

  for (const [side, path] of [
    ['right', '/life/'],
    ['left', '/'],
  ] as const)
    test(`a swipe from the ${side} side of the screen is not left to the browser`, async ({
      page,
    }) => {
      await open(page);
      const { width } = page.viewportSize()!;
      const refused = page.evaluate(
        () =>
          new Promise((resolve) =>
            addEventListener('touchstart', (event) => resolve(event.defaultPrevented)),
          ),
      );
      const x = side === 'right' ? width - 4 : 4;
      const release = await drag(page, { x, y: 300 }, side === 'right' ? -200 : 200, 20);
      expect(await refused).toBe(true);
      await expect(curl(page)).toHaveCount(1);
      await release();
      await landed(page, path);
    });

  test('the side of the screen still scrolls', async ({ page }) => {
    await open(page);
    const x = page.viewportSize()!.width - 4;
    await (
      await drag(page, { x, y: 500 }, 0, -300)
    )();
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(200);
    await expect(page).toHaveURL('/experience/');
  });

  test('a short flick turns the page', async ({ page }) => {
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y: 300 }] : [] });
    await touch('touchStart', 300);
    for (const x of [260, 220, 190]) await touch('touchMove', x);
    await touch('touchEnd');
    await landed(page, '/life/');
  });

  test('a pinch does not turn the page', async ({ page }) => {
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...xs: number[]) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: xs.map((x, id) => ({ x, y: 300, id })),
      });
    await touch('touchStart', 220);
    await touch('touchStart', 220, 180);
    for (const d of [20, 60, 100]) await touch('touchMove', 220 + d, 180 - d);
    await touch('touchEnd');
    await page.waitForTimeout(600);
    await expect(curl(page)).toHaveCount(0);
    await expect(page).toHaveURL('/experience/');
  });

  test('a tab still answers when a swiped page is slow to load', async ({ page }) => {
    await open(page);
    // Read by the swipe, then held when the router asks for it.
    let requests = 0;
    await page.route('**/life/', async (route) => {
      if (++requests === 1) await route.continue();
    });
    await (
      await drag(page, middle, -190)
    )();
    await expect.poll(() => requests).toBe(2);
    await page.waitForTimeout(600); // the sheet lands in 0.35 s
    await page.locator('.tabs a[href="/contact/"]').click();
    await landed(page, '/contact/');
  });

  test('a tap that wobbles does not turn the page', async ({ page }) => {
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    const at = (x: number) => ({ touchPoints: [{ x, y: 300 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', ...at(300) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', ...at(284) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(600);
    await expect(curl(page)).toHaveCount(0);
    await expect(page).toHaveURL('/experience/');
  });

  test('scrolling and swiping in a field do not turn the page', async ({ page }) => {
    await open(page);
    await (
      await drag(page, { x: 200, y: 500 }, 20, -300)
    )();
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
    await expect(curl(page)).toHaveCount(0);
    await expect(page).toHaveURL('/experience/');
    await open(page, '/contact/');
    const field = page.getByLabel('From');
    await field.scrollIntoViewIfNeeded();
    const box = (await field.boundingBox())!;
    await (
      await drag(page, { x: box.x + 30, y: box.y + 10 }, 200)
    )();
    await page.waitForTimeout(300);
    await expect(curl(page)).toHaveCount(0);
    await expect(page).toHaveURL('/contact/');
  });

  test('going forward draws the page where it was left', async ({ page }) => {
    await open(page, '/life/');
    await page.locator('.tabs a[href="/experience/"]').click();
    await landed(page, '/experience/');
    await page.evaluate(() => scrollTo(0, 400));
    // The address changes before the page does, so wait for the live page's own h1.
    const h1 = page.locator('.hold > .book > .spread > .page h1');
    await page.goBack();
    await expect(h1).toHaveText('Life');
    await landed(page, '/life/');
    await page.evaluate(() => {
      const look = () => {
        const h1 = document.querySelector('.curl-scene h1');
        if (h1?.getClientRects().length)
          Object.assign(window, { drawn: h1.getBoundingClientRect().top });
        requestAnimationFrame(look);
      };
      look();
    });
    await page.goForward();
    await expect(h1).toHaveText('Experience');
    await landed(page, '/experience/');
    const top = await h1.evaluate((h1) => h1.getBoundingClientRect().top);
    expect(top).toBeLessThan(-200);
    expect(await page.evaluate(() => (window as any).drawn)).toBeCloseTo(top, 0);
  });

  for (const [from, to] of [
    ['/experience/', '/life/'],
    ['/contact/', '/experience/'],
  ])
    test(`from part way down ${from}, ${to} is drawn where it lands`, async ({ page }) => {
      await open(page, from);
      await page.evaluate(() => scrollTo(0, 350));
      await page.evaluate(() => {
        const look = () => {
          const h1 = document.querySelector('.curl-scene h1');
          if (h1?.getClientRects().length)
            Object.assign(window, { drawn: h1.getBoundingClientRect().top });
          requestAnimationFrame(look);
        };
        look();
      });
      await page.locator(`.tabs a[href="${to}"]`).dispatchEvent('click');
      await landed(page, to);
      const top = await page.locator('h1').evaluate((h1) => h1.getBoundingClientRect().top);
      expect(await page.evaluate(() => (window as any).drawn)).toBeCloseTo(top, 0);
    });
});

test('a tapped tab is marked at once, before its page has loaded', async ({ page }) => {
  const life = await loadingLife(page);
  await expect(page.locator('.tabs [aria-current="page"]')).toHaveText(/Life/);
  life.release();
  await landed(page, '/life/');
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

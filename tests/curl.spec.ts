import { expect, test, type Page } from '@playwright/test';
import { openLid } from './lid';

const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name });
const curl = (page: Page) => page.locator('.curl');

// Marks the window, so a full page load (which would lose the mark) can't pass for a router turn.
async function open(page: Page, path = '/') {
  await page.goto(path);
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
}
const sameDocument = (page: Page) => page.evaluate(() => 'sameDocument' in window);

async function arrived(page: Page, path: string) {
  await expect(page).toHaveURL(path);
  await expect(curl(page)).toHaveCount(0);
  await expect(tab(page, 'Home')).toBeVisible();
}

// Tall enough that every section is one page, so a turn is always to the section beside it.
test.beforeEach(({ page }) =>
  page.setViewportSize({ width: page.viewportSize()!.width, height: 1800 }),
);

test('a tab curls to the next page and keeps focus, and a click mid-turn is done after it', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  await tab(page, 'Experience').focus();
  await page.keyboard.press('Enter');
  await expect(curl(page)).toHaveCount(1);
  await tab(page, 'Life').click();
  await arrived(page, '/life/');
  await expect(page.locator('.tabs [aria-current="page"]')).toHaveText(/Life/);
  await expect(page.locator('h1')).toHaveText('Life');
  expect(await sameDocument(page)).toBe(true);
  await tab(page, 'Contact').focus();
  await page.keyboard.press('Enter');
  await arrived(page, '/contact/');
  await expect(tab(page, 'Contact')).toBeFocused();
  expect(errors).toEqual([]);
});

test('a turn never widens the page, so phones do not zoom out mid-turn', async ({ page }) => {
  await open(page);
  const width = await page.evaluate(() => innerWidth);
  await page.evaluate(() => {
    const widest = () => {
      Object.assign(window, {
        widest: Math.max(
          (window as any).widest ?? 0,
          innerWidth,
          document.documentElement.scrollWidth,
        ),
      });
      requestAnimationFrame(widest);
    };
    widest();
  });
  await tab(page, 'Life').click();
  await arrived(page, '/life/');
  expect(await page.evaluate(() => (window as any).widest)).toBe(width);
});

test('back curls the page back', async ({ page }) => {
  await open(page);
  await tab(page, 'Contact').click();
  await arrived(page, '/contact/');
  await page.goBack();
  await expect(curl(page)).toHaveCount(1);
  await arrived(page, '/');
  expect(await sameDocument(page)).toBe(true);
});

test('back during a turn abandons it', async ({ page }) => {
  await open(page);
  await tab(page, 'Experience').click();
  await arrived(page, '/experience/');
  await tab(page, 'Life').click();
  await expect(curl(page)).toHaveCount(1);
  await page.goBack();
  // The URL is already `/` before Home is in, so wait for its own h1, not a copy on the turning sheet.
  await expect(page.locator('.hold > .book > .spread .page h1')).toHaveText('Ryan Teo');
  await arrived(page, '/');
  await tab(page, 'Contact').click();
  await arrived(page, '/contact/');
});

test('a swipe back the browser already animated does not curl again', async ({ page }) => {
  await open(page);
  await tab(page, 'Life').click();
  await arrived(page, '/life/');
  await page.evaluate(() => {
    Object.defineProperty(PopStateEvent.prototype, 'hasUAVisualTransition', { get: () => true });
    new MutationObserver(() => {
      if (document.querySelector('.curl')) Object.assign(window, { curled: true });
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goBack();
  await arrived(page, '/');
  expect(await page.evaluate(() => 'curled' in window)).toBe(false);
});

test('any other internal link moves focus to the new page h1', async ({ page }) => {
  await open(page);
  await openLid(page);
  await page
    .locator('.leaf')
    .evaluate((leaf) =>
      leaf.insertAdjacentHTML('beforeend', '<a href="/contact/">Write to me</a>'),
    );
  await page.getByRole('link', { name: 'Write to me' }).click();
  await arrived(page, '/contact/');
  await expect(page.locator('h1')).toBeFocused();
});

test('leaving a page outside the tabs does not curl', async ({ page }) => {
  const home = await (await page.request.get('/')).text();
  await page.route('**/elsewhere/', (route) =>
    route.fulfill({ contentType: 'text/html', body: home }),
  );
  await open(page, '/elsewhere/');
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('.curl')) Object.assign(window, { curled: true });
    }).observe(document, { childList: true, subtree: true });
  });
  await tab(page, 'Life').click();
  await arrived(page, '/life/');
  expect(await sameDocument(page)).toBe(true);
  expect(await page.evaluate(() => 'curled' in window)).toBe(false);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('crossfades for 200 ms with no curl', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = ((update: ViewTransitionUpdateCallback) => {
        const transition = start(update);
        transition.ready.then(() => {
          const fades = document.getAnimations().map((a) => a.effect as KeyframeEffect);
          Object.assign(window, {
            curled: !!document.querySelector('.curl'),
            fades: fades
              .filter((e) => e.pseudoElement?.includes('(root)'))
              .map((e) => e.getTiming().duration),
          });
        });
        return transition;
      }) as typeof document.startViewTransition;
    });
    await tab(page, 'Life').click();
    await arrived(page, '/life/');
    await expect.poll(() => page.evaluate(() => (window as any).fades)).toEqual([200, 200]);
    expect(await page.evaluate(() => (window as any).curled)).toBe(false);
  });
});

// Turning with JS off is covered in shell.spec.ts.

test('a late swap from an abandoned turn does not end the turn that replaced it', async ({
  page,
}) => {
  await open(page);
  await tab(page, 'Experience').click();
  await arrived(page, '/experience/');
  await page.evaluate(() => {
    const seen = { to: [] as string[], clicked: false };
    Object.assign(window, { seen });
    document.addEventListener('astro:before-preparation', (event) =>
      seen.to.push((event as any).to.pathname),
    );
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((update: ViewTransitionUpdateCallback) => {
      document.startViewTransition = start;
      // Back arrives before the swap: hold the swap until the router has started on it.
      const back = new Promise((resolve) =>
        document.addEventListener('astro:before-preparation', resolve, { once: true }),
      );
      const transition = start(async () => {
        await back;
        await update();
      });
      history.back();
      // The next sheet is Back's: click a link on the page under it.
      const observer = new MutationObserver(() => {
        if (!document.querySelector('.curl')) return;
        observer.disconnect();
        const leaf = document.querySelector('.hold > .book > .spread .leaf')!;
        leaf.insertAdjacentHTML('beforeend', '<a href="/contact/">Write to me</a>');
        (leaf.lastElementChild as HTMLAnchorElement).click();
        seen.clicked = true;
      });
      back.then(() => observer.observe(document, { childList: true, subtree: true }));
      return transition;
    }) as typeof document.startViewTransition;
  });
  await tab(page, 'Life').click();
  await page.waitForFunction(() => (window as any).seen.clicked);
  await expect(curl(page)).toHaveCount(0);
  // Back's turn lands, and only then is the link followed.
  await expect(page.locator('.hold > .book > .spread .page h1')).toHaveText('Contact');
  expect(await page.evaluate(() => (window as any).seen.to)).toEqual(['/life/', '/', '/contact/']);
});

test('a slow page shows the leather cover until it arrives', async ({ page }) => {
  await page.route('**/experience/', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  // Waits for `load`, so the router is running before the click.
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Experience' }).click();
  const cover = page.locator('.cover');
  await expect(cover).toHaveText('Loading…');
  await expect(page).toHaveTitle(/^Experience/);
  await expect(cover).toBeHidden();
});

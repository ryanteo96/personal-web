import { expect, test, type Page } from '@playwright/test';
import { filled } from '../playwright.config';
import { next, view, views } from './paper';

const settled = (page: Page) => expect(page.locator('.curl')).toHaveCount(0);
const items = '.spread .life :is(.photos .photo, .passport li, .tickets li, .insert)';

test('one book size on every section, and nothing scrolls', async ({ page }) => {
  const sizes = new Set<string>();
  for (const path of ['/', '/experience/', '/life/', '/contact/']) {
    await page.goto(path);
    sizes.add(
      await page.locator('.hold > .book').evaluate((book: HTMLElement) => {
        const root = document.documentElement;
        const spare = [root.scrollHeight - innerHeight, root.scrollWidth - innerWidth];
        return `${book.offsetHeight} ${spare}`;
      }),
    );
  }
  expect([...sizes]).toEqual([expect.stringMatching(/ 0,0$/)]);
});

test('every line of a long section is on one of its pages', async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 500 });
  await page.goto('/experience/');
  const count = await views(page);
  expect(count).toBeGreaterThan(1);
  const seen = new Set<number>();
  for (let i = 0; i < count; i++) {
    await settled(page);
    expect(await view(page)).toBe(i);
    const onScreen = await page
      .locator('.spread .flow :is(h1, h2, h3, p, dl, a)')
      .evaluateAll((els) =>
        els.flatMap((el, i) => {
          const box = el.getBoundingClientRect();
          return box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight ? [i] : [];
        }),
      );
    onScreen.forEach((i) => seen.add(i));
    if (i < count - 1) await next(page);
  }
  expect(seen.size).toBe(await page.locator('.spread .flow :is(h1, h2, h3, p, dl, a)').count());
});

test('the arrow keys turn through a section and on to the next, and back', async ({ page }) => {
  await page.goto('/experience/');
  const count = await views(page);
  for (let i = 1; i < count; i++) {
    await page.keyboard.press('ArrowRight');
    await settled(page);
    expect(await view(page)).toBe(i);
  }
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL('/life/');
  await settled(page);
  expect(await view(page)).toBe(0);
  // Turning back lands on the last page of the section before, as in a book.
  await page.keyboard.press('ArrowLeft');
  await expect(page).toHaveURL('/experience/');
  await settled(page);
  expect(await view(page)).toBe(count - 1);
});

test('back returns to the page a section was left at, and its tab to the first', async ({
  page,
}) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 500 });
  await page.goto('/experience/');
  await next(page);
  await settled(page);
  await page.getByRole('link', { name: 'Contact' }).click();
  await expect(page).toHaveURL('/contact/');
  await settled(page);
  await page.goBack();
  await expect(page).toHaveURL('/experience/');
  await expect.poll(() => view(page)).toBe(1);
  await settled(page);
  await page.getByRole('link', { name: 'Experience' }).click();
  await expect.poll(() => view(page)).toBe(0);
});

test('whatever takes focus is turned to', async ({ page }) => {
  await page.goto('/contact/');
  const send = page.locator('.postcard button');
  await send.evaluate((button: HTMLButtonElement) => (button.disabled = false));
  await send.focus();
  await expect(send).toBeInViewport({ ratio: 1 });
});

test('what is asked for during a turn is done once it lands', async ({ page }) => {
  await page.goto('/experience/');
  await page.getByRole('link', { name: 'Life' }).click();
  await expect(page.locator('.curl')).toHaveCount(1);
  await page.getByRole('link', { name: 'Contact' }).click();
  await expect(page).toHaveURL('/contact/');
  await settled(page);
  await expect(page.locator('.hold > .book > .spread h1')).toHaveText('Contact');
});

test('a tab does not wait for the network', async ({ page }) => {
  await page.goto('/experience/', { waitUntil: 'networkidle' });
  const asked: string[] = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await page.getByRole('link', { name: 'Life' }).click();
  await expect(page).toHaveURL('/life/');
  expect(asked).not.toContain('/life/');
});

// Stands in for a heading link, a phrase link and find in page, which scroll the same way. Find in page
// itself cannot be asked for from here.
test('a heading link and a scroll to a found word both turn to the page', async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 500 });
  await page.goto('/experience/');
  const oldest = page.locator('.hold .timeline li').last();
  await oldest.evaluate((el) => (el.id = 'oldest'));
  await page.evaluate(() => (location.hash = 'oldest'));
  await expect(oldest).toBeInViewport();
  const scrollTo = (selector: string) =>
    page
      .locator(`.hold > .book > .spread ${selector}`)
      .first()
      .evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
  await scrollTo('h1');
  await expect.poll(() => view(page)).toBe(0);
  await scrollTo('.field');
  await expect.poll(() => view(page)).toBeGreaterThan(0);
  await expect(page.locator('.hold .field')).toBeInViewport();
});

test('printing lays a section out at its full length', async ({ page }) => {
  await page.goto('/experience/');
  await page.emulateMedia({ media: 'print' });
  const [shown, long] = await page
    .locator('.hold .window')
    .evaluate((el) => [el.clientHeight, el.scrollHeight]);
  expect(long).toBeLessThanOrEqual(shown + 1);
  for (const item of await page.locator('.hold .timeline li').all())
    await expect(item).toBeVisible();
  await expect(page.locator('.folio')).toBeHidden();
});

test.describe('with every section filled', () => {
  test.use({ baseURL: filled });

  test('the consent slip waits for the Lid, and adds nothing to scroll', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.consent')).toBeHidden();
    await page.locator('.front').click();
    await expect(page.locator('.consent')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
  });

  test('items tape on as their page is turned to, and stay on', async ({ page }) => {
    await page.goto('/life/');
    const shown = () =>
      page
        .locator(items)
        .evaluateAll((els) => els.filter((el) => getComputedStyle(el).opacity === '1').length);
    const total = await page.locator(items).count();
    await expect.poll(shown).toBeLessThan(total);
    const count = await views(page);
    for (let i = 1; i < count; i++) {
      await next(page);
      await settled(page);
    }
    await expect.poll(shown).toBe(total);
  });

  test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('items are in place, and pages still turn', async ({ page }) => {
      await page.goto('/life/');
      await expect(page.locator(items).first()).toHaveCSS('opacity', '1');
      await next(page);
      expect(await view(page)).toBe(1);
    });
  });
});

test.describe('without scripting', () => {
  test.use({ javaScriptEnabled: false });

  test('the book is as long as what is written in it', async ({ page }) => {
    await page.goto('/experience/');
    await page
      .getByRole('link', { name: 'Download CV' })
      .or(page.locator('.timeline li').last())
      .first()
      .scrollIntoViewIfNeeded();
    await expect(page.locator('.timeline li').last()).toBeInViewport();
  });
});

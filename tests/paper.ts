import type { Page } from '@playwright/test';

// A section that is longer than the book runs over views, opened by the numbers at the foot.
const spread = (page: Page) => page.locator('.hold > .book > .spread');
export const view = (page: Page) =>
  spread(page).evaluate((el: HTMLElement) => Number(el.dataset.view ?? 0));
export const views = (page: Page) =>
  page
    .locator('.hold > .book > .folio')
    .evaluate((el: HTMLElement) =>
      el.hidden ? 1 : Number(el.querySelector('span')!.textContent!.split('/')[1]),
    );
export const next = (page: Page) => page.locator('.hold > .book > .folio [data-turn="1"]').click();
/** Opens the view that `selector` is written on, as tabbing to it would. */
export async function turnTo(page: Page, selector: string) {
  const written = page.locator(`.hold > .book > .spread ${selector}`).first();
  await written.evaluate((el) => el.dispatchEvent(new FocusEvent('focusin', { bubbles: true })));
  await written.scrollIntoViewIfNeeded(); // a window shorter than the smallest book
}

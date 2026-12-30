import type { Page } from '@playwright/test';

/** What scrolls on the live page: the whole spread on a phone, the right-hand Page on a desktop. */
export const paper = (page: Page) =>
  page.locator(`.hold > .book > .spread${page.viewportSize()!.width > 760 ? ' > .leaf' : ''}`);
export const scrolled = (page: Page) => paper(page).evaluate((el) => el.scrollTop);
export const scrollPaper = (page: Page, y: number) =>
  paper(page).evaluate((el, y) => (el.scrollTop = y), y);

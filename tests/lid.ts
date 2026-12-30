import { expect, type Page } from '@playwright/test';

export const lid = (page: Page) => page.getByRole('button', { name: "Open Ryan Teo's journal" });

/** Opens the Lid that Home loads with, and waits for the book to be open. */
export async function openLid(page: Page) {
  await lid(page).click();
  await expect(page.locator('.book.opened')).toHaveCount(1);
}

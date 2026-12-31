import { existsSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { filled } from '../playwright.config';
import { openLid } from './lid';

const pdf = '/ryan-teo-resume.pdf';
const links = `a[href="${pdf}"]`;

test('the real build links to the CV only when the file is there', async ({ page, request }) => {
  const added = existsSync(`public${pdf}`);
  for (const [path, count] of [
    ['/', 1],
    ['/experience/', 1],
    ['/life/', 0],
    ['/contact/', 0],
  ] as const) {
    await page.goto(path);
    await expect(page.locator(links)).toHaveCount(added ? count : 0);
  }
  if (added) expect((await request.get(pdf)).headers()['content-type']).toBe('application/pdf');
});

for (const [path, name] of [
  ['/', 'Take my CV'],
  ['/experience/', 'Back pocket · Download CV'],
]) {
  test(`"${name}" on ${path} opens the CV as a plain navigation`, async ({ page }) => {
    const requests: string[] = [];
    // Stands in for the PDF: the filled build has no real one.
    await page.route(`**${pdf}`, (route) => {
      requests.push(route.request().resourceType());
      return route.fulfill({ contentType: 'text/html', body: 'cv' });
    });
    // Tall enough for one page: axe reads writing on a page not yet turned to as lying on the desk.
    await page.setViewportSize({ width: page.viewportSize()!.width, height: 1800 });
    await page.goto(filled + path);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    if (path === '/') await openLid(page);
    await page.getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(filled + pdf);
    // A fetch here would be the router prefetching it, or loading it to curl to.
    expect(requests).toEqual(['document']);
  });
}

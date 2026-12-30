import { globSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import config from '../astro.config.mjs';
import { pages, profiles } from '../src/site';

const absolute = (path: string) => new URL(path, config.site).href;

// Every built page is read, as a search engine or a link preview that runs no script would.
const paths = globSync('**/*.html', { cwd: 'dist/client' }).map(
  (file) => '/' + file.replace(/(^|\/)index\.html$/, '$1'),
);

test.use({ javaScriptEnabled: false });

test('every page has its text, links and metadata without JS', async ({ page, request }) => {
  const titles: string[] = [];
  const descriptions: string[] = [];
  for (const path of paths) {
    await page.goto(path);
    const content = (selector: string) => page.locator(selector).getAttribute('content');

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('h1')).toBeVisible();
    for (const { href } of pages)
      await expect(page.locator(`.tabs a[href="${href}"]`)).toBeVisible();

    const title = await page.title();
    const description = (await content('meta[name="description"]'))!;
    titles.push(title);
    descriptions.push(description);
    expect(await content('meta[property="og:title"]')).toBe(title);
    expect(await content('meta[property="og:description"]')).toBe(description);
    expect(await content('meta[name="twitter:card"]')).toBe('summary_large_image');
    expect(await content('meta[property="og:image"]')).toBe(absolute('/share.jpg'));
    expect(await content('meta[property="og:image:alt"]')).toBeTruthy();

    // The 404 page has no address of its own.
    if (path === '/404.html') continue;
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', absolute(path));
    expect(await content('meta[property="og:url"]')).toBe(absolute(path));
  }
  expect(new Set(titles).size, 'unique titles').toBe(paths.length);
  expect(new Set(descriptions).size, 'unique descriptions').toBe(paths.length);

  // A JPEG's size sits after its start-of-frame marker.
  const image = await (await request.get('/share.jpg')).body();
  const frame = Math.max(
    image.indexOf(Buffer.from([0xff, 0xc0])),
    image.indexOf(Buffer.from([0xff, 0xc2])),
  );
  expect([image.readUInt16BE(frame + 7), image.readUInt16BE(frame + 5)]).toEqual([1200, 630]);
});

test('Home names the site and the person', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('head meta[name="google-site-verification"]')).toHaveCount(1);
  const data = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').textContent())!,
  );
  const [site, profile] = data['@graph'];
  expect(site).toEqual({ '@type': 'WebSite', name: 'Ryan Teo', url: absolute('/') });
  expect(profile['@type']).toBe('ProfilePage');
  expect(profile.mainEntity).toMatchObject({
    '@type': 'Person',
    '@id': absolute('/#ryan-teo'),
    name: 'Ryan Teo',
    jobTitle: 'Senior Software Engineer',
    sameAs: profiles.map(({ href }) => href),
  });
  expect(profile.mainEntity.knowsAbout.length).toBeGreaterThan(0);
});

test('robots.txt blocks nothing and lists a sitemap of every page but the 404', async ({
  request,
}) => {
  expect(await (await request.get('/robots.txt')).text()).toBe(
    `User-agent: *\nAllow: /\n\nSitemap: ${absolute('/sitemap.xml')}\n`,
  );
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const listed = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url);
  expect(listed.sort()).toEqual(
    paths
      .filter((path) => path !== '/404.html')
      .map(absolute)
      .sort(),
  );
});

// The build output is what ships; a sitemap made at request time would miss it.
test('the sitemap and robots.txt are static files', () => {
  for (const file of ['sitemap.xml', 'robots.txt'])
    expect(readFileSync(`dist/client/${file}`, 'utf8')).toBeTruthy();
});

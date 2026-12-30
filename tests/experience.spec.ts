import { expect, test } from '@playwright/test';

test('lists the roles newest first, then education and tools, as the spec words them', async ({
  page,
}) => {
  await page.goto('/experience/');
  await expect(page.locator('main h2, main h3')).toHaveText([
    'Senior Software Engineer, InsiderSecurity',
    'Software Developer, Cognixus Technologies',
    'Software Developer, Cloudust Technologies',
    'Education',
    'BSc Computer Science, Purdue University',
    "American Degree Transfer Program, Taylor's University",
  ]);
  await expect(page.locator('.when')).toHaveText([
    'Nov 2025 – Present',
    'Oct 2020 – Nov 2025',
    'Sep 2019 – Sep 2020',
    '2016 – 2018',
    '2014 – 2015',
  ]);
  await expect(page.locator('.timeline h2 + p')).toHaveText([
    'Builds full stack features for a cybersecurity product, and helped move its frontend to Vue 3.',
    'Built an HR system from inception through launch and beyond, and was solely responsible for keeping payroll tax compliant.',
    'Owned the backend of an event management platform, from its REST API to its servers.',
  ]);
  await expect(page.locator('.field dd')).toHaveText(
    'Vue 3 · TypeScript · Nuxt · React · Python · Django · Node.js · Ruby · PostgreSQL · MongoDB · Docker · AWS',
  );
});

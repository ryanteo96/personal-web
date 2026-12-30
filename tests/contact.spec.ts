import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, type Page } from '@playwright/test';
import { contact, daily, type Env } from '../src/contact';
import { linkedin } from '../src/site';
import { openLid } from './lid';
import { turnTo } from './paper';

const valid = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  about: 'Hiring',
  message: 'Hello\r\nthere',
  'cf-turnstile-response': 'XXXX.DUMMY.TOKEN.XXXX',
};

/** D1 stood in for by SQLite in memory, made by the same migration. */
function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('migrations/0001_messages.sql', 'utf8'));
  const statement = (sql: string, values: (string | number)[] = []) => ({
    bind: (...bound: (string | number)[]) => statement(sql, bound),
    run: async () => db.prepare(sql).run(...values),
    first: async <T>() => (db.prepare(sql).get(...values) ?? null) as T | null,
    all: async <T>() => ({ results: db.prepare(sql).all(...values) as T[] }),
  });
  return {
    DB: { prepare: (sql: string) => statement(sql) },
    rows: (columns = 'name, email, about, message') =>
      db
        .prepare(`SELECT ${columns} FROM messages ORDER BY id`)
        .all()
        .map((row) => Object.values(row)),
    add: (name: string, age: string, emailed: number) =>
      db
        .prepare(
          `INSERT INTO messages (created_at, name, email, about, message, emailed)
           VALUES (datetime('now', ?), ?, 'ada@example.com', 'Hiring', 'Hello', ?)`,
        )
        .run(age, name, emailed),
  };
}

const resendKeys = { RESEND_API_KEY: 're_test', CONTACT_TO: 'owner@example.com' };

/** Stands in for Turnstile and Resend, and keeps what Resend was asked to send. */
function services({ human = true, resend = 200 } = {}) {
  const emails: Record<string, string>[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    if (!String(url).includes('resend.com')) return Response.json({ success: human });
    emails.push(JSON.parse(init!.body as string));
    return Response.json({}, { status: resend });
  };
  return { emails, fetcher };
}

/** Runs the endpoint's code with a stand-in database, Turnstile and Resend. */
async function send({
  fields = {} as Record<string, string>,
  url = 'http://localhost/api/contact',
  secret = undefined as string | undefined,
  human = true,
  saves = true,
  keys = resendKeys as Partial<Env>,
  resend = 200,
} = {}) {
  const db = database();
  const broken: Env['DB'] = {
    prepare: () => {
      throw new Error('D1 is down');
    },
  };
  const env: Env = { TURNSTILE_SECRET: secret, DB: saves ? db.DB : broken, ...keys };
  const { emails, fetcher } = services({ human, resend });
  const request = new Request(url, {
    method: 'POST',
    body: new URLSearchParams({ ...valid, ...fields }),
  });
  const response = await contact(request, env, fetcher);
  return {
    status: response.status,
    body: await response.json(),
    rows: db.rows(),
    emailed: db.rows('emailed'),
    emails,
  };
}

test.describe('the endpoint', () => {
  test.skip(({ isMobile }) => isMobile, 'no browser involved');

  test('saves a valid message', async () => {
    const { status, rows } = await send();
    expect(status).toBe(200);
    expect(rows).toEqual([['Ada Lovelace', 'ada@example.com', 'Hiring', 'Hello\nthere']]);
  });

  test('emails a saved message, to be replied to the visitor', async () => {
    const { emails, emailed } = await send();
    expect(emails).toEqual([
      expect.objectContaining({ to: 'owner@example.com', reply_to: 'ada@example.com' }),
    ]);
    expect(emailed).toEqual([[1]]);
  });

  test('keeps a message unsent, and still says sent, when the email fails or has no key', async () => {
    for (const options of [{ resend: 500 }, { keys: {} }]) {
      const { status, rows, emailed } = await send(options);
      expect(status).toBe(200);
      expect(rows).toHaveLength(1);
      expect(emailed).toEqual([[0]]);
    }
  });

  test('refuses invalid fields', async () => {
    const invalid: Record<string, string>[] = [
      { name: '  ' },
      { name: 'a'.repeat(101) },
      { name: 'Ada\nBcc: someone' },
      { email: 'ada' },
      { email: `${'a'.repeat(250)}@example.com` },
      { about: 'Spam' },
      { message: '' },
      { message: 'a'.repeat(4001) },
    ];
    for (const fields of invalid) {
      const { status, rows } = await send({ fields });
      expect(status, JSON.stringify(fields).slice(0, 60)).toBe(400);
      expect(rows).toEqual([]);
    }
  });

  test('saves nothing when the Turnstile check fails or is missing', async () => {
    for (const options of [{ human: false }, { fields: { 'cf-turnstile-response': '' } }]) {
      const { status, rows } = await send(options);
      expect(status).toBe(403);
      expect(rows).toEqual([]);
    }
  });

  test('says so when the save fails', async () => {
    expect(await send({ saves: false })).toMatchObject({
      status: 500,
      body: { error: "Your message wasn't saved." },
    });
  });

  test('refuses on the live site without a real secret', async () => {
    const url = 'https://personal-web.ryanteo96.workers.dev/api/contact';
    for (const secret of [undefined, '1x0000000000000000000000000000000AA']) {
      const { status, rows } = await send({ url, secret });
      expect(status).toBe(503);
      expect(rows).toEqual([]);
    }
    expect((await send({ url, secret: 'a-real-secret' })).status).toBe(200);
  });
});

test.describe('the daily job', () => {
  test.skip(({ isMobile }) => isMobile, 'no browser involved');

  test('re-sends unsent messages before deleting ones over 12 months old', async () => {
    const db = database();
    db.add('old and sent', '-13 months', 1);
    db.add('old and unsent', '-13 months', 0);
    db.add('new and sent', '-11 months', 1);
    db.add('new and unsent', '-1 day', 0);
    const { emails, fetcher } = services();
    await daily({ DB: db.DB, ...resendKeys }, fetcher);
    expect(emails.map((email) => email.subject)).toEqual([
      'Hiring: old and unsent',
      'Hiring: new and unsent',
    ]);
    expect(db.rows('name, emailed')).toEqual([
      ['new and sent', 1],
      ['new and unsent', 1],
    ]);
  });

  test('re-sends under the same idempotency key, so Resend emails a message once', async () => {
    const db = database();
    const keys: (string | null)[] = [];
    // Resend takes the first one, but its answer never arrives.
    const fetcher: typeof fetch = async (url, init) => {
      if (!String(url).includes('resend.com')) return Response.json({ success: true });
      keys.push(new Headers(init!.headers).get('idempotency-key'));
      if (keys.length === 1) throw new DOMException('timed out', 'TimeoutError');
      return Response.json({});
    };
    const env: Env = { DB: db.DB, ...resendKeys };
    await contact(
      new Request('http://localhost/api/contact', {
        method: 'POST',
        body: new URLSearchParams(valid),
      }),
      env,
      fetcher,
    );
    await daily(env, fetcher);
    expect(keys).toEqual(['contact-message-1', 'contact-message-1']);
  });

  test('never deletes a message that was not emailed', async () => {
    for (const [keys, resend] of [
      [resendKeys, 500],
      [{}, 200],
    ] as const) {
      const db = database();
      db.add('old and unsent', '-13 months', 0);
      await daily({ DB: db.DB, ...keys }, services({ resend }).fetcher);
      expect(db.rows('name, emailed')).toEqual([['old and unsent', 0]]);
    }
  });

  test('is wired to the Worker', async ({ request }) => {
    expect((await request.get('/cdn-cgi/handler/scheduled')).status()).toBe(200);
  });
});

async function write(page: Page) {
  await page.goto('/contact/');
  await page.getByLabel('From').fill('Ada Lovelace');
  await page.getByLabel('Reply to').fill('ada@example.com');
  await page.getByLabel('About').selectOption('Freelance project');
  await page.getByLabel('Message').fill('Hello there');
}
async function submit(page: Page) {
  await turnTo(page, '.postcard button');
  await page.getByRole('button', { name: 'Stamp and send' }).click();
}
// The widget puts its token in the form once it is done.
const checked = (page: Page) =>
  expect(page.locator('[name="cf-turnstile-response"]')).toHaveValue(/./, { timeout: 20_000 });

test('a postcard is checked, saved in D1 and stamped', async ({ page }) => {
  await write(page);
  await turnTo(page, '.turnstile');
  await checked(page);
  await submit(page);
  await expect(page.getByRole('status')).toHaveText("Sent. I'll reply within 2 working days.");
  await expect(page.locator('.sent .stamp')).toBeVisible();
  await expect(page.getByLabel('Message')).toHaveValue('');

  const rows = execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'execute',
      'DB',
      '--local',
      '--json',
      '--command',
      'SELECT name, about, emailed FROM messages',
    ],
    { encoding: 'utf8' },
  );
  expect(JSON.parse(rows)[0].results).toContainEqual({
    name: 'Ada Lovelace',
    about: 'Freelance project',
    emailed: 0,
  });
});

test('a failed save keeps the message and points to LinkedIn', async ({ page }) => {
  await page.route('**/api/contact', (route) =>
    route.fulfill({ status: 500, json: { error: "Your message wasn't saved." } }),
  );
  await write(page);
  await turnTo(page, '.turnstile');
  await checked(page);
  await submit(page);
  await expect(page.getByRole('status')).toContainText("Your message wasn't saved.");
  await expect(page.getByRole('status')).toContainText('LinkedIn');
  if (linkedin)
    await expect(page.getByRole('status').getByRole('link')).toHaveAttribute('href', linkedin);
  await expect(page.getByLabel('Message')).toHaveValue('Hello there');
  await expect(page.locator('.sent')).toBeHidden();
});

test('Turnstile loads only once the form is in view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 200 });
  const asked: string[] = [];
  page.on(
    'request',
    (request) => request.url().includes('challenges.cloudflare.com') && asked.push(request.url()),
  );
  await page.goto('/contact/');
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
  await turnTo(page, '.turnstile');
  await expect.poll(() => asked.length).toBeGreaterThan(0);
});

test('the postcard works after a page turn, and no email address is shown', async ({ page }) => {
  await page.goto('/life/');
  await page
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: 'Contact' })
    .click();
  await expect(page.locator('.curl')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Stamp and send' })).toBeEnabled();
  expect(await page.content()).not.toMatch(/mailto:|ryanteo\w*@/i);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
});

test('a blocked Turnstile is asked for once, and the postcard says so', async ({ page }) => {
  let asked = 0;
  await page.route('https://challenges.cloudflare.com/**', (route) => (asked++, route.abort()));
  await page.goto('/contact/');
  await turnTo(page, '.turnstile');
  await expect(page.getByRole('status')).toContainText("didn't load");
  await page.waitForTimeout(500);
  expect(asked).toBe(1);
});

test('"Ask about a project" opens the postcard on freelance work', async ({ page }) => {
  await page.goto('/');
  await openLid(page);
  await turnTo(page, 'a[href*="about="]');
  await page.getByRole('link', { name: 'Ask about a project' }).click();
  // A phone's turn shows a copy of the postcard until it lands.
  await expect(page.locator('html')).not.toHaveClass(/turning/);
  await expect(page).toHaveURL(/about=Freelance/);
  await expect(page.getByLabel('About')).toHaveValue('Freelance project');
});

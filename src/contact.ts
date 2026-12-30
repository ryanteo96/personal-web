// What the postcard sends: checked, saved and emailed. No Cloudflare imports, so tests can call it.

export const abouts = ['Hiring', 'Freelance project', 'Just saying hi'];
export const limits = { name: 100, email: 254, message: 4000 };

/** Cloudflare's published test secret, which accepts its dummy token and nothing else. */
const testSecret = '1x0000000000000000000000000000000AA';

interface Statement {
  bind(...values: (string | number)[]): Statement;
  run(): Promise<unknown>;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
}

export interface Env {
  DB?: { prepare(sql: string): Statement };
  TURNSTILE_SECRET?: string;
  RESEND_API_KEY?: string;
  /** Where messages are emailed: the address the Resend account is registered with. */
  CONTACT_TO?: string;
}

interface Message {
  id: number;
  name: string;
  email: string;
  about: string;
  message: string;
}

/** Emails a saved message and marks it sent. A failure leaves it unsent, for the daily job. */
async function deliver(
  { DB, RESEND_API_KEY, CONTACT_TO }: Env,
  message: Message,
  fetcher: typeof fetch,
) {
  try {
    if (!RESEND_API_KEY || !CONTACT_TO) throw new Error('RESEND_API_KEY or CONTACT_TO is not set');
    const response = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${RESEND_API_KEY}`,
        'content-type': 'application/json',
        // If Resend took an earlier try that looked failed here, a repeat is not sent again.
        // shortcut: Resend forgets a key after 24 hours, so a later daily re-send can still duplicate;
        // record the attempt in D1 if that ever happens.
        'idempotency-key': `contact-message-${message.id}`,
      },
      body: JSON.stringify({
        // Resend's own sender, which may only write to the account's address. There is no custom domain.
        from: 'Notebook <onboarding@resend.dev>',
        to: CONTACT_TO,
        reply_to: message.email,
        subject: `${message.about}: ${message.name}`,
        text: `${message.message}\n\n${message.name} <${message.email}>`,
      }),
      // The visitor is waiting for the Stamp.
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok)
      throw new Error(`Resend answered ${response.status}: ${await response.text()}`);
    await DB!.prepare('UPDATE messages SET emailed = 1 WHERE id = ?').bind(message.id).run();
  } catch (error) {
    console.error(`Could not email message ${message.id}`, error);
  }
}

/** The daily job: re-send what never went, then delete what is over 12 months old. */
export async function daily(env: Env, fetcher: typeof fetch = fetch) {
  // shortcut: 40 a run stays inside the free plan's 50 queries, and 40 that Resend always refuses
  // would hold back the rest. Page through them if a backlog ever gets that big.
  const { results } = await env
    .DB!.prepare(
      'SELECT id, name, email, about, message FROM messages WHERE emailed = 0 ORDER BY id LIMIT 40',
    )
    .all<Message>();
  for (const message of results) await deliver(env, message, fetcher);
  // Only emailed ones: an unsent message has no other copy.
  await env
    .DB!.prepare(
      "DELETE FROM messages WHERE emailed = 1 AND created_at < datetime('now', '-12 months')",
    )
    .run();
}

const reply = (status: number, error?: string) =>
  Response.json(error ? { error } : { ok: true }, { status });

export async function contact(
  request: Request,
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  // Test keys stand in on this computer only. Anywhere else, a missing or test key refuses.
  const local = ['localhost', '127.0.0.1'].includes(new URL(request.url).hostname);
  const secret = env.TURNSTILE_SECRET || (local ? testSecret : '');
  if (!secret || (!local && /^[123]x0+AA$/.test(secret))) {
    return reply(503, "The postcard isn't switched on yet, so nothing was sent.");
  }

  // Far more than the longest valid postcard, so nothing bigger is read.
  if (Number(request.headers.get('content-length')) > 64 * 1024)
    return reply(413, 'That message is too long.');
  const form = await request.formData().catch(() => null);
  if (!form) return reply(400, "That didn't arrive as a postcard.");
  const field = (key: string) => {
    const value = form.get(key);
    return typeof value === 'string' ? value.trim() : '';
  };

  const name = field('name');
  const email = field('email');
  const about = field('about');
  // Forms send line breaks as CRLF; the textarea's maxlength counts them as one character.
  const message = field('message').replaceAll('\r\n', '\n');
  if (!name || name.length > limits.name || /[\r\n]/.test(name))
    return reply(400, 'Add your name, up to 100 characters.');
  if (email.length > limits.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return reply(400, 'Check your email address.');
  if (!abouts.includes(about)) return reply(400, "Choose what it's about.");
  if (!message || message.length > limits.message)
    return reply(400, 'Write a message, up to 4000 characters.');

  const token = field('cf-turnstile-response');
  if (!token || token.length > 2048)
    return reply(403, "The check that you're human didn't finish. Please try again.");
  const body = new URLSearchParams({ secret, response: token });
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) body.set('remoteip', ip);
  try {
    const checked = await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
    });
    const { success } = (await checked.json()) as { success?: boolean };
    if (success !== true)
      return reply(403, "The check that you're human failed. Please try again.");
  } catch (error) {
    console.error('Turnstile check failed to run', error);
    return reply(502, "Couldn't check that you're human. Please try again.");
  }

  let saved: { id: number };
  try {
    saved = (await env
      .DB!.prepare(
        'INSERT INTO messages (name, email, about, message) VALUES (?, ?, ?, ?) RETURNING id',
      )
      .bind(name, email, about, message)
      .first<{ id: number }>())!;
  } catch (error) {
    console.error('Could not save a message', error);
    return reply(500, "Your message wasn't saved.");
  }
  // The message is safe now, so the visitor gets the Stamp whether or not this works.
  await deliver(env, { id: saved.id, name, email, about, message }, fetcher);
  return reply(200);
}

// What the postcard sends, checked and saved. No Cloudflare imports, so tests can call it.

export const abouts = ['Hiring', 'Freelance project', 'Just saying hi'];
export const limits = { name: 100, email: 254, message: 4000 };

/** Cloudflare's published test secret, which accepts its dummy token and nothing else. */
const testSecret = '1x0000000000000000000000000000000AA';

export interface Env {
  DB?: { prepare(sql: string): { bind(...values: string[]): { run(): Promise<unknown> } } };
  TURNSTILE_SECRET?: string;
}

const reply = (status: number, error?: string) => Response.json(error ? { error } : { ok: true }, { status });

export async function contact(request: Request, env: Env, fetcher: typeof fetch = fetch): Promise<Response> {
  // Test keys stand in on this computer only. Anywhere else, a missing or test key refuses.
  const local = ['localhost', '127.0.0.1'].includes(new URL(request.url).hostname);
  const secret = env.TURNSTILE_SECRET || (local ? testSecret : '');
  if (!secret || (!local && /^[123]x0+AA$/.test(secret))) {
    return reply(503, "The postcard isn't switched on yet, so nothing was sent.");
  }

  // Far more than the longest valid postcard, so nothing bigger is read.
  if (Number(request.headers.get('content-length')) > 64 * 1024) return reply(413, 'That message is too long.');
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
  if (!name || name.length > limits.name || /[\r\n]/.test(name)) return reply(400, 'Add your name, up to 100 characters.');
  if (email.length > limits.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, 'Check your email address.');
  if (!abouts.includes(about)) return reply(400, "Choose what it's about.");
  if (!message || message.length > limits.message) return reply(400, 'Write a message, up to 4000 characters.');

  const token = field('cf-turnstile-response');
  if (!token || token.length > 2048) return reply(403, "The check that you're human didn't finish. Please try again.");
  const body = new URLSearchParams({ secret, response: token });
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) body.set('remoteip', ip);
  try {
    const checked = await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    const { success } = (await checked.json()) as { success?: boolean };
    if (success !== true) return reply(403, "The check that you're human failed. Please try again.");
  } catch (error) {
    console.error('Turnstile check failed to run', error);
    return reply(502, "Couldn't check that you're human. Please try again.");
  }

  try {
    await env.DB!.prepare('INSERT INTO messages (name, email, about, message) VALUES (?, ?, ?, ?)')
      .bind(name, email, about, message)
      .run();
  } catch (error) {
    console.error('Could not save a message', error);
    return reply(500, "Your message wasn't saved.");
  }
  return reply(200);
}

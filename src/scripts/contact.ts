// The postcard: loads Turnstile when the form scrolls into view, and sends without leaving the page.
import { linkedin } from '../site';
import { press } from './motion';

interface Turnstile {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

/** Set at build time. Without it, only this computer gets Cloudflare's always-passing test key. */
const siteKey =
  import.meta.env.PUBLIC_TURNSTILE_SITE_KEY ||
  (['localhost', '127.0.0.1'].includes(location.hostname) ? '1x00000000000000000000AA' : '');

let loading: Promise<Turnstile> | undefined;
const turnstileScript = () =>
  (loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload = () => resolve(window.turnstile!);
    script.onerror = () => {
      loading = undefined; // Coming back to Contact tries again.
      script.remove();
      reject(new Error('Turnstile did not load'));
    };
    document.head.append(script);
  }));

/** Writes to the status line, which screen readers announce. */
function say(form: HTMLFormElement, text: string, offerLinkedIn = false) {
  const status = form.querySelector('.status')!;
  status.textContent = text;
  if (!offerLinkedIn) return;
  if (!linkedin) return void status.append(' You can find me on LinkedIn instead.');
  const link = Object.assign(document.createElement('a'), {
    href: linkedin,
    textContent: 'LinkedIn',
  });
  status.append(' You can reach me on ', link, ' instead.');
}

let leave: (() => void) | undefined;
document.addEventListener('astro:before-swap', () => leave?.());

document.addEventListener('astro:page-load', () => {
  leave?.();
  const form = document.querySelector<HTMLFormElement>('.postcard');
  if (!form) return;
  // A link can say what the postcard is about.
  const select = form.querySelector('select')!;
  const asked = new URLSearchParams(location.search).get('about');
  for (const option of select.options) if (option.value === asked) option.selected = true;
  if (!siteKey) return say(form, "The postcard isn't switched on yet, so it can't send.", true);
  const button = form.querySelector('button')!;
  button.disabled = false;

  let widget: string | undefined;
  let left = false;
  const observer = new IntersectionObserver(async (entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    try {
      const turnstile = await turnstileScript();
      if (left) return;
      const box = form.querySelector<HTMLElement>('.turnstile')!;
      // The full widget is 300px wide, which a narrow phone doesn't have.
      widget = turnstile.render(box, {
        sitekey: siteKey,
        theme: 'light',
        size: box.clientWidth < 300 ? 'compact' : 'flexible',
      });
    } catch {
      // No retry here: the form is still in view, so observing again would loop while Turnstile is blocked.
      say(form, "The check that you're human didn't load. Reload the page to try again.", true);
    }
  });
  // The box, not the form: a form that runs over two pages counts as where its first part is.
  observer.observe(form.querySelector('.turnstile')!);
  leave = () => {
    left = true;
    observer.disconnect();
    if (widget) window.turnstile!.remove(widget);
    leave = undefined;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    const data = new FormData(form);
    if (!data.get('cf-turnstile-response'))
      return say(form, "Still checking that you're human. Try again in a moment.");
    button.disabled = true;
    form.querySelector<HTMLElement>('.sent')!.hidden = true;
    say(form, 'Sending…');
    try {
      const response = await fetch(form.action, { method: 'POST', body: data });
      const { error } = (await response.json()) as { error?: string };
      if (response.ok) {
        form.reset();
        const sent = form.querySelector<HTMLElement>('.sent')!;
        sent.hidden = false;
        press(sent.querySelector('.stamp')!);
        say(form, "Sent. I'll reply within 2 working days.");
      } else say(form, error ?? "Your message didn't send.", response.status >= 500);
    } catch {
      say(form, "Your message didn't send. It's still here.", true);
    }
    button.disabled = false;
    // A token works once.
    if (widget && !left) window.turnstile!.reset(widget);
  });
});

// The notebook's pages, kept for the visit so a turn starts at once. Without this each tab waits for the
// server to say its page has not changed. Imported first, so the other scripts' loaders wrap this one.
import { pages } from '../site';

const asked = new Map<string, Promise<string>>();
const kept = new Map<string, string>();

export function read(href: string) {
  let html = asked.get(href);
  if (!html) {
    html = fetch(href).then(async (response) => {
      const type = response.headers.get('content-type') ?? '';
      if (!response.ok || !type.startsWith('text/html')) throw new Error(`${response.status}`);
      const text = await response.text();
      kept.set(href, text);
      return text;
    });
    html.catch(() => asked.delete(href));
    asked.set(href, html);
  }
  return html;
}

document.addEventListener('astro:page-load', () => {
  for (const { href } of pages) read(href).catch(() => {}); // or when it is turned to
});

document.addEventListener('astro:before-preparation', (event) => {
  const html = kept.get(event.to.pathname);
  if (!html || event.formData) return;
  event.loader = async () => {
    // Lets the tapped tab show, and turn.ts hear that Safari's own swipe back has already moved the page.
    await new Promise((resolve) => setTimeout(resolve));
    event.newDocument = new DOMParser().parseFromString(html, 'text/html');
    // As the router does: the parser reads these as if scripting were off.
    event.newDocument.querySelectorAll('noscript').forEach((element) => element.remove());
  };
});

// The consent slip, and Google Analytics behind it. Nothing comes from Google until Accept.
declare global {
  interface Window {
    dataLayer?: IArguments[];
    gtag?: (...args: unknown[]) => void;
  }
}

const id: string | undefined = import.meta.env.PUBLIC_GA_MEASUREMENT_ID;
const key = 'analytics-consent';
const slip = document.querySelector<HTMLElement>('.consent');

// Blocked storage throws: the answer then lasts until the page is reloaded.
let choice: string | null = null;
function read() {
  try {
    choice = localStorage.getItem(key);
  } catch {
    // Keep the answer already held.
  }
}
read();

/** The first page view is sent by astro:page-load, so an earlier Accept must not send it too. */
let loaded = false;

/** The footer button that reopened the slip, to hand focus back to. */
let opener: HTMLElement | undefined;

const view = () =>
  window.gtag!('event', 'page_view', { page_location: location.href, page_title: document.title });

function start() {
  Object.assign(window, { [`ga-disable-${id}`]: false });
  if (window.gtag) return;
  window.dataLayer = [];
  window.gtag = function () {
    // gtag.js reads the arguments object itself, not a copy of it in an array.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag('js', new Date());
  // Page views are sent here, one per turn, so the automatic one is off.
  window.gtag('config', id, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.append(script);
}

function stop() {
  Object.assign(window, { [`ga-disable-${id}`]: true });
  // Its cookies may sit on this host or on a parent domain.
  const parts = location.hostname.split('.');
  const domains = ['', ...parts.map((_, i) => `; domain=${parts.slice(i).join('.')}`)];
  for (const cookie of document.cookie.split('; ')) {
    const name = cookie.split('=')[0];
    if (!name.startsWith('_ga')) continue;
    for (const domain of domains) document.cookie = `${name}=; max-age=0; path=/${domain}`;
  }
}

function answer(next: 'granted' | 'denied') {
  const changed = next !== choice;
  choice = next;
  try {
    localStorage.setItem(key, next);
  } catch {
    // Not saved; `choice` still holds it.
  }
  slip!.hidden = true;
  opener?.focus();
  opener = undefined;
  if (!changed) return;
  if (next === 'denied') return stop();
  start();
  if (loaded) view();
}

// Without a measurement ID the layout renders no slip, and none of this runs.
if (id && slip) {
  slip.hidden = choice !== null;
  document.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-consent]');
    if (!button) return;
    const action = button.dataset.consent;
    if (action !== 'open') return answer(action as 'granted' | 'denied');
    opener = button;
    slip.hidden = false;
    slip.focus();
  });
  // Fires on first load and after each turn has landed.
  document.addEventListener('astro:page-load', () => {
    loaded = true;
    // Another tab may have changed the answer since this one loaded.
    read();
    if (choice !== 'granted') {
      if (window.gtag) stop();
      return;
    }
    start();
    view();
  });
}

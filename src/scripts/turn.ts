// The one owner of a Turn, however it was started. A Curl nobody drags runs inside the router's loader, while
// the old page is still live and the new one is parsed, so the swap only replaces its last frame.
import { navigate } from 'astro:transitions/client';
import { pages } from '../site';
import { buildCurl, curl, papers, settle, type Point, type Sheets } from './curl';
import { markPlayed, slash } from './motion';

type Turn = {
  // held: a hand is on the paper. falling: let go too soon. loading: the next page is being
  // fetched and nothing is heading to it yet. turning: a sheet is on its way to the next page.
  stage: 'held' | 'falling' | 'loading' | 'turning';
  stop: AbortController; // the gesture's listeners
  sheets?: Sheets;
  landed?: Promise<void>; // the sheet let go by hand reaching the next page
  tween?: ReturnType<typeof settle>;
  signal?: AbortSignal; // the navigation's, to tell its swap from an abandoned one's
};

let current: Turn | undefined;

function start(stage: Turn['stage']) {
  if (current) end(current);
  return (current = { stage, stop: new AbortController() } as Turn);
}

// Does nothing for a turn already replaced, so a late abort can't clear the newer one.
function end(turn: Turn) {
  if (turn !== current) return;
  current = undefined;
  turn.stop.abort();
  turn.tween?.kill();
  turn.sheets?.remove();
  markTab(location.pathname);
}

// The tabs persist across pages, so the current one is marked here.
function markTab(path: string) {
  for (const link of document.querySelectorAll<HTMLAnchorElement>('.tabs a')) {
    if (link.pathname === slash(path)) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

const order = (path: string) => pages.findIndex(({ href }) => href === slash(path));

// Where each history entry's paper was scrolled to when it was left. The router only knows the window.
const left = new Map<number, number[]>();
let landing: number[] | undefined; // for the page now arriving
let entry: number = history.state?.index ?? 0;

let swipedBack = false;
let focusHeading = false;

addEventListener('popstate', (event) => (swipedBack = event.hasUAVisualTransition), {
  capture: true,
});

// Capture, so this runs before the router's own click handler, which skips prevented clicks.
document.addEventListener(
  'click',
  (event) => {
    if (
      /turning|falling/.test(current?.stage ?? '') &&
      (event.target as Element).closest('a[href]')
    )
      event.preventDefault();
  },
  { capture: true },
);

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// The pages a hand may turn to, kept for the visit so the sheet is there as soon as it is pulled.
const fetched = new Map<string, Promise<string>>();
function read(href: string) {
  let html = fetched.get(href);
  if (!html) {
    html = fetch(href).then((response) => {
      if (!response.ok) throw new Error(`${response.status}`);
      return response.text();
    });
    html.catch(() => fetched.delete(href));
    fetched.set(href, html);
  }
  return html;
}

// A tap on an outer edge turns the page, and so does a drag from there or a finger swiping anywhere.
document.addEventListener('pointerdown', (down) => {
  const target = down.target as Element;
  if (!down.isPrimary || down.button || down.ctrlKey || down.metaKey || down.shiftKey || current)
    return;
  // A zoomed page is for panning.
  if (!getSelection()!.isCollapsed || (visualViewport?.scale ?? 1) > 1.01) return;
  const touch = down.pointerType === 'touch';
  // A thumb often starts on the desk beside the paper.
  const spread = touch
    ? target.closest('.hold')?.querySelector<HTMLElement>('.spread')
    : target.closest<HTMLElement>('.spread');
  const at = order(location.pathname);
  if (!spread || at < 0) return;

  const box = spread.getBoundingClientRect();
  const phone = matchMedia('(max-width: 760px)').matches;
  const zone = phone ? 56 : 90;
  // Only bare paper, so links and text near the edges keep working.
  const bare = target.matches('.page, .spread');
  const edge = !bare
    ? 0
    : down.clientX > box.right - zone
      ? 1
      : down.clientX < box.left + zone
        ? -1
        : 0;
  if (!(touch ? !target.closest('.tabs, input, select, textarea') : pages[at + edge] && edge))
    return;
  if (down.pointerType === 'mouse') down.preventDefault(); // or the drag selects text
  if (touch)
    for (const page of [pages[at - 1], pages[at + 1]]) if (page) read(page.href).catch(() => {});

  // A swipe's direction picks the page; a mouse can only pull the edge it holds.
  let step = edge;
  // A phone's spine is the screen edge, out of a finger's reach, so there the corner moves twice as far.
  const gain = phone ? 2 : 1;
  let dragging = false;
  let last = down;
  const moves: PointerEvent[] = [];
  const turn = start('held');
  const { stop } = turn;

  const corner = (): Point => [
    turn.sheets!.from[0] + gain * (last.clientX - down.clientX),
    turn.sheets!.from[1] + last.clientY - down.clientY,
  ];

  async function grab() {
    const html = await read(pages[at + step].href);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    markPlayed(doc, pages[at + step].href);
    const next = doc.querySelector('.spread');
    if (stop.signal.aborted || !next) return;
    turn.sheets = buildCurl(spread!, next, step > 0);
    turn.sheets.move(corner());
  }

  function move(event: PointerEvent) {
    if (event.pointerId !== down.pointerId) return;
    last = event;
    moves.push(event);
    const dx = event.clientX - down.clientX;
    const dy = event.clientY - down.clientY;
    if (!dragging) {
      if (Math.hypot(dx, dy) <= 6) return;
      if (touch) step = dx < 0 ? 1 : -1;
      // Up, down, away from the page, past the last one or a selection: not a turn.
      if (
        Math.abs(dy) > Math.abs(dx) ||
        dx * step > 0 ||
        !pages[at + step] ||
        !getSelection()!.isCollapsed
      )
        return end(turn);
      dragging = true;
      // A failed fetch leaves no sheet to drag; releasing far enough still navigates.
      if (!reducedMotion()) grab().catch(() => {});
    } else turn.sheets?.move(corner());
  }

  // Whether letting go here carries on to the next page.
  function carries(event: PointerEvent) {
    const travel = (down.clientX - event.clientX) * step;
    if (reducedMotion()) return travel > 30;
    // A flick goes the way it was heading over its last 100 ms. Under 24px could be an unsteady tap.
    if (touch && travel > 24) {
      const before = moves.filter(({ timeStamp }) => event.timeStamp - timeStamp >= 100).at(-1);
      const from = before ?? down;
      const speed =
        ((from.clientX - event.clientX) * step) / Math.max(1, event.timeStamp - from.timeStamp);
      if (Math.abs(speed) > 0.25) return speed > 0;
    }
    // Half the spread's width is where a mouse has the corner on the spine; a finger needs less.
    return travel > spread!.offsetWidth / (touch ? 3 : 2);
  }

  function up(event: PointerEvent) {
    if (event.pointerId !== down.pointerId) return;
    if (dragging ? !carries(event) : !edge || !pages[at + edge]) return fallBack();
    const { href } = pages[at + step];
    const { sheets } = turn;
    if (!sheets) {
      end(turn);
      navigate(href);
      return;
    }
    // The sheet carries on at once; the router takes over when it lands.
    turn.stage = 'turning';
    stop.abort();
    turn.landed = new Promise((resolve) => {
      turn.tween = settle(sheets, corner(), sheets.to, () => {
        turn.stage = 'loading'; // until the router has the page, so a tab still answers
        resolve();
      });
    });
    navigate(href, { info: { turn } });
  }

  // Let go too soon: the page falls back, with no navigation.
  function fallBack() {
    if (!turn.sheets) return end(turn);
    turn.stage = 'falling';
    stop.abort();
    turn.tween = settle(turn.sheets, corner(), turn.sheets.from, () => end(turn));
  }

  const options = { signal: stop.signal };
  addEventListener('pointermove', move, options);
  addEventListener('pointerup', up, options);
  // A second finger is a pinch to zoom.
  addEventListener(
    'pointerdown',
    (event) => event.pointerId !== down.pointerId && fallBack(),
    options,
  );
  addEventListener(
    'pointercancel',
    (event) => event.pointerId === down.pointerId && fallBack(),
    options,
  );
  // Keeps a sideways swipe from scrolling the page or going back in history.
  addEventListener(
    'touchmove',
    (event) => dragging && event.touches.length === 1 && event.cancelable && event.preventDefault(),
    {
      ...options,
      passive: false,
    },
  );
});

// Safari takes a touch this near the side of the screen for its own back or forward gesture, and
// drops the page mid-swipe. Refusing the touch prevents that, but scrolling too, so scroll by hand.
const SIDE = 20;
document.addEventListener(
  'touchstart',
  (start) => {
    const target = start.target as Element;
    const [touch] = start.touches;
    const at = order(location.pathname);
    const step = touch.clientX < SIDE ? -1 : touch.clientX > innerWidth - SIDE ? 1 : 0;
    // Where there is no page to turn to, the gesture stays the browser's.
    if (
      !step ||
      at < 0 ||
      !pages[at + step] ||
      start.touches.length > 1 ||
      !start.cancelable ||
      !target.closest('.hold') ||
      target.closest('a, button, input, select, textarea') ||
      (visualViewport?.scale ?? 1) > 1.01
    )
      return;
    start.preventDefault();
    // shortcut: this scrolling has no glide, fine for a strip this thin; widen SIDE only with one.
    let { clientY } = touch;
    // The side of a phone's screen is desk, beside the paper.
    const paper =
      [target.closest('.page'), document.querySelector('.hold > .book > .spread')].find(
        (element) => element && element.scrollHeight > element.clientHeight,
      ) ?? window;
    const over = new AbortController();
    const options = { signal: over.signal };
    const scroll = ({ touches: [{ clientY: y }] }: TouchEvent) => {
      if (current) return; // still a swipe
      paper.scrollBy(0, clientY - y);
      clientY = y;
    };
    addEventListener('touchmove', scroll, options);
    addEventListener('touchend', () => over.abort(), options);
    addEventListener('touchcancel', () => over.abort(), options);
  },
  { passive: false },
);

document.addEventListener('astro:before-preparation', (event) => {
  const handed = (event.info as { turn?: Turn } | undefined)?.turn;
  const turn = handed && handed === current ? handed : start('loading');
  turn.signal = event.signal;
  left.set(
    entry,
    papers(document).map(({ scrollTop }) => scrollTop),
  );
  // Going back or forward lands where that page was left.
  landing = event.navigationType === 'traverse' ? left.get(history.state?.index) : undefined;
  // At once, so a tap on a tab answers while its page loads and turns.
  markTab(event.to.pathname);
  event.signal.addEventListener('abort', () => end(turn));
  const load = event.loader;
  event.loader = async () => {
    await load();
    // Not a page: the browser loads it in full or downloads it, and this one may stay.
    if (event.defaultPrevented) return end(turn);
    markPlayed(event.newDocument, event.to.pathname);
    const { from, to, signal, sourceElement, navigationType } = event;
    focusHeading = sourceElement instanceof HTMLAnchorElement && !sourceElement.closest('.tabs');

    const spread = document.querySelector<HTMLElement>('.spread');
    const next = event.newDocument.querySelector('.spread');
    if (!spread || !next || signal.aborted) return;
    if (slash(from.pathname) === slash(to.pathname)) return;
    if (reducedMotion()) return;
    if (navigationType === 'traverse' && swipedBack) return;

    // Book order decides the way the page turns, so going back is the same turn in reverse.
    const a = order(from.pathname);
    const b = order(to.pathname);
    // Only the tabbed pages share the two-page geometry the curl assumes; the 404 cover is full width.
    if (a < 0 || b < 0) return;
    const forward = b > a;

    await new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => resolve());
      if (turn.landed) return void turn.landed.then(resolve);
      turn.stage = 'turning';
      turn.sheets = buildCurl(spread, next, forward, landing);
      turn.tween = curl(turn.sheets, resolve);
    });
  };
});

let swapping: Turn | undefined;

// The router can still swap in a page whose navigation was abandoned, after the next turn started.
document.addEventListener('astro:before-swap', (event) => {
  swapping = current?.signal === event.signal ? current : undefined;
  if (!swapping?.sheets) return;
  // The curl already showed the change; without this the router's crossfade runs on top of it.
  event.viewTransition.ready?.catch(() => {});
  event.viewTransition.skipTransition();
});

document.addEventListener('astro:after-swap', () => {
  if (swapping) end(swapping);
  papers(document).forEach((paper, i) => (paper.scrollTop = landing?.[i] ?? 0));
  markTab(location.pathname);
  entry = history.state?.index ?? 0;
});

document.addEventListener('astro:page-load', () => {
  if (!focusHeading) return;
  focusHeading = false;
  const heading = document.querySelector<HTMLElement>('h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
});

// The one owner of a Turn, however it was started. A Curl nobody drags runs inside the router's loader, while
// the old page is still live and the new one is parsed, so the swap only replaces its last frame.
import { navigate } from 'astro:transitions/client';
import { pages } from '../site';
import { buildCurl, curl, settle, type Point, type Sheets } from './curl';
import { read } from './fetched';
import { markPlayed, slash } from './motion';
import { show, view, viewOf, views } from './paginate';
import { tapeOn } from './tape';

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
  if (!turn.signal) next(); // a navigation's waits for astro:page-load
}

// The last thing asked for during a turn, done once it lands.
let queued: (() => void) | undefined;
function next() {
  const run = queued;
  queued = undefined;
  run?.();
}
function queue(run: () => void) {
  queued = run;
  current?.tween?.hurry(); // so that waiting for it is short
}

// The tabs persist across pages, so the current one is marked here.
function markTab(path: string) {
  for (const link of document.querySelectorAll<HTMLAnchorElement>('.tabs a')) {
    if (link.pathname === slash(path)) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

const order = (path: string) => pages.findIndex(({ href }) => href === slash(path));

// The view each history entry was left at. The router only knows the window.
const left = new Map<number, number>();
let landing = 0; // for the section now arriving
let entry: number = history.state?.index ?? 0;

let swipedBack = false;
let focusHeading = false;

addEventListener('popstate', (event) => (swipedBack = event.hasUAVisualTransition), {
  capture: true,
});

const liveSpread = () => document.querySelector<HTMLElement>('.hold > .book > .spread')!;

// Where a turn goes: another view of this section, or the section beside it, as in any notebook.
function target(spread: HTMLElement, step: number) {
  const to = view(spread) + step;
  if (to >= 0 && to < views(spread)) return { to };
  const at = order(location.pathname);
  const page = at < 0 ? undefined : pages[at + step];
  return page && { href: page.href, to: step > 0 ? 0 : -1 };
}

function open(spread: HTMLElement, to: number) {
  show(spread, to);
  tapeOn(spread);
}

// A turn nobody drags: the page numbers and the arrow keys.
function flip(step: number) {
  const spread = liveSpread();
  if (spread.closest('.shut')) return;
  if (current) return queue(() => flip(step));
  const next = target(spread, step);
  if (!next) return;
  if (next.href) return void navigate(next.href, { info: { view: next.to } });
  if (reducedMotion()) return open(spread, next.to);
  const turn = start('turning');
  turn.sheets = buildCurl(spread, spread.cloneNode(true) as Element, step > 0, next.to);
  turn.tween = curl(turn.sheets, () => {
    open(spread, next.to);
    end(turn);
  });
}

document.addEventListener('click', (event) => {
  const button = (event.target as Element).closest<HTMLElement>('[data-turn]');
  if (button) flip(Number(button.dataset.turn));
});
document.addEventListener('keydown', (event) => {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (!step || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if ((event.target as Element).closest('input, select, textarea')) return;
  flip(step);
});
// Whatever takes focus is turned to.
document.addEventListener('focusin', (event) => {
  const element = event.target as Element;
  const spread = element.closest<HTMLElement>('.hold > .book > .spread');
  if (spread && !current) open(spread, viewOf(spread, element));
});
// The browser scrolls a found word, or a phrase a link names, into the middle: turn to where that is.
document.addEventListener(
  'scroll',
  (event) => {
    const box = event.target as HTMLElement;
    if (!box.classList?.contains('window') || current) return;
    const spread = box.closest<HTMLElement>('.hold > .book > .spread');
    // A new width moves every page, which refit sees to.
    if (!spread || spread.dataset.width !== `${spread.clientWidth}`) return;
    const at = Math.round(box.scrollLeft / spread.clientWidth);
    if (at !== view(spread)) open(spread, at);
    // Only the scroll: Safari goes back to a linked phrase on every new layout, so writing the
    // page again here would loop.
    else if (box.scrollLeft !== at * spread.clientWidth) box.scrollLeft = at * spread.clientWidth;
  },
  { capture: true },
);
// A link to a heading says which element, so there is nothing to work out from the scroll.
function toHash() {
  const element = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  const spread = element?.closest<HTMLElement>('.hold > .book > .spread');
  if (spread) open(spread, viewOf(spread, element!));
}
addEventListener('hashchange', toHash);
// Pictures, fonts, a new window size and a form's own messages all move what is on which page.
let reflow = 0;
const refit = () => {
  cancelAnimationFrame(reflow);
  reflow = requestAnimationFrame(() => open(liveSpread(), view(liveSpread())));
};
addEventListener('resize', refit);
document.addEventListener('load', refit, { capture: true });
document.fonts.ready.then(refit);
const written = new MutationObserver(refit);
// What grows without a change to the DOM here, such as Turnstile's widget in its shadow root.
const grown = new ResizeObserver(refit);

// Capture, so this runs before the router's own click handler, which skips prevented clicks.
document.addEventListener(
  'click',
  (event) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (!link || !/turning|falling/.test(current?.stage ?? '')) return;
    event.preventDefault();
    if (order(link.pathname) >= 0) queue(() => void navigate(link.href));
  },
  { capture: true },
);

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// A tap on an outer edge turns the page, and so does a drag from there or a finger swiping anywhere.
document.addEventListener('pointerdown', (down) => {
  const from = down.target as Element;
  if (!down.isPrimary || down.button || down.ctrlKey || down.metaKey || down.shiftKey || current)
    return;
  // A zoomed page is for panning.
  if (!getSelection()!.isCollapsed || (visualViewport?.scale ?? 1) > 1.01) return;
  const touch = down.pointerType === 'touch';
  // A thumb often starts on the desk beside the paper.
  const spread = touch
    ? from.closest('.hold')?.querySelector<HTMLElement>('.spread')
    : from.closest<HTMLElement>('.spread');
  const at = order(location.pathname);
  if (!spread || at < 0) return;

  const box = spread.getBoundingClientRect();
  const phone = matchMedia('(max-width: 760px)').matches;
  const zone = phone ? 56 : 90;
  // Only bare paper, so links and text near the edges keep working.
  const bare = from.matches('.page, .spread, .flow, .window, .paper');
  const edge = !bare
    ? 0
    : down.clientX > box.right - zone
      ? 1
      : down.clientX < box.left + zone
        ? -1
        : 0;
  if (
    !(touch
      ? !from.closest('.tabs, input, select, textarea, .folio')
      : edge && target(spread, edge))
  )
    return;
  if (down.pointerType === 'mouse') down.preventDefault(); // or the drag selects text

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
    const next = target(spread!, step)!;
    let paper = spread!.cloneNode(true) as Element | null;
    if (next.href) {
      const html = await read(next.href);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      markPlayed(doc, next.href);
      paper = doc.querySelector('.spread');
    }
    if (stop.signal.aborted || !paper) return;
    turn.sheets = buildCurl(spread!, paper, step > 0, next.to);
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
        !target(spread!, step) ||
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
    if (dragging ? !carries(event) : !edge || !target(spread!, edge)) return fallBack();
    const next = target(spread!, step)!;
    const { sheets } = turn;
    if (!sheets) {
      end(turn);
      if (next.href) navigate(next.href, { info: { view: next.to } });
      else open(spread!, next.to);
      return;
    }
    // The sheet carries on at once; the router takes over when it lands.
    turn.stage = 'turning';
    stop.abort();
    turn.landed = new Promise((resolve) => {
      turn.tween = settle(sheets, corner(), sheets.to, () => {
        if (!next.href) {
          open(spread!, next.to);
          return end(turn);
        }
        turn.stage = 'loading'; // until the router has the page, so a tab still answers
        resolve();
      });
    });
    if (next.href) navigate(next.href, { info: { turn, view: next.to } });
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
// drops the page mid-swipe. Refusing the touch prevents that.
const SIDE = 20;
document.addEventListener(
  'touchstart',
  (start) => {
    const from = start.target as Element;
    const [touch] = start.touches;
    const step = touch.clientX < SIDE ? -1 : touch.clientX > innerWidth - SIDE ? 1 : 0;
    // Where there is no page to turn to, the gesture stays the browser's.
    if (
      step &&
      start.touches.length === 1 &&
      start.cancelable &&
      from.closest('.hold') &&
      !from.closest('a, button, input, select, textarea') &&
      (visualViewport?.scale ?? 1) <= 1.01 &&
      order(location.pathname) >= 0 &&
      target(liveSpread(), step)
    )
      start.preventDefault();
  },
  { passive: false },
);

document.addEventListener('astro:before-preparation', (event) => {
  const info = event.info as { turn?: Turn; view?: number } | undefined;
  const handed = info?.turn;
  const turn = handed && handed === current ? handed : start('loading');
  turn.signal = event.signal;
  queued = undefined;
  left.set(entry, view(liveSpread()));
  // Going back or forward lands where that section was left.
  landing =
    info?.view ?? (event.navigationType === 'traverse' ? (left.get(history.state?.index) ?? 0) : 0);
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
  show(liveSpread(), landing);
  markTab(location.pathname);
  entry = history.state?.index ?? 0;
});

document.addEventListener('astro:page-load', () => {
  open(liveSpread(), view(liveSpread()));
  toHash();
  setTimeout(next); // the router is still finishing
  written.disconnect();
  written.observe(liveSpread(), { childList: true, subtree: true, characterData: true });
  grown.disconnect();
  for (const block of liveSpread().querySelectorAll('.page > *')) grown.observe(block);
  if (!focusHeading) return;
  focusHeading = false;
  const heading = document.querySelector<HTMLElement>('h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
});

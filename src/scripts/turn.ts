// The one owner of a Turn, however it was started. The Curl runs inside the router's loader, while
// the old page is still live and the new one is parsed, so the swap only replaces its last frame.
import { navigate } from 'astro:transitions/client';
import { pages } from '../site';
import { buildCurl, curl, settle, type Point, type Sheets } from './curl';

type Turn = {
  // held: a hand is on the paper. falling: let go short of the spine. loading: the next page is being
  // fetched and nothing is heading to it yet. turning: a sheet is on its way to the next page.
  stage: 'held' | 'falling' | 'loading' | 'turning';
  stop: AbortController; // the gesture's listeners
  sheets?: Sheets;
  at?: Point; // where a hand let go of the sheet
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
}

const slash = (path: string) => path.replace(/\/?$/, '/');
const order = (path: string) => pages.findIndex(({ href }) => href === slash(path));

let swipedBack = false;
let focusHeading = false;

addEventListener('popstate', (event) => (swipedBack = event.hasUAVisualTransition), {
  capture: true,
});

// Capture, so this runs before the router's own click handler, which skips prevented clicks.
document.addEventListener(
  'click',
  (event) => {
    if (current?.stage === 'turning' && (event.target as Element).closest('a[href]'))
      event.preventDefault();
  },
  { capture: true },
);

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// A tap on an outer edge turns the page; a drag or swipe from there turns it by hand.
document.addEventListener('pointerdown', (down) => {
  const target = down.target as Element;
  // Only bare paper, so links and text near the edges keep working. A zoomed page is for panning.
  if (!down.isPrimary || down.button || down.ctrlKey || down.metaKey || down.shiftKey || current)
    return;
  if (
    !target.matches('.page, .spread') ||
    !getSelection()!.isCollapsed ||
    (visualViewport?.scale ?? 1) > 1.01
  )
    return;

  const spread = target.closest<HTMLElement>('.spread')!;
  const box = spread.getBoundingClientRect();
  const phone = matchMedia('(max-width: 760px)').matches;
  const zone = phone ? 56 : 90;
  const forward = down.clientX > box.right - zone;
  if (!forward && down.clientX >= box.left + zone) return;
  const href = pages[order(location.pathname) + (forward ? 1 : -1)]?.href;
  if (order(location.pathname) < 0 || !href) return;
  if (down.pointerType === 'mouse') down.preventDefault(); // or the drag selects text

  const toward = forward ? -1 : 1;
  // A phone's spine is the screen edge, out of a finger's reach, so there the corner moves twice as far.
  const gain = phone ? 2 : 1;
  let dragging = false;
  let horizontal = false;
  let last = down;
  const turn = start('held');
  const { stop } = turn;

  const corner = (): Point => [
    turn.sheets!.C[0] + gain * (last.clientX - down.clientX),
    turn.sheets!.C[1] + last.clientY - down.clientY,
  ];

  async function grab() {
    const html = await fetch(href!).then((response) => response.text());
    const next = new DOMParser().parseFromString(html, 'text/html').querySelector('.spread');
    if (stop.signal.aborted || !next) return;
    turn.sheets = buildCurl(spread, next, forward);
    turn.sheets.move(corner());
  }

  function move(event: PointerEvent) {
    if (event.pointerId !== down.pointerId) return;
    last = event;
    const dx = event.clientX - down.clientX;
    const dy = event.clientY - down.clientY;
    horizontal ||= Math.abs(dx) > Math.abs(dy);
    if (!dragging) {
      if (Math.hypot(dx, dy) <= 6) return;
      // Up, down or away from the page: a scroll or a selection, not a turn.
      if (Math.abs(dy) > Math.abs(dx) || dx * toward < 0) return end(turn);
      dragging = true;
      // A failed fetch leaves no sheet to drag; releasing far enough still navigates.
      if (!reducedMotion()) grab().catch(() => {});
    } else turn.sheets?.move(corner());
  }

  function up(event: PointerEvent) {
    if (event.pointerId !== down.pointerId) return;
    const travel = (event.clientX - down.clientX) * toward;
    // Half the spread's width of travel puts the corner on the spine, on desktop and (with `gain`) phones.
    const past = reducedMotion() ? 30 : spread.offsetWidth / 2;
    if (!dragging || travel > past) {
      if (!turn.sheets) {
        end(turn);
        navigate(href!);
        return;
      }
      // The router takes the sheet over from here.
      turn.stage = 'turning';
      turn.at = corner();
      stop.abort();
      navigate(href!, { info: { turn } });
    } else fallBack();
  }

  // Let go short of the spine: the page falls back, with no navigation.
  function fallBack() {
    if (!turn.sheets) return end(turn);
    turn.stage = 'falling';
    stop.abort();
    turn.tween = settle(turn.sheets, corner(), turn.sheets.C, () => end(turn));
  }

  const options = { signal: stop.signal };
  addEventListener('pointermove', move, options);
  addEventListener('pointerup', up, options);
  addEventListener(
    'pointercancel',
    (event) => event.pointerId === down.pointerId && fallBack(),
    options,
  );
  // Keeps a sideways swipe from scrolling the page or going back in history.
  addEventListener(
    'touchmove',
    (event) => horizontal && event.cancelable && event.preventDefault(),
    {
      ...options,
      passive: false,
    },
  );
});

document.addEventListener('astro:before-preparation', (event) => {
  const handed = (event.info as { turn?: Turn } | undefined)?.turn;
  const turn = handed && handed === current ? handed : start('loading');
  turn.signal = event.signal;
  event.signal.addEventListener('abort', () => end(turn));
  const load = event.loader;
  event.loader = async () => {
    await load();
    // Not a page: the browser loads it in full or downloads it, and this one may stay.
    if (event.defaultPrevented) return end(turn);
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

    turn.stage = 'turning';
    const sheets = (turn.sheets ??= buildCurl(spread, next, forward));
    await new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => resolve());
      turn.tween = curl(sheets, resolve, turn.at);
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
  // The tabs persist across pages, so the current one is marked here.
  for (const link of document.querySelectorAll<HTMLAnchorElement>('.tabs a')) {
    if (link.pathname === slash(location.pathname)) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
});

document.addEventListener('astro:page-load', () => {
  if (!focusHeading) return;
  focusHeading = false;
  const heading = document.querySelector<HTMLElement>('h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
});

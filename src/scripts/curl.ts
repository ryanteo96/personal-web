// The page curl. It runs inside the router's loader, while the old page is still live
// and the new one is parsed, so the swap afterwards only replaces the curl's last frame.
import { gsap } from 'gsap';
import { pages } from '../site';

type Point = [number, number];

// The part of `points` on one side of the line through `m` with normal `n`.
function halfPlane(points: Point[], m: Point, n: Point, side: 1 | -1) {
  const distance = (p: Point) => ((p[0] - m[0]) * n[0] + (p[1] - m[1]) * n[1]) * side;
  return points.flatMap((a, i) => {
    const b = points[(i + 1) % points.length];
    const da = distance(a);
    const db = distance(b);
    const kept: Point[] = da >= 0 ? [a] : [];
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      kept.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
    return kept;
  });
}

const polygon = (points: Point[]) => `polygon(${points.map(([x, y]) => `${x}px ${y}px`).join(',')})`;

function div(className: string, ...children: Node[]) {
  const element = document.createElement('div');
  element.className = className;
  element.append(...children);
  return element;
}

// The turning sheet folds along the perpendicular bisector of its grabbed corner C and where that
// corner is now (P). The part past the crease is mirrored across it; two mirrors (spine, then crease)
// make a plain rotation, so the sheet's back is drawn unmirrored with one CSS matrix.
function buildCurl(spread: HTMLElement, next: Element, forward: boolean) {
  // A phone shows one Page per route: the whole spread is the sheet, and the spine is its left edge.
  const phone = matchMedia('(max-width: 760px)').matches;
  const leaf = spread.querySelector<HTMLElement>('.leaf')!;
  const W = phone ? spread.offsetWidth : leaf.offsetWidth;
  const H = spread.offsetHeight;
  const s = forward ? 1 : -1;
  const x0 = forward ? W : 0;
  const k = forward ? 2 * W : W;
  // The corner starts at the bottom of what's on screen, so a long page still shows the curl.
  const seen = innerHeight - spread.getBoundingClientRect().top - (phone ? 80 : 24);
  const C: Point = [W + s * W, seen > 0 ? Math.min(H, seen) : H];

  const face = (from: Element, side: 'verso' | 'leaf') =>
    document.importNode(phone ? from : from.querySelector(`.${side}`)!, true) as HTMLElement;
  const sheet = (element: HTMLElement, left: number) => {
    Object.assign(element.style, { position: 'absolute', top: '0', left: `${left}px`, width: `${W}px`, height: `${H}px`, minHeight: '0' });
    return element;
  };
  const turning = forward ? 'leaf' : 'verso';
  const other = forward ? 'verso' : 'leaf';

  const under = sheet(face(next, turning), x0);
  const front = sheet(face(spread, turning), x0);
  // A phone has no facing page, so the back of a forward turn shows its own print faintly through.
  const back = sheet(face(phone && forward ? spread : next, other), 0);
  back.classList.add('curl-back');
  if (phone && forward) back.classList.add('curl-bleed');
  const gloss = div('curl-strip curl-gloss');
  gloss.style.width = `${W}px`;
  back.append(gloss);
  const shade = div('curl-strip curl-shade');
  const shadow = div('curl-fill curl-shadow', shade);

  const overlay = div('curl', under, shadow, front, div('curl-fill curl-lift', back));
  overlay.inert = true;
  overlay.setAttribute('aria-hidden', 'true');
  if (phone) {
    Object.assign(overlay.style, { left: `${-W}px`, width: `${2 * W}px`, right: 'auto' });
    // Turning back, the sheet comes in from off screen over the live page.
    if (!forward) for (const element of [under, shadow, front]) element.style.visibility = 'hidden';
  }
  spread.append(overlay);

  const rect: Point[] = [[x0, 0], [x0 + W, 0], [x0 + W, H], [x0, H]];
  const place = (element: HTMLElement, m: Point, angle: number) => {
    element.style.transform = `translate(${m[0]}px,${m[1]}px) rotate(${angle}rad) translateY(-50%)`;
  };

  function update(P: Point) {
    const dx = C[0] - P[0];
    const dy = C[1] - P[1];
    const d = Math.hypot(dx, dy);
    shadow.hidden = back.hidden = d < 0.5;
    if (d < 0.5) {
      front.style.clipPath = 'none';
      return;
    }
    const n: Point = [dx / d, dy / d];
    const M: Point = [(C[0] + P[0]) / 2, (C[1] + P[1]) / 2];
    const turned = halfPlane(rect, M, n, 1);
    front.style.clipPath = polygon(halfPlane(rect, M, n, -1).map(([x, y]) => [x - x0, y]));
    shadow.style.clipPath = polygon(turned);
    place(shade, M, Math.atan2(n[1], n[0]));
    back.style.clipPath = polygon(turned.map(([x, y]) => [k - x, y]));

    // Reflect across the crease, then foreshorten across it, so the turned part reads as paper
    // lifting and lies flat as it lands.
    const progress = Math.min(1, Math.max(0, ((C[0] - P[0]) * s) / (2 * W)));
    const g = 0.4 * (1 - progress);
    const mn = 2 * (M[0] * n[0] + M[1] * n[1]);
    const mg = g * (mn / 2);
    const squash = (x: number, y: number): Point => {
      const along = g * (x * n[0] + y * n[1]);
      return [x - along * n[0], y - along * n[1]];
    };
    const [a, b] = squash(-(1 - 2 * n[0] * n[0]), 2 * n[0] * n[1]);
    const [c, e] = squash(-2 * n[0] * n[1], 1 - 2 * n[1] * n[1]);
    const [tx, ty] = squash(k * (1 - 2 * n[0] * n[0]) + mn * n[0], -2 * k * n[0] * n[1] + mn * n[1]);
    back.style.transformOrigin = '0 0';
    back.style.transform = `matrix(${a},${b},${c},${e},${tx + mg * n[0]},${ty + mg * n[1]})`;
    place(gloss, [k - M[0], M[1]], Math.atan2(n[1], -n[0]));
    gloss.style.opacity = shadow.style.opacity = `${1 - progress ** 3}`;
  }

  // The sheet stays bound: the corner may not get farther from either end of the spine than it started.
  function bound(P: Point): Point {
    for (const y of [0, H]) {
      const max = Math.hypot(C[0] - W, C[1] - y);
      const r = Math.hypot(P[0] - W, P[1] - y);
      if (r > max) P = [W + ((P[0] - W) / r) * max, y + ((P[1] - y) / r) * max];
    }
    return P;
  }

  // `theta` goes from 0 (flat) to π (turned): the corner swings over the spine.
  const swing = (theta: number) => update(bound([W + s * W * Math.cos(theta), C[1] - 0.08 * W * Math.sin(theta)]));
  swing(0);
  return { swing, remove: () => overlay.remove() };
}

function curl(spread: HTMLElement, next: Element, forward: boolean, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const sheets = buildCurl(spread, next, forward);
    document.documentElement.classList.add('turning');
    const state = { theta: 0 };
    const tween = gsap.to(state, {
      theta: Math.PI,
      duration: 0.7,
      ease: 'power2.inOut',
      onUpdate: () => sheets.swing(state.theta),
      onComplete: resolve,
    });
    signal.addEventListener('abort', () => {
      tween.kill();
      sheets.remove();
      document.documentElement.classList.remove('turning');
      resolve();
    });
  });
}

const slash = (path: string) => path.replace(/\/?$/, '/');
const order = (path: string) => pages.findIndex(({ href }) => href === slash(path));

let turning = false;
let swipedBack = false;
let focusHeading = false;

addEventListener('popstate', (event) => (swipedBack = event.hasUAVisualTransition), { capture: true });

// Capture, so this runs before the router's own click handler, which skips prevented clicks.
document.addEventListener(
  'click',
  (event) => {
    if (turning && (event.target as Element).closest('.tabs a')) event.preventDefault();
  },
  { capture: true },
);

document.addEventListener('astro:before-preparation', (event) => {
  const load = event.loader;
  event.loader = async () => {
    await load();
    const { from, to, signal, sourceElement, navigationType } = event;
    focusHeading = sourceElement instanceof HTMLAnchorElement && !sourceElement.closest('.tabs');

    const spread = document.querySelector<HTMLElement>('.spread');
    const next = event.newDocument.querySelector('.spread');
    if (!spread || !next || signal.aborted || event.defaultPrevented) return;
    if (slash(from.pathname) === slash(to.pathname)) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (navigationType === 'traverse' && swipedBack) return;

    // Book order decides the way the page turns, so going back is the same turn in reverse.
    const a = order(from.pathname);
    const b = order(to.pathname);
    // Only the tabbed pages share the two-page geometry the curl assumes; the 404 cover is full width.
    if (a < 0 || b < 0) return;
    const forward = b > a;

    turning = true;
    signal.addEventListener('abort', () => (turning = false));
    await curl(spread, next, forward, signal);
  };
});

document.addEventListener('astro:before-swap', (event) => {
  if (!turning) return;
  // The curl already showed the change; without this the router's crossfade runs on top of it.
  event.viewTransition.ready?.catch(() => {});
  event.viewTransition.skipTransition();
});

document.addEventListener('astro:after-swap', () => {
  turning = false;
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

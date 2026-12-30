// Draws the sheets of a Curl and animates them; turn.ts decides when.
import { gsap } from 'gsap';

export type Point = [number, number];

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

const polygon = (points: Point[]) =>
  `polygon(${points.map(([x, y]) => `${x}px ${y}px`).join(',')})`;

function div(className: string, ...children: Node[]) {
  const element = document.createElement('div');
  element.className = className;
  element.append(...children);
  return element;
}

// The turning sheet folds along the perpendicular bisector of its grabbed corner C and where that
// corner is now (P). The part past the crease is mirrored across it; two mirrors (spine, then crease)
// make a plain rotation, so the sheet's back is drawn unmirrored with one CSS matrix.
// On a phone, turning back is the same sheet coming down again: a forward turn played in reverse.
// `landing` is where the arriving page will be scrolled to.
export function buildCurl(spread: HTMLElement, next: Element, forward: boolean, landing = 0) {
  // A phone shows one Page per route: the whole spread is the sheet, and the spine is its left edge.
  const phone = matchMedia('(max-width: 760px)').matches;
  const leaf = spread.querySelector<HTMLElement>('.leaf')!;
  const box = spread.getBoundingClientRect();
  const W = phone ? spread.offsetWidth : leaf.offsetWidth;
  let H = spread.offsetHeight;
  let top = 0;
  // Whether the sheet lies to the right of the spine before it lifts.
  const onRight = phone || forward;
  const s = onRight ? 1 : -1;
  const x0 = onRight ? W : 0;
  const k = onRight ? 2 * W : W;

  const overlay = div('curl');
  overlay.inert = true;
  overlay.setAttribute('aria-hidden', 'true');
  if (phone) Object.assign(overlay.style, { left: `${-W}px`, width: `${2 * W}px`, right: 'auto' });
  spread.append(overlay);

  const face = (from: Element, side: 'verso' | 'leaf') =>
    document.importNode(phone ? from : from.querySelector(`.${side}`)!, true) as HTMLElement;
  const sheet = (element: HTMLElement, left: number) => {
    Object.assign(element.style, {
      position: 'absolute',
      top: '0',
      left: `${left}px`,
      width: `${W}px`,
      height: `${H}px`,
      minHeight: '0',
      // The arriving Page can be longer than this book, and must not hang out of it.
      overflow: 'hidden',
    });
    return element;
  };
  const turning = forward ? 'leaf' : 'verso';
  const other = forward ? 'verso' : 'leaf';

  // On a phone the arriving page can be another length, or land at another scroll position. So
  // everything on its screen is drawn exactly where it will land, and uncovered as the sheet passes.
  const view = { x: W - box.left, y: -box.top, w: document.documentElement.clientWidth };
  const corners = (x: number, y: number, w: number, h: number): Point[] => [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  let scene: HTMLElement | undefined;
  let sceneTop = 0;
  if (phone) {
    const body = next.closest('body')!;
    const book = document.importNode(body.querySelector('.book')!, true);
    book.querySelector('.tabs')?.remove();
    scene = div('curl-scene curl-fresh', book);
    Object.assign(scene.style, { left: `${view.x}px`, width: `${view.w}px` });
    overlay.append(scene);
    const scroll = Math.min(landing, Math.max(0, scene.offsetHeight - innerHeight));
    sceneTop = view.y - scroll;
    Object.assign(scene.style, { top: `${sceneTop}px`, height: `${scroll + innerHeight}px` });
    if (!forward) {
      // The sheet coming down is the arriving page, so it takes that page's place and length.
      const arriving = book.querySelector<HTMLElement>('.spread')!;
      top = arriving.getBoundingClientRect().top - box.top;
      H = arriving.offsetHeight;
    }
  }
  const bottom = top + H;
  // Under the sheet's lower edge there is no paper to uncover anything, so a page that ends elsewhere fades in.
  const screenEnd = view.y + innerHeight;
  let below: HTMLElement | undefined;
  if (scene && bottom < screenEnd) {
    below = scene.cloneNode(true) as HTMLElement;
    below.style.clipPath = polygon(corners(0, bottom - sceneTop, view.w, screenEnd - bottom));
    overlay.append(below);
  }

  // The corner starts at the bottom of what's on screen, so a long page still shows the curl.
  const seen = innerHeight - box.top - (phone ? 80 : 24);
  const C: Point = [W + s * W, seen > top ? Math.min(bottom, seen) : bottom];

  const under = phone ? undefined : sheet(face(next, turning), x0);
  const front = phone ? undefined : sheet(face(spread, turning), x0);
  // A phone has no facing page, so the back of the sheet shows its own print faintly through.
  const back = sheet(face(phone && forward ? spread : next, other), 0);
  back.querySelector('.curl')?.remove(); // cloned along with the spread it is drawn on
  back.classList.add('curl-back');
  // Faces of the arriving page, whose handwriting and Stamps wait for it to land.
  under?.classList.add('curl-fresh');
  back.classList.add(phone ? 'curl-bleed' : 'curl-fresh');
  const gloss = div('curl-strip curl-gloss');
  gloss.style.width = `${W}px`;
  back.append(gloss);
  const shade = div('curl-strip curl-shade');
  const shadow = div('curl-fill curl-shadow', shade);
  if (under) overlay.append(under);
  overlay.append(shadow);
  if (front) overlay.append(front);
  // The flat sheets cover the elastic band, and only the lifted one passes over it.
  if (!phone) overlay.append(div('curl-band'));
  overlay.append(div('curl-fill curl-lift', back));

  const rect = corners(x0, top, W, H);
  const place = (element: HTMLElement, m: Point, angle: number) => {
    element.style.transform = `translate(${m[0]}px,${m[1]}px) rotate(${angle}rad) translateY(-50%)`;
  };

  function update(P: Point) {
    const dx = C[0] - P[0];
    const dy = C[1] - P[1];
    const d = Math.hypot(dx, dy);
    shadow.hidden = back.hidden = d < 0.5;
    if (d < 0.5) {
      if (front) front.style.clipPath = 'none';
      // The sheet lies flat: nothing of the arriving Page shows yet or, turning back, all of it.
      if (scene) scene.hidden = forward;
      if (scene) scene.style.clipPath = 'none';
      if (below) below.style.opacity = forward ? '0' : '1';
      return;
    }
    const n: Point = [dx / d, dy / d];
    const M: Point = [(C[0] + P[0]) / 2, (C[1] + P[1]) / 2];
    const turned = halfPlane(rect, M, n, 1);
    if (front)
      front.style.clipPath = polygon(halfPlane(rect, M, n, -1).map(([x, y]) => [x - x0, y]));
    shadow.style.clipPath = polygon(turned);
    place(shade, M, Math.atan2(n[1], n[0]));
    back.style.clipPath = polygon(turned.map(([x, y]) => [k - x, y - top]));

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
    const [tx, ty] = squash(
      k * (1 - 2 * n[0] * n[0]) + mn * n[0],
      -2 * k * n[0] * n[1] + mn * n[1],
    );
    back.style.transformOrigin = '0 0';
    back.style.transform = `matrix(${a},${b},${c},${e},${tx + mg * n[0]},${ty + mg * n[1]}) translateY(${top}px)`;
    place(gloss, [k - M[0], M[1] - top], Math.atan2(n[1], -n[0]));
    gloss.style.opacity = shadow.style.opacity = `${1 - progress ** 3}`;
    back.style.setProperty('--wash', `${1 - progress ** 6}`);

    if (!scene) return;
    if (below) below.style.opacity = `${forward ? progress : 1 - progress}`;
    // The sheet ends its turn past the screen's edge, so what is left of it in the margin fades.
    back.style.opacity = `${1 - progress ** 12}`;
    // The crease crosses the margins too as the sheet lands or lifts.
    const m: Point = [M[0] + box.left * ((1 - progress) ** 6 - progress ** 6), M[1]];
    // The arriving Page and its desk show past the crease or, turning back, up to it.
    const shown = halfPlane(
      corners(view.x, view.y, view.w, Math.min(bottom, screenEnd) - view.y),
      m,
      n,
      forward ? 1 : -1,
    );
    scene.hidden = !shown.length;
    if (!shown.length) return;
    scene.style.clipPath = polygon(shown.map(([x, y]) => [x - view.x, y - sceneTop]));
  }

  // The sheet stays bound: the corner may not get farther from either end of the spine than it started.
  function bound(P: Point): Point {
    for (const y of [top, bottom]) {
      const max = Math.hypot(C[0] - W, C[1] - y);
      const r = Math.hypot(P[0] - W, P[1] - y);
      if (r > max) P = [W + ((P[0] - W) / r) * max, y + ((P[1] - y) / r) * max];
    }
    return P;
  }

  const move = (P: Point) => update(bound(P));
  // Where the corner is `t` of the way through the turn, from 0 to 1: it swings over the spine.
  const along = (t: number): Point => {
    const theta = Math.PI * (phone && !forward ? 1 - t : t);
    return [W + s * W * Math.cos(theta), C[1] - 0.08 * W * Math.sin(theta)];
  };
  const from = along(0);
  move(from);
  document.documentElement.classList.add('turning');
  const remove = () => {
    overlay.remove();
    document.documentElement.classList.remove('turning');
  };
  return { from, to: along(1), along, move, remove };
}

export type Sheets = ReturnType<typeof buildCurl>;

// Brings the corner from where a hand let go of it to `to`.
export function settle(sheets: Sheets, [x, y]: Point, to: Point, onComplete: () => void) {
  const state = { x, y };
  const onUpdate = () => sheets.move([state.x, state.y]);
  return gsap.to(state, {
    x: to[0],
    y: to[1],
    duration: 0.35,
    ease: 'power2.out',
    onUpdate,
    onComplete,
  });
}

// The whole turn, for one not dragged.
export function curl(sheets: Sheets, onComplete: () => void) {
  const state = { t: 0 };
  const onUpdate = () => sheets.move(sheets.along(state.t));
  return gsap.to(state, {
    t: 1,
    duration: 0.7,
    ease: 'power2.inOut',
    onUpdate,
    onComplete,
  });
}

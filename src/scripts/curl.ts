// Draws the sheets of a Curl and animates them; turn.ts decides when.
// Only `transform` and `opacity` change from frame to frame, so the graphics chip moves finished layers and
// nothing is painted again. A turn nobody holds is handed to the browser whole and keeps going on a busy page.

import { show, view as viewing } from './paginate';

export type Point = [number, number];
// An element with its transform, '' for none, and its opacity where that changes.
type Frame = [element: HTMLElement, transform: string, opacity?: number];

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
// `landing` is the view the arriving page opens at (scripts/paginate.ts). It is the next view of this
// section, or another section.
export function buildCurl(spread: HTMLElement, next: Element, forward: boolean, landing = 0) {
  // A phone shows one Page per route: the whole spread is the sheet, and the spine is its left edge.
  const phone = matchMedia('(max-width: 760px)').matches;
  const box = spread.getBoundingClientRect();
  const W = phone ? spread.offsetWidth : spread.offsetWidth / 2;
  const H = spread.offsetHeight;
  // Whether the sheet lies to the right of the spine before it lifts.
  const onRight = phone || forward;
  const s = onRight ? 1 : -1;
  const x0 = onRight ? W : 0;
  const k = onRight ? 2 * W : W;

  const overlay = div('curl');
  overlay.inert = true;
  overlay.setAttribute('aria-hidden', 'true');
  // As big as the document, so it cuts nothing in sight and the sheets don't add to what can be scrolled.
  const root = document.documentElement;
  // On the book, as a phone's spread scrolls and would cut the sheet off.
  const book = spread.parentElement!;
  const around = book.getBoundingClientRect();
  Object.assign(overlay.style, {
    left: `${-around.left - book.clientLeft}px`,
    top: `${-around.top - book.clientTop - scrollY}px`,
    width: `${root.clientWidth}px`,
    height: `${root.scrollHeight}px`,
  });
  // Everything is placed from here: the spread's corner or, on a phone, one sheet to its left.
  const stage = div('curl-stage');
  Object.assign(stage.style, {
    left: `${box.left - (phone ? W : 0)}px`,
    top: `${box.top + scrollY}px`,
  });
  overlay.append(stage);
  book.append(overlay);

  // A copy of a spread, or on a desktop one half of it. Each is opened at its view once it is in the page.
  const opened: [HTMLElement, number][] = [];
  const face = (from: Element, side: 'verso' | 'leaf', to: number) => {
    const copy = document.importNode(from, true) as HTMLElement;
    opened.push([copy, to]);
    if (phone) return copy;
    Object.assign(copy.style, {
      position: 'absolute',
      top: '0',
      left: `${side === 'leaf' ? -W : 0}px`,
      width: `${2 * W}px`,
      height: `${H}px`,
    });
    return div('curl-face', copy);
  };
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

  // On a phone everything on the arriving page's screen is drawn exactly where it will land, and
  // uncovered as the sheet passes.
  const view = { x: W - box.left, y: -box.top, w: root.clientWidth };
  let scene: HTMLElement | undefined;
  if (phone) {
    const body = next.closest('body') ?? document.body;
    const copy = document.importNode(
      body.querySelector('.hold > .book') ?? body.querySelector('.book')!,
      true,
    );
    copy.querySelectorAll('.tabs, .curl').forEach((element) => element.remove());
    // Another view of this section is written on a copy of this book's spread.
    if (next.ownerDocument === document) copy.querySelector('.spread')!.replaceWith(next);
    opened.push([copy.querySelector<HTMLElement>('.spread')!, landing]);
    scene = div('curl-scene curl-fresh', copy);
    Object.assign(scene.style, {
      left: `${view.x}px`,
      top: `${view.y}px`,
      width: `${view.w}px`,
      height: `${innerHeight}px`,
    });
    stage.append(scene);
  }

  // The corner starts at the bottom of what's on screen, so a long page still shows the curl.
  const seen = innerHeight - box.top - (phone ? 80 : 24);
  const C: Point = [W + s * W, seen > 0 ? Math.min(H, seen) : H];

  const here = viewing(spread);
  const under = phone ? undefined : sheet(face(next, turning, landing), x0);
  const front = phone ? undefined : sheet(face(spread, turning, here), x0);
  // A phone has no facing page, so the back of the sheet shows its own print faintly through.
  const own = phone && forward;
  const back = sheet(face(own ? spread : next, other, own ? here : landing), 0);
  back.classList.add('curl-back');
  // Faces of the arriving page, whose handwriting and Stamps wait for it to land.
  under?.classList.add('curl-fresh');
  back.classList.add(phone ? 'curl-bleed' : 'curl-fresh');
  const wash = div('curl-wash');
  const gloss = div('curl-strip curl-gloss');
  gloss.style.width = `${W}px`;
  back.append(wash, gloss);
  const shade = div('curl-strip curl-shade');
  const shadow = div('curl-shadow', shade);
  Object.assign(shadow.style, {
    left: `${x0}px`,
    top: '0',
    width: `${W}px`,
    height: `${H}px`,
  });

  // What shows on one side of the crease: a box with an edge along it that clips, and in it the content
  // turned back by as much, so that stays still. Big enough that its other edges are never in sight.
  const R = 2 * W + H + innerHeight;
  const half = (side: 1 | -1, content: HTMLElement) => {
    const inner = div('curl-still', content);
    const outer = div('curl-half', inner);
    Object.assign(outer.style, { width: `${R}px`, height: `${2 * R}px` });
    const x = side > 0 ? 0 : R;
    const at = ([mx, my]: Point, angle: number): Frame[] => [
      [outer, `translate(${mx}px,${my}px) rotate(${angle}rad) translate(${-x}px,${-R}px)`],
      [inner, `translate(${x}px,${R}px) rotate(${-angle}rad) translate(${-mx}px,${-my}px)`],
    ];
    return { outer, at };
  };
  // The arriving Page and its desk show past the crease or, turning back, up to it.
  const uncovered = scene && half(forward ? 1 : -1, scene);
  const flat = front && half(-1, front);
  const lifted = half(-1, back);
  if (uncovered) stage.prepend(uncovered.outer);
  if (under) stage.append(under);
  stage.append(shadow);
  if (flat) stage.append(flat.outer);
  // The flat sheets cover the elastic band, and only the lifted one passes over it.
  if (!phone) {
    const binding = div('curl-still', div('curl-band'));
    Object.assign(binding.style, { width: `${box.width}px`, height: `${box.height}px` });
    stage.append(binding);
  }
  lifted.outer.classList.add('curl-lift');
  stage.append(lifted.outer);

  for (const [copy, to] of opened) show(copy, to);

  const strip = (m: Point, angle: number) =>
    `translate(${m[0]}px,${m[1]}px) rotate(${angle}rad) translateY(-50%)`;

  // How everything stands with the corner at P. Always the same elements in the same order.
  // `near` is the crease's angle one frame before, so that it never spins the long way round.
  function frame(P: Point, near = 0) {
    const dx = C[0] - P[0];
    const dy = C[1] - P[1];
    const d = Math.hypot(dx, dy);
    // Lying flat, its crease is just the sheet's own edge.
    const lies = d < 0.5;
    const n: Point = lies ? [s, 0] : [dx / d, dy / d];
    const M: Point = [(C[0] + P[0]) / 2, (C[1] + P[1]) / 2];
    let angle = Math.atan2(n[1], n[0]);
    angle += 2 * Math.PI * Math.round((near - angle) / (2 * Math.PI));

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
    const strips = lies ? 0 : 1 - progress ** 3;
    const frames: Frame[] = [
      ...lifted.at(M, angle),
      [
        back,
        `matrix(${a},${b},${c},${e},${tx + mg * n[0]},${ty + mg * n[1]})`,
        // On a phone the sheet ends its turn past the screen's edge, so what is left of it in the margin fades.
        lies ? 0 : phone ? 1 - progress ** 12 : 1,
      ],
      [wash, '', 1 - progress ** 6],
      [gloss, strip([k - M[0], M[1]], Math.PI - angle), strips],
      [shade, strip([M[0] - x0, M[1]], angle), strips],
    ];
    if (flat) frames.push(...flat.at(M, angle));
    // The crease crosses the margins too as the sheet lands or lifts.
    if (uncovered)
      frames.push(
        ...uncovered.at([M[0] + box.left * ((1 - progress) ** 6 - progress ** 6), M[1]], angle),
      );
    return { frames, angle };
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

  function move(P: Point) {
    for (const [element, transform, opacity] of frame(bound(P)).frames) {
      element.style.transform = transform;
      if (opacity !== undefined) element.style.opacity = `${opacity}`;
    }
  }

  // Takes the corner along `path`, from 0 to 1, in `duration` ms.
  function play(path: (t: number) => Point, duration: number, onComplete: () => void) {
    const steps = Math.ceil(duration / 10);
    let near: number | undefined;
    const poses = Array.from({ length: steps + 1 }, (_, i) => {
      const { frames, angle } = frame(bound(path(i / steps)), near);
      near = angle;
      return frames;
    });
    move(path(1)); // where it stays afterwards
    const animations = poses[0].map(([element], i) =>
      element.animate(
        poses.map((frames) => {
          const [, transform, opacity] = frames[i];
          return { ...(transform && { transform }), ...(opacity !== undefined && { opacity }) };
        }),
        duration,
      ),
    );
    animations[0].onfinish = onComplete;
    return {
      kill: () => animations.forEach((animation) => animation.cancel()),
      hurry: () => animations.forEach((animation) => (animation.playbackRate = 2.5)),
    };
  }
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
  return { from, to: along(1), along, move, play, remove };
}

export type Sheets = ReturnType<typeof buildCurl>;

// Brings the corner from where a hand let go of it to `to`.
export function settle(sheets: Sheets, [x, y]: Point, to: Point, onComplete: () => void) {
  const path = (t: number): Point => {
    const left = (1 - t) ** 3;
    return [to[0] + (x - to[0]) * left, to[1] + (y - to[1]) * left];
  };
  return sheets.play(path, 350, onComplete);
}

// The whole turn, for one not dragged.
export function curl(sheets: Sheets, onComplete: () => void) {
  // Quick off the mark: a slow start reads as a slow site, as the corner has to move before the fold shows.
  const ease = (t: number) => 1 - (1 - t ** 1.6) ** 3;
  return sheets.play((t) => sheets.along(ease(t)), 700, onComplete);
}

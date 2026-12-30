// Opens the Lid that Home loads with. The motion is all CSS, in styles/lid.css.
import { press } from './motion';

const book = document.querySelector<HTMLElement>('.book.shut');
const spread = book?.querySelector<HTMLElement>('.spread');
let opened: Promise<void> | undefined;

async function play(rate: number) {
  if (!book || !spread) return;
  const front = book.querySelector('.front');
  // The inside of the cover: the left paper with what is written on it.
  const inside = spread.querySelector('.paper.left')!.cloneNode() as HTMLElement;
  inside.classList.replace('paper', 'page');
  inside.append(...spread.querySelector('.verso')!.cloneNode(true).childNodes);
  book.querySelector('.back')!.append(inside);
  book.classList.add('opening');
  const moves = book.getAnimations({ subtree: true });
  for (const move of moves) move.playbackRate = rate;
  await Promise.allSettled(moves.map(({ finished }) => finished));

  const focused = document.activeElement === front;
  book.querySelector('.back')!.replaceChildren();
  book.classList.replace('shut', 'opened');
  book.classList.remove('opening');
  for (const stamp of spread.querySelectorAll('.stamp')) press(stamp, 0.9);
  if (!focused) return;
  const heading = spread.querySelector('h1')!;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}
const open = (rate = 1) => (opened ??= play(rate));

// The query styles/lid.css shows the Lid under.
if (
  book &&
  spread &&
  matchMedia('(scripting: enabled) and (prefers-reduced-motion: no-preference)').matches
) {
  book.classList.add('ready');
  scrollTo(0, 0); // a reload part way down would miss it
  // A second tap hurries it.
  book.querySelector('.front')!.addEventListener('click', () => {
    if (!opened) return void open();
    for (const move of book.getAnimations({ subtree: true })) move.playbackRate = 2.5;
  });
  // As on the pages themselves, without having to reach the Lid first.
  addEventListener('keydown', (event) => {
    if (['ArrowRight', 'Enter', ' '].includes(event.key) && event.target === document.body) open();
  });
  // A screen reader can read the pages under the Lid; the keyboard reaching a link there opens it.
  spread.addEventListener('focusin', () => open());
  // There is no paper to turn yet, so scripts/turn.ts must not see these.
  for (const type of ['pointerdown', 'touchstart'])
    book.parentElement!.addEventListener(
      type,
      (event) => book.classList.contains('shut') && event.stopPropagation(),
      { passive: true },
    );
  // A tab tapped while it is shut opens it quickly, then turns the page.
  document.addEventListener(
    'astro:before-preparation',
    (event) => {
      const load = event.loader;
      event.loader = async () => {
        await Promise.all([load(), open(2.5)]);
      };
    },
    { once: true },
  );
} else book?.classList.remove('shut');

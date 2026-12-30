// Scroll motion: Life's items tape on as they are scrolled to.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { papers } from './curl';

gsap.registerPlugin(ScrollTrigger);

// styles/life.css hides the same items on the turning sheet. A page seen before, which
// scripts/motion.ts marks, has its items on already.
const items =
  '.spread .life :is(.photos .photo, .passport li, .tickets li, .insert):not(.played *)';
const tape = { opacity: 0, y: -40, scale: 1.12, ease: 'power3.out' };
const motion = '(prefers-reduced-motion: no-preference)';

let page: gsap.MatchMedia | undefined;

function setUp() {
  page = gsap.matchMedia();
  // What scrolls is the paper: each Page on a desktop, the whole spread on a phone.
  for (const [query, paper] of [
    [`(min-width: 761px) and ${motion}`, '.page'],
    [`(max-width: 760px) and ${motion}`, '.spread'],
  ])
    page.add(query, () => {
      for (const item of gsap.utils.toArray<HTMLElement>(items))
        gsap.from(item, {
          ...tape,
          // Only the end is clamped: items already on screen are past it, and the last ones can still reach it.
          scrollTrigger: {
            trigger: item,
            scroller: item.closest(paper),
            start: 'top 95%',
            end: 'clamp(top 70%)',
            scrub: 1,
            once: true,
          },
        });
    });
}

setUp();

// Paper that scrolls has to be reachable from the keyboard; not every browser does that unasked.
function reachable() {
  for (const paper of papers(document))
    if (paper.scrollHeight > paper.clientHeight && getComputedStyle(paper).overflowY === 'auto')
      paper.tabIndex = 0;
    else paper.removeAttribute('tabindex');
}
document.addEventListener('astro:page-load', reachable);
addEventListener('resize', reachable);

document.addEventListener('astro:before-swap', (event) => {
  page?.revert();
  const { swap } = event;
  event.swap = () => {
    swap();
    setUp();
  };
});

// Scroll motion: Lenis smooths the wheel, and Life's items tape on as they are scrolled to.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

// styles/life.css hides the same items on the turning sheet.
// A page seen before, which scripts/motion.ts marks, has its items on already.
const items =
  '.spread .life :is(.photos .photo, .passport li, .tickets li, .insert):not(.played *)';
const tape = { opacity: 0, y: -40, scale: 1.12, ease: 'power3.out' };
const desktop = '(min-width: 761px) and (prefers-reduced-motion: no-preference)';
const phone = '(max-width: 760px) and (prefers-reduced-motion: no-preference)';

// One for the whole visit. Touch scrolling stays native.
let lenis: Lenis | undefined;
gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
  const smooth = new Lenis({ lerp: 0.1 });
  const raf = (seconds: number) => smooth.raf(seconds * 1000);
  smooth.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(raf);
  lenis = smooth;
  return () => {
    gsap.ticker.remove(raf);
    smooth.destroy();
    lenis = undefined;
  };
});

let page: gsap.MatchMedia | undefined;

function setUp() {
  page = gsap.matchMedia();
  const found = gsap.utils.toArray<HTMLElement>(items);
  // With only the run log there is nothing to tape on, so nothing pins.
  if (!found.length) return;

  page.add(desktop, () => {
    const hold = document.querySelector<HTMLElement>('.hold')!;
    const book = hold.querySelector<HTMLElement>('.book')!;
    hold.classList.add('pinned');
    // Only ever forwards, so scrolling back up leaves them on.
    const taping = gsap.timeline({ paused: true });
    let reached = 0;
    const tapeTo = ({ progress }: ScrollTrigger) => {
      if (progress <= reached) return;
      reached = progress;
      gsap.to(taping, { progress, duration: 1, overwrite: true });
    };
    const timeline = gsap.timeline({
      scrollTrigger: {
        trigger: hold,
        pin: hold,
        // Already around it, so pinning moves nothing and the focused tab keeps its focus.
        pinSpacer: hold.parentElement!,
        start: 'top top',
        end: `+=${Math.min(2000, found.length * 200)}`,
        scrub: 1,
        invalidateOnRefresh: true,
        onUpdate: tapeTo,
        onRefresh: tapeTo,
      },
    });
    // Each tapes on at its own depth down the book, which the slide below has not yet carried off the screen.
    const span = (found.length - 1) * 0.6;
    const top = (element: Element) => element.getBoundingClientRect().top;
    // All measured first, because from() lifts an item as soon as it is added.
    const depths = found.map((item) => (top(item) - top(book)) / book.offsetHeight);
    found.forEach((item, i) => taping.from(item, { ...tape, duration: 1 }, depths[i] * span));
    // A book taller than the screen slides up as it is held.
    const hidden = () => Math.min(0, innerHeight - book.offsetTop - book.offsetHeight - 24);
    const slide = { ease: 'none', duration: span + 1 };
    timeline.to(book, { y: hidden, ...slide }, 0);
    // The tabs ride the book, so they slide back by as much to stay on screen.
    timeline.to(book.querySelector('.tabs'), { y: () => -hidden(), ...slide }, 0);
    return () => hold.classList.remove('pinned');
  });

  page.add(phone, () => {
    for (const item of found)
      gsap.from(item, {
        ...tape,
        // Only the end is clamped: items already on screen are past it, and the last ones can still reach it.
        scrollTrigger: {
          trigger: item,
          start: 'top 95%',
          end: 'clamp(top 70%)',
          scrub: 1,
          once: true,
        },
      });
  });
}

setUp();

document.addEventListener('astro:before-swap', (event) => {
  lenis?.stop(); // or a wheel still gliding carries on down the new page
  page?.revert();
  const { swap } = event;
  event.swap = () => {
    swap();
    // Pinned before the router scrolls, or going back finds the page too short to reach its place.
    setUp();
    ScrollTrigger.refresh();
  };
});

document.addEventListener('astro:after-swap', () => {
  lenis?.start();
  lenis?.resize();
});

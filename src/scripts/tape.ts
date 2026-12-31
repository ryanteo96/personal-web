// Life's items tape on as their page is turned to.
import { gsap } from 'gsap';

// styles/life.css hides the same items until then. A page seen before, which scripts/motion.ts
// marks, has its items on already.
const items =
  '.life :is(.photos .photo, .passport li, .tickets li, .insert):not(.taped, .played *)';

export function tapeOn(spread: HTMLElement) {
  if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
  const box = spread.getBoundingClientRect();
  const seen = [...spread.querySelectorAll(items)].filter((item) => {
    const { left } = item.getBoundingClientRect();
    return left >= box.left - 8 && left < box.right;
  });
  if (!seen.length) return;
  for (const item of seen) item.classList.add('taped');
  gsap.from(seen, {
    opacity: 0,
    y: -40,
    scale: 1.12,
    ease: 'power3.out',
    duration: 0.6,
    stagger: 0.12,
    clearProps: 'all',
  });
}

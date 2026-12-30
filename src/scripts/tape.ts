// Life's items tape on as their page is turned to.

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
  seen.forEach((item, i) => {
    item.classList.add('taped');
    item.animate(
      { opacity: [0, 1], transform: ['translateY(-40px) scale(1.12)', 'none'] },
      { duration: 600, delay: i * 120, easing: 'cubic-bezier(.17,.84,.44,1)', fill: 'backwards' },
    );
  });
}

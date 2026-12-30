// The Stamp's press. The handwriting is all CSS, in styles/motion.css.
import { gsap } from 'gsap';

// The pages already landed on. A reload forgets them, so their motion plays again.
const played = new Set<string>();
export const slash = (path: string) => path.replace(/\/?$/, '/');

// On the Pages and not the spread, as a desktop's turning sheet copies only a Page.
export function markPlayed(doc: Document, path: string) {
  // Every page turned to comes through here, and Home is shut only when the site loads on it.
  doc.querySelector('.shut')?.classList.remove('shut');
  if (!played.has(slash(path))) return;
  for (const page of doc.querySelectorAll('.spread > .page')) page.classList.add('played');
}

export function press(stamp: Element, delay = 0) {
  if (!matchMedia('(scripting: enabled) and (prefers-reduced-motion: no-preference)').matches)
    return;
  const phone = matchMedia('(max-width: 760px)').matches;
  const blur = (px: number) => (phone ? {} : { filter: `blur(${px}px)` });
  // A phone's Page is the whole spread: its paper is drawn there.
  const page = stamp.closest(phone ? '.spread' : '.page');
  gsap
    .timeline({ delay })
    .set(stamp, { animation: 'none' })
    .fromTo(
      stamp,
      { opacity: 0, scale: 1.9, y: -20, rotate: -14, ...blur(2) },
      {
        opacity: 0.9,
        scale: 0.94,
        y: 0,
        rotate: -9,
        ...blur(0),
        duration: 0.18,
        ease: 'power4.in',
      },
    )
    .to(page, {
      y: 2,
      duration: 0.06,
      yoyo: true,
      repeat: 1,
      onComplete: () => void gsap.set(page, { clearProps: 'transform' }),
    })
    .to(
      stamp,
      { scale: 1, opacity: 0.88, duration: 0.35, ease: 'elastic.out(1, .5)', clearProps: 'filter' },
      '<',
    );
}

// Fires on first load and after each turn has landed.
document.addEventListener('astro:page-load', () => {
  played.add(slash(location.pathname));
  for (const stamp of document.querySelectorAll('.stamp')) {
    // 0.9 s after the handwriting starts. A hidden Stamp is pressed by whatever shows it.
    if (!stamp.closest('[hidden], .played')) press(stamp, 0.9);
  }
});

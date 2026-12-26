// The Stamp's press. The handwriting is all CSS, in styles/motion.css.
import { gsap } from 'gsap';

// Fires on first load and after each turn has landed.
document.addEventListener('astro:page-load', () => {
  if (!matchMedia('(scripting: enabled) and (prefers-reduced-motion: no-preference)').matches) return;
  const phone = matchMedia('(max-width: 760px)').matches;
  const blur = (px: number) => (phone ? {} : { filter: `blur(${px}px)` });

  for (const stamp of document.querySelectorAll('.stamp')) {
    // A phone's Page is the whole spread: its paper is drawn there.
    const page = stamp.closest(phone ? '.spread' : '.page');
    // 0.9 s after the handwriting starts.
    gsap
      .timeline({ delay: 0.9 })
      .set(stamp, { animation: 'none' })
      .fromTo(
        stamp,
        { opacity: 0, scale: 1.9, y: -20, rotate: -14, ...blur(2) },
        { opacity: 0.9, scale: 0.94, y: 0, rotate: -9, ...blur(0), duration: 0.18, ease: 'power4.in' },
      )
      .to(page, { y: 2, duration: 0.06, yoyo: true, repeat: 1, onComplete: () => void gsap.set(page, { clearProps: 'transform' }) })
      .to(stamp, { scale: 1, opacity: 0.88, duration: 0.35, ease: 'elastic.out(1, .5)', clearProps: 'filter' }, '<');
  }
});

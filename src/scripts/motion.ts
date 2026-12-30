// The Stamp's press. The handwriting is all CSS, in styles/motion.css.

// The pages already landed on. A reload forgets them, so their motion plays again.
const played = new Set<string>();
export const slash = (path: string) => path.replace(/\/?$/, '/');

export function markPlayed(doc: Document, path: string) {
  // Every page turned to comes through here, and Home is shut only when the site loads on it.
  doc.querySelector('.shut')?.classList.remove('shut');
  if (!played.has(slash(path))) return;
  for (const page of doc.querySelectorAll('.spread .page')) page.classList.add('played');
}

export function press(stamp: Element, delay = 0) {
  if (!matchMedia('(scripting: enabled) and (prefers-reduced-motion: no-preference)').matches)
    return;
  const from = 'translateY(-20px) rotate(-14deg) scale(1.9)';
  const phone = matchMedia('(max-width: 760px)').matches;
  const wobble = Array.from({ length: 24 }, (_, i) => {
    const t = i / 23;
    const k = i === 23 ? 1 : 1 - 2 ** (-10 * t) * Math.cos((t * 2 * Math.PI) / 0.5);
    return {
      offset: 0.34 + 0.66 * t,
      transform: `rotate(-9deg) scale(${0.94 + 0.06 * k})`,
      opacity: 0.88,
    };
  });
  stamp.animate(
    [
      {
        transform: from,
        opacity: 0,
        ...(!phone && { filter: 'blur(2px)' }),
        easing: 'cubic-bezier(.76,0,.88,.28)',
      },
      ...wobble,
    ],
    { duration: 530, delay: delay * 1000, fill: 'both' },
  );
  stamp
    .closest('.window')
    ?.animate(
      { transform: ['none', 'translateY(2px)', 'none'] },
      { duration: 120, delay: delay * 1000 + 180 },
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

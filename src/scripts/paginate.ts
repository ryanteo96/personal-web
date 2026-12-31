// A section longer than the book runs over more pages. styles/notebook.css sets it in columns, one to
// a Page, and a view is the columns on show: one on a phone, two on a desktop. The reader cannot scroll
// them, but the browser can, to a found word, so a view is a place the box around them is scrolled to.

const parts = (spread: Element) => ({
  box: spread.querySelector<HTMLElement>('.window')!,
  flow: spread.querySelector<HTMLElement>('.flow')!,
  reach: spread.querySelector<HTMLElement>('.reach')!,
  end: spread.querySelector<HTMLElement>('.end')!,
});

/** How far along `element` is, in views. */
export function viewOf(spread: HTMLElement, element: Element) {
  const { flow } = parts(spread);
  const [at, start] = [element, flow].map((el) => el.getBoundingClientRect().left);
  return Math.floor((at - start + 1) / spread.clientWidth);
}

export const views = (spread: HTMLElement) =>
  1 + Math.max(0, Math.floor(parts(spread).end.offsetLeft / spread.clientWidth));

export const view = (spread: HTMLElement) => Number(spread.dataset.view ?? 0);

/** Opens `spread` at view `to`; -1 is its last. Also numbers the book it is in. */
export function show(spread: HTMLElement, to = view(spread)) {
  const count = views(spread);
  const at = to < 0 ? count - 1 : Math.min(to, count - 1);
  spread.dataset.view = `${at}`;
  spread.dataset.width = `${spread.clientWidth}`;
  const { box, reach } = parts(spread);
  // Or an odd last Page could not be scrolled all the way to.
  reach.style.width = `${count * spread.clientWidth}px`;
  box.scrollLeft = at * spread.clientWidth;
  const folio = spread.parentElement?.querySelector<HTMLElement>(':scope > .folio');
  if (!folio) return;
  folio.hidden = count < 2;
  folio.querySelector('span')!.textContent = `${at + 1} / ${count}`;
}

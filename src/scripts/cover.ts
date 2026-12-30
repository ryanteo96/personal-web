// A page that is slow to arrive shows the notebook's leather cover until it does.
// Imported before turn.ts, so this wraps the fetch alone and not the curl after it.
document.addEventListener('astro:before-preparation', (event) => {
  const load = event.loader;
  event.loader = async () => {
    // Not the copy of the book that a phone's turn may be showing.
    const cover = document.querySelector('.hold > .book > .cover');
    // Quick pages, which is nearly all of them, never flash it.
    const timer = setTimeout(() => cover?.replaceChildren('Loading…'), 400);
    try {
      await load();
    } finally {
      clearTimeout(timer);
      cover?.replaceChildren();
    }
  };
});

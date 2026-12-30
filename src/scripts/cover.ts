// A page that is slow to arrive shows the notebook's card cover until it does.
// Imported before turn.ts, so this wraps the fetch alone and not the curl after it.
document.addEventListener('astro:before-preparation', (event) => {
  const load = event.loader;
  event.loader = async () => {
    const cover = document.querySelector('.cover');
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

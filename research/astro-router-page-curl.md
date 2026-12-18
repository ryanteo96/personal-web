# Can Astro's client router run the page curl on a route change?

Ticket: [#14](https://github.com/ryanteo96/personal-web/issues/14). Motion spec: [#9](https://github.com/ryanteo96/personal-web/issues/9). Stack: [#2](https://github.com/ryanteo96/personal-web/issues/2). SEO plan: [#5](https://github.com/ryanteo96/personal-web/issues/5).

## Answer

**Yes.** Run the curl inside an `astro:before-preparation` **`loader` override**, not inside a custom `swap`. The loader is awaited, and when it runs the old page is still the live DOM while the new page is already parsed in `event.newDocument`. Build the curl sheets from both, await the GSAP tween, then let Astro do its normal swap. Then call `viewTransition.skipTransition()` in `astro:before-swap` so no native crossfade runs on top of the curl. Under reduced motion, skip the curl and keep the native View Transition as the 200ms crossfade.

A throwaway proof (Astro 6.4.8 static build, headless Chromium) passed every check below. The core code is at the end of this file.

No fallback is needed. If the router ever got in the way, there would be two options. One is to drive the curl ourselves and call `navigate()` once it ends (the same pattern the drag already needs). The other is plain multi-page navigation, where each page still works because it is static HTML.

## Why the loader and not a custom `swap`

- `doSwap` dispatches `astro:before-swap`, then calls `event.swap()` **without awaiting it** (astro@6.4.8 `dist/transitions/events.js`, `doSwap`: `event.swap(); return event;`). An async swap that waits for a 700ms tween wouldn't hold the navigation: the history update, scroll, `astro:after-swap` and the announcer would run before the tween ends.
- In browsers with View Transitions, the swap runs inside `document.startViewTransition(() => updateDOM(...))` (`router.js`, `transition()`). While that callback runs, the browser holds a frozen snapshot of the old page, so nothing animates on screen.
- `doPreparation` does `await event.loader()` (`events.js`), and the docs say overriding `loader` "allows asynchronous execution of code" ([view transitions guide, astro:before-preparation](https://docs.astro.build/en/guides/view-transitions/#astrobefore-preparation)). After the default loader, `event.newDocument` is the parsed next page (`defaultLoader` in `router.js`: `preparationEvent.newDocument = parser.parseFromString(...)`). Nothing has swapped yet: the URL, title and scroll are all still the old page's. So this is the one point where both pages are in hand, with time to animate.

## Lifecycle with the curl

1. Click on a tab `<a href>` (ClientRouter intercepts it) or the back/forward button (`popstate`).
2. `astro:before-preparation`: wrap `e.loader`. Run the default loader first (fetch + parse; quick with prefetch), then build the curl overlay. The front sheet is cloned from the live old `<main>`. The page underneath and the back of the turning sheet come from `e.newDocument`. Await the GSAP tween.
3. `astro:before-swap`: `e.viewTransition.skipTransition()` when the curl ran. Per [MDN `ViewTransition.skipTransition()`](https://developer.mozilla.org/en-US/docs/Web/API/ViewTransition/skipTransition), this skips the animation but still runs the DOM update callback. The overlay lives in the old `<body>`, so the swap removes it. The new page that replaces it looks identical to the curl's last frame.
4. Astro's `moveToLocation`: `pushState` (or the history entry is already current on traverse), scroll to top or restore the saved scroll. Then `astro:after-swap`.
5. `updateCallbackDone` → `runScripts()`, `astro:page-load`, `announce()`. Handwriting and stamps start on `astro:page-load`, which matches #9's order (they draw in after the page lands).

`e.direction` (`forward`/`back`) gives the curl direction, and `e.navigationType` (`push`/`replace`/`traverse`) tells you whether it was a history move.

## Each concern

| Concern | How it's handled | Proof |
|---|---|---|
| **SEO** | Unchanged. Each route is still a pre-rendered `.html` file with real `<a href>` links. The router fetches those same files. With JS off, links are normal page loads. | Build emits `index.html`, `life/index.html`; no-JS context loads `/life/` with its title and `h1`. |
| **Back button** | Astro's `popstate` handler calls the same `transition()` with `direction: 'back'`, `navigationType: 'traverse'`, so the curl runs backwards with no extra code. When the browser already animated a swipe-back (`PopStateEvent.hasUAVisualTransition`, [MDN](https://developer.mozilla.org/en-US/docs/Web/API/PopStateEvent/hasUAVisualTransition)), Astro skips its own animation but doesn't expose the flag on the event, so read it in a `popstate` listener with `capture: true` (it runs before Astro's at the target) and skip the curl too. | `goBack()` ran the curl with `dir: back, nav: traverse`. The swipe flag can't be tested headless. |
| **Scroll** | Astro keeps `{index, scrollX, scrollY}` in `history.state`, sets `scrollRestoration = 'manual'`, saves on `scrollend`, scrolls a new route to top, and restores the saved position on traverse (`moveToLocation`). The curl overlay is placed at the current `scrollY`, because during the loader the old page's scroll still applies. That matches #9's rule that the corner starts at the bottom of what's on screen. With Lenis, call `lenis.resize()` in `astro:after-swap` (Astro scrolls with native `scrollTo`, which Lenis follows). | Push lands at `scrollY 0`; back restores `500`. |
| **Focus** | Astro's `swap` refocuses the active element only when it's inside a `transition:persist` element (`saveFocus`/`restoreFocus` in `swap-functions.js`); otherwise focus drops to `<body>`. #9 already keeps the tabs outside the page turn, so put `transition:persist` on the tab `<nav>`. The clicked tab keeps focus, and its `aria-current` gets updated in `astro:after-swap` (a persisted element keeps its old attributes). | Focus stayed on the `/life/` tab; `aria-current` moved. |
| **Screen-reader announcement** | Built in: after `updateCallbackDone` Astro appends an `aria-live="assertive"` `.astro-route-announcer` and sets it to `document.title` 60ms later. That comes after the curl, because the curl runs before the swap. Every page needs a unique `<title>`, which #5 already requires. | Announcer text = `Life — Ryan Teo`. |
| **Reduced motion** | Skip the curl, don't skip the transition. **Catch:** Astro's `viewtransitions.css` has `@media (prefers-reduced-motion) { ::view-transition-old(*), ... { animation: none !important } }`, which would remove #9's crossfade. Override with higher specificity: `html::view-transition-old(root) { animation: 200ms both fadeOut !important }` (same for `-new`). In browsers without same-document View Transitions, reduced motion gets an instant swap, which is acceptable. | Under `reducedMotion: 'reduce'`, both root pseudo animations run at 200ms and no curl overlay appears. |

## What the build must still handle (not covered by the proof)

- **Drag to turn.** The drag starts before any navigation exists, and it can be dropped short of the spine. Don't start a router navigation on `pointerdown`: calling `preventDefault()` on `astro:before-preparation` makes Astro do a full `location.href` load (`router.js`: `if (prepEvent.defaultPrevented ...) location.href = to.href`). Instead, on `pointerdown` fetch the neighbour page (prefetched, so it's cached) and build the sheets from it, outside the router. On a release past the spine, call `navigate(href, { info: { curlFrom: P } })`. The loader override sees `e.info`, finishes the release tween from `P`, and the swap follows. A release short of the spine falls back without any navigation. A tap calls `navigate()` with no `info`.
- **Latency before the curl starts.** The loader fetches before the curl can start. ClientRouter turns on `prefetchAll` (hover strategy) by default. There are four small pages, so add `data-astro-prefetch="load"` on the tabs to make the fetch a cache hit on touch screens too ([prefetch guide](https://docs.astro.build/en/guides/prefetch/)).
- **Interrupted turns.** A second click or the back button during a curl aborts the first navigation's `e.signal`. Listen for `abort`: kill the tween and remove that overlay. Ignore tab clicks while turning, as the prototype does (`if (turning) return`): `preventDefault` them in a capture-phase click listener, since ClientRouter skips already-prevented clicks.
- **Per-page GSAP.** Module scripts run once. Set up ScrollTrigger and the handwriting/stamp on `astro:page-load`, and kill them on `astro:before-swap`.

## Versions

- Checked against **astro@6.4.8** (latest 6.x, the version #2 chose). Astro **7.5.2** (latest, 2026-12-15) moved this code into `@astrojs/runtime`, but `doPreparation` (`await event.loader()`), `doSwap` (sync `event.swap()`), the announcer and the reduced-motion CSS are the same, so the approach carries over.
- GSAP 3.15: `await gsap.to(...)` works because tweens are thenable ([GSAP Tween `.then()`](https://gsap.com/docs/v3/GSAP/Tween/then())).

## Proof code (throwaway, scratch only)

Layout used by both test pages (`/`, `/life/`). The overlay here is a stand-in clip-path wipe, not the real curl. It only proves that both pages are held and the lifecycle works.

```astro
<nav aria-label="Pages" transition:persist="tabs">…tabs with aria-current…</nav>
<main id="page"><slot /></main>
<script>
  import { gsap } from 'gsap';
  const rm = matchMedia('(prefers-reduced-motion: reduce)');
  let uaAnimated = false;
  // capture listeners on the target run before Astro's own popstate handler
  addEventListener('popstate', (e) => { uaAnimated = !!e.hasUAVisualTransition; }, { capture: true });
  document.addEventListener('astro:before-preparation', (e) => {
    const load = e.loader;
    e.loader = async () => {
      await load();
      if (rm.matches || uaAnimated || e.signal.aborted) return;
      const under = document.importNode(e.newDocument.getElementById('page'), true); // new page
      const front = document.getElementById('page').cloneNode(true);                 // old page
      const ov = document.createElement('div'); ov.className = 'curl';
      ov.style.cssText = `position:absolute;left:0;top:${scrollY}px;width:100%;height:100vh;overflow:hidden;z-index:5`;
      for (const el of [under, front]) Object.assign(el.style, { position: 'absolute', inset: '0', marginTop: -scrollY + 'px' });
      ov.append(under, front); document.body.append(ov);
      const st = { p: 0 };
      await gsap.to(st, { p: 1, duration: 0.7, ease: 'power2.inOut',
        onUpdate: () => { front.style.clipPath = `inset(0 ${st.p * 100}% 0 0)`; } });
      // the swap removes ov, since it lives in the old <body>
    };
  });
  document.addEventListener('astro:before-swap', (e) => {
    if (!rm.matches) e.viewTransition.skipTransition(); // curl already ran; keep VT only for the reduced-motion crossfade
  });
  document.addEventListener('astro:after-swap', () => { /* move aria-current on the persisted tabs */ });
</script>
<style is:global>
  @media (prefers-reduced-motion: reduce) {
    html::view-transition-old(root) { animation: 200ms both vtFadeOut !important; }
    html::view-transition-new(root) { animation: 200ms both vtFadeIn !important; }
  }
</style>
```

Playwright results (headless Chromium, `astro build` + `astro preview`):

```
--- reducedMotion=false
PASS mid-curl both pages held: under=Life, front=Home, live <main>=Home, URL still /
PASS title + announcer: Life — Ryan Teo
PASS focus stays on persisted tab: /life/
PASS aria-current moved
PASS new route starts at top: 0
PASS overlay gone after swap
PASS back button runs the curl backwards: dir=back, nav=traverse
PASS back restores scroll: 500
--- reducedMotion=true
PASS reduced motion: 200ms root crossfade survives Astro reduced-motion CSS
PASS no curl under reduced motion
PASS title + announcer, focus, aria-current, scroll top, back restores scroll: 500
PASS no-JS route is a full pre-rendered page
```

## Sources

- Astro source, astro@6.4.8 `dist/transitions/{events,router,swap-functions}.js`, `components/{ClientRouter.astro,viewtransitions.css}`; astro@7.5.2 + @astrojs/runtime@0.1.4 for the same files. Upstream: [withastro/astro `packages/astro/src/transitions`](https://github.com/withastro/astro/tree/main/packages/astro/src/transitions).
- [Astro: View transitions guide](https://docs.astro.build/en/guides/view-transitions/) (lifecycle events, loader, custom swap, route announcer, reduced motion, fallback, `transition:persist`).
- [Astro: Prefetch](https://docs.astro.build/en/guides/prefetch/).
- MDN: [`ViewTransition.skipTransition()`](https://developer.mozilla.org/en-US/docs/Web/API/ViewTransition/skipTransition), [`PopStateEvent.hasUAVisualTransition`](https://developer.mozilla.org/en-US/docs/Web/API/PopStateEvent/hasUAVisualTransition), [`History.scrollRestoration`](https://developer.mozilla.org/en-US/docs/Web/API/History/scrollRestoration).
- [GSAP: Tween `.then()`](https://gsap.com/docs/v3/GSAP/Tween/then()).
- Prototype: `prototype/motion-language/index.html` on branch `prototype/motion-language` (`startCurl` needs the old page's face for the front sheet and the new page's faces for the sheet beneath and the back of the turning sheet; drag via pointer events).

# Phone, reduced-motion and performance budget for the notebook

Ticket: [#10](https://github.com/ryanteo96/personal-web/issues/10). Builds on #2 (Astro 6 static + GSAP + Lenis), #3 (Cloudflare free), #5 (SEO checklist), #6 (paper notebook), #8 (page specs), #9 (motion language).

## Answer in brief

- **Budget, per page, mobile, compressed:** JS ≤ 90 KB, CSS ≤ 30 KB, fonts ≤ 100 KB (3 files), images ≤ 400 KB (Life ≤ 1 MB, lazy below the fold), any single image ≤ 200 KB, total ≤ 600 KB (Life ≤ 1.3 MB). Lab (Lighthouse mobile): Performance ≥ 90, LCP ≤ 2.5 s, FCP ≤ 1.8 s, TBT ≤ 200 ms, CLS ≤ 0.1. Field: p75 LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1.
- **Phones** get one page per route, the same curl on a single page, no pinned scroll, native touch scrolling, and no paint-heavy filters during motion. Low-power devices get no special path: the motion is light enough to run at Safari's 30 fps Low Power Mode cap.
- **Reduced motion:** an opacity-only crossfade of 200 ms replaces the curl, handwriting and stamps start fully drawn, and nothing pins or scrubs. Astro's `<ClientRouter>` turns *all* view-transition animation off under reduced motion, so the crossfade has to be our own code, not a View Transition (see "Correction to #9").

## 1. Performance budget (the numbers the build is checked against)

### Core Web Vitals and lab metrics

| Metric | Target | Where it's checked | Source |
|---|---|---|---|
| LCP | ≤ 2.5 s | Field p75, mobile and desktop separately; lab in CI | [web.dev Web Vitals](https://web.dev/articles/vitals) |
| INP | ≤ 200 ms | Field p75 (lab can't measure it; TBT stands in) | [web.dev Web Vitals](https://web.dev/articles/vitals) |
| CLS | ≤ 0.1 | Field p75 and lab | [web.dev Web Vitals](https://web.dev/articles/vitals) |
| FCP | ≤ 1.8 s | Lab | [web.dev FCP](https://web.dev/articles/fcp) |
| TTFB | ≤ 0.8 s | Lab (static on Cloudflare's edge, should be trivial) | [web.dev TTFB](https://web.dev/articles/ttfb) |
| TBT | ≤ 200 ms | Lab, as the INP stand-in | Lighthouse "good" band |
| Lighthouse Performance | ≥ 90 | Lab, every page | Lighthouse scoring |

Lab runs use Lighthouse's default mobile settings: simulated Slow 4G (150 ms RTT, ~1.6 Mbps) and a 4× CPU slowdown, which Lighthouse describes as a "mid-tier mobile device" ([Lighthouse throttling](https://github.com/GoogleChrome/lighthouse/blob/main/docs/throttling.md)). That is the low-power device we budget for.

### Weight budget (transfer size, per page, mobile)

| Resource | Budget | Why this number |
|---|---|---|
| JS | **≤ 90 KB** | The chosen motion stack measured 50.7 KB gzip (below). That leaves ~40 KB for the Astro client router, the curl, stamp and scroll code. No React, R3F or three.js in v1 (see §4). Turnstile on Contact is third party and loads only when the form scrolls into view; it is excluded. |
| CSS | ≤ 30 KB | Paper textures as CSS gradients or one small tiled image, not per-page bitmaps. |
| Fonts | **≤ 100 KB, 3 files** | Measured below: ~90–100 KB after subsetting. |
| Images, Home / Experience / Contact | ≤ 400 KB | Hero photo plus 1–2 taped photos. |
| Images, Life | ≤ 1 MB total; ≤ 300 KB before the first scroll | 8–12 photo Slots; all below the fold lazy-loaded. |
| Any single image | ≤ 200 KB at its largest served width | AVIF/WebP at ~1000 px covers a phone page at 3× DPR. |
| Total page | ≤ 600 KB (Life ≤ 1.3 MB) | Sum of the above plus HTML. |
| Render-blocking JS | **0** | All scripts `type="module"` (deferred); hero visible without JS (#5). |

### Measured weights (prototype on `prototype/motion-language`)

The prototype loads its libraries from jsDelivr. Measured on 2026-12-18 with `gzip -9` / `brotli`:

| File | Raw | gzip | brotli | Used by chosen variant D? |
|---|---|---|---|---|
| gsap 3.13.0 core | 72.4 KB | 28.2 KB | 25.6 KB | Yes (curl, stamp) |
| ScrollTrigger | 44.2 KB | 17.8 KB | 16.1 KB | Yes (pinned scroll) |
| Lenis 1.3.4 | 16.4 KB | 4.7 KB | 4.2 KB | Yes |
| SplitText | 7.2 KB | 3.4 KB | 3.1 KB | **No**: only variants A–C use it; D's handwriting is a CSS wipe. Drop it. |
| Draggable | 35.5 KB | 13.4 KB | 12.1 KB | Not loaded: the drag-to-turn uses plain pointer events. Keep it that way. |
| **Chosen stack** | | **50.7 KB** | **45.9 KB** | |

Fonts, Google Fonts Latin subset as the prototype requests them (variable WOFF2):

| Font | Google latin file | Subset to Latin-1 | Static single weight, Latin-1 | Static, ASCII only |
|---|---|---|---|---|
| Inter Tight (400–800) | 44.9 KB | 35.0 KB (keep variable: 4 weights in use) | — | — |
| Caveat (500, 700) | **74.6 KB** | 70.4 KB | 48.1 KB (500) | 39.5 KB |
| JetBrains Mono (400, 500) | 31.3 KB | 28.3 KB | 18.5 KB (400) | 15.6 KB |

So the plan is: self-host, subset to Latin-1 plus typographic punctuation, keep Inter Tight variable, ship Caveat at **500 only** and JetBrains Mono at **400 only** as static instances. Total ≈ 35 + 48 + 19 = **~102 KB**, or ~90 KB with ASCII-only Caveat and Mono (asides and log fields are English). Caveat is the heaviest file on the site because of its contextual alternates; dropping weight 700 saves the most. Tools: `fontTools.subset` and `fontTools.varLib.instancer` (what was used to measure).

### Font loading rules

- WOFF2 only ([web.dev font best practices](https://web.dev/articles/font-best-practices): ~30% smaller than WOFF).
- Preload **only Inter Tight** (the hero text). Preloading takes bandwidth from other resources, so preload only the most important font (same source).
- `font-display: swap` for Inter Tight with a `size-adjust`ed fallback so the swap doesn't shift layout (same source); Caveat and Mono `swap` too.
- Never gate the hero on `document.fonts.ready`. The prototype waits for fonts before `arrive()`; in the build only the handwriting wipe may wait for Caveat.

### Image rules

- Astro `<Picture formats={['avif','webp']}>` with `layout="constrained"` generates `srcset`/`sizes` and sets `width`/`height` to prevent CLS; default `loading="lazy"` and `decoding="async"` ([Astro images](https://docs.astro.build/en/guides/images/)).
- The LCP image gets `priority` (sets `loading="eager"`, `decoding="sync"`, `fetchpriority="high"`; Astro ≥ 5.10, [astro:assets reference](https://docs.astro.build/en/reference/modules/astro-assets/)). At most one or two images get high priority, and the LCP image is never lazy-loaded ([web.dev Optimize LCP](https://web.dev/articles/optimize-lcp)).
- Widths: 480, 800, 1200 px; 1600 only for a spread-wide photo on desktop.

### How the build checks it

- **Lighthouse CI** (`@lhci/cli`) on the built `dist/`, mobile preset, every page, 3 runs, median. Assertions keyed by audit ID with `maxNumericValue` (bytes for sizes, ms for timings) ([LHCI configuration](https://github.com/GoogleChrome/lighthouse-ci/blob/main/docs/configuration.md)):

```json
{
  "ci": {
    "assert": {
      "assertions": {
        "categories:performance": ["error", {"minScore": 0.9}],
        "largest-contentful-paint": ["error", {"maxNumericValue": 2500}],
        "first-contentful-paint": ["error", {"maxNumericValue": 1800}],
        "total-blocking-time": ["error", {"maxNumericValue": 200}],
        "cumulative-layout-shift": ["error", {"maxNumericValue": 0.1}],
        "resource-summary:script:size": ["error", {"maxNumericValue": 92160}],
        "resource-summary:stylesheet:size": ["error", {"maxNumericValue": 30720}],
        "resource-summary:font:size": ["error", {"maxNumericValue": 102400}],
        "resource-summary:font:count": ["error", {"maxNumericValue": 3}],
        "resource-summary:image:size": ["error", {"maxNumericValue": 409600}],
        "resource-summary:total:size": ["error", {"maxNumericValue": 614400}]
      }
    }
  }
}
```

  Life overrides image to 1 MB (on first load Lighthouse only counts what loads, so the lazy photos mostly fall outside it; the 1 MB is checked on `dist/` file sizes) and total to 1.3 MB.
- **Don't use `budget.json`.** Lighthouse 12.0 removed budgets ("remove budgets", [#15950 in the v12.0.0 release](https://github.com/GoogleChrome/lighthouse/releases/tag/v12.0.0)). Lighthouse 13 replaced many audits with insights, but not `resource-summary`, the metric audits or scoring ([Lighthouse 13](https://developer.chrome.com/blog/lighthouse-13-0)). Check the `resource-summary` IDs still resolve when CI is first set up.
- **Field:** read p75 CWV per device from real users once analytics is decided (open in the map).

## 2. Phones and low-power devices

**Breakpoint:** the prototype switches at `max-width: 760px`. Keep that one breakpoint.

| Piece | Desktop | Phone (≤ 760 px) |
|---|---|---|
| Layout | Two-page spread | One page per route, content merged under one folio (#9) |
| Nav | Index tabs on the page edge | Bottom tab strip (#8) |
| Page turn | GSAP curl, drag either outer edge | Same curl on a single page toward the left edge; tap or swipe either edge (#9) |
| Scroll | Spread pins ~2000 px, items tape on, scrub 1, Lenis lerp 0.1 | **No pin.** Pages stack; each page scrubs its own items in. Native touch scroll (Lenis doesn't smooth touch by default, `syncTouch: false` ([Lenis README](https://raw.githubusercontent.com/darkroomengineering/lenis/main/README.md))) |
| Shadows during motion | Animated `drop-shadow` on the turning sheet allowed | **Static** shadow (a gradient on the sheet), no animated `filter` |
| Stamp slam | `filter: blur(2px)` → 0 on the way down allowed | Transform and opacity only, no blur |
| Images | Spread-width sources | Page-width sources from the same `srcset` |

Why drop filters on phones: only `transform` and `opacity` stay off the main thread, and anything with a blur takes longer to paint ([web.dev animations guide](https://web.dev/articles/animations-guide)). The curl's `clip-path` and `matrix()` are set by GSAP every frame either way, so its per-frame paint must stay cheap. Add `will-change` only while the sheet turns and remove it after (same source).

**Low-power devices: no separate path, by design.**
- iOS Low Power Mode caps `requestAnimationFrame` at ~30 fps on purpose (WebKit engineer in [bug 215745](https://bugs.webkit.org/show_bug.cgi?id=215745)), and CSS animations too ([bug 169138](https://bugs.webkit.org/show_bug.cgi?id=169138)). GSAP runs on rAF, so a 700 ms curl gets ~21 frames, which reads fine for paper. Don't detect it.
- `navigator.deviceMemory` is non-standard and not Baseline ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/deviceMemory)); `Save-Data` is experimental and not Baseline ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Save-Data)). Neither reaches Safari users, so neither drives the design. The budget above is set against Lighthouse's 4× CPU-throttled phone instead.
- Main thread: no long tasks during load (TBT ≤ 200 ms). Break up setup work and keep tab/edge click handlers light: start the turn, defer the rest ([web.dev Optimize INP](https://web.dev/articles/optimize-inp)). The Life spread's DOM stays modest; large DOMs make each frame's rendering cost more (same source).
- Hero: visible in the first paint, never `opacity: 0` waiting for JS (#5). The masked headline reveal must start from text that's already painted, or LCP waits for the animation ([web.dev Optimize LCP](https://web.dev/articles/optimize-lcp): keep element render delay near zero).

## 3. Reduced motion, per motion piece

The rule: WCAG 2.3.3 lets users turn off non-essential motion triggered by interaction, and scroll-triggered decorative motion counts; motion that brings new content into view is fine ([Understanding 2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)). Large panning and scaling are vestibular triggers; an opacity dissolve is the safe replacement ([MDN prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)). JS motion goes inside `gsap.matchMedia()` with a `(prefers-reduced-motion: reduce)` condition, which reverts animations and ScrollTriggers automatically when the setting changes ([gsap.matchMedia](https://gsap.com/docs/v3/GSAP/gsap.matchMedia()/)).

| Motion piece | Full motion (#9) | Reduced motion |
|---|---|---|
| Page turn (tab click, route change) | 700 ms GSAP curl | **200 ms opacity crossfade**, old page to new. No movement. |
| Drag / swipe to turn | Sheet follows the finger | No follow. Tap or swipe on an edge just navigates, with the crossfade. |
| Handwriting aside | 1.2 s `clip-path` wipe, `steps(22)` | Fully drawn at first paint (`animation: none; clip-path: none`). |
| Stamp | 1.9× lift, 180 ms slam, elastic settle, 2 px page dip | In its final pose at first paint. No slam, no dip. |
| Pinned scroll (desktop) | Pin ~2000 px, items tape on with scrub | No pin, no scrub; items sit in normal flow, already placed. |
| Per-page scrub (phone) | Items scrub in | Items already placed. |
| Lenis smoothing | lerp 0.1 | Off automatically: `respectReducedMotion` defaults to `true`, scrolls and anchor jumps are instant ([Lenis README](https://raw.githubusercontent.com/darkroomengineering/lenis/main/README.md)). |
| Headline masked reveal (Home hero) | Lines unmask | Shown immediately. |
| Index tabs | Tab tucks/lifts | Colour and stacking change only, no slide. |
| Sequencing | Turn → handwriting → stamp 0.9 s later | Nothing to sequence; the page arrives complete. |

### Correction to #9

#9 says "View Transitions stay only as the reduced-motion crossfade". With Astro's `<ClientRouter>`, that doesn't work: it includes a media query that turns off **all** view-transition animations, fallbacks included, when the user prefers reduced motion, and the DOM just swaps ([Astro view transitions](https://docs.astro.build/en/guides/view-transitions/)). So under reduced motion we'd get an instant swap, not a 200 ms fade. Two options:

1. **Recommended:** run the 200 ms opacity fade from the same swap hook as the curl (`astro:before-swap` lets us supply a custom `event.swap`, same source). One code path, the curl or the fade.
2. Accept the instant swap under reduced motion (also compliant, slightly more jarring).

## 4. What this rules out for v1

- **No React, R3F or three.js on any v1 page.** The notebook design (#6, #9) has no WebGL, and React + ReactDOM alone would use most of the 90 KB JS budget. Astro islands stay available if a later feature needs them, with its own budget.
- No SplitText, no Draggable, no Google Fonts CDN at runtime.

## Open questions

- **The curl inside Astro's client router is untried** (#9 already flagged it). Prototype it before building pages: confirm `astro:before-swap` with a custom `swap` can hold both pages on screen for 700 ms, and measure the client router's JS against the 40 KB headroom.
- **Cloudflare compression:** the Workers Static Assets docs don't say whether responses are Brotli/gzip compressed ([Cloudflare static assets](https://developers.cloudflare.com/workers/static-assets/)). Check with `curl -I -H 'Accept-Encoding: br'` on the first deploy; the JS and CSS budgets assume compression.
- Field CWV collection depends on the open "Accessibility and analytics" item in the map.

## Method

Read the resolutions of #2, #3, #5, #6, #8 and #9. Downloaded the prototype's exact library versions from jsDelivr and the Google Fonts CSS it requests, measured gzip/brotli sizes, and subset/instanced the fonts with fontTools to find the self-hosted sizes. Checked every rule against the primary source linked beside it.

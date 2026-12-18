# Astro 6 or Astro 7 for the build?

Ticket: [#15](https://github.com/ryanteo96/personal-web/issues/15). Stack: [#2](https://github.com/ryanteo96/personal-web/issues/2). Hosting: [#3](https://github.com/ryanteo96/personal-web/issues/3). SEO: [#5](https://github.com/ryanteo96/personal-web/issues/5). Budget: [#10](https://github.com/ryanteo96/personal-web/issues/10). Router proof: [#14](https://github.com/ryanteo96/personal-web/issues/14).

## Answer

**Start on Astro 7 (7.5.2, pinned `~7.5.2`).** Nothing the plan relies on changed. The #14 router proof passes every check on 7.5.2 unchanged. Sitemap and image output are the same. The router script grows by 0.3 KB gzip. Astro 7 also fixes a ClientRouter bug that the Lenis scroll stack would hit in Safari, and 6.x gets security fixes only now. Astro 6 last shipped a release on 2026-06-17.

| | Astro 6.4.8 | Astro 7.5.2 |
|---|---|---|
| Released | 2026-06-17 (last 6.x) | 2026-12-15 (latest) |
| Support | Security fixes only (one previous major) | Full |
| Node | `>=22.12.0` | `>=22.23.4` |
| Vite | 7 (esbuild + Rollup) | 8 (Rolldown, Lightning CSS) |
| #14 router proof | Pass (all checks) | **Pass (all checks)** |
| ClientRouter script, gzip -9 | 5,541 B | 5,848 B (+307 B) |
| `@astrojs/sitemap@3.7.8` | Works | Works |
| `astro:assets` `<Image>` AVIF `widths` | Works | Works, same output files |
| `@astrojs/cloudflare` (only for on-demand routes) | 13.x (`astro ^6.3.0`) | 15.0.0 (`astro ^7.5.0`) |
| Lenis + Safari history bug | **Present** | Fixed in 7.5.0 |

## Breaking changes in 7, and what they mean here

From the [v7 upgrade guide](https://docs.astro.build/en/guides/upgrade-to/v7/) and the [Astro 7 post](https://astro.build/blog/astro-7/):

- **Rust compiler, now the only compiler.** It no longer fixes up invalid HTML: unclosed tags are errors, and bad nesting isn't corrected. Write valid markup. This is a new project, so there's nothing to port.
- **`compressHTML` defaults to `'jsx'`.** Newlines between inline elements no longer produce a space. **This affects the notebook's handwritten asides and inline `<span>`/`<em>` runs.** Use `{' '}` where a space matters, or set `compressHTML: true`. Check it on the first page you build.
- **Sätteri is the default Markdown processor.** `@astrojs/markdown-remark` is no longer installed by default. v1 has no Markdown pages or remark/rehype plugins. The future blog would use the default.
- **Vite 8 with Lightning CSS** can strip vendor prefixes for older browsers. Set `vite.build.cssTarget` to the supported browsers. Check that any `-webkit-` prefix the curl or paper CSS needs (for example `-webkit-mask`, `backdrop-filter`) survives the build.
- **`src/fetch.ts` is reserved** (advanced routing is on by default). Don't name a file that.
- **`astro:transitions` internals removed:** `TRANSITION_*` constants, `isTransitionBeforePreparationEvent()`, `isTransitionBeforeSwapEvent()`, `createAnimationScope()`. Use the string event names (`'astro:before-preparation'`, etc.), which #14 already does.
- `@astrojs/db` removed, `getContainerRenderer()` moved. Neither is used.

## The #14 router APIs in 7

The upgrade guide only removes the internals above. `astro:before-preparation` with `e.loader`/`e.newDocument`/`e.signal`/`e.direction`/`e.navigationType`/`e.info`, `astro:before-swap` with `e.viewTransition.skipTransition()`, `astro:after-swap`, `astro:page-load`, `navigate()`, `transition:persist`, prefetch, the route announcer and the reduced-motion `viewtransitions.css` are not on its list.

**Re-run, not inferred:** I copied the #14 throwaway proof (`Book.astro` layout, `/` and `/life/`, GSAP loader override, Playwright in headless Chromium) and changed only `astro` to `7.5.2`. `astro build` + `astro preview`:

```
--- reducedMotion=false
PASS mid-curl both pages held: under=Life, front=Home, live=Home, URL still /
PASS URL not committed until the curl ends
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
PASS title + announcer, focus, aria-current, scroll top, overlay gone, back restores scroll: 500
PASS no-JS route is a full pre-rendered page
```

Router fixes in 7.x that matter to this plan ([astro CHANGELOG](https://github.com/withastro/astro/blob/main/packages/astro/CHANGELOG.md)). None of them reached 6.x, which has had no release after 6.4.8.

- **7.5.0, [#18772](https://github.com/withastro/astro/pull/18772):** "Fixes `<ClientRouter />` writing to the browser history on every scroll. A script-driven scroll that called `scrollTo()` once per frame could exceed Safari's limit on history writes, after which internal links stopped working for 10 seconds. Scroll positions are now recorded only when leaving a page". Lenis smooth scroll ([#9](https://github.com/ryanteo96/personal-web/issues/9)) is exactly that kind of script-driven scroll. On 6.4.8 the router saves scroll with `history.replaceState` from a `scrollend` listener (`dist/transitions/router.js`, `onScrollEnd`).
- **7.4.3, [#18517](https://github.com/withastro/astro/pull/18517):** fixes an unhandled `AbortError` rejection when ClientRouter skips a pending view transition. That's the `skipTransition()` path #14 uses.
- **7.4.3, [#18506](https://github.com/withastro/astro/pull/18506):** saved scroll is restored instantly on back/forward even with `scroll-behavior: smooth`.
- **7.4.6, [#18570](https://github.com/withastro/astro/pull/18570):** full reloads use native scroll restoration, with no flash of the top of the page.
- **7.5.2, [#19014](https://github.com/withastro/astro/pull/19014):** prefetch no longer throws in browsers where `navigator.connection` is `null` (Samsung Internet).

## Client router JS weight

The same proof was built with each version. Sizes are for the emitted `ClientRouter.astro_…js` chunk, which includes prefetch:

| | raw | gzip -9 |
|---|---|---|
| Astro 6.4.8 | 15,900 B | 5,541 B |
| Astro 7.5.2 | 17,024 B | 5,848 B |

The page script (GSAP + the curl stand-in) is 28.2 KB gzip on 6 and 27.6 KB on 7, because Rolldown bundles slightly tighter. Combined, 7 is about the same as 6. Against #10's 90 KB budget: motion stack 50.7 + router 5.8 ≈ 56.5 KB, leaving about 33 KB.

## Hosting, integrations, Node

- **Cloudflare:** a fully static site doesn't need `@astrojs/cloudflare`. The [Cloudflare deploy guide](https://docs.astro.build/en/guides/deploy/cloudflare/) ties the adapter to on-demand rendering only. Deploy `dist/` as Workers Static Assets in either version. If a Worker route is added later (the #3 form endpoint), adapter 15.0.0 needs `astro ^7.5.0`. The 6-compatible line is 13.x (`astro ^6.3.0`), which gets no new work.
- **Sitemap (#5):** `@astrojs/sitemap@3.7.8` has no `astro` peer range. Tested on both versions with `site` set: `sitemap-index.xml` + `sitemap-0.xml` are emitted.
- **Images (photo pipeline):** `astro:assets` `<Image widths={[400,800]} format="avif">` with sharp builds on both and emits the same three AVIF files.
- **Node:** 7.5.2 requires `>=22.23.4`, raised in 7.4.2 for the October 2026 Node security releases. Use Node 24 LTS locally and in CI, and set `.nvmrc`/`engines` to match. Cloudflare's build image must also be ≥ 22.23.4. Set `NODE_VERSION` if it isn't.
- **Support policy ([Upgrade Astro](https://docs.astro.build/en/upgrade-astro/)):** "The Core team will provide extended maintenance for security fixes only for one previous major version." So 6 gets no more router bug fixes.

## Migration caveats (for starting on 7)

1. Set `compressHTML: true` or add `{' '}` between inline elements. Check the handwritten asides and log-form lines.
2. Set `vite.build.cssTarget` (for example `['chrome111', 'safari16.4', 'firefox128']`) and check prefixed properties in built CSS.
3. Write strictly valid HTML (Rust compiler).
4. Node ≥ 22.23.4 everywhere: local, CI (Lighthouse CI), Cloudflare build.
5. Pin `astro` to `~7.5.2`. Run `npx @astrojs/upgrade` deliberately, then re-run the curl Playwright checks, since the router internals moved to `@astrojs/runtime` (0.1.x).
6. Update map #1's "Astro 6" wording when this resolves.

## Sources

- [Astro v7 upgrade guide](https://docs.astro.build/en/guides/upgrade-to/v7/)
- [Astro 7 release post](https://astro.build/blog/astro-7/)
- [Astro CHANGELOG](https://github.com/withastro/astro/blob/main/packages/astro/CHANGELOG.md): 7.5.2, 7.5.0 (#18772), 7.4.6, 7.4.3, 7.4.2 (Node 22.23.4), 7.4.0, 7.0.0 (removed `astro:transitions` exports)
- [Upgrade Astro: support policy](https://docs.astro.build/en/upgrade-astro/)
- [Deploy to Cloudflare](https://docs.astro.build/en/guides/deploy/cloudflare/)
- [View transitions guide](https://docs.astro.build/en/guides/view-transitions/)
- npm registry (`npm view`): `astro@6.4.8` and `astro@7.5.2` engines/deps and release times. `@astrojs/cloudflare` 13.7.0 / 14.4.11 / 15.0.0 peer ranges. `@astrojs/sitemap@3.7.8`. `@astrojs/runtime@0.1.4`.
- Source: `astro@6.4.8` `dist/transitions/router.js` (`onScrollEnd`, `history.replaceState`).
- Local builds: the #14 proof on 6.4.8 and 7.5.2 (Node 26.15.0, headless Chromium), plus a sitemap + `<Image>` page on each.

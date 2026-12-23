# Backend, database and CMS

Ticket: [#17](https://github.com/ryanteo96/personal-web/issues/17). Settled inputs: [#3](https://github.com/ryanteo96/personal-web/issues/3), [#5](https://github.com/ryanteo96/personal-web/issues/5), [#14](https://github.com/ryanteo96/personal-web/issues/14), [#15](https://github.com/ryanteo96/personal-web/issues/15), [#16](https://github.com/ryanteo96/personal-web/issues/16). Checked 2026-12-23.

## Answer

| Part | Choice |
|---|---|
| Backend | One Cloudflare Worker: Astro 7 with `@astrojs/cloudflare` 15. Pages stay pre-rendered; only the contact endpoint runs on demand |
| Database | Cloudflare D1, holding contact messages |
| CMS (release after v1) | **Sveltia CMS**: posts are Markdown files in this repo, in an Astro content collection |
| Sign-in | GitHub, with a fine-grained token limited to this repo |
| Publishing | A commit to `main` triggers a rebuild. Posts are pre-rendered like every other page |
| Post images | In the repo next to the post, resized by Astro at build |
| Email | Resend, to the account owner's address |

**Runner-up CMS:** a small custom admin on the same Worker and D1, still publishing through a rebuild.

**The CMS choice depends on one preference.** The question for the owner:

> Should blog posts live as Markdown files in the GitHub repo, or must they live in the D1 database? The repo is public, so with files, any draft saved online is visible to anyone who looks. (Drafts edited locally, or a private repo, avoid that.)

- "Files are fine": Sveltia. Almost no code, no payment card, nothing to host.
- "Database" (the owner said the blog and CMS were the main reason for having a backend): the custom admin. It means writing and maintaining an editor, uploads and sign-in. R2 image storage and Cloudflare Access both need a card on file.

v1 is the same either way, so this answer does not block it.

Two findings rule out the obvious alternatives on the free plan:

1. **EmDash**, the Astro-native CMS on D1 and R2, exceeds the free plan's 10 ms CPU limit when saving.
2. **On-demand pages with Workers Cache** make every static file request count against the 100,000 per day limit. Those requests are otherwise free and unlimited.

## 1. Backend

**Mixed rendering works.** Astro pre-renders every route by default. `export const prerender = false` makes one route on demand once an adapter is installed ([Astro docs](https://docs.astro.build/en/guides/on-demand-rendering/)). Requests that match no static file fall through to the Worker ([adapter docs](https://docs.astro.build/en/guides/integrations-guide/cloudflare/#routes)).

**Version:** `@astrojs/cloudflare` 15.0.0, which needs `astro ^7.5.0` ([npm](https://www.npmjs.com/package/@astrojs/cloudflare)). It replaces Wrangler config with `cloudflare.config.ts` and the `cf` CLI ([changelog](https://github.com/withastro/astro/blob/main/packages/integrations/cloudflare/CHANGELOG.md)). Many guides still show `wrangler.jsonc`.

**Tested locally, not deployed** (astro 7.5.3, adapter 15.0.0, cf 1.3.0): one pre-rendered page, one on-demand endpoint querying D1, and a custom Worker entry with a daily `scheduled` handler. The build succeeded. In `astro preview` the page came from static assets and the endpoint returned a D1 row. The build output contained the cron trigger and handler, but the handler was not fired.

**Free limits:**

| Limit | Value | Source |
|---|---|---|
| Worker requests | 100,000 per day | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| CPU per request or cron run | 10 ms. Waiting on `fetch` or the database does not count | [CPU time](https://developers.cloudflare.com/workers/platform/limits/#cpu-time) |
| Static asset requests | Free and unlimited, unless `run_worker_first` or Workers Cache is on | [Static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), [Workers Cache pricing](https://developers.cloudflare.com/workers/cache/#pricing) |
| Static files | 20,000 per version, 25 MiB each | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Cron triggers | 5 per account | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |

The contact endpoint mostly waits on Turnstile, D1 and Resend, so 10 ms should be enough. Measure it after the first deploy.

**The 12-month deletion** is one daily [cron trigger](https://developers.cloudflare.com/workers/configuration/cron-triggers/) (UTC) running one statement:

```sql
DELETE FROM messages WHERE created_at < datetime('now', '-12 months');
```

Copies outlive that delete:
- D1 Time Travel can restore the last 7 days on the free plan ([docs](https://developers.cloudflare.com/d1/reference/time-travel/)).
- Resend keeps email content for 30 days ([docs](https://resend.com/docs/knowledge-base/account-quotas-and-limits)).
- The emailed copy stays in the owner's inbox until he deletes it. Any privacy wording should not promise otherwise.

**Turnstile** is free for up to 20 widgets ([plans](https://developers.cloudflare.com/turnstile/plans/)). The server must call Siteverify; the widget alone protects nothing ([docs](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)).

## 2. Database

| | Free limits | Idle behaviour | Fit with Workers |
|---|---|---|---|
| **D1** | 500 MB per database, 5 GB per account, 5M rows read and 100k written per day ([limits](https://developers.cloudflare.com/d1/platform/limits/), [pricing](https://developers.cloudflare.com/d1/platform/pricing/)) | Scale-to-zero billing; no inactivity pause documented | Native binding: no connection string or extra account |
| Turso | 5 GB, 500M rows read and 10M written per month, no card ([pricing](https://turso.tech/pricing)) | None found on the pricing page | Over `fetch` ([docs](https://docs.turso.tech/sdk/ts/reference)). Now part of Supabase |
| Neon | 1 GB and 100 CU-hours per project ([plans](https://neon.com/docs/introduction/plans)) | Compute sleeps after 5 minutes, then wakes | Serverless driver ([docs](https://neon.com/docs/serverless/serverless-driver)) |
| Supabase | 500 MB, 2 projects ([pricing](https://supabase.com/pricing)) | **Paused after 1 week of inactivity** | External service |

**D1.** A contact form needs a tiny fraction of these limits, and the others add an account and a secret for no gain. Supabase's pause is a real risk for a form that may go a week without a message.

Over a D1 daily limit, queries return errors ([pricing FAQ](https://developers.cloudflare.com/d1/platform/pricing/#frequently-asked-questions)). The form then shows its agreed fallback: keep the text and point to LinkedIn.

## 3. CMS

| | Free cost | Astro 7 | Maturity | Sign-in | Images | Tags and drafts | Upkeep |
|---|---|---|---|---|---|---|---|
| **Sveltia CMS 5.18** (git) | Free, MIT | Static admin page plus content collections; no Astro version coupling | 5.0 left beta 2026-11-26. One main developer | GitHub token or GitHub App | Repo, or R2 | Both; drafts are pull requests | Bump a pinned version |
| **Custom admin** | Free limits, but R2 and Access need a card | Own code | Own code | Access, or own | R2 | Whatever is built | Highest: editor, uploads, auth, migrations |
| EmDash 1.8 (Workers, D1, R2) | **Saves exceed 10 ms CPU** | Yes, `astro >=6` | 1.0 in Sept 2026; about 300 open issues | Passkeys built in | R2 | Both | Database migrations on some updates |
| Payload 3.97 (Workers, D1, R2) | Its own template warns about 10 ms CPU | Separate app | Mature | Built in | R2 | Both | A second app |
| Keystatic 0.6 (git) | Free, MIT | Peer range includes 7 | Pre-1.0 | GitHub App | Repo | Tags as an array; drafts as branches | React, Markdoc and Worker routes |
| Decap 3.20 (git) | Free, MIT | Static page | Old and widely used; 378 open issues and pull requests | GitHub, **needs an auth server** | Repo | Both | Low, plus the auth server |
| Sanity (hosted) | 10k documents, 100 GB assets, 100 GB bandwidth per month | `@sanity/astro` includes 7 | Mature | Sanity account | Sanity CDN | Both; free datasets are public only | Low, but content lives with a vendor |

Versions and peer ranges are from npm; issue counts from the GitHub API, both on 2026-12-23. Sanity figures are from its [pricing page](https://www.sanity.io/pricing).

### Why not EmDash

It is the closest match on paper: MIT, Astro-native, D1 and R2, with tags, drafts, passkeys and cache purging ([Cloudflare guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/emdash/), [README](https://github.com/emdash-cms/emdash)). But [issue #4218](https://github.com/emdash-cms/emdash/issues/4218), still open, shows:

- A maintainer measured about 22 ms CPU per save on a fresh free-plan site, and said editing "does go over the limit in practice".
- A one-editor portfolio on 1.7.1 had 163 of 241 saves stopped in about an hour, each at 10 ms.
- Cloudflare tolerates occasional overruns, so light use often works. That is not something to rely on.

Its server-rendered pages would also need caching, which has the cost described in section 5. Revisit it if the site moves to Workers Paid, or if those fixes ship.

### Why not Payload

Payload runs on Workers with D1 and R2, but its template says the 10 ms limit is one that "authentication and server-side rendering workloads can exceed" ([template README](https://github.com/payloadcms/payload/blob/main/templates/with-cloudflare-d1/README.md)). It is also a second application for one author's blog.

### Why Sveltia over the other git options

- **Decap** needs a server for GitHub sign-in ([docs](https://decapcms.org/docs/github-backend/)). Sveltia uses the same style of config but accepts a token directly.
- **Keystatic** needs React and Markdoc ([Astro guide](https://docs.astro.build/en/guides/cms/keystatic/)), and has an open report of GitHub sign-in failing on Cloudflare Pages ([#1497](https://github.com/Thinkmill/keystatic/issues/1497), Astro 5).
- **Sveltia** is one HTML file and one config file in `public/admin/`. Its [Astro guide](https://sveltiacms.app/en/docs/frameworks/astro) covers a tagged blog collection with images that Astro optimises, and says to put `data-astro-reload` on any link to the admin when `ClientRouter` is used.

### Sveltia's risks

- **One main developer:** 6,537 commits, against 6 for the next contributor ([contributors](https://github.com/sveltia/sveltia-cms/graphs/contributors)). The exit is easy: posts are plain Markdown, and Decap uses similar config.
- **Fast releases:** four in the last two days checked. Pin an exact version rather than loading the latest from the CDN.
- **15 security advisories in 2026**, all low or medium ([list](https://github.com/sveltia/sveltia-cms/security/advisories)). Many concern untrusted contributors, which a single-author site does not have.
- **The token sits in the browser's local storage** ([docs](https://sveltiacms.app/en/docs/backends/github#access-token)), which any script on the same origin can read, Google Analytics included. Use a fine-grained token for this repo only, with an expiry. Serving the admin page from its own `workers.dev` hostname separates it fully.

### Drafts

The [Editorial Workflow](https://sveltiacms.app/en/docs/workflows/editorial) keeps each draft on a branch with an open pull request, and publishing merges it. **This repo is public, so those drafts are public.** Ways to keep them private:

- Write with the [local workflow](https://sveltiacms.app/en/docs/workflows/local), which edits files on disk in a Chromium browser and needs no sign-in. Commit when ready.
- Make the repo private.

## 4. Admin sign-in without a custom domain

**Cloudflare Access can protect a `workers.dev` hostname.** The Workers docs list "a specific hostname, can be `workers.dev`, a Custom Domain, or a path", and say Access can cover one Worker's production `workers.dev` URL ([Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/), [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/#manage-access-to-workersdev)).

**A path on `workers.dev` is less certain.** That page supports hostname or path, but its only path example is on a custom domain. The [self-hosted application guide](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) says the domain must belong to an active zone in your account, which `workers.dev` does not. If the path fails, put the admin on its own Worker and protect that whole Worker.

**Cost:** free for up to 50 users ([plans](https://www.cloudflare.com/plans/zero-trust-services/)), but **setup asks for payment details even on the free plan** ([setup](https://developers.cloudflare.com/cloudflare-one/setup/)).

**Code detail:** with static assets, `ctx.access` is not passed to the Worker ([limitations](https://developers.cloudflare.com/workers/configuration/cloudflare-access/#ctxaccess-limitations)). A custom admin must validate the `Cf-Access-Jwt-Assertion` header itself ([docs](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)).

Sveltia needs none of this. GitHub decides who can write, and the admin page itself holds no secrets.

## 5. How a published post reaches readers

| | Rebuild (recommended) | On demand with Workers Cache |
|---|---|---|
| Delay | One build, likely a minute or two | Seconds, after a purge |
| SEO | Static HTML, as #5 requires | Also full HTML; slower on a cache miss |
| Page curl | Unchanged: the router fetches a static file | Works the same, but a cache miss delays the turn |
| Free-plan cost | Build minutes only | **Every request counts, static files included** |
| If D1 or the Worker is down or over limit | Posts still served | Uncached posts fail; over the daily limit, any request may |

**Workers Cache does work on `workers.dev`** ([docs](https://developers.cloudflare.com/workers/cache/cache-keys/#the-cache-belongs-to-the-worker-not-to-a-domain)), and Astro supports it through a provider it still calls experimental ([docs](https://docs.astro.build/en/guides/caching/#cloudflare)). The problem is billing: with it on, "every request to your Worker is charged at the standard Workers request rate, including requests that are normally free", static assets among them ([pricing](https://developers.cloudflare.com/workers/cache/#pricing)). On a photo-heavy site that gives up the main reason #3 chose Cloudflare.

**Build limits (free):** 3,000 minutes per month, 1 build at a time, 20-minute timeout ([limits](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/)). At a 3-minute build that is about 1,000 publishes a month. This replaces the "500 builds/mo" in #3, which does not match the current Workers Builds page.

- With Sveltia, the commit triggers the build. No hook is needed.
- Every push to another branch also builds if preview builds are on ([docs](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/)), so each online draft save would use minutes. Turn preview builds off for draft branches, or entirely.
- With a custom admin, the Worker calls a [deploy hook](https://developers.cloudflare.com/workers/ci-cd/builds/deploy-hooks/), limited to 10 builds per minute per Worker. The URL is a secret: anyone holding it can start builds.

## 6. Post images

**In the repo (recommended).** Same pipeline as the Life photos: Astro resizes at build, and the files are served as free static assets. The cost is repo growth. Resize to about 2400 px and strip GPS data before uploading, as #16 already requires for photos. This matters more here because the original is public in the repo as soon as it is committed. Sveltia can convert uploads to WebP and cap file size ([docs](https://sveltiacms.app/en/docs/media/internal)); whether that strips GPS data was not checked.

**R2, if posts go in the database:**
- Free each month: 10 GB stored, 1M writes, 10M reads, no egress fee ([pricing](https://developers.cloudflare.com/r2/pricing/)).
- Requires completing a checkout to add an R2 subscription, with monthly billing beyond the free amount ([get started](https://developers.cloudflare.com/r2/get-started/)). The docs do not say outright that a card is mandatory, but expect it.
- The public `r2.dev` URL is rate-limited and for development only ([docs](https://developers.cloudflare.com/r2/buckets/public-buckets/#public-development-url)). Without a domain, either serve images through the Worker, where each counts as a request, or copy them into the site at build time. Copying is better.

**Set `imageService: 'compile'` in v1.** The adapter's default sends build-time image work through the Cloudflare Images binding ([docs](https://docs.astro.build/en/guides/integrations-guide/cloudflare/#imageservice)), whose free plan covers 5,000 unique transformations per month ([pricing](https://developers.cloudflare.com/images/pricing/)). `compile` resizes locally in the build, which is what #3 and #16 assumed.

## 7. Resend without a domain

- **Restriction confirmed:** `resend.dev` "can only send emails to the email address associated with your Resend account" ([docs](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)). So the Resend account must be registered with the address that should receive messages.
- **Free limits:** 100 emails per day, 3,000 per month, 10 requests per second ([quotas](https://resend.com/docs/knowledge-base/account-quotas-and-limits)). Over quota the API returns 429 and does not queue or retry, so saving to D1 first is the right order.
- One `fetch` to the REST API is enough; the SDK is not needed. Put the visitor's address in `reply_to`.
- **Cloudflare's own email is not an option yet.** It needs an onboarded domain ([docs](https://developers.cloudflare.com/email-service/get-started/send-emails/)). With one, sending to a verified destination address is free on the Workers Free plan ([pricing](https://developers.cloudflare.com/email-service/platform/pricing/)), so the switch planned in #16 costs nothing beyond the domain.

## What v1 must do now

1. Install `@astrojs/cloudflare` 15 and keep `output: 'static'`. Only the contact endpoint sets `prerender = false`.
2. Set `imageService: 'compile'`, and `session: false` so no KV namespace is created ([docs](https://docs.astro.build/en/guides/integrations-guide/cloudflare/#sessions)).
3. Leave Workers Cache and `run_worker_first` off.
4. Use `cloudflare.config.ts` with a D1 binding and one daily cron trigger, plus a small `src/worker.ts` for the `scheduled` handler.
5. Create one D1 table, `messages`, through a migration file. Add no blog tables.
6. Record whether each email was sent, so a saved message whose email failed can be found.
7. Connect Workers Builds to the repo, with `main` as production. Its default deploy command is `npx wrangler deploy` ([docs](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)); adapter 15 deploys with `cf deploy --prebuilt`, so change it.
8. Put Life and Experience in content collections, as #16 agreed. The blog becomes one more collection.
9. Reserve `/blog` and `/admin`.

Nothing here is thrown away if the owner chooses the database instead. That path adds tables, a deploy hook and admin routes.

## Not verified

- Nothing was deployed and no account was opened. CPU time of the contact endpoint, real build times and cache behaviour are unmeasured.
- The cron handler was built but never fired.
- Whether Access accepts a **path** on a `workers.dev` hostname. The docs disagree.
- Whether R2 checkout can be finished without a payment card.
- `cf deploy` running inside Workers Builds.
- Sveltia with this site: not installed or tried. That includes its output passing the Astro schema, and GPS stripping on upload.
- EmDash's CPU figures are from its issue tracker, not measured here.
- Inactivity policies for D1 and Turso: no pause was found in the pages read, but neither page promises there is none.

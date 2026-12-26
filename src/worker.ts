// The Worker: Astro answers requests, and the cron in wrangler.jsonc runs the daily job.
import { handle } from '@astrojs/cloudflare/handler';
import { env } from 'cloudflare:workers';
import { daily } from './contact';

export default { fetch: handle, scheduled: () => daily(env) };

import cloudflare from '@astrojs/cloudflare';
import { defineConfig } from 'astro/config';

export default defineConfig({
  // The only place the base URL is set. Read it elsewhere as `Astro.site`.
  site: 'https://personal-web.ryanteo96.workers.dev',
  output: 'static',
  // Only for the contact endpoint; every page is built as static files.
  // 14 and not 15: 15 drops wrangler.jsonc, which Cloudflare's builds deploy from.
  // Pages are prerendered in Node, where they can look for files (src/cv.ts) and read the build's env.
  adapter: cloudflare({ imageService: 'compile', prerenderEnvironment: 'node' }),
  session: false,
  // Astro 7's default ('jsx') drops spaces between inline elements on separate lines.
  compressHTML: true,
  vite: {
    build: {
      // Explicit so Lightning CSS keeps the prefixes these browsers need.
      cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
    },
  },
});

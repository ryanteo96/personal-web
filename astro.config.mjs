import { defineConfig } from 'astro/config';

export default defineConfig({
  // The only place the base URL is set. Read it elsewhere as `Astro.site`.
  site: 'https://personal-web.ryanteo96.workers.dev',
  output: 'static',
  // Astro 7's default ('jsx') drops spaces between inline elements on separate lines.
  compressHTML: true,
  vite: {
    build: {
      // Explicit so Lightning CSS keeps the prefixes these browsers need.
      cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
    },
  },
});

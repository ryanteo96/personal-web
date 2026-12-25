import { existsSync } from 'node:fs';

/**
 * The CV links, shown only once the file they open exists: save the public resume (no email address
 * in it) as public/ryan-teo-resume.pdf. CV_FILE lets the tests' filled build show them without one.
 * The attributes make it a plain browser navigation, so the router neither prefetches nor curls to it.
 */
export const cv = existsSync(process.env.CV_FILE ?? 'public/ryan-teo-resume.pdf')
  ? { href: '/ryan-teo-resume.pdf', 'data-astro-reload': true, 'data-astro-prefetch': 'false' }
  : undefined;

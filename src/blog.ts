// Prototype. The notes in book order: the contents page, then the newest entry first.
import { getCollection } from 'astro:content';
import { pages } from './site';

export const entries = (await getCollection('blog')).sort(
  (a, b) => b.data.date.getTime() - a.data.date.getTime(),
);
const at = pages.findIndex(({ href }) => href === '/blog/');
const hrefs = ['/blog/', ...entries.map(({ id }) => `/blog/${id}/`)];
/** Notes are the last section, so nothing follows the oldest entry. */
export const placeOf = (href: string) => {
  const i = hrefs.indexOf(href);
  return { order: at + i / 1000, prev: hrefs[i - 1] ?? pages[at - 1].href, next: hrefs[i + 1] };
};
export const kinds = { post: 'Note', movie: 'Film', tv: 'TV', place: 'Place', recipe: 'Recipe' };

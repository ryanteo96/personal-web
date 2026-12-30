import type { APIRoute } from 'astro';
import { pages } from '../site';

// The tabs' pages are the whole site. The 404 page is left out.
export const GET: APIRoute = ({ site }) => {
  const urls = pages.map(({ href }) => `<url><loc>${new URL(href, site)}</loc></url>`).join('');
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml' } },
  );
};

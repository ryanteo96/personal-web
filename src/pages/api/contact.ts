// The only route that runs on demand. Astro refuses cross-site form posts before this runs.
import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { contact } from '../../contact';

export const prerender = false;

export const POST: APIRoute = ({ request }) => contact(request, env);

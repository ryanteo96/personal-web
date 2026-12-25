import { randomBytes } from 'node:crypto';

export const GET = () =>
  new Response(`window.trial = "${randomBytes(110 * 1024).toString('base64')}";`);

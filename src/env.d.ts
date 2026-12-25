// Just the piece of workerd that this site uses.
declare module 'cloudflare:workers' {
  export const env: import('./contact').Env;
}

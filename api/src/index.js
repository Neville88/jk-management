// Cloudflare Worker entry point (production API).
import { createApp } from './app.js';
import { R2Store, KVStore } from './storage.js';

function appFor(env) {
  // Development sign-in can never be switched on in the deployed Worker.
  // AUTH_MODE: "open" = admins pick their name (owner's choice); "access" = Cloudflare Access email codes.
  const safeEnv = { ...env, AUTH_MODE: env.AUTH_MODE === 'open' ? 'open' : 'access', DEMO: '0' };
  // KV (free, no card) when bound as DATA_KV; otherwise R2 bound as DATA.
  const store = env.DATA_KV ? new KVStore(env.DATA_KV) : new R2Store(env.DATA);
  return createApp({ store, env: safeEnv });
}

export default {
  fetch(request, env) {
    return appFor(env).fetch(request);
  },
  scheduled(event, env, ctx) {
    const app = appFor(env);
    // Daily backup cron vs. the 15-minute reminder cron (see wrangler.toml).
    ctx.waitUntil(event.cron === env.BACKUP_CRON ? app.scheduled('backup') : app.scheduled('reminders'));
  },
};

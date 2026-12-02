import { createApp } from '../api/src/app.js';
import { MemoryStore } from '../api/src/storage.js';
import { buildFixtures } from '../fixtures/demo-data.js';

export async function setup({ now = new Date('2026-12-02T06:00:00Z'), env = {} } = {}) {
  const clock = { t: now };
  const store = new MemoryStore();
  const fx = await buildFixtures(now);
  for (const [col, recs] of Object.entries(fx)) await store.putDoc(`data/${col}.json`, { records: Object.fromEntries(recs.map((r) => [r.id, r])) });
  const app = createApp({ store, env: { AUTH_MODE: 'dev', OCR_PROVIDER: 'demo', APP_ORIGIN: 'http://localhost:8787/', ...env }, clock: () => clock.t });
  const call = async (token, method, path, body, raw) => {
    const headers = {};
    if (token) headers.authorization = 'Bearer ' + token;
    let payload;
    if (raw) { payload = raw.bytes; headers['content-type'] = raw.type; } else if (body !== undefined) { payload = JSON.stringify(body); headers['content-type'] = 'application/json'; }
    const res = await app.fetch(new Request('http://localhost' + path, { method, headers, body: payload }));
    const type = res.headers.get('content-type') || '';
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.arrayBuffer() };
  };
  const login = async (email) => {
    const r = await call(null, 'POST', '/auth/dev-login', { email });
    if (r.status !== 200) throw new Error('login failed ' + JSON.stringify(r.body));
    const token = r.body.token;
    const c = (m, p, b, raw) => call(token, m, p, b, raw);
    c.get = (p) => c('GET', p);
    c.post = (p, b = {}) => c('POST', p, b);
    c.put = (p, b) => c('PUT', p, b);
    return c;
  };
  return { app, store, clock, call, login, fx };
}

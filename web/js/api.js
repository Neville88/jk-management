// API client. Two modes:
//  - server: talks to the private API (Cloudflare Worker, or the local dev server)
//  - demo:   runs the same API code inside the browser with FICTIONAL data only,
//            stored in this browser. Used for the public GitHub Pages demo.

const cfg = window.JK_CONFIG || { mode: 'demo' };
export const MODE = cfg.mode === 'server' ? 'server' : 'demo';
const SESSION_KEY = 'jk.session';
const DEMO_KEY = 'jk.demo.v1';

export class ApiError extends Error {
  constructor(status, message, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

function getToken() {
  try { return localStorage.getItem(SESSION_KEY); } catch { return null; }
}
export function setToken(t) {
  try { t ? localStorage.setItem(SESSION_KEY, t) : localStorage.removeItem(SESSION_KEY); } catch {}
}

let demoAppPromise = null;
async function demoApp() {
  if (!demoAppPromise) {
    demoAppPromise = (async () => {
      const [{ createApp }, { MemoryStore }, { buildFixtures }] = await Promise.all([
        import('../api/src/app.js'), import('../api/src/storage.js'), import('../fixtures/demo-data.js'),
      ]);
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null'); } catch {}
      let timer = null;
      const store = new MemoryStore({}, () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          const docs = {};
          for (const [k, v] of store.m) if (!v.blob) docs[k] = v;
          try { localStorage.setItem(DEMO_KEY, JSON.stringify(docs)); } catch {}
        }, 300);
      });
      if (saved) for (const [k, v] of Object.entries(saved)) store.m.set(k, v);
      else {
        const fx = await buildFixtures();
        for (const [col, recs] of Object.entries(fx)) await store.putDoc(`data/${col}.json`, { records: Object.fromEntries(recs.map((r) => [r.id, r])) });
      }
      return createApp({ store, env: { AUTH_MODE: 'dev', FAMILY_PUBLIC: 'yes', DEMO: '1', OCR_PROVIDER: 'demo', APP_ORIGIN: location.origin + location.pathname } });
    })();
  }
  return demoAppPromise;
}

export function resetDemo() {
  try { localStorage.removeItem(DEMO_KEY); localStorage.removeItem(SESSION_KEY); } catch {}
  location.hash = '#/';
  location.reload();
}

export async function call(method, path, body, { raw, contentType } = {}) {
  const headers = {};
  // The family page never sends an admin session: it always shows the public view.
  const token = window.JK_FAMILY_SITE ? null : getToken();
  if (token) headers.authorization = 'Bearer ' + token;
  let payload;
  if (raw !== undefined) { payload = raw; headers['content-type'] = contentType || 'application/octet-stream'; }
  else if (body !== undefined) { payload = JSON.stringify(body); headers['content-type'] = 'application/json'; }
  let res;
  try {
    if (MODE === 'demo') res = await (await demoApp()).fetch(new Request('https://demo.invalid' + path, { method, headers, body: payload }));
    else res = await fetch((cfg.apiBase || '') + path, { method, headers, body: payload, credentials: 'omit' });
  } catch (e) {
    throw new ApiError(0, 'Network error', null);
  }
  const type = res.headers.get('content-type') || '';
  if (!res.ok) {
    const data = type.includes('json') ? await res.json().catch(() => ({})) : {};
    if (res.status === 401 && path !== '/api/me' && !window.JK_FAMILY_SITE) { setToken(null); location.hash = '#/signin'; }
    throw new ApiError(res.status, data.error || `Request failed (${res.status})`, data);
  }
  if (type.includes('json')) return res.json();
  return res.blob();
}

export const api = {
  get: (p) => call('GET', p),
  post: (p, b) => call('POST', p, b ?? {}),
  put: (p, b) => call('PUT', p, b),
  upload: (p, bytes, contentType) => call('POST', p, undefined, { raw: bytes, contentType }),
};

/** Save a record through the generic collection API with a revision check. */
export function saveRecord(col, rec) {
  const { rev, ...rest } = rec;
  return api.put(`/api/c/${col}/${encodeURIComponent(rec.id)}`, { record: rest, expectedRev: rev || 0 });
}

export function signInUrl() {
  return (cfg.apiBase || '') + '/auth/login?return=' + encodeURIComponent(location.origin + location.pathname);
}

/** Load a private file through the API (with permission check) as an object URL. */
const fileCache = new Map();
export async function fileUrl(id) {
  if (!fileCache.has(id)) fileCache.set(id, call('GET', `/api/files/${encodeURIComponent(id)}`).then((b) => URL.createObjectURL(b)));
  return fileCache.get(id);
}

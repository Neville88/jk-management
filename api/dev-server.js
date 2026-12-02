// Local development server: serves the web app and the API on one port, with
// records stored as files under .data/ (git-ignored). Development sign-in lets
// you pick a test account. Never expose this server to the internet.
//
//   npm run dev                 fictional demo data in .data/demo (default)
//   npm run dev -- --live       separate store in .data/live for real records:
//                               sign in as the bootstrap admin (owner@example.test)
//                               and import the real workbook from Import

import http from 'node:http';
import { readFile, writeFile, mkdir, readdir, unlink, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './src/app.js';
import { ConflictError } from './src/storage.js';
import { buildFixtures } from '../fixtures/demo-data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const live = process.argv.includes('--live');
const empty = live;
const DATA = path.join(ROOT, '.data', live ? 'live' : 'demo');
const PORT = Number(process.env.PORT || 8787);

class FsStore {
  file(key) {
    if (key.includes('..')) throw new Error('bad key');
    return path.join(DATA, ...key.split('/'));
  }
  etag(text) {
    return createHash('sha256').update(text).digest('hex').slice(0, 20);
  }
  async getDoc(key) {
    try {
      const text = await readFile(this.file(key), 'utf8');
      return { data: JSON.parse(text), etag: this.etag(text) };
    } catch {
      return null;
    }
  }
  async putDoc(key, data, etag) {
    const cur = await this.getDoc(key);
    if (etag === null && cur) throw new ConflictError(key);
    if (etag && (!cur || cur.etag !== etag)) throw new ConflictError(key);
    const text = JSON.stringify(data, null, 1);
    await mkdir(path.dirname(this.file(key)), { recursive: true });
    await writeFile(this.file(key), text);
    return this.etag(text);
  }
  async putBlob(key, bytes, contentType) {
    await mkdir(path.dirname(this.file(key)), { recursive: true });
    await writeFile(this.file(key), bytes);
    await writeFile(this.file(key) + '.type', contentType);
  }
  async getBlob(key) {
    try {
      return { bytes: new Uint8Array(await readFile(this.file(key))), contentType: await readFile(this.file(key) + '.type', 'utf8') };
    } catch {
      return null;
    }
  }
  async list(prefix) {
    const out = [];
    const walk = async (dir, rel) => {
      let entries = [];
      try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) await walk(path.join(dir, e.name), r);
        else if (!e.name.endsWith('.type')) out.push(r);
      }
    };
    await walk(DATA, '');
    return out.filter((k) => k.startsWith(prefix)).sort();
  }
  async delete(key) {
    try { await unlink(this.file(key)); } catch {}
  }
}

// Serialise writes in this single process so file-based etag checks are atomic.
let chain = Promise.resolve();
const store = new FsStore();
const locked = new Proxy(store, {
  get(t, k) {
    const v = t[k];
    if (typeof v !== 'function') return v;
    if (k === 'putDoc') return (...a) => (chain = chain.then(() => v.apply(t, a), () => v.apply(t, a)));
    return v.bind(t);
  },
});

const env = {
  // Live: same sign-in as production (pick your name). Demo: pick any test account.
  AUTH_MODE: live ? 'open' : 'dev',
  FAMILY_PUBLIC: 'yes',
  ADMIN_NAMES: process.env.ADMIN_NAMES || '',
  APP_ORIGIN: `http://localhost:${PORT}/`,
  OCR_PROVIDER: process.env.OCR_PROVIDER || 'demo',
  BOOTSTRAP_ADMIN_EMAILS: 'owner@example.test',
  DEMO: empty ? '0' : '1',
};
const app = createApp({ store: locked, env });

async function seedIfNeeded() {
  const has = await store.list('data/');
  if (has.length || empty) return;
  const fx = await buildFixtures();
  for (const [col, recs] of Object.entries(fx)) {
    await store.putDoc(`data/${col}.json`, { records: Object.fromEntries(recs.map((r) => [r.id, r])) });
  }
  console.log('Loaded FICTIONAL demo data into .data/');
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

async function serveStatic(urlPath, res) {
  let file;
  if (urlPath.startsWith('/api/src/')) file = path.join(ROOT, 'api', 'src', urlPath.slice(9));
  else if (urlPath.startsWith('/fixtures/')) file = path.join(ROOT, 'fixtures', urlPath.slice(10));
  else file = path.join(ROOT, 'web', urlPath === '/' ? 'index.html' : urlPath);
  file = path.resolve(file);
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
    let body = await readFile(file);
    if (file.endsWith(path.join('web', 'config.js'))) body = Buffer.from(`window.JK_CONFIG = { apiBase: '', mode: 'server' };\n`);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
}

await seedIfNeeded();
http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if ((url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/src/')) || url.pathname.startsWith('/auth/') || url.pathname === '/health') {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const request = new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    const r = await app.fetch(request);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  serveStatic(url.pathname, res);
}).listen(PORT, () => {
  console.log(`JK Management (development) on http://localhost:${PORT}/  ${live ? '[LIVE store .data/live: private records]' : '[fictional demo data]'}`);
  setInterval(() => app.scheduled('reminders').catch(console.error), 60_000);
});

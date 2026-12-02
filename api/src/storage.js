// Storage: versioned JSON documents + private binary files in an object store.
// No conventional database. Each collection is one JSON document holding a map
// of records; every record carries its own `rev`. Writes are conditional on the
// collection document's etag, and also check the record's `rev`, so concurrent
// edits to the same record are detected while edits to different records merge.

import { HttpError, sha256Hex } from './util.js';

export class ConflictError extends Error {}

/** Cloudflare R2 binding adapter (production). */
export class R2Store {
  constructor(bucket) {
    this.b = bucket;
  }
  async getDoc(key) {
    const o = await this.b.get(key);
    if (!o) return null;
    return { data: await o.json(), etag: o.etag };
  }
  async putDoc(key, data, etag) {
    const opts = { httpMetadata: { contentType: 'application/json' } };
    // etag === null means "must not exist yet"; a string means "must still match".
    if (etag === null) opts.onlyIf = { etagDoesNotMatch: '*' };
    else if (etag) opts.onlyIf = { etagMatches: etag };
    const res = await this.b.put(key, JSON.stringify(data), opts);
    if (!res) throw new ConflictError(key);
    return res.etag;
  }
  async putBlob(key, bytes, contentType) {
    await this.b.put(key, bytes, { httpMetadata: { contentType } });
  }
  async getBlob(key) {
    const o = await this.b.get(key);
    if (!o) return null;
    return { bytes: new Uint8Array(await o.arrayBuffer()), contentType: o.httpMetadata?.contentType || 'application/octet-stream' };
  }
  async list(prefix) {
    const keys = [];
    let cursor;
    do {
      const r = await this.b.list({ prefix, cursor });
      keys.push(...r.objects.map((o) => o.key));
      cursor = r.truncated ? r.cursor : undefined;
    } while (cursor);
    return keys;
  }
  async delete(key) {
    await this.b.delete(key);
  }
}

/**
 * Cloudflare Workers KV adapter (free plan, no payment card needed).
 * KV has no conditional writes, so the etag check is done by reading the
 * current version just before writing. A conflict is still detected unless two
 * saves to the same collection land within the same moment, and every record
 * keeps its own `rev` check. KV is eventually consistent between regions;
 * all users here are in one region, so reads see recent writes.
 */
export class KVStore {
  constructor(ns) {
    this.ns = ns;
  }
  async getDoc(key) {
    const { value, metadata } = await this.ns.getWithMetadata(key, { type: 'text' });
    if (value === null) return null;
    return { data: JSON.parse(value), etag: metadata?.v || 'none' };
  }
  async putDoc(key, data, etag) {
    if (etag !== undefined) {
      const cur = await this.ns.getWithMetadata(key, { type: 'text' });
      const exists = cur.value !== null;
      if (etag === null && exists) throw new ConflictError(key);
      if (etag && (!exists || (cur.metadata?.v || 'none') !== etag)) throw new ConflictError(key);
    }
    const v = crypto.randomUUID();
    await this.ns.put(key, JSON.stringify(data), { metadata: { v } });
    return v;
  }
  async putBlob(key, bytes, contentType) {
    await this.ns.put(key, bytes, { metadata: { ct: contentType } });
  }
  async getBlob(key) {
    const { value, metadata } = await this.ns.getWithMetadata(key, { type: 'arrayBuffer' });
    return value === null ? null : { bytes: new Uint8Array(value), contentType: metadata?.ct || 'application/octet-stream' };
  }
  async list(prefix) {
    const keys = [];
    let cursor;
    do {
      const r = await this.ns.list({ prefix, cursor });
      keys.push(...r.keys.map((k) => k.name));
      cursor = r.list_complete ? undefined : r.cursor;
    } while (cursor);
    return keys.sort();
  }
  async delete(key) {
    await this.ns.delete(key);
  }
}

/** In-memory adapter (tests, and the browser demo with optional persistence). */
export class MemoryStore {
  constructor(initial = {}, onChange) {
    this.m = new Map(Object.entries(initial));
    this.onChange = onChange;
    this.n = 0;
  }
  async getDoc(key) {
    const v = this.m.get(key);
    if (!v || v.blob) return null;
    return { data: JSON.parse(v.text), etag: v.etag };
  }
  async putDoc(key, data, etag) {
    const cur = this.m.get(key);
    if (etag === null && cur) throw new ConflictError(key);
    if (etag && (!cur || cur.etag !== etag)) throw new ConflictError(key);
    const e = 'e' + ++this.n + '-' + Date.now();
    this.m.set(key, { text: JSON.stringify(data), etag: e });
    this.onChange?.(key);
    return e;
  }
  async putBlob(key, bytes, contentType) {
    this.m.set(key, { blob: true, bytes, contentType });
    this.onChange?.(key);
  }
  async getBlob(key) {
    const v = this.m.get(key);
    return v && v.blob ? { bytes: v.bytes, contentType: v.contentType } : null;
  }
  async list(prefix) {
    return [...this.m.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
  async delete(key) {
    this.m.delete(key);
    this.onChange?.(key);
  }
}

/**
 * Record-level access on top of a store.
 * - all(col): map of records
 * - save(col, rec, { expectedRev }): conditional write, bumps rev, keeps history
 */
export class Db {
  constructor(store) {
    this.s = store;
    this.cache = new Map();
  }
  key(col) {
    return `data/${col}.json`;
  }
  async load(col) {
    const doc = await this.s.getDoc(this.key(col));
    const entry = doc ? { recs: doc.data.records || {}, etag: doc.etag } : { recs: {}, etag: null };
    this.cache.set(col, entry);
    return entry;
  }
  async all(col) {
    const e = this.cache.get(col) || (await this.load(col));
    return e.recs;
  }
  async list(col, { includeArchived = false } = {}) {
    const recs = Object.values(await this.all(col));
    return includeArchived ? recs : recs.filter((r) => !r.archived);
  }
  async get(col, id) {
    return (await this.all(col))[id] || null;
  }

  /**
   * Write one record. expectedRev: the rev the editor started from (0 for a new
   * record); undefined skips the record check (system writes).
   * mutate(current) may be passed instead of a record to compute the new value
   * from the latest stored version inside the retry loop.
   */
  async save(col, recOrFn, { expectedRev, actorId, now = new Date().toISOString() } = {}) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const { recs, etag } = attempt === 0 && this.cache.has(col) ? this.cache.get(col) : await this.load(col);
      const fn = typeof recOrFn === 'function' ? recOrFn : null;
      const id = fn ? null : recOrFn.id;
      const current = id ? recs[id] || null : null;
      let next = fn ? fn(recs) : { ...recOrFn };
      if (!next) return null;
      const cur = recs[next.id] || current || null;
      if (expectedRev !== undefined && (cur?.rev || 0) !== expectedRev) {
        throw new HttpError(409, 'This record was changed by someone else. Reload to see their version, then re-apply your changes.', { current: cur });
      }
      next = {
        ...next,
        rev: (cur?.rev || 0) + 1,
        createdAt: cur?.createdAt || next.createdAt || now,
        createdBy: cur?.createdBy || next.createdBy || actorId || 'system',
        updatedAt: now,
        updatedBy: actorId || 'system',
      };
      const newRecs = { ...recs, [next.id]: next };
      try {
        const newEtag = await this.s.putDoc(this.key(col), { records: newRecs }, etag);
        this.cache.set(col, { recs: newRecs, etag: newEtag });
        // Version history: one immutable copy per revision.
        await this.s.putBlob(`history/${col}/${next.id}/${String(next.rev).padStart(6, '0')}.json`, new TextEncoder().encode(JSON.stringify(next)), 'application/json');
        return { before: cur, after: next };
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e;
        this.cache.delete(col); // someone else wrote the collection; re-read and re-check
      }
    }
    throw new HttpError(503, 'The server is busy saving other changes. Please retry.');
  }

  /** Write many records in one conditional write (imports). */
  async saveMany(col, records, { actorId, now = new Date().toISOString() } = {}) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const { recs, etag } = await this.load(col);
      const newRecs = { ...recs };
      const changed = [];
      for (const r of records) {
        const cur = recs[r.id];
        const next = { ...r, rev: (cur?.rev || 0) + 1, createdAt: cur?.createdAt || now, createdBy: cur?.createdBy || actorId, updatedAt: now, updatedBy: actorId };
        newRecs[r.id] = next;
        changed.push({ before: cur || null, after: next });
      }
      try {
        const newEtag = await this.s.putDoc(this.key(col), { records: newRecs }, etag);
        this.cache.set(col, { recs: newRecs, etag: newEtag });
        for (const c of changed) {
          await this.s.putBlob(`history/${col}/${c.after.id}/${String(c.after.rev).padStart(6, '0')}.json`, new TextEncoder().encode(JSON.stringify(c.after)), 'application/json');
        }
        return changed;
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e;
      }
    }
    throw new HttpError(503, 'The server is busy saving other changes. Please retry.');
  }

  async history(col, id) {
    const keys = await this.s.list(`history/${col}/${id}/`);
    const out = [];
    for (const k of keys) {
      const b = await this.s.getBlob(k);
      if (b) out.push(JSON.parse(new TextDecoder().decode(b.bytes)));
    }
    return out;
  }

  // ----- Private files (photos, source workbook, evidence) -----
  async putFile(bytes, meta) {
    const sha = await sha256Hex(bytes);
    const files = await this.all('files');
    const existing = Object.values(files).find((f) => f.sha256 === sha && f.purpose === meta.purpose);
    if (existing) return { file: existing, duplicate: true };
    const id = 'file_' + sha.slice(0, 24);
    await this.s.putBlob(`files/${id}`, bytes, meta.contentType || 'application/octet-stream');
    const { after } = await this.save('files', { id, sha256: sha, size: bytes.length, ...meta }, { actorId: meta.uploadedBy });
    return { file: after, duplicate: false };
  }
  async getFileBytes(id) {
    return this.s.getBlob(`files/${id}`);
  }
}

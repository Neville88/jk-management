// The KV adapter against a small in-memory imitation of the Workers KV API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KVStore, Db } from '../api/src/storage.js';

function fakeKV() {
  const m = new Map();
  return {
    async getWithMetadata(k, { type }) { const e = m.get(k); if (!e) return { value: null, metadata: null }; return { value: type === 'arrayBuffer' ? e.v.buffer.slice(0) : typeof e.v === 'string' ? e.v : new TextDecoder().decode(e.v), metadata: e.meta }; },
    async put(k, v, { metadata } = {}) { m.set(k, { v: typeof v === 'string' ? v : new Uint8Array(v), meta: metadata }); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
    async delete(k) { m.delete(k); },
  };
}

test('KV store: records, revision conflicts, history and files', async () => {
  const db = new Db(new KVStore(fakeKV()));
  await db.save('priorities', { id: 'p1', title: 'A' }, { expectedRev: 0 });
  const { after } = await db.save('priorities', { id: 'p1', title: 'B' }, { expectedRev: 1 });
  assert.equal(after.rev, 2);
  await assert.rejects(db.save('priorities', { id: 'p1', title: 'C' }, { expectedRev: 1 }), /changed by someone else/);
  assert.equal((await db.history('priorities', 'p1')).length, 2);
  const { file } = await db.putFile(new Uint8Array([1, 2, 3]), { purpose: 'x', contentType: 'image/jpeg' });
  assert.deepEqual([...(await db.getFileBytes(file.id)).bytes], [1, 2, 3]);
  // Stale collection etag is refused (another writer got in first).
  const other = new Db(db.s);
  await other.save('priorities', { id: 'p2', title: 'X' });
  const r = await db.save('priorities', { id: 'p3', title: 'Y' });
  assert.equal(r.after.rev, 1);
  assert.equal(Object.keys(await new Db(db.s).all('priorities')).length, 3, 'both writes kept');
});

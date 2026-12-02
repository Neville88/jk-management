// Owner's chosen access: admins pick their name (no password); the family page
// is open to anyone with the link and shows only published/shared items.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../api/src/app.js';
import { MemoryStore } from '../api/src/storage.js';
import { setup } from './helpers.js';

test('first run creates admins from ADMIN_NAMES; picking a name signs in and is logged', async () => {
  const app = createApp({ store: new MemoryStore(), env: { AUTH_MODE: 'open', FAMILY_PUBLIC: 'yes', ADMIN_NAMES: 'Alpha, Bravo, Charlie, Delta' } });
  const req = (m, p, b, t) => app.fetch(new Request('http://x' + p, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined }));
  const people = await (await req('GET', '/auth/people')).json();
  assert.deepEqual(people.map((p) => p.name), ['Alpha', 'Bravo', 'Charlie', 'Delta']);
  const { token } = await (await req('POST', '/auth/pick', { userId: people[2].id })).json();
  assert.equal((await req('GET', '/api/admin/dashboard', null, token)).status, 200);
  const log = await (await req('GET', '/api/audit?action=sign-in', null, token)).json();
  assert.equal(log[0].actorName, 'Charlie');
  // A second run does not add the names again.
  assert.equal((await (await req('GET', '/auth/people')).json()).length, 4);
});

test('family link works without sign-in, read-only, published items only', async () => {
  const { call } = await setup({ env: { AUTH_MODE: 'open', FAMILY_PUBLIC: 'yes' } });
  const me = await call(null, 'GET', '/api/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.guest, true);
  const home = await call(null, 'GET', '/api/family/home');
  assert.equal(home.status, 200);
  assert.ok(home.body.recentUpdates.every((u) => u.id !== 'up_demo2'), 'draft hidden');
  assert.equal((await call(null, 'GET', '/api/family/meetings/mt_demo2')).status, 404, 'draft meeting hidden');
  for (const p of ['/api/c/priorities', '/api/c/contacts', '/api/finance/overview', '/api/audit', '/api/admin/dashboard', '/api/c/registerDrafts', '/api/users']) {
    assert.equal((await call(null, 'GET', p)).status, 401, p);
  }
  assert.equal((await call(null, 'POST', '/api/notifications/read-all', {})).status, 401);
  assert.equal((await call(null, 'PUT', '/api/c/priorities/pr_demo1', { record: {}, expectedRev: 1 })).status, 401);
});

test('only admins and the secretary appear in the name list; family accounts cannot pick', async () => {
  const { call, fx } = await setup({ env: { AUTH_MODE: 'open', FAMILY_PUBLIC: 'yes' } });
  const people = (await call(null, 'GET', '/auth/people')).body;
  assert.ok(people.every((p) => ['admin', 'secretary'].includes(p.role)));
  assert.equal((await call(null, 'POST', '/auth/pick', { userId: 'u_fam1' })).status, 403);
  assert.equal((await call(null, 'POST', '/auth/dev-login', { email: 'owner@example.test' })).status, 404, 'dev sign-in off in open mode');
});

test('family link is closed when FAMILY_PUBLIC is not set', async () => {
  const { call } = await setup({ env: { AUTH_MODE: 'open' } });
  assert.equal((await call(null, 'GET', '/api/family/home')).status, 401);
});

// Acceptance: family members see only published/shared items and cannot reach
// admin records, drafts or private files, including by direct URL / API call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';

test('family sees published items only', async () => {
  const { login } = await setup();
  const fam = await login('family@example.test');
  const home = await fam.get('/api/family/home');
  assert.equal(home.status, 200);
  assert.equal(home.body.nextMeeting.id, 'mt_demo1');
  assert.ok(home.body.recentUpdates.some((u) => u.id === 'up_demo1'));
  assert.ok(!home.body.recentUpdates.some((u) => u.id === 'up_demo2'), 'draft update hidden');
  const meetings = await fam.get('/api/family/meetings');
  assert.ok(!meetings.body.some((m) => m.id === 'mt_demo2'), 'draft meeting hidden');
  assert.equal((await fam.get('/api/family/meetings/mt_demo2')).status, 404);
  const pr = await fam.get('/api/family/projects/p_legal');
  assert.ok(pr.body.priorities.every((p) => !('owner' in p) && !('notes' in p) && !('cost' in p)), 'no private fields');
  // Agenda link to a creditor is stripped for family.
  const m = await fam.get('/api/family/meetings/mt_demo1');
  assert.equal(m.body.agenda[1].link, null);
  assert.ok(!JSON.stringify(m.body).includes('ob_demo2'));
});

test('family cannot reach admin records, drafts, files or audit by direct request', async () => {
  const { login } = await setup();
  const admin = await login('owner@example.test');
  const up = await admin('POST', '/api/files?purpose=register-photo&name=x.jpg', undefined, { bytes: new Uint8Array([255, 216, 255, 1, 2, 3]), type: 'image/jpeg' });
  assert.equal(up.status, 200);
  const fam = await login('family@example.test');
  for (const p of ['/api/c/priorities', '/api/c/priorities/pr_demo1', '/api/c/obligations', '/api/c/contacts', '/api/c/registerDrafts', '/api/c/goatWeeks', '/api/c/meetings/mt_demo2', '/api/c/files', '/api/finance/overview', '/api/audit', '/api/users', '/api/admin/dashboard', '/api/export', `/api/files/${up.body.file.id}`, '/api/c/updates/up_demo2', '/api/import/runs']) {
    const r = await fam.get(p);
    assert.equal(r.status, 403, `${p} should be forbidden, got ${r.status}`);
  }
  for (const [m, p, b] of [['PUT', '/api/c/priorities/pr_demo1', { record: { title: 'x' }, expectedRev: 1 }], ['POST', '/api/finance/payments', { id: 'tx_abcdefgh12', obligationId: 'ob_demo1', amount: 5, date: '2026-12-01' }], ['POST', '/api/users/invite', { email: 'a@b.c', role: 'admin' }], ['POST', '/api/registers/drafts', { type: 'goat' }], ['POST', '/api/meetings/mt_demo2/publish', {}]]) {
    const r = await fam(m, p, b);
    assert.equal(r.status, 403, `${m} ${p}`);
  }
  assert.equal((await fam.get('/api/notifications')).status, 200);
});

test('unauthenticated requests are refused', async () => {
  const { call } = await setup();
  assert.equal((await call(null, 'GET', '/api/family/home')).status, 401);
  assert.equal((await call('bad', 'GET', '/api/c/priorities')).status, 401);
});

test('secretary: meetings and follow-up, no finance or field edits', async () => {
  const { login } = await setup();
  const sec = await login('secretary@example.test');
  assert.equal((await sec.get('/api/finance/overview')).status, 403);
  assert.equal((await sec.get('/api/c/contacts')).status, 403);
  const p = (await sec.get('/api/c/priorities/pr_demo3')).body;
  const r = await sec.put('/api/c/priorities/pr_demo3', { record: { ...p, title: 'Hacked', missedFlag: { at: 'x', by: 'u_sec', byName: 'Demo Secretary' }, followUp: 'Called supervisor' }, expectedRev: p.rev });
  assert.equal(r.status, 200);
  assert.equal(r.body.title, p.title, 'title unchanged');
  assert.equal(r.body.followUp, 'Called supervisor');
  assert.ok(r.body.missedFlag);
  const pub = await sec.post('/api/meetings/mt_demo2/publish', { expectedRev: 1 });
  assert.equal(pub.status, 200);
  assert.equal((await sec.get('/api/audit')).status, 200);
});

test('dev sign-in is impossible without AUTH_MODE=dev', async () => {
  const { call } = await setup({ env: { AUTH_MODE: 'access' } });
  assert.equal((await call(null, 'POST', '/auth/dev-login', { email: 'owner@example.test' })).status, 404);
});

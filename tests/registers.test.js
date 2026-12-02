import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';
import { parseCount, validateGoat, blankGoat, validateCoffee, blankCoffee, coffeeMonthRecords } from '../api/src/domain/registers.js';

const jpeg = (n) => ({ bytes: new Uint8Array([255, 216, 255, n, n + 1, n + 2]), type: 'image/jpeg' });

async function photoDraft(a, type, n, extra = {}) {
  const f = (await a('POST', '/api/files?purpose=register-photo&name=s.jpg', undefined, jpeg(n))).body.file;
  return a.post('/api/registers/drafts', { type, fileIds: [{ id: f.id, kind: 'original' }], clientId: 'cl' + n + type, ...extra });
}

test('blank vs NIL vs number', () => {
  assert.equal(parseCount('').kind, 'blank');
  assert.equal(parseCount('NIL').kind, 'nil');
  assert.equal(parseCount('tewali').n, 0);
  assert.equal(parseCount('3').n, 3);
  assert.equal(parseCount('3?').kind, 'invalid');
});

test('goat checks flag inconsistencies but keep recorded values', () => {
  const g = blankGoat();
  Object.assign(g, { herdOwner: 'kiwanuka', openingStock: '10', weekNumber: '5', year: '2026', caretaker: 'X' });
  g.days[0] = { ...g.days[0], morning: '10', evening: '9', deaths: '1', deathIds: '' };
  g.summary.closing = '12';
  const { issues, calc } = validateGoat(g);
  assert.equal(calc.closing, 9);
  assert.ok(issues.some((i) => i.path === 'days.0.deathIds' && /1 recorded but 0/.test(i.msg)));
  assert.ok(issues.some((i) => i.path === 'summary.closing' && /Recorded closing stock 12; calculated 9/.test(i.msg)));
  assert.equal(g.summary.closing, '12');
});

test('goat photo -> draft -> review -> publish; nothing visible before; duplicates resolved deliberately', async () => {
  const { login } = await setup();
  const a = await login('admin@example.test');
  const fam = await login('family@example.test');
  const before = (await fam.get('/api/family/registers')).body.goat.length;
  const r = await photoDraft(a, 'goat', 1, { blurry: true });
  assert.equal(r.status, 200);
  // Same photo again -> same draft, not a second one.
  const again = await photoDraft(a, 'goat', 1);
  assert.equal(again.body.draft.id, r.body.draft.id);
  let d = (await a.post(`/api/registers/drafts/${r.body.draft.id}/extract`)).body;
  assert.equal(d.extraction.status, 'ok');
  assert.ok(Object.values(d.extraction.confidence).every((c) => c <= 0.35), 'blurry photo: all low confidence');
  assert.equal((await fam.get('/api/family/registers')).body.goat.length, before, 'draft not visible');
  // Publishing without reviewing every section is refused.
  let p = await a.post(`/api/registers/drafts/${d.id}/publish`, { expectedRev: d.rev, confirm: true, ackWarnings: true });
  assert.equal(p.status, 422);
  // Correct a value, mark sections reviewed, save.
  d.data.days[5].moveIds = 'K-20'; d.data.days[5].moveType = 'sale';
  d.data.verifier = { name: 'Demo Verifier', signature: 'present', date: '2026-11-29' };
  d = (await a.put(`/api/c/registerDrafts/${d.id}`, { record: { ...d, reviewed: { header: true, days: true, summary: true, verification: true } }, expectedRev: d.rev })).body;
  // Concurrent edit on the draft is detected.
  assert.equal((await a.put(`/api/c/registerDrafts/${d.id}`, { record: d, expectedRev: d.rev - 1 })).status, 409);
  p = await a.post(`/api/registers/drafts/${d.id}/publish`, { expectedRev: d.rev, confirm: true, shareWithFamily: true });
  assert.equal(p.status, 422, 'warnings must be acknowledged');
  p = await a.post(`/api/registers/drafts/${d.id}/publish`, { expectedRev: d.rev, confirm: true, ackWarnings: true, shareWithFamily: true });
  assert.equal(p.status, 200);
  // Retry of the same publish does not create a second copy.
  const retry = await a.post(`/api/registers/drafts/${d.id}/publish`, { expectedRev: d.rev, confirm: true, ackWarnings: true });
  assert.equal(retry.body.already, true);
  const goats = (await fam.get('/api/family/registers')).body.goat;
  assert.equal(goats.length, before + 1);
  assert.ok(!JSON.stringify(goats).includes('K-20') && !JSON.stringify(goats).includes('Demo Caretaker'), 'no IDs or names to family');
  // Second sheet for the same herd/week -> must choose correction.
  const r2 = await photoDraft(a, 'goat', 7);
  let d2 = (await a.post(`/api/registers/drafts/${r2.body.draft.id}/extract`)).body;
  d2 = (await a.put(`/api/c/registerDrafts/${d2.id}`, { record: { ...d2, reviewed: { header: true, days: true, summary: true, verification: true } }, expectedRev: d2.rev })).body;
  const dup = await a.post(`/api/registers/drafts/${d2.id}/publish`, { expectedRev: d2.rev, confirm: true, ackWarnings: true });
  assert.equal(dup.status, 409);
  assert.ok(dup.body.duplicate);
  const published = (await a.get(`/api/c/goatWeeks/${dup.body.duplicate.id}`)).body;
  assert.equal(published.sourceDraftId, d.id, 'existing version preserved until correction confirmed');
  const corr = await a.post(`/api/registers/drafts/${d2.id}/publish`, { expectedRev: d2.rev, confirm: true, ackWarnings: true, resolution: 'correction', correctionReason: 'Re-photographed sheet' });
  assert.equal(corr.status, 200);
  const cur = (await a.get(`/api/c/goatWeeks/${dup.body.duplicate.id}`)).body;
  assert.equal(cur.corrections.length, 1);
  assert.equal((await a.get(`/api/c/goatWeeks/${cur.id}/history`)).body.length, 2, 'previous version kept');
  const log = (await a.get('/api/audit?collection=goatWeeks')).body;
  assert.deepEqual(log.map((e) => e.action).sort(), ['register-correction', 'register-publish']);
  assert.ok(log.every((e) => e.actorEmail === 'admin@example.test'));
});

test('coffee two-month sheet splits into two months; unused rows allowed', async () => {
  const { login } = await setup();
  const a = await login('owner@example.test');
  const r = await photoDraft(a, 'coffee', 3);
  let d = (await a.post(`/api/registers/drafts/${r.body.draft.id}/extract`)).body;
  assert.equal(d.data.sections[1].rows.filter((x) => Object.values(x).some((v) => v)).length, 1, 'December has one used row');
  const v = validateCoffee(d.data);
  assert.ok(v.issues.some((i) => i.path === 'sections.0.rows.3.pestDate'), 'pesticide date missing flagged');
  d.data.sections[0].rows[3].pestDate = '2026-11-30';
  d = (await a.put(`/api/c/registerDrafts/${d.id}`, { record: { ...d, reviewed: { header: true, section0: true, section1: true } }, expectedRev: d.rev })).body;
  const p = await a.post(`/api/registers/drafts/${d.id}/publish`, { expectedRev: d.rev, confirm: true, ackWarnings: true, shareWithFamily: true });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.equal(p.body.published.length, 2);
  const months = (await a.get('/api/c/coffeeMonths')).body.filter((m) => m.plot === 'Demo Block A' && m.year === 2026).map((m) => m.month).sort();
  assert.deepEqual(months, [10, 11, 12]);
  const dec = (await a.get('/api/c/coffeeMonths')).body.find((m) => m.month === 12);
  assert.equal(dec.rows[0].checkDate, '2026-12-05');
  assert.equal(dec.rows[1].checkDate, '', 'unused row stays blank');
});

test('coffee: date outside its month stays in its section, flagged', () => {
  const c = blankCoffee();
  c.plot = 'P';
  c.sections[0] = { month: '11', year: '2026', rows: c.sections[0].rows };
  c.sections[0].rows[0] = { ...c.sections[0].rows[0], checkDate: '2026-12-05', total: '10', healthy: '10', diseased: 'NIL' };
  const { issues } = validateCoffee(c);
  assert.ok(issues.some((i) => /not in November 2026/.test(i.msg)));
  assert.equal(coffeeMonthRecords(c)[0].month, 11);
});

test('manual entry and OCR-unavailable mode keep working', async () => {
  const { login } = await setup({ env: { OCR_PROVIDER: 'none' } });
  const a = await login('owner@example.test');
  const r = await photoDraft(a, 'goat', 9);
  const d = (await a.post(`/api/registers/drafts/${r.body.draft.id}/extract`)).body;
  assert.equal(d.extraction.status, 'unavailable');
  assert.equal(d.data.herdOwner, '', 'no fabricated values');
  const m = await a.post('/api/registers/drafts', { type: 'coffee', clientId: 'manual1' });
  assert.equal(m.body.draft.source, 'manual');
});

test('missing-goat incident notifies admins immediately, once', async () => {
  const { login } = await setup();
  const a = await login('admin@example.test');
  const body = { id: 'inc_test000001', type: 'missing', herdOwner: 'kalinda', count: '2', ids: 'K-1, K-2', description: 'Not in paddock' };
  assert.equal((await a.post('/api/registers/incidents', body)).status, 200);
  assert.equal((await a.post('/api/registers/incidents', body)).body.duplicate, true);
  const o = await login('owner@example.test');
  assert.equal((await o.get('/api/notifications')).body.filter((n) => n.kind === 'incident').length, 1);
  const fam = await login('family@example.test');
  assert.equal((await fam.get('/api/notifications')).body.filter((n) => n.kind === 'incident').length, 0);
});

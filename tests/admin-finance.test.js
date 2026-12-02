import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';
import { obligationStatus } from '../api/src/domain/finance.js';

test('dashboard shows overdue work and upcoming/overdue payments', async () => {
  const { login } = await setup();
  const a = await login('owner@example.test');
  const d = (await a.get('/api/admin/dashboard')).body;
  assert.ok(d.overdue.some((p) => p.id === 'pr_demo3'));
  assert.ok(d.payments.overdue.some((o) => o.id === 'ob_demo2'));
  assert.ok(d.payments.dueSoon.some((o) => o.id === 'ob_demo1'));
  assert.ok(d.urgent[0].urgency === 'critical');
  assert.equal(d.cashSnapshots[0].id, 'cs_demo1');
});

test('partial payment gives correct balance; retry does not double-pay', async () => {
  const { login } = await setup();
  const a = await login('owner@example.test');
  // ob_demo8: 1,200,000 owed for tyres; linked task pr_demo6 is already done.
  const pay = { id: 'tx_test00000001', obligationId: 'ob_demo8', amount: '450,000', date: '2026-12-02', reference: 'MM-1' };
  const r1 = await a.post('/api/finance/payments', pay);
  assert.equal(r1.status, 200);
  assert.equal(r1.body.obligationStatus.balance, 750000);
  assert.equal(r1.body.obligationStatus.status, 'Part-paid');
  const r2 = await a.post('/api/finance/payments', pay);
  assert.equal(r2.body.duplicate, true);
  const ov = (await a.get('/api/finance/overview')).body;
  const ob = ov.obligations.find((o) => o.id === 'ob_demo8');
  assert.equal(ob.st.balance, 750000);
  assert.equal(ov.transactions.filter((t) => t.obligationId === 'ob_demo8').length, 1);
  // Task completed, obligation still visible and open.
  const pr = (await a.get('/api/c/priorities/pr_demo6')).body;
  assert.equal(pr.status, 'done');
  assert.ok(ob.st.open);
  // Audit has actor and server time.
  const log = (await a.get('/api/audit?action=payment-record')).body;
  assert.equal(log[0].actorEmail, 'owner@example.test');
  assert.equal(log[0].at, '2026-12-02T06:00:00.000Z');
  assert.ok(log[0].changes.some((c) => c.field === 'balance' && c.to === '750000'));
});

test('forecast cannot be paid until confirmed', async () => {
  const { login } = await setup();
  const a = await login('owner@example.test');
  const r = await a.post('/api/finance/payments', { id: 'tx_test00000002', obligationId: 'ob_demo6', amount: 100, date: '2026-12-02' });
  assert.equal(r.status, 422);
  const ob = (await a.get('/api/c/obligations/ob_demo6')).body;
  const c = await a.post('/api/finance/obligations/ob_demo6/confirm', { amountOwed: '800000', dueDate: '2026-12-20', expectedRev: ob.rev });
  assert.equal(c.status, 200);
  assert.equal((await a.post('/api/finance/payments', { id: 'tx_test00000003', obligationId: 'ob_demo6', amount: 100, date: '2026-12-02' })).status, 200);
});

test('imported cleared amount reconciles with later itemised payments', () => {
  const ob = { id: 'o', amountOwed: 457000, importedPaidToDate: { amount: 450000 } };
  let s = obligationStatus(ob, [], '2026-12-02');
  assert.equal(s.balance, 7000);
  s = obligationStatus(ob, [{ obligationId: 'o', amount: 200000, itemizesImported: true }], '2026-12-02');
  assert.equal(s.balance, 7000, 'itemising does not change balance');
  s = obligationStatus(ob, [{ obligationId: 'o', amount: 200000, itemizesImported: true }, { obligationId: 'o', amount: 7000 }], '2026-12-02');
  assert.equal(s.balance, 0);
  assert.equal(s.status, 'Paid');
});

test('month-only due date is not treated as a day', () => {
  const s = obligationStatus({ id: 'o', amountOwed: 410000, dueMonth: '2027-01' }, [], '2027-01-27');
  assert.equal(s.overdue, false);
  assert.equal(s.due.precision, 'month');
});

test('concurrent edits are detected', async () => {
  const { login } = await setup();
  const a = await login('owner@example.test');
  const b = await login('admin@example.test');
  const p = (await a.get('/api/c/priorities/pr_demo4')).body;
  assert.equal((await a.put('/api/c/priorities/pr_demo4', { record: { ...p, owner: 'A' }, expectedRev: p.rev })).status, 200);
  const r = await b.put('/api/c/priorities/pr_demo4', { record: { ...p, owner: 'B' }, expectedRev: p.rev });
  assert.equal(r.status, 409);
  assert.equal(r.body.current.owner, 'A');
});

test('meeting: create agenda, publish, family sees it, agenda change flagged', async () => {
  const { login } = await setup();
  const a = await login('owner@example.test');
  const m = { id: 'mt_test1', title: 'Test meeting', startsAt: '2026-12-10T16:00:00.000Z', callInfo: 'WhatsApp group call', status: 'draft', agenda: [{ id: 'a1', text: 'Letters of administration', linkType: 'priority', linkId: 'pr_demo1' }], decisions: [], actions: [] };
  const s = await a.put('/api/c/meetings/mt_test1', { record: m, expectedRev: 0 });
  assert.equal(s.status, 200);
  const fam = await login('family@example.test');
  assert.equal((await fam.get('/api/family/meetings/mt_test1')).status, 404);
  assert.equal((await a.post('/api/meetings/mt_test1/publish', { expectedRev: 1, notify: true })).status, 200);
  const fm = (await fam.get('/api/family/meetings/mt_test1')).body;
  assert.equal(fm.agenda[0].link.id, 'pr_demo1');
  const notes = (await fam.get('/api/notifications')).body;
  assert.ok(notes.some((n) => n.title.includes('Test meeting')));
  const cur = (await a.get('/api/c/meetings/mt_test1')).body;
  await a.put('/api/c/meetings/mt_test1', { record: { ...cur, agenda: [...cur.agenda, { id: 'a2', text: 'New item' }] }, expectedRev: cur.rev });
  assert.ok((await fam.get('/api/family/meetings/mt_test1')).body.agendaChangedAt);
});

test('reminders: delivered once even if the job retries', async () => {
  const { login, app, clock } = await setup(); // fixture meeting: 2026-12-08 19:00 EAT, reminder 1 day before at 08:00
  clock.t = new Date('2026-12-07T06:00:00Z'); // 09:00 EAT on 7 Dec
  const a = await login('owner@example.test');
  const r1 = await a.post('/api/reminders/run');
  const r2 = await app.scheduled('reminders');
  const fam = await login('family@example.test');
  const n = (await fam.get('/api/notifications')).body.filter((x) => x.kind === 'reminder');
  assert.equal(n.length, 1, 'family gets exactly one meeting reminder');
  assert.equal(r2.sent, 0);
  // Creditor reminders never go to family.
  assert.ok(!(await fam.get('/api/notifications')).body.some((x) => x.link.includes('finance')));
});

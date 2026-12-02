import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { setup } from './helpers.js';
import { readWorkbook } from '../api/src/import/xlsx.js';
import { mapWorkbook } from '../api/src/import/workbook-map.js';

// A small FICTIONAL workbook in the parsed shape, same layout as the real one.
function cell(ref, value, extra = {}) {
  return [ref, { ref, row: +ref.match(/\d+/)[0], col: ref.match(/[A-Z]+/)[0], value, type: typeof value === 'number' ? 'n' : 's', formula: null, bold: false, font: null, fill: null, ...extra }];
}
function sheet(name, cells) {
  const c = Object.fromEntries(cells);
  return { name, cells: c, maxRow: Math.max(...Object.values(c).map((x) => x.row)) };
}
export function fictionalWorkbook() {
  return {
    sheets: [
      sheet('Budget', [
        cell('B3', 'Available cash as of 1 /11/ 2026'), cell('C3', 5000000),
        cell('B5', 'Masindi Kitinwa', { bold: true }), cell('D5', 'Due by', { bold: true }), cell('E5', 'Cleared', { bold: true }),
        cell('B6', 'Demo Landlord (Land lord)'), cell('C6', 300000), cell('D6', '2026-12-15', { type: 'd', fmt: 'd-mmm' }),
        cell('B7', 'Demo Pump'), cell('C7', 100000), cell('E7', 90000),
        cell('B8', 'Upcoming demo weeding'), cell('C8', 800000), cell('F8', 'Which blocks?'),
        cell('B9', 'Total', { bold: true }), cell('C9', 1200000, { formula: 'SUM(C6:C8)' }),
      ]),
      sheet('Creditors ', [
        cell('A2', 'Masindi Kitinwa', { bold: true }), cell('B2', 'Outstanding', { bold: true }), cell('C2', 'Notes', { bold: true }),
        cell('A3', 'Demo Landlord (Land lord)'), cell('B3', 300000), cell('C3', '2026-12-15', { type: 'd', fmt: 'd-mmm' }),
        cell('A4', 'Demo Roomlord'), cell('B4', 200000), cell('C4', '2027-01-01', { type: 'd', fmt: 'mmm-yy' }),
        cell('A5', 'Upcoming demo weeding'), cell('B5', 800000),
        cell('A6', 'Demo guard'), cell('B6', '?'),
        cell('A7', 'Total', { bold: true }), cell('B7', 1300000, { formula: 'SUM(B3:B6)' }),
      ]),
      sheet('Priority list one off costs', [
        cell('A2', 'Type of exepense', { bold: true }), cell('C2', 'Estimated Cost', { bold: true }), cell('D2', 'Notes', { bold: true }),
        cell('A3', 'Legal ', { bold: true }), cell('B3', 'Letters of admin'),
        cell('B4', 'Collect demo title'), cell('C4', 'n/a'), cell('D4', 'Account balance; 1.5M as of 10/11/26'),
        cell('A6', 'Milk track', { bold: true }), cell('B6', 'Demo tyre (priority)'), cell('C6', 400000),
      ]),
    ],
  };
}

test('mapping keeps unknowns, month-only dates, forecasts and separate financial notes', async () => {
  const m = await mapWorkbook(fictionalWorkbook());
  assert.deepEqual(m.missingTabs, ['Inventory', 'Contact list']);
  assert.ok(m.tabs.find((t) => t.expected === 'Creditors').trimmedMatch);
  const obs = m.records.filter((r) => r.collection === 'obligations').map((r) => r.data);
  const room = obs.find((o) => o.description === 'Demo Roomlord');
  assert.equal(room.dueDate, null, 'Jan-27 is not a day');
  assert.equal(room.dueMonth, '2027-01');
  assert.equal(room.dueText, 'Jan-27');
  assert.equal(obs.find((o) => o.description === 'Demo guard').amountOwed, null);
  assert.equal(obs.find((o) => o.description === 'Demo guard').amountStatus, 'unknown');
  const weed = obs.find((o) => o.description === 'Upcoming demo weeding');
  assert.equal(weed.kind, 'forecast');
  assert.equal(weed.confirmed, false);
  // Blank cleared cell is NOT treated as cleared.
  const landlordLine = m.records.find((r) => r.collection === 'budgetLines' && r.data.description.startsWith('Demo Landlord')).data;
  assert.equal(landlordLine.clearedInSource, null);
  // Cleared differs from cost -> review item.
  assert.ok(m.reviewItems.some((r) => r.kind === 'discrepancy' && r.title.includes('Demo Pump')));
  // Account balance is a separate dated fact, not part of the task.
  const snap = m.records.find((r) => r.collection === 'cashSnapshots' && r.data.relatedPriorityId);
  assert.equal(snap.data.amount, 1500000);
  assert.equal(snap.data.date, '2026-11-10');
  const title = m.records.find((r) => r.collection === 'priorities' && r.data.title === 'Collect demo title').data;
  assert.ok(!title.notes.includes('balance'));
  assert.equal(m.records.find((r) => r.data.title === 'Letters of admin').data.urgency, 'critical');
  assert.ok(m.totals.every((t) => t.match), 'totals reconcile');
  assert.ok(m.reviewItems.some((r) => r.kind === 'link' && r.title.includes('Demo Landlord')));
});

test('import is idempotent and links do not double count', async () => {
  const { login } = await setup();
  const a = await login('owner@example.test');
  const wb = fictionalWorkbook();
  const p1 = (await a.post('/api/import/preview', { workbook: wb })).body;
  assert.ok(p1.counts.new > 0);
  const c1 = await a.post('/api/import/commit', { workbook: wb, previewHash: p1.previewHash });
  assert.equal(c1.status, 200);
  const before = (await a.get('/api/finance/overview')).body;
  const p2 = (await a.post('/api/import/preview', { workbook: wb })).body;
  assert.equal(p2.counts.new || 0, 0);
  assert.equal(p2.counts.changed || 0, 0);
  // Stale preview hash is refused.
  assert.equal((await a.post('/api/import/commit', { workbook: wb, previewHash: 'stale' })).status, 409);
  // Confirm a Budget/Creditors link: outstanding must not change.
  const rv = (await a.get('/api/c/reviewItems')).body.find((r) => r.kind === 'link' && r.title.includes('Demo Landlord'));
  assert.equal((await a.post(`/api/review/${rv.id}/resolve`, { decision: 'same', expectedRev: rv.rev })).status, 200);
  const after = (await a.get('/api/finance/overview')).body;
  const sum = (d) => d.obligations.filter((o) => o.st.balance > 0 && o.st.open).reduce((s, o) => s + o.st.balance, 0);
  assert.equal(sum(after), sum(before));
  const landlord = after.obligations.find((o) => o.description === 'Demo Landlord (Land lord)' && o.source.sheet === 'Creditors ');
  assert.ok(landlord.budgetLineId);
  // Editing in-app then changing the source: app version kept, review raised.
  const ob = (await a.get(`/api/c/obligations/${landlord.id}`)).body;
  await a.put(`/api/c/obligations/${ob.id}`, { record: { ...ob, followUp: 'Called' }, expectedRev: ob.rev });
  const wb2 = fictionalWorkbook();
  wb2.sheets[1].cells.B3.value = 350000;
  const p3 = (await a.post('/api/import/preview', { workbook: wb2 })).body;
  assert.ok(p3.rows.some((r) => r.id === ob.id && r.status === 'conflict'));
  await a.post('/api/import/commit', { workbook: wb2, previewHash: p3.previewHash });
  assert.equal((await a.get(`/api/c/obligations/${ob.id}`)).body.amountOwed, 300000);
  assert.ok((await a.get('/api/c/reviewItems')).body.some((r) => r.kind === 'conflict'));
});

const REAL = new URL('../Post -funeral budget reconcilliation.xlsx', import.meta.url);
const hasReal = await access(REAL).then(() => true, () => false);

test('real workbook (local only): all tabs, totals reconcile, key ambiguities flagged', { skip: !hasReal && 'real workbook not present (kept out of git)' }, async () => {
  const wb = await readWorkbook(await readFile(REAL));
  const m = await mapWorkbook(wb);
  assert.equal(m.missingTabs.length, 0);
  assert.ok(m.totals.length === 3 && m.totals.every((t) => t.match));
  const t = (s) => m.reviewItems.some((r) => r.title.includes(s));
  assert.ok(t('Month-only due date'));
  assert.ok(t('equals the sum of 3 priority items'), 'milk truck scope flagged');
  assert.ok(t('Different amounts for "Proposed milk truck repairs'));
  assert.ok(t('Forecast, not yet a payable: Upcoming sugarcane weeding'));
  assert.ok(m.reviewItems.some((r) => r.kind === 'link' && /Grave finishing/i.test(r.title)));
  // Budget vs Creditors rows that agree on amount and due date (three landlord/wage rows in the source).
  assert.ok(m.reviewItems.filter((r) => r.kind === 'link' && r.link.relation === 'budget-obligation' && /Amounts match\. Due dates match/.test(r.detail)).length >= 3);
  const snaps = m.records.filter((r) => r.collection === 'cashSnapshots').map((r) => r.data.date).sort();
  assert.deepEqual(snaps, ['2026-11-15', '2026-11-19']);
  const { login } = await setup();
  const a = await login('owner@example.test');
  const p1 = (await a.post('/api/import/preview', { workbook: wb })).body;
  await a.post('/api/import/commit', { workbook: wb, previewHash: p1.previewHash });
  const p2 = (await a.post('/api/import/preview', { workbook: wb })).body;
  assert.equal((p2.counts.new || 0) + (p2.counts.changed || 0), 0, 're-import writes nothing');
  const fam = await login('family@example.test');
  const fh = JSON.stringify((await fam.get('/api/family/home')).body) + JSON.stringify(await Promise.all(['p_legal', 'p_kitinwa', 'p_milktruck'].map(async (id) => (await fam.get('/api/family/projects/' + id)).body)));
  const importedIds = m.records.filter((r) => r.collection !== 'projects').map((r) => r.data.id);
  assert.ok(importedIds.every((id) => !fh.includes(id)), 'imported records are not visible to family until shared');
});

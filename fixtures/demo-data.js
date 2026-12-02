// FICTIONAL demo data for development, tests and the public GitHub Pages demo.
// Every person, amount, phone number and event here is made up. Real records
// are only ever loaded through the admin workbook import into private storage.

import { SEED_PROJECTS } from '../api/src/domain/projects.js';
import { blankGoat, blankCoffee, goatCalc, coffeeMonthRecords } from '../api/src/domain/registers.js';
import { stableId, todayKampala, addDays, kampalaToIso } from '../api/src/util.js';

export async function buildFixtures(now = new Date()) {
  const t = todayKampala(now);
  const d = (n) => addDays(t, n);
  const at = new Date(now.getTime() - 86400000).toISOString();
  const base = (id, extra = {}) => ({ id, rev: 1, createdAt: at, createdBy: 'u_owner', updatedAt: at, updatedBy: 'u_owner', ...extra });

  const users = [
    base('u_owner', { email: 'owner@example.test', name: 'Demo Owner (Admin)', role: 'admin', manageUsers: true, status: 'active' }),
    base('u_admin2', { email: 'admin@example.test', name: 'Demo Farm Admin', role: 'admin', manageUsers: false, status: 'active' }),
    base('u_sec', { email: 'secretary@example.test', name: 'Demo Secretary', role: 'secretary', status: 'active' }),
    base('u_fam1', { email: 'family@example.test', name: 'Demo Family Member', role: 'family', status: 'active' }),
    base('u_fam2', { email: 'family2@example.test', name: 'Demo Cousin', role: 'family', status: 'invited' }),
  ];

  const projects = SEED_PROJECTS.map((p) => base(p.id, { ...p, familyDescription: '' }));

  const pr = (id, o) => base(id, { owner: '', status: 'open', urgency: 'unset', dueDate: null, dueText: '', notes: '', cost: { kind: 'unknown', amount: null, text: '' }, familyVisible: false, sort: 0, ...o });
  const priorities = [
    pr('pr_demo1', { projectId: 'p_legal', title: 'Obtain letters of administration (demo)', urgency: 'critical', owner: 'Demo Owner', status: 'in_progress', dueDate: d(20), notes: 'Demo: highest-priority legal action.', familyVisible: true, familySummary: 'The lawyer is preparing the application.', sort: 1 }),
    pr('pr_demo2', { projectId: 'p_legal', title: 'Collect demo title deed from Demo Bank', urgency: 'high', cost: { kind: 'none', amount: null, text: '' }, sort: 2, familyVisible: true, familySummary: 'Waiting for the bank appointment.' }),
    pr('pr_demo3', { projectId: 'p_kitinwa', title: 'Weed demo block A and open fire lines', urgency: 'high', owner: 'Demo Supervisor', dueDate: d(-3), cost: { kind: 'amount', amount: 900000, text: '' }, sort: 3, familyVisible: true }),
    pr('pr_demo4', { projectId: 'p_kitinwa', title: 'Schedule harvest for demo block B', dueText: 'Harvest due in January (as written)', sort: 4 }),
    pr('pr_demo5', { projectId: 'p_lukoola', title: 'Repair demo goat paddock fence', urgency: 'medium', owner: 'Demo Farm Admin', status: 'blocked', blockedReason: 'Waiting for chain-link quote', sort: 5 }),
    pr('pr_demo6', { projectId: 'p_milktruck', title: 'Replace two demo tyres', urgency: 'high', cost: { kind: 'amount', amount: 1200000, text: '' }, dueDate: d(5), status: 'done', owner: 'Demo Mechanic', sort: 6, familyVisible: true }),
    pr('pr_demo7', { projectId: 'p_buziga', title: 'Complete demo tiling', urgency: 'medium', dueDate: d(30), sort: 7 }),
    pr('pr_demo8', { projectId: 'p_nakawuka', title: 'Demo grave finishing', urgency: 'medium', cost: { kind: 'amount', amount: 3000000, text: '' }, sort: 8, familyVisible: true }),
    pr('pr_demo9', { projectId: 'p_dumptruck', title: 'Demo panel beating', urgency: 'low', status: 'later', sort: 9 }),
  ];

  const budgetLines = [
    base('bl_demo1', { projectId: 'p_nakawuka', category: 'Demo funeral costs', description: 'Demo grave finishing', estimate: 3000000, estimateStatus: 'confirmed', forecast: true, status: 'proposed', revisions: [], notes: '' }),
    base('bl_demo2', { projectId: 'p_kitinwa', category: 'Demo site', description: 'Demo landlord rent', estimate: 500000, estimateStatus: 'confirmed', status: 'recorded', revisions: [], notes: '' }),
    base('bl_demo3', { projectId: 'p_milktruck', category: 'Equipment', description: 'Demo truck repairs', estimate: 1200000, descriptionEstimate: 2000000, estimateStatus: 'confirmed', status: 'proposed', revisions: [], notes: 'Demo: description and amount differ.' }),
  ];
  priorities[7].budgetLineId = 'bl_demo1';

  const ob = (id, o) => base(id, { kind: 'payable', confirmed: true, amountStatus: 'confirmed', amountText: '', dueDate: null, dueMonth: null, dueText: '', importedPaidToDate: null, followUp: '', urgency: 'unset', ...o });
  const obligations = [
    ob('ob_demo1', { creditor: 'Demo Landlord A', description: 'Demo store rent', projectId: 'p_kitinwa', amountOwed: 500000, dueDate: d(4), budgetLineId: 'bl_demo2' }),
    ob('ob_demo2', { creditor: 'Demo Worker B', description: 'Demo wages', projectId: 'p_kitinwa', amountOwed: 300000, dueDate: d(-6) }),
    ob('ob_demo3', { creditor: 'Demo Supplier C', description: 'Demo batteries', projectId: 'p_milktruck', amountOwed: 600000, followUp: 'Demo: ask for more time.', needsMoreTimeContact: true }),
    ob('ob_demo4', { creditor: 'Demo Contractor D', description: 'Demo tiling (paid in full in old records)', projectId: 'p_buziga', amountOwed: 400000, importedPaidToDate: { amount: 400000, sourceRef: 'demo', note: 'Demo cumulative cleared amount, no transaction date.' } }),
    ob('ob_demo5', { creditor: 'Demo Landlord E', description: 'Demo room rent', projectId: 'p_kitinwa', amountOwed: 250000, dueMonth: t.slice(0, 7) < '2027-01' ? '2027-01' : t.slice(0, 7), dueText: 'Jan-27 (month only)' }),
    ob('ob_demo6', { creditor: 'Demo weeding team', description: 'Upcoming demo weeding', projectId: 'p_kitinwa', kind: 'forecast', confirmed: false, amountOwed: 800000 }),
    ob('ob_demo7', { creditor: 'Demo tax office', description: 'Demo tax', projectId: 'p_legal', amountOwed: null, amountStatus: 'unknown', amountText: '?' }),
    ob('ob_demo8', { creditor: 'Demo mechanic', description: 'Demo tyres (job completed, still unpaid)', projectId: 'p_milktruck', amountOwed: 1200000, dueDate: d(10) }),
  ];
  priorities[5].obligationId = 'ob_demo8';

  const transactions = [
    base('tx_demo0001', { obligationId: 'ob_demo1', projectId: 'p_kitinwa', amount: 200000, date: d(-10), reference: 'DEMO-MM-001', note: 'Demo part payment', itemizesImported: false, voided: false }),
  ];

  const cashSnapshots = [
    base('cs_demo1', { date: d(-17), amount: 5000000, amountText: '5000000', label: 'Demo available cash', account: 'Demo estate account', note: 'Historical demo figure. Not today\'s cash.' }),
  ];

  const meetings = [
    base('mt_demo1', {
      title: 'Demo family meeting', startsAt: kampalaToIso(d(6), '19:00'), venue: '', callInfo: 'WhatsApp group call (demo family group)', status: 'published', publishedAt: at, publishedBy: 'u_sec',
      agenda: [
        { id: 'ag1', text: 'Progress on letters of administration', linkType: 'priority', linkId: 'pr_demo1', decisionNeeded: false },
        { id: 'ag2', text: 'Decide which creditor to pay first this month', linkType: 'obligation', linkId: 'ob_demo2', decisionNeeded: true },
        { id: 'ag3', text: 'Any other business', linkType: '', linkId: '', decisionNeeded: false },
      ],
      decisions: [], actions: [{ id: 'ac1', text: 'Send demo quote for fencing', owner: 'Demo Farm Admin', dueDate: d(-1), status: 'open' }],
    }),
    base('mt_demo2', { title: 'Demo planning meeting (draft)', startsAt: kampalaToIso(d(20), '18:00'), venue: 'Demo venue', callInfo: '', status: 'draft', agenda: [{ id: 'ag1', text: 'Demo draft item', linkType: '', linkId: '', decisionNeeded: false }], decisions: [], actions: [] }),
  ];

  const updates = [
    base('up_demo1', { title: 'Demo tyres replaced', body: 'The demo milk truck has two new tyres. Payment is still being arranged.', projectId: 'p_milktruck', status: 'published', publishedAt: at, publishedBy: 'u_owner' }),
    base('up_demo2', { title: 'Demo draft update (not visible to family)', body: 'Draft text.', projectId: 'p_lukoola', status: 'draft' }),
  ];

  const inventory = [
    base('iv_demo1', { category: 'crop_block', group: 'Demo sugarcane plantation', crop: 'Sugarcane', name: 'Demo block A (5 hectares)', quantityText: '5 hectares', stage: '6.1 months', notes: 'Demo: schedule harvest at 16 months', nextSteps: '', projectId: 'p_kitinwa' }),
    base('iv_demo2', { category: 'crop_block', group: 'Demo maize', crop: 'Maize', name: 'Demo maize plot 10 acres', quantityText: '10 acres', stage: 'Harvest due in January', notes: '', projectId: 'p_kyamaiso' }),
    base('iv_demo3', { category: 'vehicle', group: 'Vehicles', name: 'Demo truck', stage: '', disposition: 'keep', dispositionText: 'Keep', projectId: 'p_milktruck' }),
    base('iv_demo4', { category: 'other_asset', group: 'Other items', name: 'Demo radio', stage: '', disposition: 'sell', dispositionText: 'sell', projectId: null }),
  ];

  const contacts = [
    base('ct_demo1', { group: 'Demo Sugar Co.', name: 'Demo Supervisor', role: 'Supervisor', phone: '000 DEMO 001', phoneRaw: 'DEMO001', phoneFlag: 'Leading 0 restored. Verify.', notes: '', projectId: 'p_kitinwa' }),
    base('ct_demo2', { group: 'Demo Bank', name: 'Demo Manager', role: 'Bank manager', phone: '000 DEMO 02', phoneRaw: 'DEMO02', phoneFlag: 'Unusual length. Verify before use.', notes: '' }),
  ];

  const reminders = [
    base('rm_demo1', { targetType: 'meetings', targetId: 'mt_demo1', audience: { roles: ['family', 'admin', 'secretary'], userIds: [] }, advanceDays: [1], overdueFollowUp: false, sendTime: '08:00', active: true, message: 'Demo meeting reminder' }),
    base('rm_demo2', { targetType: 'obligations', targetId: 'ob_demo2', audience: { roles: ['admin'], userIds: [] }, advanceDays: [3], overdueFollowUp: true, repeatEveryDays: 7, sendTime: '08:00', active: true, message: '' }),
  ];

  // Registers: one published goat week and one published coffee month.
  const g = blankGoat();
  Object.assign(g, { herdOwner: 'katabazi', caretaker: 'Demo Caretaker', openingStock: '30', weekNumber: '47', year: '2026' });
  const dates = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'];
  g.days.forEach((x, i) => Object.assign(x, { date: dates[i], morning: '30', evening: '30', births: 'NIL', missing: 'NIL', deaths: 'NIL', moves: 'NIL', sig: 'present' }));
  g.summary = { opening: '30', births: 'NIL', deaths: 'NIL', sales: 'NIL', missing: 'NIL', closing: '30' };
  g.verifier = { name: 'Demo Verifier', signature: 'present', date: '2026-11-22' };
  const gwId = await stableId('gw_', 'goat|katabazi|2026|W47');
  const goatWeeks = [base(gwId, { key: 'goat|katabazi|2026|W47', data: g, calc: goatCalc(g), herdOwner: 'katabazi', weekNumber: 47, year: 2026, needsReview: false, flags: [], familyVisible: true, entryMethod: 'manual', fileIds: [], publishedAt: at, publishedBy: 'u_admin2', publishedByName: 'Demo Farm Admin', reviewedBy: 'u_admin2', corrections: [] })];

  const c = blankCoffee();
  c.plot = 'Demo Block A'; c.checkedBy = 'Demo Checker';
  c.sections[0].month = '10'; c.sections[0].year = '2026';
  ['2026-10-03', '2026-10-10', '2026-10-17', '2026-10-24', '2026-10-31'].forEach((dt, i) => Object.assign(c.sections[0].rows[i], { checkDate: dt, total: '300', healthy: String(292 - i), diseased: String(6 + i), dead: '2', seedNeeded: '2', seedReplanted: i === 4 ? '2' : 'NIL' }));
  const cm = coffeeMonthRecords(c)[0];
  const coffeeMonths = [base(await stableId('cm_', cm.key), { ...cm, needsReview: false, flags: [], familyVisible: true, entryMethod: 'manual', fileIds: [], publishedAt: at, publishedBy: 'u_admin2', publishedByName: 'Demo Farm Admin', corrections: [] })];

  const sharedSummaries = [
    base('ss_demo1', { kind: 'finance', title: 'Demo finance summary', body: 'Demo: totals by project as of the date shown.', asOf: d(-1), columns: ['budget', 'actual', 'outstanding'], rows: [{ name: 'Kitinwa', budget: 500000, actual: 200000, outstanding: 600000 }, { name: 'Milk Truck', budget: 1200000, actual: 0, outstanding: 1800000 }], status: 'published', publishedAt: at, publishedBy: 'u_owner' }),
  ];

  const reviewItems = [
    base('rv_demo1', { kind: 'link', severity: 'check', status: 'open', title: 'Same item? Budget "Demo grave finishing" / Priority "Demo grave finishing"', detail: 'Demo review item.', refs: [{ sheet: 'Budget', ref: 'B6', text: 'Demo grave finishing' }, { sheet: 'Priority list one off costs', ref: 'B41', text: 'Demo grave finishing' }], link: { a: { collection: 'budgetLines', id: 'bl_demo1' }, b: { collection: 'priorities', id: 'pr_demo8' }, relation: 'budget-priority' } }),
  ];

  const incidents = [];
  return { users, projects, priorities, budgetLines, obligations, transactions, cashSnapshots, meetings, updates, inventory, contacts, reminders, goatWeeks, coffeeMonths, sharedSummaries, reviewItems, incidents };
}

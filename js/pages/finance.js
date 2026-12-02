import { api, saveRecord, fileUrl } from '../api.js';
import { html, render, raw, fmtDate, fmtDateTime, fmtUGX, chip, money, dueLabel, emptyState, note, field, options, formData, on, toast, errorText, sourceBlock, busy, newClientId, relDays, confirmDialog, todayKampala, fmtMonth } from '../ui.js';
import { projectsList, projectOptions } from './admin.js';
import { PRIORITY_STATUSES } from '../../api/src/domain/priorities.js';
import { planTotals, budgetAmount } from '../../api/src/domain/finance.js';

const TABS = [['creditors', 'Creditors'], ['payments', 'Payments'], ['budget', 'Budget'], ['plan', 'Payment planning'], ['cash', 'Cash snapshots'], ['family', 'Family summary']];
const pname = (projects, id) => projects.find((p) => p.id === id)?.name || 'Unassigned';

function statusTone(st) {
  if (st.overdue) return 'bad';
  if (st.status === 'Paid') return 'ok';
  if (st.status === 'Part-paid' || st.dueSoon) return 'warn';
  if (/Forecast|unknown|Recurring/.test(st.status)) return 'info';
  return 'neutral';
}
export function obligationChips(o) {
  const out = [chip(o.st.status, statusTone(o.st))];
  if (o.st.overdue) out.push(chip(`Overdue ${-o.st.daysToDue}d`, 'bad'));
  else if (o.st.dueSoon) out.push(chip(`Due ${relDays(o.st.daysToDue)}`, 'warn'));
  if (o.needsMoreTimeContact) out.push(chip('Ask for more time', 'warn'));
  return out;
}

export async function overview(main, p, ctx) {
  const tab = p[1] || 'creditors';
  const [d, projects] = await Promise.all([api.get('/api/finance/overview'), projectsList()]);
  const head = html`<div class="spread"><h1>Finance</h1>${tab === 'creditors' ? html`<a class="btn btn-primary" href="#/finance/obligation/new">Add creditor / obligation</a>` : ''}</div>
    <nav class="tabs" aria-label="Finance sections">${TABS.map(([k, l]) => html`<a href="#/finance/${k}" ${k === tab ? raw('aria-current="page"') : ''}>${l}</a>`)}</nav>`;
  const t = { creditors, payments, budget, plan: plans, cash, family }[tab];
  if (!t) return render(main, html`${head}<p>Unknown tab.</p>`);
  await t(main, head, d, projects, ctx);
}

async function creditors(main, head, d, projects, ctx) {
  let show = sessionStorage.getItem('fin.show') || 'open';
  const draw = () => {
    const rows = d.obligations.filter((o) => !o.archived).filter((o) => (show === 'all' ? true : show === 'open' ? o.st.open && o.kind !== 'forecast' : show === 'forecast' ? o.kind === 'forecast' && !o.confirmed : show === 'unknown' ? o.st.balance === null : show === 'paid' ? o.st.status === 'Paid' : true))
      .sort((a, b) => (b.st.overdue - a.st.overdue) || ((a.st.daysToDue ?? 9999) - (b.st.daysToDue ?? 9999)) || a.creditor.localeCompare(b.creditor));
    const confirmedOutstanding = d.obligations.filter((o) => !o.archived && o.st.open && o.st.balance > 0 && !(o.kind === 'forecast' && !o.confirmed)).reduce((s, o) => s + o.st.balance, 0);
    const forecast = d.obligations.filter((o) => !o.archived && o.kind === 'forecast' && !o.confirmed).reduce((s, o) => s + (o.amountOwed || 0), 0);
    render(main.querySelector('#list'), html`
      <div class="cards"><div class="card"><h2>Confirmed outstanding</h2><p class="stat">${fmtUGX(confirmedOutstanding)}</p><p class="small muted">Excludes forecasts and unknown amounts.</p></div>
      <div class="card"><h2>Forecasts (not yet payable)</h2><p class="stat">${fmtUGX(forecast)}</p><p class="small muted">Become payables only when confirmed.</p></div>
      <div class="card"><h2>Unknown amounts</h2><p class="stat">${d.obligations.filter((o) => !o.archived && o.st.balance === null && o.kind !== 'recurring').length}</p><p class="small muted">Kept as unknown, never as zero.</p></div></div>
      <div class="table-wrap" style="margin-top:12px"><table class="stack"><thead><tr><th>Who is owed</th><th>For</th><th>Project</th><th class="num">Owed</th><th class="num">Paid</th><th class="num">Balance</th><th>Due</th><th>Status</th></tr></thead><tbody>
      ${rows.map((o) => html`<tr><td data-l="Who"><a href="#/finance/obligation/${o.id}">${o.creditor}</a></td><td data-l="For">${o.description}${o.recurring ? html`<br><span class="muted small">Recurring: ${o.recurring.amount ? fmtUGX(o.recurring.amount) + ' / ' + o.recurring.period : o.recurring.text}</span>` : ''}</td><td data-l="Project">${pname(projects, o.projectId)}</td>
        <td class="num" data-l="Owed">${o.amountOwed === null || o.amountOwed === undefined ? html`<span class="muted">${o.amountText === '?' ? 'Unknown (?)' : o.amountStatus === 'not_applicable' ? `n/a ("${o.amountText}")` : 'Not stated'}</span>` : fmtUGX(o.amountOwed)}</td>
        <td class="num" data-l="Paid">${fmtUGX(o.st.paid)}${o.st.unitemisedImported ? html`<br><span class="muted small">incl. ${fmtUGX(o.st.unitemisedImported)} imported, undated</span>` : ''}</td>
        <td class="num" data-l="Balance">${money(o.st.balance)}</td><td data-l="Due">${dueLabel(o.dueDate, o.dueText, o.dueMonth)}</td><td data-l="Status">${obligationChips(o)}</td></tr>`)}
      </tbody></table></div>${rows.length ? '' : emptyState('Nothing in this view.')}`);
  };
  render(main, html`${head}
    <div class="row" role="group" aria-label="Show">${[['open', 'Open payables'], ['forecast', 'Forecasts'], ['unknown', 'Unknown amounts'], ['paid', 'Paid'], ['all', 'All']].map(([k, l]) => html`<button class="btn btn-small ${k === show ? 'btn-primary' : ''}" data-show="${k}" aria-pressed="${k === show}">${l}</button>`)}</div>
    <div id="list"></div>`);
  on(main, 'click', '[data-show]', (e, b) => { show = b.dataset.show; sessionStorage.setItem('fin.show', show); main.querySelectorAll('[data-show]').forEach((x) => { x.classList.toggle('btn-primary', x === b); x.setAttribute('aria-pressed', x === b); }); draw(); });
  draw();
}

async function payments(main, head, d, projects) {
  const obs = Object.fromEntries(d.obligations.map((o) => [o.id, o]));
  render(main, html`${head}${note('Each confirmed payment is one transaction. Balances are calculated from these. To correct a mistake, void the payment with a reason and record it again.')}
    ${d.transactions.length ? html`<div class="table-wrap"><table class="stack"><thead><tr><th>Date</th><th class="num">Amount</th><th>Paid to / for</th><th>Project</th><th>Reference</th><th>Status</th></tr></thead><tbody>
    ${d.transactions.map((t) => html`<tr class="${t.voided ? 'archived' : ''}"><td data-l="Date">${fmtDate(t.date)}</td><td class="num" data-l="Amount">${fmtUGX(t.amount)}</td><td data-l="Paid to">${t.obligationId ? html`<a href="#/finance/obligation/${t.obligationId}">${obs[t.obligationId]?.creditor || t.obligationId}</a>` : 'Not linked'}${t.itemizesImported ? html`<br><span class="muted small">Itemises imported cleared amount</span>` : ''}</td><td data-l="Project">${pname(projects, t.projectId)}</td><td data-l="Reference">${t.reference || '—'}${t.evidenceFileId ? html`<br>${chip('Evidence attached', 'info')}` : ''}</td><td data-l="Status">${t.voided ? chip('Voided', 'warn', t.voidReason) : chip('Recorded', 'ok')}</td></tr>`)}
    </tbody></table></div>` : emptyState('No payments recorded yet.')}`);
}

async function budget(main, head, d, projects) {
  const rows = d.summary.filter((r) => r.budget || r.actual || r.outstanding || r.unknownLines);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.budget, r.actual)));
  render(main, html`${head}
    <h2>Budget versus actual spend by project</h2>
    <p class="muted small">Budget = estimates (latest approved revision where one exists; rows marked as duplicates excluded). Actual = payments recorded plus imported paid-to-date amounts.</p>
    <div class="bar-chart">${rows.map((r) => html`<div class="bar-row"><span>${r.name}${r.unknownLines ? html`<br><span class="muted small">${r.unknownLines} line(s) with unknown amount</span>` : ''}</span><div>
      <div class="bar-track" role="img" aria-label="Budget ${fmtUGX(r.budget)}"><div class="bar-fill budget" style="width:${(r.budget / max) * 100}%"></div><span class="bar-label">Budget ${fmtUGX(r.budget)}</span></div>
      <div class="bar-track" style="margin-top:3px" role="img" aria-label="Actual ${fmtUGX(r.actual)}"><div class="bar-fill" style="width:${(r.actual / max) * 100}%"></div><span class="bar-label" style="color:${r.actual / max > 0.35 ? '#fff' : '#10231a'}">Actual ${fmtUGX(r.actual)}</span></div></div></div>`)}</div>
    <h2>Budget lines and estimates</h2>
    <div class="table-wrap"><table class="stack"><thead><tr><th>Description</th><th>Project</th><th>Section</th><th class="num">Original estimate</th><th class="num">Approved revision</th><th>Status</th><th>Source</th></tr></thead><tbody>
    ${d.budgetLines.filter((b) => !b.archived).map((b) => {
      const rev = (b.revisions || []).at(-1);
      return html`<tr><td data-l="Description"><a href="#/finance/budget/${b.id}">${b.description}</a>${b.duplicateOf ? html`<br>${chip('Duplicate: counted once', 'info')}` : ''}${b.descriptionEstimate ? html`<br><span class="muted small">Description says est. ${fmtUGX(b.descriptionEstimate)}</span>` : ''}</td><td data-l="Project">${pname(projects, b.projectId)}</td><td data-l="Section">${b.category || ''}</td>
      <td class="num" data-l="Original">${b.estimate === null || b.estimate === undefined ? html`<span class="muted">${b.estimateText === '?' ? 'Unknown (?)' : 'Not stated'}</span>` : fmtUGX(b.estimate)}</td><td class="num" data-l="Revision">${rev ? html`${fmtUGX(rev.amount)}<br><span class="muted small">${fmtDate(rev.date)}</span>` : '—'}</td>
      <td data-l="Status">${b.forecast ? chip('Proposed / forecast', 'info') : chip(b.status || 'recorded', 'neutral')}</td><td data-l="Source" class="small">${b.source ? `${b.source.sheet.trim()} ${b.source.ref}` : 'Added in app'}</td></tr>`;
    })}</tbody></table></div>`);
}

async function plans(main, head, d) {
  render(main, html`${head}${note('A payment plan helps decide what to pay from the cash available today. Nothing in a plan is a payment until you record it on the creditor.')}
    <p><a class="btn btn-primary" href="#/finance/plan/new">Start a planning session</a></p>
    ${d.paymentPlans.length ? html`<div class="table-wrap"><table class="stack"><thead><tr><th>Date</th><th class="num">Cash entered</th><th class="num">Planned</th><th class="num">Remaining</th><th>Status</th></tr></thead><tbody>
    ${d.paymentPlans.map((p) => html`<tr><td data-l="Date"><a href="#/finance/plan/${p.id}">${fmtDate(p.date)}</a></td><td class="num" data-l="Cash">${fmtUGX(p.availableCash)}</td><td class="num" data-l="Planned">${fmtUGX(p.totals.planned)}</td><td class="num" data-l="Remaining">${fmtUGX(p.totals.remaining)}</td><td data-l="Status">${chip(p.status || 'draft', p.status === 'closed' ? 'neutral' : 'info')}</td></tr>`)}
    </tbody></table></div>` : emptyState('No planning sessions yet.')}`);
}

async function cash(main, head, d) {
  render(main, html`${head}${note('Cash figures are dated snapshots of what was true on that day. They are never shown as today\'s available cash.')}
    <p><a class="btn" href="#/finance/snapshot/new">Add a cash snapshot</a></p>
    ${d.cashSnapshots.length ? html`<div class="table-wrap"><table class="stack"><thead><tr><th>As of</th><th class="num">Amount</th><th>Account</th><th>As written</th><th>Source</th></tr></thead><tbody>
    ${d.cashSnapshots.map((s) => html`<tr><td data-l="As of"><a href="#/finance/snapshot/${s.id}">${fmtDate(s.date)}</a><br>${chip('Historical', 'info')}</td><td class="num" data-l="Amount">${fmtUGX(s.amount)}</td><td data-l="Account">${s.account || ''}</td><td data-l="As written">${s.label}</td><td data-l="Source" class="small">${s.source ? `${String(s.source.sheet).trim()} ${s.source.ref}` : 'Added in app'}</td></tr>`)}
    </tbody></table></div>` : emptyState('No cash snapshots.')}`);
}

async function family(main, head, d, projects) {
  const summaries = (await api.get('/api/c/sharedSummaries')).sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  render(main, html`${head}${note('Family members never see creditor names, contacts or individual transactions. Choose what totals to share, check the preview, then publish. A shared summary shows the date it was prepared.')}
    <form class="form card" id="sf">
      <div class="grid2">${field('Title', html`<input name="title" value="Finance summary">`)}${field('Message (optional)', html`<input name="body">`)}</div>
      <fieldset><legend>Columns</legend>${[['budget', 'Budget'], ['actual', 'Paid so far'], ['outstanding', 'Still owed']].map(([k, l]) => html`<label class="check"><input type="checkbox" name="col_${k}" checked> ${l}</label>`)}</fieldset>
      <fieldset><legend>Projects (none ticked = all)</legend><div class="grid2">${projects.map((p) => html`<label class="check"><input type="checkbox" name="pj_${p.id}"> ${p.name}</label>`)}</div></fieldset>
      <div class="actions"><button type="button" class="btn" id="prev">Preview what family will see</button><button class="btn btn-primary" id="pub">Publish to family</button></div>
      <div id="preview"></div>
    </form>
    <h2>Shared summaries</h2>
    ${summaries.length ? html`<ul>${summaries.map((s) => html`<li>${s.title} · as of ${fmtDate(s.asOf)} · ${s.status === 'published' ? chip('Visible to family', 'ok') : chip(s.status, 'neutral')} ${s.status === 'published' ? html`<button class="btn btn-small" data-withdraw="${s.id}">Withdraw</button>` : ''}</li>`)}</ul>` : emptyState('Nothing shared yet.')}`);
  const form = main.querySelector('#sf');
  const payload = () => {
    const v = formData(form);
    return { title: v.title, body: v.body, columns: ['budget', 'actual', 'outstanding'].filter((c) => v['col_' + c]), projectIds: projects.filter((p) => v['pj_' + p.id]).map((p) => p.id) };
  };
  main.querySelector('#prev').addEventListener('click', async () => {
    try {
      const s = await api.post('/api/finance/share-summary', { ...payload(), preview: true });
      render(main.querySelector('#preview'), html`<div class="card"><strong>Family will see:</strong><h3>${s.title}</h3><p class="muted small">Figures as of ${fmtDate(s.asOf)}. Not live figures.</p>${s.body ? html`<p>${s.body}</p>` : ''}<div class="table-wrap"><table><thead><tr><th>Project</th>${s.columns.map((c) => html`<th class="num">${c}</th>`)}</tr></thead><tbody>${s.rows.map((r) => html`<tr><td>${r.name}</td>${s.columns.map((c) => html`<td class="num">${fmtUGX(r[c])}</td>`)}</tr>`)}</tbody></table></div></div>`);
    } catch (e) { toast(errorText(e), 'error'); }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!(await confirmDialog('Publish this summary to all family members?', { ok: 'Publish' }))) return;
    try { await api.post('/api/finance/share-summary', { ...payload(), publish: true }); toast('Published to the family portal.'); location.reload(); } catch (er) { toast(errorText(er), 'error'); }
  });
  on(main, 'click', '[data-withdraw]', async (e, b) => { try { await api.post(`/api/finance/summaries/${b.dataset.withdraw}/unpublish`); toast('Withdrawn.'); location.reload(); } catch (er) { toast(errorText(er), 'error'); } });
}

// ------------------------------------------------------------------ obligation detail
export async function obligation(main, p, ctx) {
  const isNew = p[1] === 'new';
  const [d, projects, contacts, priorities] = await Promise.all([api.get('/api/finance/overview'), projectsList(), api.get('/api/c/contacts'), api.get('/api/c/priorities')]);
  const o = isNew ? { id: newClientId('ob_'), rev: 0, creditor: '', description: '', projectId: '', kind: 'payable', confirmed: true, amountOwed: null, amountStatus: 'unknown', dueDate: null, dueMonth: null, dueText: '', followUp: '', urgency: 'unset', st: { paid: 0, balance: null, status: 'Amount unknown' } } : d.obligations.find((x) => x.id === p[1]);
  if (!o) throw Object.assign(new Error('Not found'), { status: 404 });
  const txns = d.transactions.filter((t) => t.obligationId === o.id);
  const linkedPr = priorities.filter((x) => x.obligationId === o.id);
  const contact = contacts.find((c) => c.id === o.contactId);
  const plan = new URLSearchParams(location.hash.split('?')[1] || '');
  const { rev, st, ...rec } = o;
  render(main, html`<p><a href="#/finance">← Finance</a></p>
    <h1>${isNew ? 'New creditor / obligation' : `${o.creditor}`}</h1>
    ${!isNew ? html`<p>${obligationChips(o)}</p>
    <div class="cards">
      <div class="card"><h2>Amount owed</h2><p class="stat">${money(o.amountOwed, { unknown: 'Unknown' })}</p>${o.amountText && o.amountOwed === null ? html`<p class="small muted">Source says "${o.amountText}"</p>` : ''}</div>
      <div class="card"><h2>Paid to date</h2><p class="stat">${fmtUGX(st.paid)}</p>
        ${o.importedPaidToDate ? html`<p class="small">Imported cumulative "Cleared" amount: <strong>${fmtUGX(o.importedPaidToDate.amount)}</strong> from ${o.importedPaidToDate.sourceRef}. No date was recorded for it. ${st.itemised ? html`${fmtUGX(st.itemised)} of it has been itemised by dated payments.` : ''}</p>` : ''}
        <p class="small">${txns.filter((t) => !t.voided).length} recorded payment(s): ${fmtUGX(st.recorded)}</p></div>
      <div class="card"><h2>Balance</h2><p class="stat">${money(st.balance, { unknown: 'Unknown' })}</p><p class="small">Due: ${dueLabel(o.dueDate, o.dueText, o.dueMonth)}</p></div>
    </div>
    ${linkedPr.length ? html`<h2>Linked work</h2><ul>${linkedPr.map((x) => html`<li><a href="#/priorities/${x.id}">${x.title}</a>: task ${chip(PRIORITY_STATUSES[x.status], x.status === 'done' ? 'ok' : 'neutral')}, payment ${chip(st.status, statusTone(st))}</li>`)}</ul><p class="small muted">Task progress and payment status are tracked separately. A completed job can still be unpaid.</p>` : ''}
    ${o.kind === 'forecast' && !o.confirmed ? html`<section class="card warnbox"><h2>This is a forecast</h2><p>It is not counted as owed. Confirm it once the work and amount are agreed.</p>
      <form class="form" id="cf"><div class="grid2">${field('Confirmed amount (UGX)', html`<input name="amountOwed" inputmode="numeric" value="${o.amountOwed ?? ''}">`)}${field('Due date', html`<input type="date" name="dueDate">`)}</div>${field('Note', html`<input name="note">`)}<button class="btn btn-primary">Confirm as payable</button></form></section>` : ''}
    ${o.kind !== 'forecast' || o.confirmed ? html`<h2>Record a payment</h2>
      <form class="form card" id="payf"><div class="grid2">
        ${field('Amount paid (UGX)', html`<input name="amount" inputmode="numeric" required value="${plan.get('amount') || ''}">`, { required: true })}
        ${field('Payment date', html`<input type="date" name="date" required value="${ctx.config.today}">`, { required: true })}
        ${field('Reference', html`<input name="reference" placeholder="Mobile money ID, receipt no.">`)}
        ${field('Evidence (photo or PDF, optional)', html`<input type="file" name="evidence" accept="image/*,application/pdf">`)}
      </div>${field('Note', html`<input name="note">`)}
      ${o.importedPaidToDate ? html`<label class="check"><input type="checkbox" name="itemizesImported"> This is a dated record of money already counted in the imported "Cleared" amount (does not reduce the balance again)</label>` : ''}
      <input type="hidden" name="paymentPlanId" value="${plan.get('plan') || ''}">
      <div class="actions"><button class="btn btn-primary" id="paybtn">Record payment</button></div><p class="small muted" id="paystate"></p></form>` : ''}
    <h2>Payments</h2>
    ${txns.length ? html`<div class="table-wrap"><table class="stack"><thead><tr><th>Date</th><th class="num">Amount</th><th>Reference</th><th>Note</th><th></th></tr></thead><tbody>${txns.map((t) => html`<tr class="${t.voided ? 'archived' : ''}"><td data-l="Date">${fmtDate(t.date)}</td><td class="num" data-l="Amount">${fmtUGX(t.amount)}</td><td data-l="Reference">${t.reference || '—'} ${t.evidenceFileId ? html`<button class="btn btn-small" data-ev="${t.evidenceFileId}">View evidence</button>` : ''}</td><td data-l="Note">${t.note}${t.itemizesImported ? html`<br><span class="muted small">Itemises imported amount</span>` : ''}${t.voided ? html`<br>Voided: ${t.voidReason}` : ''}</td><td>${!t.voided ? html`<button class="btn btn-small btn-danger" data-void="${t.id}" data-rev="${t.rev}">Void</button>` : ''}</td></tr>`)}</tbody></table></div>` : emptyState('No payments recorded.')}` : ''}
    <h2>${isNew ? 'Details' : 'Edit details'}</h2>
    <form class="form" id="of"><div class="grid2">
      ${field('Who is owed', html`<input name="creditor" required value="${o.creditor}">`, { required: true })}
      ${field('What for', html`<input name="description" value="${o.description}">`)}
      ${field('Project', html`<select name="projectId">${projectOptions(projects, o.projectId)}</select>`)}
      ${field('Type', html`<select name="kind">${options([['payable', 'Confirmed obligation'], ['forecast', 'Forecast / planned expense'], ['recurring', 'Recurring cost']], o.kind)}</select>`)}
      ${field('Amount owed (UGX)', html`<input name="amountOwed" inputmode="numeric" value="${o.amountOwed ?? ''}">`, { hint: 'Leave blank if not known. It will show as unknown, not zero.' })}
      ${field('Due date', html`<input type="date" name="dueDate" value="${o.dueDate || ''}">`)}
      ${field('Due month (if only a month is known)', html`<input type="month" name="dueMonth" value="${o.dueMonth || ''}">`, { hint: o.dueText ? `As written: "${o.dueText}"` : '' })}
      ${field('Priority', html`<select name="urgency">${options([['unset', 'Not set'], ['critical', 'Critical'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], o.urgency)}</select>`)}
      ${field('Recurring amount per month (UGX)', html`<input name="recurringAmount" inputmode="numeric" value="${o.recurring?.amount ?? ''}">`, { hint: o.recurring?.text ? `As written: "${o.recurring.text}"` : '' })}
      ${field('Contact', html`<select name="contactId">${options([['', 'None'], ...contacts.map((c) => [c.id, `${c.name} (${c.group || ''})`])], o.contactId)}</select>`, { hint: contact ? `Phone: ${contact.phone || 'none'}` : '' })}
      ${field('Budget line', html`<select name="budgetLineId">${options([['', 'None'], ...d.budgetLines.map((b) => [b.id, `${b.description} (${money(budgetAmount(b), { unknown: 'unknown' })})`])], o.budgetLineId)}</select>`)}
    </div>
    <label class="check"><input type="checkbox" name="needsMoreTimeContact" ${o.needsMoreTimeContact ? raw('checked') : ''}> Contact this creditor to ask for more time</label>
    ${field('Follow-up notes', html`<textarea name="followUp">${o.followUp || ''}</textarea>`)}
    <div class="actions"><button class="btn btn-primary">Save details</button>${!isNew ? html`<a class="btn" href="#/history/obligations/${o.id}">Change history</a><a class="btn" href="#/reminders/new?target=obligations:${o.id}">Add reminder</a>` : ''}</div></form>
    ${sourceBlock(o.source)}`);

  main.querySelector('#of').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formData(e.target);
    const amt = v.amountOwed.trim() === '' ? null : Number(v.amountOwed.replace(/[,\s]/g, ''));
    const next = { ...rec, rev, creditor: v.creditor.trim(), description: v.description, projectId: v.projectId || null, kind: v.kind, confirmed: v.kind !== 'forecast' ? true : !!o.confirmed && o.kind === 'forecast' ? o.confirmed : false, amountOwed: amt, amountStatus: amt === null ? (o.amountStatus === 'confirmed' ? 'unknown' : o.amountStatus) : 'confirmed', dueDate: v.dueDate || null, dueMonth: v.dueDate ? null : v.dueMonth || null, urgency: v.urgency, contactId: v.contactId || null, budgetLineId: v.budgetLineId || null, needsMoreTimeContact: v.needsMoreTimeContact, followUp: v.followUp, recurring: v.recurringAmount ? { ...(o.recurring || {}), amount: Number(v.recurringAmount.replace(/[,\s]/g, '')), period: 'month' } : o.recurring || null };
    try { const s = await saveRecord('obligations', next); toast('Saved.'); ctx.go(`#/finance/obligation/${s.id}`); ctx.refresh(); } catch (er) { toast(errorText(er), 'error'); }
  });
  main.querySelector('#cf')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formData(e.target);
    try { await api.post(`/api/finance/obligations/${o.id}/confirm`, { ...v, amountOwed: v.amountOwed.replace(/[,\s]/g, ''), expectedRev: rev }); toast('Confirmed as a payable.'); ctx.refresh(); } catch (er) { toast(errorText(er), 'error'); }
  });
  // Payment: a stable id per form view makes retries safe (never two payments).
  const payId = newClientId('tx_');
  main.querySelector('#payf')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = formData(e.target);
    busy(main.querySelector('#paybtn'), async () => {
      try {
        let evidenceFileId = null;
        const file = e.target.evidence.files[0];
        if (file) evidenceFileId = (await api.upload(`/api/files?purpose=payment-evidence&name=${encodeURIComponent(file.name)}`, await file.arrayBuffer(), file.type || 'application/octet-stream')).file.id;
        const r = await api.post('/api/finance/payments', { id: payId, obligationId: o.id, amount: v.amount.replace(/[,\s]/g, ''), date: v.date, reference: v.reference, note: v.note, evidenceFileId, itemizesImported: !!v.itemizesImported, paymentPlanId: v.paymentPlanId || null });
        toast(r.duplicate ? 'This payment was already recorded (not added twice).' : `Payment recorded. Balance now ${money(r.obligationStatus?.balance)}.`);
        ctx.refresh();
      } catch (er) {
        main.querySelector('#paystate').textContent = er.status === 0 ? 'Not sent: you appear to be offline. Press "Record payment" again when connected; it will not be recorded twice.' : '';
        toast(errorText(er), 'error');
      }
    });
  });
  on(main, 'click', '[data-void]', async (e, b) => {
    const reason = prompt('Why is this payment being voided? (required, kept in the activity log)');
    if (!reason) return;
    try { await api.post(`/api/finance/payments/${b.dataset.void}/void`, { reason, expectedRev: Number(b.dataset.rev) }); toast('Payment voided.'); ctx.refresh(); } catch (er) { toast(errorText(er), 'error'); }
  });
  on(main, 'click', '[data-ev]', async (e, b) => { try { window.open(await fileUrl(b.dataset.ev), '_blank', 'noopener'); } catch (er) { toast(errorText(er), 'error'); } });
}

// ------------------------------------------------------------------ budget line
export async function budgetLine(main, p, ctx) {
  const [b, projects, obligations] = await Promise.all([api.get(`/api/c/budgetLines/${p[1]}`), projectsList(), api.get('/api/c/obligations')]);
  const linked = obligations.filter((o) => o.budgetLineId === b.id);
  render(main, html`<p><a href="#/finance/budget">← Budget</a></p><h1>${b.description}</h1>
    <p>Original estimate: <strong>${b.estimate === null || b.estimate === undefined ? 'Not stated' : fmtUGX(b.estimate)}</strong>${b.descriptionEstimate ? html` · Description says est. <strong>${fmtUGX(b.descriptionEstimate)}</strong>` : ''}${b.clearedInSource !== null && b.clearedInSource !== undefined ? html` · Cleared in workbook: ${fmtUGX(b.clearedInSource)}` : ''}</p>
    <h2>Approved revisions</h2>${(b.revisions || []).length ? html`<ol>${b.revisions.map((r) => html`<li>${fmtUGX(r.amount)} on ${fmtDate(r.date)} by ${r.byName}${r.note ? ` · ${r.note}` : ''}</li>`)}</ol>` : emptyState('No revisions. The original estimate applies.')}
    <form class="form card" id="rf"><h3>Add an approved revision</h3><div class="grid2">${field('New amount (UGX)', html`<input name="amount" required inputmode="numeric">`)}${field('Approved on', html`<input type="date" name="date" value="${ctx.config.today}">`)}</div>${field('Reason', html`<input name="note">`)}<button class="btn">Add revision</button></form>
    <h2>Details</h2>
    <form class="form" id="bf"><div class="grid2">
      ${field('Description', html`<input name="description" value="${b.description}">`)}
      ${field('Project', html`<select name="projectId">${projectOptions(projects, b.projectId)}</select>`)}
      ${field('Status', html`<select name="status">${options([['proposed', 'Proposed'], ['recorded', 'Recorded'], ['approved', 'Approved'], ['cancelled', 'Cancelled']], b.status)}</select>`)}
    </div>${field('Notes', html`<textarea name="notes">${b.notes || ''}</textarea>`)}<button class="btn btn-primary">Save</button></form>
    ${linked.length ? html`<h2>Linked obligations</h2><ul>${linked.map((o) => html`<li><a href="#/finance/obligation/${o.id}">${o.creditor}: ${o.description}</a></li>`)}</ul>` : ''}
    ${b.duplicateOf ? note('Marked as a duplicate of another budget line, so it is counted once.') : ''}
    ${sourceBlock(b.source)}`);
  main.querySelector('#rf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formData(e.target);
    const amount = Number(v.amount.replace(/[,\s]/g, ''));
    if (!Number.isInteger(amount)) return toast('Enter a whole number.', 'error');
    try { await saveRecord('budgetLines', { ...b, revisions: [...(b.revisions || []), { amount, date: v.date, note: v.note, by: ctx.me.id, byName: ctx.me.name, approved: true }] }); toast('Revision added.'); ctx.refresh(); } catch (er) { toast(errorText(er), 'error'); }
  });
  main.querySelector('#bf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formData(e.target);
    try { await saveRecord('budgetLines', { ...b, ...v, projectId: v.projectId || null }); toast('Saved.'); ctx.refresh(); } catch (er) { toast(errorText(er), 'error'); }
  });
}

// ------------------------------------------------------------------ payment plan
export async function plan(main, p, ctx) {
  const isNew = p[1] === 'new';
  const d = await api.get('/api/finance/overview');
  const existing = isNew ? null : d.paymentPlans.find((x) => x.id === p[1]);
  const candidates = d.obligations.filter((o) => o.st.open && o.st.balance > 0 && !o.archived);
  const pl = existing ? { ...existing } : { id: newClientId('pp_'), rev: 0, date: ctx.config.today, availableCash: '', status: 'draft', notes: '', items: candidates.sort((a, b) => (b.st.overdue - a.st.overdue) || ((a.st.daysToDue ?? 9999) - (b.st.daysToDue ?? 9999))).map((o, i) => ({ obligationId: o.id, include: false, plannedAmount: '', order: i, contactForMoreTime: !!o.needsMoreTimeContact, contactNote: '' })) };
  for (const o of candidates) if (!pl.items.some((i) => i.obligationId === o.id)) pl.items.push({ obligationId: o.id, include: false, plannedAmount: '', order: pl.items.length, contactForMoreTime: false, contactNote: '' });
  const obs = Object.fromEntries(d.obligations.map((o) => [o.id, o]));
  const snap = d.cashSnapshots[0];
  const draw = () => {
    pl.items.sort((a, b) => a.order - b.order);
    const tot = planTotals(pl);
    render(main, html`<p><a href="#/finance/plan">← Payment planning</a></p><h1>Payment planning session</h1>
      ${note('Enter the cash available today, tick who to pay or part-pay, and put them in order. Saving a plan does not record any payment. Use "Record" to make each payment real.')}
      <div class="grid2">
        ${field('Session date', html`<input type="date" id="pdate" value="${pl.date}">`)}
        ${field('Cash available for this session (UGX)', html`<input id="cash" inputmode="numeric" value="${pl.availableCash}">`, { hint: snap ? `For reference only: last snapshot ${fmtUGX(snap.amount)} as of ${fmtDate(snap.date)} (historical, may be out of date).` : '' })}
      </div>
      <div class="cards" style="margin:12px 0"><div class="card"><h2>Planned total</h2><p class="stat">${fmtUGX(tot.planned)}</p></div><div class="card ${tot.overCommitted ? 'errbox' : ''}"><h2>Remaining cash</h2><p class="stat">${fmtUGX(tot.remaining)}</p>${tot.overCommitted ? html`<p><strong>Over the available cash.</strong></p>` : ''}</div></div>
      <div class="table-wrap"><table class="stack"><thead><tr><th>Order</th><th>Pay?</th><th>Creditor</th><th class="num">Balance</th><th>Due</th><th>Planned amount</th><th>Ask for more time</th><th></th></tr></thead><tbody>
      ${pl.items.map((it, idx) => { const o = obs[it.obligationId]; if (!o) return ''; return html`<tr>
        <td data-l="Order"><button class="btn btn-small" data-up="${idx}" aria-label="Move up">↑</button><button class="btn btn-small" data-down="${idx}" aria-label="Move down">↓</button></td>
        <td data-l="Pay?"><input type="checkbox" data-inc="${idx}" ${it.include ? raw('checked') : ''} aria-label="Include ${o.creditor}"></td>
        <td data-l="Creditor"><a href="#/finance/obligation/${o.id}">${o.creditor}</a><br><span class="small muted">${o.description}</span></td>
        <td class="num" data-l="Balance">${fmtUGX(o.st.balance)}</td><td data-l="Due">${dueLabel(o.dueDate, o.dueText, o.dueMonth)} ${obligationChips(o)}</td>
        <td data-l="Planned"><input data-amt="${idx}" inputmode="numeric" value="${it.plannedAmount}" aria-label="Planned amount for ${o.creditor}"></td>
        <td data-l="More time"><label class="check"><input type="checkbox" data-mt="${idx}" ${it.contactForMoreTime ? raw('checked') : ''}> Contact</label><input data-mtn="${idx}" value="${it.contactNote || ''}" placeholder="Who / what to ask" aria-label="Contact note"></td>
        <td>${it.include && Number(it.plannedAmount) > 0 && !isNew ? html`<a class="btn btn-small" href="#/finance/obligation/${o.id}?amount=${it.plannedAmount}&plan=${pl.id}">Record</a>` : ''}</td></tr>`; })}
      </tbody></table></div>
      ${field('Notes', html`<textarea id="pnotes">${pl.notes || ''}</textarea>`)}
      <div class="actions"><button class="btn btn-primary" id="save">Save plan</button>${!isNew ? html`<button class="btn" id="close">${pl.status === 'closed' ? 'Reopen' : 'Close session'}</button>` : ''}</div>`);
  };
  draw();
  const sync = () => {
    pl.date = main.querySelector('#pdate').value;
    pl.availableCash = main.querySelector('#cash').value.replace(/[,\s]/g, '');
    pl.notes = main.querySelector('#pnotes').value;
    main.querySelectorAll('[data-amt]').forEach((el) => { pl.items[el.dataset.amt].plannedAmount = el.value.replace(/[,\s]/g, ''); });
    main.querySelectorAll('[data-inc]').forEach((el) => { pl.items[el.dataset.inc].include = el.checked; });
    main.querySelectorAll('[data-mt]').forEach((el) => { pl.items[el.dataset.mt].contactForMoreTime = el.checked; });
    main.querySelectorAll('[data-mtn]').forEach((el) => { pl.items[el.dataset.mtn].contactNote = el.value; });
  };
  main.addEventListener('change', (e) => { if (e.target.matches('input,textarea')) { const f = document.activeElement?.dataset; sync(); draw(); } });
  on(main, 'click', '[data-up],[data-down]', (e, b) => {
    sync();
    const i = Number(b.dataset.up ?? b.dataset.down);
    const j = b.dataset.up !== undefined ? i - 1 : i + 1;
    if (j < 0 || j >= pl.items.length) return;
    [pl.items[i].order, pl.items[j].order] = [pl.items[j].order, pl.items[i].order];
    draw();
  });
  on(main, 'click', '#save, #close', async (e, b) => {
    sync();
    if (b.id === 'close') pl.status = pl.status === 'closed' ? 'draft' : 'closed';
    const { totals, ...rec } = pl;
    rec.availableCash = Number(rec.availableCash) || 0;
    try { const s = await saveRecord('paymentPlans', rec); toast('Plan saved. No payments were recorded.'); ctx.go(`#/finance/plan/${s.id}`); ctx.refresh(); } catch (er) { toast(errorText(er), 'error'); }
  });
}

export async function snapshot(main, p, ctx) {
  const isNew = p[1] === 'new';
  const s = isNew ? { id: newClientId('cs_'), rev: 0, date: ctx.config.today, amount: '', account: '', label: '', note: '' } : await api.get(`/api/c/cashSnapshots/${p[1]}`);
  render(main, html`<p><a href="#/finance/cash">← Cash snapshots</a></p><h1>Cash snapshot</h1>${note('A snapshot records what was true on a specific date. It is always shown with that date.')}
    <form class="form" id="f"><div class="grid2">${field('As of date', html`<input type="date" name="date" required value="${s.date || ''}">`, { required: true })}${field('Amount (UGX)', html`<input name="amount" inputmode="numeric" required value="${s.amount ?? ''}">`)}${field('Account', html`<input name="account" value="${s.account || ''}">`)}</div>
    ${field('As written / description', html`<input name="label" value="${s.label || ''}">`)}${field('Note', html`<input name="note" value="${s.note || ''}">`)}<button class="btn btn-primary">Save</button></form>${sourceBlock(s.source)}`);
  main.querySelector('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formData(e.target);
    try { await saveRecord('cashSnapshots', { ...s, ...v, amount: Number(String(v.amount).replace(/[,\s]/g, '')) }); toast('Saved.'); ctx.go('#/finance/cash'); } catch (er) { toast(errorText(er), 'error'); }
  });
}

import { api, saveRecord } from '../api.js';
import { html, render, raw, esc, fmtDate, fmtDateTime, fmtUGX, chip, money, dueLabel, emptyState, note, field, options, formData, on, toast, errorText, sourceBlock, busy, newClientId, relDays, confirmDialog, modal, todayKampala, isoToKampala } from '../ui.js';
import { PRIORITY_STATUSES, URGENCY, priorityFacts, costText } from '../../api/src/domain/priorities.js';
import { projectFamily } from '../../api/src/domain/projects.js';
import { meetingWhen } from './family.js';

const ss = {
  get(k, d) { try { return JSON.parse(sessionStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

export async function projectsList() {
  return api.get('/api/c/projects');
}
export function projectOptions(projects, selected, { blank = 'Unassigned' } = {}) {
  const top = projects.filter((p) => !p.parentId);
  const out = [['', blank]];
  for (const p of top) {
    out.push([p.id, p.name]);
    for (const c of projects.filter((x) => x.parentId === p.id)) out.push([c.id, '— ' + c.name]);
  }
  return options(out, selected);
}
const pname = (projects, id) => projects.find((p) => p.id === id)?.name || 'Unassigned';

export function priorityChips(p, f) {
  const out = [];
  if (p.status === 'done') out.push(chip('Completed', 'ok'));
  else if (p.status === 'blocked') out.push(chip('Blocked', 'warn', p.blockedReason || ''));
  else if (p.status === 'later') out.push(chip('Later', 'neutral'));
  else out.push(chip(PRIORITY_STATUSES[p.status], 'neutral'));
  if (f.overdue) out.push(chip(`Overdue ${-f.daysToDue}d`, 'bad'));
  else if (f.dueSoon) out.push(chip(`Due ${relDays(f.daysToDue)}`, 'warn'));
  if (p.missedFlag) out.push(chip('Flagged missed', 'bad', p.missedFlag.note || ''));
  return out;
}
function urgencyChip(u) {
  return chip(URGENCY[u]?.label || u, u === 'critical' ? 'bad' : u === 'high' ? 'warn' : 'neutral');
}

// ------------------------------------------------------------------ dashboard
export async function dashboard(main, p, ctx) {
  const d = await api.get('/api/admin/dashboard');
  const projects = ctx.can('projects:read') ? await projectsList() : [];
  const prList = (list, empty) => (list?.length ? html`<ul>${list.slice(0, 8).map((x) => html`<li><a href="#/priorities/${x.id}">${x.title}</a> ${priorityChips(x, x.facts)}<br><span class="muted small">${pname(projects, x.projectId)} · ${x.owner || 'No owner'} · ${dueLabel(x.dueDate, x.dueText)}</span></li>`)}</ul>${list.length > 8 ? html`<a class="more" href="#/priorities">All ${list.length} →</a>` : ''}` : emptyState(empty));
  const payList = (list) => html`<ul>${list.slice(0, 8).map((o) => html`<li><a href="#/finance/obligation/${o.id}">${o.creditor}</a> ${o.st.overdue ? chip('Overdue', 'bad') : chip('Due ' + relDays(o.st.daysToDue), 'warn')}<br><span class="muted small">${money(o.st.balance)} left · due ${dueLabel(o.dueDate, o.dueText, o.dueMonth)}</span></li>`)}</ul>`;
  render(main, html`
    <h1>Admin workspace</h1>
    <div class="cards">
      ${d.payments ? html`<section class="card" style="grid-column: 1 / -1">
        <h2>Creditor payments: overdue and due in the next 14 days</h2>
        ${d.payments.overdue.length || d.payments.dueSoon.length ? html`<div class="grid2"><div><h3>Overdue (${d.payments.overdue.length})</h3>${d.payments.overdue.length ? payList(d.payments.overdue) : emptyState('None overdue.')}</div><div><h3>Due soon (${d.payments.dueSoon.length})</h3>${d.payments.dueSoon.length ? payList(d.payments.dueSoon) : emptyState('None due soon.')}</div></div>` : emptyState('No payments overdue or due in the next 14 days.')}
        <p class="small">${d.payments.noDueDate} unpaid without a due date · ${d.payments.unknownAmount} with unknown amount · ${d.payments.forecasts} forecast(s) awaiting confirmation · <a href="#/finance">Finance →</a></p>
      </section>` : ''}
      ${d.urgent ? html`<section class="card"><h2>Urgent priorities (${d.urgent.length})</h2>${prList(d.urgent, 'No critical or high-urgency items open.')}</section>` : ''}
      ${d.overdue ? html`<section class="card"><h2>Overdue work (${d.overdue.length})</h2>${prList(d.overdue, 'Nothing overdue.')}
        ${d.flaggedMissed?.length ? html`<h3>Flagged as missed</h3>${prList(d.flaggedMissed, '')}` : ''}
        ${d.awaiting ? html`<p class="small muted">Waiting for an owner: ${d.awaiting.owner} · a date: ${d.awaiting.date} · an estimate: ${d.awaiting.estimate}</p>` : ''}</section>` : ''}
      <section class="card"><h2>Next meeting</h2>
        ${d.nextMeetingAdmin ? html`<a href="#/admin/meetings/${d.nextMeetingAdmin.id}"><strong>${d.nextMeetingAdmin.title}</strong></a> ${d.nextMeetingAdmin.status === 'draft' ? chip('Draft: not visible to family', 'warn') : chip('Published', 'ok')}<br>${meetingWhen(d.nextMeetingAdmin)}<br><span class="muted small">${d.nextMeetingAdmin.agenda?.length || 0} agenda items</span>` : emptyState('No meeting scheduled.')}
        ${d.openActions?.length ? html`<h3>Open follow-up actions (${d.openActions.length})</h3><ul>${d.openActions.slice(0, 5).map((a) => html`<li><a href="#/admin/meetings/${a.meetingId}">${a.text}</a> ${a.overdue ? chip('Overdue', 'bad') : ''}<br><span class="muted small">${a.owner || 'No owner'} · ${a.dueDate ? fmtDate(a.dueDate) : 'No date'}</span></li>`)}</ul>` : ''}
      </section>
      <section class="card"><h2>Recent published updates</h2>${d.recentUpdates.length ? html`<ul>${d.recentUpdates.map((u) => html`<li><a href="#/admin/updates/${u.id}">${u.title}</a><br><span class="muted small">${fmtDateTime(u.publishedAt)}</span></li>`)}</ul>` : emptyState('None yet.')}<a class="more" href="#/admin/meetings?tab=updates">Updates →</a></section>
      ${d.openReviewItems !== undefined || d.registerDrafts !== undefined ? html`<section class="card"><h2>Needs admin attention</h2><ul>
        ${d.openReviewItems !== undefined ? html`<li><a href="#/review">${d.openReviewItems} open import review item(s)</a></li>` : ''}
        ${d.registerDrafts !== undefined ? html`<li><a href="#/admin/registers">${d.registerDrafts} register draft(s) awaiting review</a></li>` : ''}
        ${d.openIncidents?.length ? d.openIncidents.map((i) => html`<li>${chip('Incident', 'bad')} <a href="#/registers/incidents/${i.id}">${i.type}: ${i.count ?? '?'} goat(s), ${fmtDate(i.date)}</a></li>`) : ''}
      </ul></section>` : ''}
      ${d.cashSnapshots?.length ? html`<section class="card"><h2>Recorded cash figures</h2><p class="small">${chip('Historical snapshots', 'info')} Each is true only on its date. None of these is today's available cash.</p><ul>${d.cashSnapshots.map((c) => html`<li><strong>${fmtUGX(c.amount)}</strong> as of <strong>${fmtDate(c.date)}</strong><br><span class="muted small">${c.account || c.label}</span></li>`)}</ul><a class="more" href="#/finance/cash">Cash snapshots →</a></section>` : ''}
    </div>`);
}

// ------------------------------------------------------------------ priorities
export async function priorities(main, p, ctx) {
  const [list, projects] = await Promise.all([api.get('/api/c/priorities' + (ss.get('pr.arch', false) ? '?archived=1' : '')), projectsList()]);
  const t = ctx.config.today || todayKampala();
  const f = ss.get('pr.filters', { q: '', project: '', owner: '', status: 'active', urgency: '', due: '' });
  let sort = ss.get('pr.sort', { key: 'urgency', dir: 1 });
  const owners = [...new Set(list.map((x) => x.owner).filter(Boolean))].sort();
  const draw = () => {
    const fam = f.project ? projectFamily(f.project, projects) : null;
    let rows = list.map((x) => ({ ...x, facts: priorityFacts(x, t) })).filter((x) =>
      (!f.q || `${x.title} ${x.notes} ${x.owner} ${x.dueText}`.toLowerCase().includes(f.q.toLowerCase()))
      && (!fam || fam.has(x.projectId))
      && (!f.owner || (f.owner === '(none)' ? !x.owner : x.owner === f.owner))
      && (!f.status || (f.status === 'active' ? x.facts.active : f.status === 'awaiting' ? x.facts.active && x.facts.awaiting.length : x.status === f.status))
      && (!f.urgency || x.urgency === f.urgency)
      && (!f.due || (f.due === 'overdue' ? x.facts.overdue : f.due === 'soon' ? x.facts.dueSoon : f.due === 'nodate' ? !x.dueDate : true)));
    const key = {
      urgency: (x) => URGENCY[x.urgency].rank * 1e9 + (x.dueDate ? Number(x.dueDate.replace(/-/g, '')) : 9e8),
      due: (x) => (x.dueDate ? Number(x.dueDate.replace(/-/g, '')) : 9e9), title: (x) => x.title.toLowerCase(), project: (x) => pname(projects, x.projectId), owner: (x) => x.owner || '~', status: (x) => x.status,
    }[sort.key];
    rows.sort((a, b) => (key(a) > key(b) ? 1 : key(a) < key(b) ? -1 : (a.sort || 0) - (b.sort || 0)) * sort.dir);
    const th = (k, l) => html`<th aria-sort="${sort.key === k ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button class="sort" data-sort="${k}">${l}${sort.key === k ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`;
    render(main.querySelector('#pr-table'), html`<p class="muted small">${rows.length} of ${list.length} items</p>
      ${rows.length ? html`<div class="table-wrap"><table class="stack"><thead><tr>${th('title', 'Item')}${th('project', 'Project')}${th('owner', 'Owner')}${th('status', 'Status')}${th('urgency', 'Urgency')}${th('due', 'Due')}<th>Cost</th><th>Waiting for</th><th>Family</th></tr></thead><tbody>
      ${rows.map((x) => html`<tr class="${x.archived ? 'archived' : ''}"><td data-l="Item"><a href="#/priorities/${x.id}">${x.title}</a></td><td data-l="Project">${pname(projects, x.projectId)}</td><td data-l="Owner">${x.owner || html`<span class="muted">Not set</span>`}</td>
        <td data-l="Status">${priorityChips(x, x.facts)}</td><td data-l="Urgency">${urgencyChip(x.urgency)}</td><td data-l="Due">${dueLabel(x.dueDate, x.dueText)}</td><td data-l="Cost">${costText(x.cost, fmtUGX)}</td>
        <td data-l="Waiting for">${x.facts.active ? x.facts.awaiting.join(', ') || '—' : '—'}</td><td data-l="Family">${x.familyVisible ? 'Shared' : 'Admin only'}</td></tr>`)}
      </tbody></table></div>` : emptyState('No items match these filters.')}`);
  };
  render(main, html`<div class="spread"><h1>Priority list</h1><div class="row">${ctx.can('priorities:write') ? html`<a class="btn btn-primary" href="#/priorities/new">Add priority</a>` : ''}<a class="btn" href="#/timeline">Upcoming work</a></div></div>
    <form class="filters" id="pr-f" role="search">
      ${field('Search', html`<input name="q" value="${f.q}" placeholder="Title, notes, owner">`)}
      ${field('Project', html`<select name="project">${projectOptions(projects, f.project, { blank: 'All projects' })}</select>`)}
      ${field('Owner', html`<select name="owner">${options([['', 'Anyone'], ['(none)', 'No owner yet'], ...owners.map((o) => [o, o])], f.owner)}</select>`)}
      ${field('Status', html`<select name="status">${options([['', 'All'], ['active', 'Open and in progress'], ['awaiting', 'Waiting for owner, date or estimate'], ...Object.entries(PRIORITY_STATUSES)], f.status)}</select>`)}
      ${field('Urgency', html`<select name="urgency">${options([['', 'Any'], ...Object.entries(URGENCY).map(([k, v]) => [k, v.label])], f.urgency)}</select>`)}
      ${field('Due', html`<select name="due">${options([['', 'Any'], ['overdue', 'Overdue'], ['soon', 'Due in 14 days'], ['nodate', 'No date']], f.due)}</select>`)}
      <label class="check"><input type="checkbox" id="arch" ${ss.get('pr.arch', false) ? raw('checked') : ''}> Show archived</label>
    </form><div id="pr-table"></div>`);
  const form = main.querySelector('#pr-f');
  form.addEventListener('input', () => { Object.assign(f, formData(form)); delete f.arch; ss.set('pr.filters', f); draw(); });
  form.addEventListener('submit', (e) => e.preventDefault());
  main.querySelector('#arch').addEventListener('change', (e) => { ss.set('pr.arch', e.target.checked); ctx.refresh(); });
  on(main, 'click', '[data-sort]', (e, b) => { const k = b.dataset.sort; sort = { key: k, dir: sort.key === k ? -sort.dir : 1 }; ss.set('pr.sort', sort); draw(); });
  draw();
}

export async function priorityEdit(main, p, ctx) {
  const isNew = p[1] === 'new';
  const [projects, budgetLines, obligations, inventory, reminders] = await Promise.all([
    projectsList(), ctx.can('finance:read') ? api.get('/api/c/budgetLines') : [], ctx.can('finance:read') ? api.get('/api/c/obligations') : [],
    ctx.can('inventory:read') ? api.get('/api/c/inventory') : [], ctx.can('reminders:read') ? api.get('/api/c/reminders') : [],
  ]);
  const x = isNew ? { id: newClientId('pr_'), rev: 0, title: '', projectId: '', owner: '', status: 'open', urgency: 'medium', dueDate: null, dueText: '', notes: '', cost: { kind: 'unknown', amount: null, text: '' }, familyVisible: false } : await api.get(`/api/c/priorities/${p[1]}`);
  const editable = ctx.can('priorities:write');
  const facts = priorityFacts(x, ctx.config.today);
  const mine = reminders.filter((r) => r.targetType === 'priorities' && r.targetId === x.id);
  const snap = !isNew && ctx.can('finance:read') ? (await api.get('/api/c/cashSnapshots')).filter((s) => s.relatedPriorityId === x.id) : [];
  const inv = inventory.find((i) => i.id === x.inventoryId);
  const ro = editable ? '' : raw('disabled');
  render(main, html`<p><a href="#/priorities">← Priority list</a></p>
    <h1>${isNew ? 'New priority' : x.title}</h1>
    ${!isNew ? html`<p>${priorityChips(x, facts)} ${urgencyChip(x.urgency)} ${x.archived ? chip('Archived', 'neutral') : ''}</p>` : ''}
    ${!editable ? note('You can flag this item as missed and add follow-up notes. Other fields are managed by administrators.') : ''}
    <form class="form" id="pf">
      <div class="grid2">
        ${field('Title', html`<input name="title" required value="${x.title}" ${ro}>`, { required: true })}
        ${field('Project or site', html`<select name="projectId" ${ro}>${projectOptions(projects, x.projectId)}</select>`)}
        ${field('Owner', html`<input name="owner" value="${x.owner}" placeholder="Who is responsible" ${ro}>`, { hint: 'Leave blank if not agreed yet. It will show as "waiting for owner".' })}
        ${field('Status', html`<select name="status" ${ro}>${options(Object.entries(PRIORITY_STATUSES), x.status)}</select>`)}
        ${field('Blocked by', html`<input name="blockedReason" value="${x.blockedReason || ''}" ${ro}>`, { hint: 'Required when status is Blocked.' })}
        ${field('Urgency', html`<select name="urgency" ${ro}>${options(Object.entries(URGENCY).map(([k, v]) => [k, v.label]), x.urgency)}</select>`)}
        ${field('Due date', html`<input type="date" name="dueDate" value="${x.dueDate || ''}" ${ro}>`, { hint: 'Only a confirmed date. Kampala calendar date.' })}
        ${field('Timing as written', html`<input name="dueText" value="${x.dueText || ''}" ${ro}>`, { hint: 'Keeps wording like "harvest due in January" until an exact date is confirmed.' })}
      </div>
      <fieldset><legend>Cost</legend>
        <div class="row">${[['none', 'No cost'], ['unknown', 'Cost unknown'], ['amount', 'Confirmed amount']].map(([k, l]) => html`<label class="check"><input type="radio" name="costKind" value="${k}" ${x.cost?.kind === k ? raw('checked') : ''} ${ro}>${l}</label>`)}</div>
        <div class="grid2">${field('Amount (UGX)', html`<input name="costAmount" inputmode="numeric" value="${x.cost?.amount ?? ''}" ${ro}>`)}
        ${x.cost?.text ? html`<p class="small muted">Source value: "${x.cost.text}"</p>` : ''}</div>
        ${ctx.can('finance:read') ? html`<div class="grid2">
          ${field('Linked budget line', html`<select name="budgetLineId" ${ro}>${options([['', 'None'], ...budgetLines.map((b) => [b.id, `${b.description} (${money(b.estimate, { unknown: 'amount unknown' })})`])], x.budgetLineId)}</select>`, { hint: 'Link once so the cost is counted once.' })}
          ${field('Linked creditor obligation', html`<select name="obligationId" ${ro}>${options([['', 'None'], ...obligations.map((o) => [o.id, `${o.creditor}: ${o.description}`])], x.obligationId)}</select>`, { hint: 'Payment status stays separate from task status.' })}
        </div>` : ''}
      </fieldset>
      ${ctx.can('inventory:read') ? field('Related land block or asset', html`<select name="inventoryId" ${ro}>${options([['', 'None'], ...inventory.map((i) => [i.id, `${i.name} (${i.group || i.category})`])], x.inventoryId)}</select>`) : ''}
      ${inv ? html`<p class="small">Block stage: <strong>${inv.stage || inv.dispositionText || '—'}</strong>${inv.notes ? ` · ${inv.notes}` : ''}</p>` : ''}
      ${field('Notes', html`<textarea name="notes" ${ro}>${x.notes || ''}</textarea>`)}
      ${snap.map((s) => html`<p class="note">Related financial note (kept as a separate record): ${s.label}. <a href="#/finance/snapshot/${s.id}">${fmtUGX(s.amount)} as of ${fmtDate(s.date)}</a></p>`)}
      <fieldset><legend>Family portal</legend>
        <label class="check"><input type="checkbox" name="familyVisible" ${x.familyVisible ? raw('checked') : ''} ${ro}> Share this item with family members</label>
        <div class="grid2">${field('Title family will see', html`<input name="familyTitle" value="${x.familyTitle || ''}" placeholder="${x.title}" ${ro}>`)}
        ${field('Short summary for family', html`<input name="familySummary" value="${x.familySummary || ''}" ${ro}>`, { hint: 'Owner, notes, cost and source details are never shown to family.' })}</div>
        <div class="card" id="fam-preview" aria-live="polite"></div>
      </fieldset>
      <fieldset><legend>Follow-up (secretary)</legend>
        <label class="check"><input type="checkbox" name="missed" ${x.missedFlag ? raw('checked') : ''}> Flag as missed</label>
        ${field('Follow-up note', html`<textarea name="followUp">${x.followUp || ''}</textarea>`)}
        ${x.missedFlag ? html`<p class="small muted">Flagged ${fmtDateTime(x.missedFlag.at)} by ${x.missedFlag.byName}</p>` : ''}
      </fieldset>
      <div class="actions"><button class="btn btn-primary" id="save">Save</button>
      ${!isNew && editable ? html`<button type="button" class="btn btn-danger" id="archive">${x.archived ? 'Restore' : 'Archive'}</button>` : ''}
      ${!isNew ? html`<a class="btn" href="#/history/priorities/${x.id}">Change history</a>` : ''}</div>
    </form>
    ${!isNew ? html`<h2>Reminders</h2>${mine.length ? html`<ul>${mine.map((r) => html`<li><a href="#/reminders/${r.id}">${reminderText(r)}</a></li>`)}</ul>` : emptyState('No reminders.')} ${ctx.can('reminders:write') ? html`<a class="btn" href="#/reminders/new?target=priorities:${x.id}">Add reminder</a>` : ''}` : ''}
    ${sourceBlock(x.source)}`);
  const form = main.querySelector('#pf');
  const preview = () => {
    const v = formData(form);
    render(main.querySelector('#fam-preview'), v.familyVisible ? html`<strong>Family will see:</strong> “${v.familyTitle || v.title}” · ${PRIORITY_STATUSES[v.status]} · due ${dueLabel(v.dueDate, v.dueText)}${v.familySummary ? ` · ${v.familySummary}` : ''}` : html`<strong>Not shared.</strong> Family members cannot see this item.`);
  };
  form.addEventListener('input', preview);
  preview();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = formData(form);
    const amt = v.costAmount === '' ? null : Number(String(v.costAmount).replace(/[,\s]/g, ''));
    const rec = editable ? {
      ...x, title: v.title.trim(), projectId: v.projectId || null, owner: v.owner.trim(), status: v.status, blockedReason: v.blockedReason, urgency: v.urgency,
      dueDate: v.dueDate || null, dueText: v.dueText, notes: v.notes, cost: { kind: v.costKind || 'unknown', amount: v.costKind === 'amount' ? amt : null, text: x.cost?.text || '' },
      budgetLineId: v.budgetLineId ?? x.budgetLineId ?? null, obligationId: v.obligationId ?? x.obligationId ?? null, inventoryId: v.inventoryId ?? x.inventoryId ?? null,
      familyVisible: v.familyVisible, familyTitle: v.familyTitle, familySummary: v.familySummary,
    } : { ...x };
    rec.followUp = v.followUp;
    rec.missedFlag = v.missed ? x.missedFlag || { at: new Date().toISOString(), by: ctx.me.id, byName: ctx.me.name } : null;
    busy(main.querySelector('#save'), async () => {
      try {
        const saved = await saveRecord('priorities', rec);
        toast('Saved.');
        ctx.go(`#/priorities/${saved.id}`);
        if (!isNew) ctx.refresh();
      } catch (err) { toast(errorText(err), 'error'); }
    });
  });
  main.querySelector('#archive')?.addEventListener('click', async () => {
    const reason = x.archived ? '' : prompt('Why archive this item? (kept in the activity log)');
    if (!x.archived && reason === null) return;
    try { await api.post(`/api/c/priorities/${x.id}/archive`, { expectedRev: x.rev, reason, restore: !!x.archived }); toast(x.archived ? 'Restored.' : 'Archived.'); ctx.refresh(); } catch (err) { toast(errorText(err), 'error'); }
  });
}

export async function timeline(main, p, ctx) {
  const [list, projects, meetings] = await Promise.all([api.get('/api/c/priorities'), projectsList(), ctx.can('meetings:read') ? api.get('/api/c/meetings') : []]);
  const t = ctx.config.today;
  const items = [
    ...list.filter((x) => x.status !== 'done' && x.status !== 'later').map((x) => ({ date: x.dueDate, text: x.title, link: `#/priorities/${x.id}`, kind: 'Priority', sub: `${pname(projects, x.projectId)} · ${x.owner || 'no owner'}`, dueText: x.dueText, facts: priorityFacts(x, t), x })),
    ...meetings.filter((m) => m.status !== 'cancelled').map((m) => ({ date: isoToKampala(m.startsAt).date, text: m.title, link: `#/admin/meetings/${m.id}`, kind: 'Meeting', sub: meetingWhen(m) })),
    ...meetings.flatMap((m) => (m.actions || []).filter((a) => a.status !== 'done').map((a) => ({ date: a.dueDate, text: a.text, link: `#/admin/meetings/${m.id}`, kind: 'Action', sub: `${a.owner || 'no owner'} · from ${m.title}` }))),
  ];
  const dated = items.filter((i) => i.date).sort((a, b) => a.date.localeCompare(b.date));
  const undated = items.filter((i) => !i.date);
  let month = '';
  render(main, html`<p><a href="#/priorities">← Priority list</a></p><h1>Upcoming work</h1>
    <p class="muted">Dated priorities, meetings and follow-up actions in date order. Items without a confirmed date are listed at the end with their written timing.</p>
    <ul class="timeline">${dated.map((i) => {
      const m = i.date.slice(0, 7);
      const head = m !== month ? ((month = m), html`<li class="tl-month">${new Date(i.date + 'T00:00:00Z').toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</li>`) : '';
      return html`${head}<li><span>${fmtDate(i.date)}${i.date < t ? html`<br>${chip('Past due', 'bad')}` : ''}</span><div>${chip(i.kind, 'info')} <a href="${i.link}">${i.text}</a><br><span class="muted small">${i.sub}</span></div></li>`;
    })}</ul>
    <h2>Waiting for a date (${undated.length})</h2>
    <ul>${undated.map((i) => html`<li>${chip(i.kind, 'info')} <a href="${i.link}">${i.text}</a> <span class="muted small">${i.dueText ? `written: "${i.dueText}"` : 'no timing recorded'} · ${i.sub}</span></li>`)}</ul>`);
}

// ------------------------------------------------------------------ inventory
const CATS = { land: 'Land parcels', land_block: 'Unused land', crop_block: 'Crop blocks', vehicle: 'Vehicles', other_asset: 'Other assets' };
export async function inventory(main, p, ctx) {
  const [list, projects] = await Promise.all([api.get('/api/c/inventory'), projectsList()]);
  const groups = Object.keys(CATS).map((c) => [c, list.filter((i) => i.category === c)]).filter(([, l]) => l.length);
  render(main, html`<div class="spread"><h1>Inventory</h1>${ctx.can('inventory:write') ? html`<a class="btn btn-primary" href="#/inventory/new">Add item</a>` : ''}</div>
    ${note('Quantities, ages and notes are shown exactly as recorded. Wording such as "harvest due in January" is kept until an exact date is confirmed.')}
    ${groups.length ? groups.map(([c, l]) => html`<h2>${CATS[c]} (${l.length})</h2><div class="table-wrap"><table class="stack"><thead><tr><th>Item</th><th>Group / site</th><th>Size or quantity</th><th>${c === 'vehicle' || c === 'other_asset' ? 'Keep or sell' : 'Stage / status'}</th><th>Notes and next steps</th></tr></thead><tbody>
      ${l.map((i) => html`<tr><td data-l="Item"><a href="#/inventory/${i.id}">${i.name}</a>${i.crop ? html`<br><span class="muted small">${i.crop}</span>` : ''}</td><td data-l="Group">${i.group || ''}${i.parcel ? html`<br><span class="muted small">${i.parcel}</span>` : ''}<br><span class="muted small">${pname(projects, i.projectId)}</span></td>
      <td data-l="Size">${i.quantityText || '—'}</td><td data-l="Stage">${i.disposition ? chip(i.disposition === 'keep' ? 'Keep' : 'Sell', i.disposition === 'keep' ? 'ok' : 'warn') : i.stage || '—'}</td><td data-l="Notes">${i.notes || ''}${i.nextSteps ? html`<br><strong>Next:</strong> ${i.nextSteps}` : ''}</td></tr>`)}
    </tbody></table></div>`) : emptyState('No inventory yet. Import the workbook (Import & review) or add items.')}`);
}

export async function inventoryEdit(main, p, ctx) {
  const isNew = p[1] === 'new';
  const projects = await projectsList();
  const x = isNew ? { id: newClientId('iv_'), rev: 0, category: 'crop_block', name: '', group: '', quantityText: '', stage: '', notes: '', nextSteps: '', disposition: null } : await api.get(`/api/c/inventory/${p[1]}`);
  render(main, html`<p><a href="#/inventory">← Inventory</a></p><h1>${isNew ? 'New item' : x.name}</h1>
    <form class="form" id="f"><div class="grid2">
      ${field('Name', html`<input name="name" required value="${x.name}">`, { required: true })}
      ${field('Category', html`<select name="category">${options(Object.entries(CATS), x.category)}</select>`)}
      ${field('Group / plantation', html`<input name="group" value="${x.group || ''}">`)}
      ${field('Project', html`<select name="projectId">${projectOptions(projects, x.projectId)}</select>`)}
      ${field('Size or quantity (as written)', html`<input name="quantityText" value="${x.quantityText || ''}">`)}
      ${field('Crop', html`<input name="crop" value="${x.crop || ''}">`)}
      ${field('Stage / age (as written)', html`<input name="stage" value="${x.stage || ''}">`, { hint: 'e.g. "9.3 months". Keep original wording.' })}
      ${field('Keep or sell', html`<select name="disposition">${options([['', 'Not recorded'], ['keep', 'Keep'], ['sell', 'Sell']], x.disposition || '')}</select>`)}
    </div>
    ${field('Notes', html`<textarea name="notes">${x.notes || ''}</textarea>`)}
    ${field('Next steps', html`<textarea name="nextSteps">${x.nextSteps || ''}</textarea>`)}
    <div class="actions"><button class="btn btn-primary">Save</button>${!isNew ? html`<a class="btn" href="#/history/inventory/${x.id}">Change history</a>` : ''}</div></form>${sourceBlock(x.source)}`);
  main.querySelector('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formData(e.target);
    try { const s = await saveRecord('inventory', { ...x, ...v, projectId: v.projectId || null, disposition: v.disposition || null }); toast('Saved.'); ctx.go(`#/inventory/${s.id}`); ctx.refresh(); } catch (err) { toast(errorText(err), 'error'); }
  });
}

// ------------------------------------------------------------------ contacts
export async function contacts(main, p, ctx) {
  const list = await api.get('/api/c/contacts');
  const groups = [...new Set(list.map((c) => c.group || 'Other'))];
  let q = '';
  const draw = () => {
    const ql = q.toLowerCase();
    render(main.querySelector('#ct'), html`${groups.map((g) => {
      const l = list.filter((c) => (c.group || 'Other') === g && (!q || `${c.name} ${c.role} ${c.notes} ${c.phone}`.toLowerCase().includes(ql)));
      return l.length ? html`<h2>${g}</h2><div class="table-wrap"><table class="stack"><thead><tr><th>Name</th><th>Role</th><th>Phone</th><th>Notes</th></tr></thead><tbody>
      ${l.map((c) => html`<tr><td data-l="Name"><a href="#/contacts/${c.id}">${c.name}</a></td><td data-l="Role">${c.role}</td><td data-l="Phone">${c.phone ? html`<a href="tel:${c.phone}">${c.phone}</a>` : html`<span class="muted">None</span>`}${c.phoneFlag ? html`<br>${chip(c.phoneFlag.startsWith('Leading') ? 'Verify number' : 'Check number', c.phoneFlag.startsWith('Leading') ? 'info' : 'warn', c.phoneFlag)}` : ''}</td><td data-l="Notes">${c.notes}${c.cue ? html`<br><span class="muted small">Highlighted in source (${c.cue})</span>` : ''}</td></tr>`)}
      </tbody></table></div>` : '';
    })}`);
  };
  render(main, html`<div class="spread"><h1>Contacts</h1>${ctx.can('contacts:write') ? html`<a class="btn btn-primary" href="#/contacts/new">Add contact</a>` : ''}</div>
    ${note('Private to administrators. Phone numbers are stored as text; numbers that needed a leading 0 restored or look incomplete are marked for checking.')}
    ${field('Search', html`<input id="q" placeholder="Name, role, notes">`)}<div id="ct"></div>`);
  main.querySelector('#q').addEventListener('input', (e) => { q = e.target.value; draw(); });
  draw();
}

export async function contactEdit(main, p, ctx) {
  const isNew = p[1] === 'new';
  const x = isNew ? { id: newClientId('ct_'), rev: 0, name: '', group: '', role: '', phone: '', notes: '' } : await api.get(`/api/c/contacts/${p[1]}`);
  render(main, html`<p><a href="#/contacts">← Contacts</a></p><h1>${isNew ? 'New contact' : x.name}</h1>
    <form class="form" id="f"><div class="grid2">
      ${field('Name', html`<input name="name" required value="${x.name}">`, { required: true })}
      ${field('Site or organisation', html`<input name="group" value="${x.group || ''}">`)}
      ${field('Role', html`<input name="role" value="${x.role || ''}">`)}
      ${field('Phone (text)', html`<input name="phone" inputmode="tel" value="${x.phone || ''}">`, { hint: x.phoneRaw ? `Source value: ${x.phoneRaw}` : '' })}
    </div>
    ${x.phoneFlag ? html`<label class="check"><input type="checkbox" name="verified"> Number verified (clears the "${x.phoneFlag}" flag)</label>` : ''}
    ${field('Notes', html`<textarea name="notes">${x.notes || ''}</textarea>`)}
    <div class="actions"><button class="btn btn-primary">Save</button>${!isNew ? html`<a class="btn" href="#/history/contacts/${x.id}">Change history</a>` : ''}</div></form>${sourceBlock(x.source)}`);
  main.querySelector('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formData(e.target);
    const rec = { ...x, name: v.name, group: v.group, role: v.role, phone: v.phone.trim(), notes: v.notes };
    if (v.verified) { rec.phoneFlag = ''; rec.phoneVerifiedAt = new Date().toISOString(); }
    try { const s = await saveRecord('contacts', rec); toast('Saved.'); ctx.go(`#/contacts/${s.id}`); ctx.refresh(); } catch (err) { toast(errorText(err), 'error'); }
  });
}

// ------------------------------------------------------------------ users
export async function users(main, p, ctx) {
  const list = await api.get('/api/users');
  render(main, html`<h1>Users and access</h1>
    ${note(html`Access is by invitation only. Levels: <strong>Family</strong> (published updates, shared priorities, meetings, shared summaries), <strong>Secretary</strong> (open actions, flag missed items, prepare and publish meetings and agendas, reminders, activity log), <strong>Administrator</strong> (everything, including finance, registers, contacts). Only administrators marked "can manage accounts" can invite people or change roles. ${ctx.config.authMode === 'access' ? 'After inviting, the person signs in with their email; Cloudflare Access emails them a one-time code.' : ''}`)}
    <div class="table-wrap"><table class="stack"><thead><tr><th>Name</th><th>Email</th><th>Access level</th><th>Status</th><th>Manage accounts</th><th></th></tr></thead><tbody>
    ${list.map((u) => html`<tr><td data-l="Name">${u.name}</td><td data-l="Email">${u.email}</td>
      <td data-l="Access"><select data-role="${u.id}" aria-label="Access level for ${u.name}">${options(Object.entries(ctx.roles), u.role)}</select></td>
      <td data-l="Status">${chip(u.status, u.status === 'active' ? 'ok' : u.status === 'invited' ? 'info' : 'bad')}${u.invitedAt ? html`<br><span class="muted small">Invited ${fmtDateTime(u.invitedAt)}</span>` : ''}</td>
      <td data-l="Manage accounts">${u.role === 'admin' ? html`<input type="checkbox" data-mu="${u.id}" ${u.manageUsers ? raw('checked') : ''} aria-label="Can manage accounts">` : '—'}</td>
      <td><button class="btn btn-small ${u.status === 'disabled' ? '' : 'btn-danger'}" data-toggle="${u.id}">${u.status === 'disabled' ? 'Re-enable' : 'Disable'}</button></td></tr>`)}
    </tbody></table></div>
    <h2>Invite someone</h2>
    <form class="form card" id="inv"><div class="grid2">
      ${field('Name', html`<input name="name" required>`, { required: true })}
      ${ctx.config.authMode === 'open' ? '' : field('Email', html`<input name="email" type="email" required autocomplete="off">`, { required: true })}
      ${field('Access level', html`<select name="role">${options(Object.entries(ctx.roles), 'family')}</select>`)}
    </div><label class="check"><input type="checkbox" name="manageUsers"> Can manage accounts (administrators only)</label>
    <div class="actions"><button class="btn btn-primary">Send invitation</button></div></form>
    <p class="muted small">${ctx.config.authMode === 'open' ? 'Admins appear in the "Who are you?" list straight away. Family members do not need accounts: share the family page link with them.' : 'The app does not send emails. After inviting, tell the person (for example on WhatsApp) to open the app address and sign in with this email.'}</p>`);
  const byId = Object.fromEntries(list.map((u) => [u.id, u]));
  const update = async (id, changes) => {
    try { await api.post(`/api/users/${id}`, { ...changes, expectedRev: byId[id].rev }); toast('Saved and logged.'); ctx.refresh(); } catch (e) { toast(errorText(e), 'error'); ctx.refresh(); }
  };
  on(main, 'change', '[data-role]', async (e, s) => { if (await confirmDialog(`Change ${byId[s.dataset.role].name}'s access to ${ctx.roles[s.value]}?`)) update(s.dataset.role, { role: s.value }); else ctx.refresh(); });
  on(main, 'change', '[data-mu]', (e, c) => update(c.dataset.mu, { manageUsers: c.checked }));
  on(main, 'click', '[data-toggle]', async (e, b) => { const u = byId[b.dataset.toggle]; if (await confirmDialog(`${u.status === 'disabled' ? 'Re-enable' : 'Disable'} ${u.name}?`)) update(u.id, { status: u.status === 'disabled' ? 'active' : 'disabled' }); });
  main.querySelector('#inv').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formData(e.target);
    try {
      const r = await api.post('/api/users/invite', v);
      modal(html`<p>${r.user.name} has been invited as <strong>${ctx.roles[r.user.role]}</strong>.</p><p>Send them this address and ask them to sign in with <strong>${r.user.email}</strong>:</p><p class="mono">${r.signInUrl || location.origin + location.pathname}</p>`, { title: 'Invitation recorded' });
      ctx.refresh();
    } catch (err) { toast(errorText(err), 'error'); }
  });
}

// ------------------------------------------------------------------ activity log
const ACTIONS = ['create', 'update', 'archive', 'restore', 'publish', 'unpublish', 'cancel', 'invite', 'invitation-accepted', 'role-change', 'user-update', 'sign-in', 'import', 'review-resolve', 'link', 'payment-record', 'payment-void', 'forecast-confirm', 'reminders-run', 'register-draft-create', 'register-draft-edit', 'register-extract', 'register-publish', 'register-correction', 'register-draft-discard', 'incident-report', 'file-upload', 'export', 'bootstrap-admin'];
export async function activity(main, p, ctx) {
  const f = ss.get('audit.f', { q: '', action: '', collection: '', actor: '', from: '', to: '' });
  render(main, html`<h1>Activity log</h1>${note('Every administrative action, with the signed-in person and the server time (East Africa Time). Entries cannot be edited or deleted here.')}
    <form class="filters" id="af">
      ${field('Search', html`<input name="q" value="${f.q}">`)}
      ${field('Action', html`<select name="action">${options([['', 'All'], ...ACTIONS.map((a) => [a, a])], f.action)}</select>`)}
      ${field('Record type', html`<select name="collection">${options([['', 'All'], ...['priorities', 'obligations', 'transactions', 'budgetLines', 'paymentPlans', 'meetings', 'updates', 'reminders', 'users', 'importRuns', 'reviewItems', 'registerDrafts', 'goatWeeks', 'coffeeMonths', 'incidents', 'inventory', 'contacts', 'projects', 'files', 'sharedSummaries'].map((c) => [c, c])], f.collection)}</select>`)}
      ${field('Person', html`<input name="actor" value="${f.actor}" placeholder="name or email">`)}
      ${field('From', html`<input type="date" name="from" value="${f.from}">`)}
      ${field('To', html`<input type="date" name="to" value="${f.to}">`)}
    </form><div id="log"></div>`);
  const load = async () => {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    const list = await api.get('/api/audit?' + qs);
    render(main.querySelector('#log'), list.length ? html`<p class="muted small">${list.length} entries${list.length === 500 ? ' (first 500; narrow the filters)' : ''}</p><div class="table-wrap"><table class="stack"><thead><tr><th>When (EAT)</th><th>Who</th><th>Action</th><th>Record</th><th>What changed</th></tr></thead><tbody>
      ${list.map((e) => html`<tr><td data-l="When">${fmtDateTime(e.at)}</td><td data-l="Who">${e.actorName}<br><span class="muted small">${e.actorEmail}</span></td><td data-l="Action">${chip(e.action, /publish|correction/.test(e.action) ? 'info' : /archive|void|disable/.test(e.action) ? 'warn' : 'neutral')}</td>
      <td data-l="Record">${e.collection}<br><span class="small">${e.label}</span>${e.reason ? html`<br><span class="muted small">Reason: ${e.reason}</span>` : ''}</td>
      <td data-l="Changed">${(e.changes || []).length ? html`<ul class="small">${e.changes.slice(0, 8).map((c) => html`<li><strong>${c.field}</strong>: ${c.from ?? '—'} → ${c.to ?? '—'}</li>`)}${e.changes.length > 8 ? html`<li>… ${e.changes.length - 8} more</li>` : ''}</ul>` : ''}</td></tr>`)}
    </tbody></table></div>` : emptyState('No entries match.'));
  };
  let tmr;
  main.querySelector('#af').addEventListener('input', (e) => { Object.assign(f, formData(e.currentTarget)); ss.set('audit.f', f); clearTimeout(tmr); tmr = setTimeout(() => load().catch((er) => toast(errorText(er), 'error')), 300); });
  main.querySelector('#af').addEventListener('submit', (e) => e.preventDefault());
  await load();
}

// ------------------------------------------------------------------ reminders
export function reminderText(r) {
  const when = [...(r.advanceDays || [])].sort((a, b) => b - a).map((d) => (d === 0 ? 'on the day' : `${d} day${d === 1 ? '' : 's'} before`)).join(', ');
  return `${when || 'no advance reminder'}${r.overdueFollowUp ? `; overdue follow-up every ${r.repeatEveryDays || 7} days` : ''} at ${r.sendTime || '08:00'} EAT → ${(r.audience?.roles || []).join(', ') || 'selected people'}${r.active === false ? ' (paused)' : ''}`;
}

export async function reminders(main, p, ctx) {
  const [list, runs] = await Promise.all([api.get('/api/c/reminders'), api.get('/api/reminders/runs')]);
  const labels = await targetLabels(ctx);
  render(main, html`<div class="spread"><h1>Reminders</h1>${ctx.can('reminders:write') ? html`<div class="row"><a class="btn btn-primary" href="#/reminders/new">Add reminder</a><button class="btn" id="run">Run reminders now</button></div>` : ''}</div>
    <div class="card"><h2>Delivery modes</h2><ul>
      <li>${chip('Configured', 'ok')} <strong>In-app notifications</strong>: shown with read/unread state when people open the app. Checked every 15 minutes by the scheduler.</li>
      <li>${chip('Not configured', 'neutral')} <strong>Email</strong>: not set up (owner chose in-app only for now). People do not receive anything while the app is closed.</li>
      <li>${chip('Not configured', 'neutral')} <strong>WhatsApp messages</strong>: a separate integration that needs owner approval and setup. WhatsApp can be used as a meeting location or link.</li>
    </ul><p class="small muted">Retries never send the same reminder twice: each reminder occurrence has a fixed delivery key.</p></div>
    <h2>Scheduled reminders</h2>
    ${list.length ? html`<div class="table-wrap"><table class="stack"><thead><tr><th>For</th><th>When and who</th><th></th></tr></thead><tbody>${list.map((r) => html`<tr><td data-l="For">${r.targetType}: ${labels[r.targetType + ':' + r.targetId] || r.targetId}</td><td data-l="When">${reminderText(r)}</td><td><a href="#/reminders/${r.id}">Edit</a></td></tr>`)}</tbody></table></div>` : emptyState('No reminders yet.')}
    <h2>Recent runs</h2>${runs.length ? html`<div class="table-wrap"><table class="stack"><thead><tr><th>When</th><th>Mode</th><th>By</th><th class="num">Delivered</th></tr></thead><tbody>${runs.slice(0, 15).map((r) => html`<tr><td data-l="When">${fmtDateTime(r.at)}</td><td data-l="Mode">${r.mode}</td><td data-l="By">${r.by}</td><td class="num" data-l="Delivered">${r.sent}</td></tr>`)}</tbody></table></div>` : emptyState('The scheduler has not run yet.')}`);
  main.querySelector('#run')?.addEventListener('click', (e) => busy(e.target, async () => {
    try { const r = await api.post('/api/reminders/run'); toast(`Run complete: ${r.sent} notification(s) delivered in-app.`); ctx.refreshBell(); ctx.refresh(); } catch (er) { toast(errorText(er), 'error'); }
  }));
}

async function targetLabels(ctx) {
  const out = {};
  const add = async (col, cap, label) => { if (!ctx.can(cap)) return []; const l = await api.get(`/api/c/${col}`); for (const r of l) out[col + ':' + r.id] = label(r); return l; };
  await Promise.all([
    add('priorities', 'priorities:read', (r) => r.title), add('obligations', 'finance:read', (r) => `${r.creditor}: ${r.description}`),
    add('meetings', 'meetings:read', (r) => `${r.title} (${meetingWhen(r)})`), add('updates', 'updates:read', (r) => r.title),
  ]);
  return out;
}

export async function reminderEdit(main, p, ctx) {
  const isNew = p[1] === 'new';
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const [tt, tid] = (qs.get('target') || ':').split(':');
  const x = isNew ? { id: newClientId('rm_'), rev: 0, targetType: tt || 'priorities', targetId: tid || '', audience: { roles: ['admin'], userIds: [] }, advanceDays: [1], overdueFollowUp: true, repeatEveryDays: 7, sendTime: '08:00', active: true, message: '' } : await api.get(`/api/c/reminders/${p[1]}`);
  const labels = await targetLabels(ctx);
  const draw = () => {
    const targets = Object.entries(labels).filter(([k]) => k.startsWith(x.targetType + ':'));
    render(main, html`<p><a href="#/reminders">← Reminders</a></p><h1>${isNew ? 'New reminder' : 'Edit reminder'}</h1>
    <form class="form" id="f"><div class="grid2">
      ${field('Reminder for', html`<select name="targetType">${options([['priorities', 'A priority / task'], ['obligations', 'A creditor payment'], ['meetings', 'A meeting'], ['updates', 'A published update']].filter(([k]) => ctx.can({ priorities: 'priorities:read', obligations: 'finance:read', meetings: 'meetings:read', updates: 'updates:read' }[k])), x.targetType)}</select>`)}
      ${field('Item', html`<select name="targetId" required>${options([['', 'Choose…'], ...targets.map(([k, l]) => [k.split(':')[1], l])], x.targetId)}</select>`, { required: true })}
      ${field('Days before the due date / meeting', html`<input name="advanceDays" value="${(x.advanceDays || []).join(', ')}" placeholder="e.g. 7, 1, 0">`, { hint: '0 means on the day. Separate several with commas.' })}
      ${field('Send at (EAT)', html`<input type="time" name="sendTime" value="${x.sendTime || '08:00'}">`)}
      ${x.targetType === 'updates' ? field('Send on date', html`<input type="date" name="sendOn" value="${x.sendOn || ''}">`) : ''}
    </div>
    <label class="check"><input type="checkbox" name="overdueFollowUp" ${x.overdueFollowUp ? raw('checked') : ''}> Follow up when overdue</label>
    ${field('Repeat overdue follow-up every (days)', html`<input type="number" min="1" name="repeatEveryDays" value="${x.repeatEveryDays || 7}">`)}
    <fieldset><legend>Who receives it</legend>${Object.entries(ctx.roles).map(([k, l]) => html`<label class="check"><input type="checkbox" name="role_${k}" ${x.audience?.roles?.includes(k) ? raw('checked') : ''}> ${l}</label>`)}
      <p class="hint">Family members only receive reminders about items that are shared with them (published meetings and updates, shared priorities). Creditor reminders never go to family.</p></fieldset>
    ${field('Message (optional)', html`<input name="message" value="${x.message || ''}">`)}
    <label class="check"><input type="checkbox" name="active" ${x.active !== false ? raw('checked') : ''}> Active</label>
    <div class="actions"><button class="btn btn-primary">Save</button>${!isNew ? html`<button type="button" class="btn btn-danger" id="del">Archive</button>` : ''}</div></form>`);
    const form = main.querySelector('#f');
    form.targetType.addEventListener('change', () => { Object.assign(x, { targetType: form.targetType.value, targetId: '' }); draw(); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = formData(form);
      const rec = { ...x, targetType: v.targetType, targetId: v.targetId, advanceDays: v.advanceDays.split(/[,\s]+/).filter(Boolean).map(Number).filter((n) => n >= 0), sendTime: v.sendTime, sendOn: v.sendOn || null, overdueFollowUp: v.overdueFollowUp, repeatEveryDays: Number(v.repeatEveryDays) || 7, audience: { roles: Object.keys(ctx.roles).filter((k) => v['role_' + k]), userIds: [] }, message: v.message, active: v.active };
      try { await saveRecord('reminders', rec); toast('Reminder saved.'); ctx.go('#/reminders'); } catch (er) { toast(errorText(er), 'error'); }
    });
    main.querySelector('#del')?.addEventListener('click', async () => { try { await api.post(`/api/c/reminders/${x.id}/archive`, { expectedRev: x.rev, reason: 'Removed' }); ctx.go('#/reminders'); } catch (er) { toast(errorText(er), 'error'); } });
  };
  draw();
}

// ------------------------------------------------------------------ projects
export async function projectsAdmin(main, p, ctx) {
  const list = await api.get('/api/c/projects?archived=1');
  render(main, html`<h1>Projects</h1>${note('Spelling variants found in the source files are kept as aliases so imported rows still match. Renaming a project does not change source references.')}
    <div class="table-wrap"><table class="stack"><thead><tr><th>Name</th><th>Part of</th><th>Aliases (comma separated)</th><th>Family description</th><th></th></tr></thead><tbody>
    ${[...list, { id: newClientId('p_'), rev: 0, name: '', aliases: [], parentId: null, _new: true }].map((x) => html`<tr data-id="${x.id}" class="${x.archived ? 'archived' : ''}">
      <td data-l="Name"><input name="name" value="${x.name}" placeholder="${x._new ? 'New project name' : ''}" aria-label="Project name"></td>
      <td data-l="Part of"><select name="parentId" aria-label="Parent project">${options([['', '—'], ...list.filter((y) => y.id !== x.id && !y.parentId).map((y) => [y.id, y.name])], x.parentId || '')}</select></td>
      <td data-l="Aliases"><input name="aliases" value="${(x.aliases || []).join(', ')}" aria-label="Aliases"></td>
      <td data-l="Family description"><input name="familyDescription" value="${x.familyDescription || ''}" aria-label="Family description"></td>
      <td><button class="btn btn-small" data-save="${x.id}">${x._new ? 'Add' : 'Save'}</button> ${!x._new ? html`<button class="btn btn-small" data-arch="${x.id}">${x.archived ? 'Restore' : 'Archive'}</button>` : ''}</td></tr>`)}
    </tbody></table></div>`);
  const byId = Object.fromEntries(list.map((x) => [x.id, x]));
  on(main, 'click', '[data-save]', async (e, b) => {
    const tr = b.closest('tr');
    const get = (n) => tr.querySelector(`[name=${n}]`).value;
    const cur = byId[b.dataset.save] || { id: b.dataset.save, rev: 0 };
    try { await saveRecord('projects', { ...cur, name: get('name').trim(), parentId: get('parentId') || null, aliases: get('aliases').split(',').map((s) => s.trim()).filter(Boolean), familyDescription: get('familyDescription') }); toast('Saved.'); ctx.refresh(); } catch (er) { toast(errorText(er), 'error'); }
  });
  on(main, 'click', '[data-arch]', async (e, b) => {
    const cur = byId[b.dataset.arch];
    try { await api.post(`/api/c/projects/${cur.id}/archive`, { expectedRev: cur.rev, restore: !!cur.archived }); ctx.refresh(); } catch (er) { toast(errorText(er), 'error'); }
  });
}

// ------------------------------------------------------------------ history
export async function history(main, p) {
  const list = await api.get(`/api/c/${p[1]}/${p[2]}/history`);
  render(main, html`<p><a href="javascript:history.back()">← Back</a></p><h1>Change history</h1>
    ${list.length ? html`<ol reversed>${list.slice().reverse().map((v, i, arr) => {
      const prev = arr[i + 1];
      const changed = prev ? Object.keys({ ...v, ...prev }).filter((k) => !['rev', 'updatedAt', 'updatedBy'].includes(k) && JSON.stringify(v[k]) !== JSON.stringify(prev[k])) : ['(created)'];
      return html`<li><strong>Version ${v.rev}</strong> · ${fmtDateTime(v.updatedAt)} · by ${v.updatedBy}<br><span class="small">Changed: ${changed.join(', ')}</span><details><summary class="small">Full version</summary><pre class="mono">${JSON.stringify(v, null, 1)}</pre></details></li>`;
    })}</ol>` : emptyState('No stored versions.')}`);
}

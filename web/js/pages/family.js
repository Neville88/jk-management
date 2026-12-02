// Family portal: Home, Projects, Meetings, Registers, notifications.
// Only calls /api/family/* which returns published, shareable information.
import { api } from '../api.js';
import { html, render, fmtDate, fmtDateTime, isoToKampala, chip, dueLabel, emptyState, on, toast, errorText, fmtUGX, raw } from '../ui.js';
import { PRIORITY_STATUSES, URGENCY } from '../../api/src/domain/priorities.js';

export function statusChip(p) {
  if (p.status === 'done') return chip('Completed', 'ok');
  if (p.overdue) return chip('Overdue', 'bad');
  if (p.status === 'blocked') return chip('Blocked', 'warn');
  if (p.dueSoon) return chip('Due soon', 'warn');
  return chip(PRIORITY_STATUSES[p.status] || p.status, 'neutral');
}

export function meetingWhen(m) {
  const k = isoToKampala(m.startsAt);
  return `${fmtDate(k.date)} at ${k.time} EAT`;
}

function summaryTable(s) {
  if (!s.rows?.length) return '';
  const label = { budget: 'Budget', actual: 'Paid so far', outstanding: 'Still owed' };
  return html`<div class="table-wrap"><table class="stack"><thead><tr><th>Project</th>${s.columns.map((c) => html`<th class="num">${label[c] || c}</th>`)}</tr></thead>
  <tbody>${s.rows.map((r) => html`<tr><td data-l="Project">${r.name}</td>${s.columns.map((c) => html`<td class="num" data-l="${label[c] || c}">${fmtUGX(r[c])}</td>`)}</tr>`)}</tbody></table></div>`;
}

export async function home(main, p, ctx) {
  const d = await api.get('/api/family/home');
  render(main, html`
    <h1>${ctx.guest || window.JK_FAMILY_SITE ? 'Family updates' : `Hello, ${ctx.me.name.split(' ')[0]}`}</h1>
    <nav class="row" aria-label="Sections" style="margin-bottom:12px"><a class="btn" href="#/projects">Projects</a><a class="btn" href="#/meetings">Meetings</a><a class="btn" href="#/registers">Farm registers</a></nav>
    <div class="cards">
      <section class="card">
        <h2>Next meeting</h2>
        ${d.nextMeeting ? html`<a class="card-link" href="#/meetings/${d.nextMeeting.id}"><strong>${d.nextMeeting.title}</strong><br>${meetingWhen(d.nextMeeting)}<br><span class="muted">${d.nextMeeting.callInfo || d.nextMeeting.venue || ''}</span></a>
          <a class="more" href="#/meetings/${d.nextMeeting.id}">See agenda (${d.nextMeeting.agenda.length} items) →</a>` : emptyState('No meeting scheduled yet.')}
      </section>
      <section class="card">
        <h2>Needs a decision</h2>
        ${d.needsDecision.length ? html`<ul>${d.needsDecision.map((a) => html`<li><a href="#/meetings/${d.nextMeeting.id}">${a.text}</a></li>`)}</ul>` : emptyState('Nothing waiting for a family decision.')}
      </section>
      <section class="card">
        <h2>What is due</h2>
        ${d.due.length ? html`<ul>${d.due.map((x) => html`<li><a href="#/fpriority/${x.id}">${x.title}</a> ${statusChip(x)}<br><span class="muted small">${x.project} · ${dueLabel(x.dueDate, x.dueText)}</span></li>`)}</ul>` : emptyState('Nothing shared is overdue or due in the next two weeks.')}
      </section>
      <section class="card">
        <h2>What has changed</h2>
        ${d.changedMeetings.map((m) => html`<p>${chip('Agenda updated', 'info')} <a href="#/meetings/${m.id}">${m.title}</a></p>`)}
        ${d.recentUpdates.length ? html`<ul>${d.recentUpdates.map((u) => html`<li><a href="#/updates/${u.id}">${u.title}</a><br><span class="muted small">${u.project ? u.project + ' · ' : ''}${fmtDateTime(u.publishedAt)}</span></li>`)}</ul>` : emptyState('No updates published yet.')}
      </section>
    </div>
    ${d.summaries.map((s) => html`<section class="card" style="margin-top:12px"><h2 data-help-key="finance summary">${s.title}</h2><p class="muted small">Figures as of ${fmtDate(s.asOf)} (shared ${fmtDateTime(s.publishedAt)}). Not live figures.</p>${s.body ? html`<p>${s.body}</p>` : ''}${summaryTable(s)}</section>`)}
  `);
}

export async function projects(main) {
  const list = await api.get('/api/family/projects');
  const top = list.filter((p) => !p.parentId);
  const kids = (id) => list.filter((p) => p.parentId === id);
  const row = (p, sub) => html`<a class="card card-link" href="#/projects/${p.id}"><h2>${sub ? '↳ ' : ''}${p.name}</h2>
    ${p.total ? html`<p>${p.done} of ${p.total} shared items completed</p><div class="bar-track" role="img" aria-label="${p.done} of ${p.total} completed"><div class="bar-fill" style="width:${Math.round((p.done / p.total) * 100)}%"></div></div>` : html`<p class="muted">No items shared yet.</p>`}
    <p class="muted small">${p.updates} update${p.updates === 1 ? '' : 's'}</p></a>`;
  render(main, html`<h1>Projects</h1><div class="cards">${top.map((p) => html`${row(p)}${kids(p.id).map((k) => row(k, true))}`)}</div>`);
}

export async function project(main, p) {
  const d = await api.get(`/api/family/projects/${p[1]}`);
  render(main, html`<p><a href="#/projects">← Projects</a></p><h1>${d.name}</h1>
    ${d.description ? html`<p>${d.description}</p>` : ''}
    <h2>Shared priorities</h2>
    ${d.priorities.length ? html`<div class="table-wrap"><table class="stack"><thead><tr><th>Item</th><th>Status</th><th>Due</th></tr></thead><tbody>
      ${d.priorities.map((x) => html`<tr><td data-l="Item"><a href="#/fpriority/${x.id}">${x.title}</a>${x.summary ? html`<br><span class="muted small">${x.summary}</span>` : ''}</td><td data-l="Status">${statusChip(x)}</td><td data-l="Due">${dueLabel(x.dueDate, x.dueText)}</td></tr>`)}
    </tbody></table></div>` : emptyState('Nothing shared for this project yet.')}
    <h2>Updates</h2>
    ${d.updates.length ? html`<ul>${d.updates.map((u) => html`<li><a href="#/updates/${u.id}">${u.title}</a> <span class="muted small">${fmtDateTime(u.publishedAt)}</span></li>`)}</ul>` : emptyState('No updates yet.')}`);
}

export async function priority(main, p) {
  const x = await api.get(`/api/family/priorities/${p[1]}`);
  render(main, html`<p><a href="#/projects/${x.projectId}">← ${x.project}</a></p><h1>${x.title}</h1>
    <p>${statusChip(x)} ${x.urgency !== 'unset' ? chip('Urgency: ' + URGENCY[x.urgency].label, x.urgency === 'critical' ? 'bad' : 'neutral') : ''}</p>
    <p><strong>Due:</strong> ${dueLabel(x.dueDate, x.dueText)}</p>${x.summary ? html`<p>${x.summary}</p>` : ''}`);
}

export async function meetings(main) {
  const list = await api.get('/api/family/meetings');
  const nowIso = new Date().toISOString();
  const up = list.filter((m) => m.startsAt >= nowIso);
  const past = list.filter((m) => m.startsAt < nowIso).reverse();
  const item = (m) => html`<li><a href="#/meetings/${m.id}">${m.title}</a> ${m.status === 'cancelled' ? chip('Cancelled', 'bad') : ''} ${m.agendaChangedAt ? chip('Agenda updated', 'info') : ''}<br><span class="muted small">${meetingWhen(m)}</span></li>`;
  render(main, html`<h1>Meetings</h1><h2>Upcoming</h2>${up.length ? html`<ul>${up.map(item)}</ul>` : emptyState('No upcoming meetings.')}
    <h2>Past</h2>${past.length ? html`<ul>${past.map(item)}</ul>` : emptyState('None yet.')}`);
}

export async function meeting(main, p) {
  const m = await api.get(`/api/family/meetings/${p[1]}`);
  render(main, html`<p><a href="#/meetings">← Meetings</a></p><h1>${m.title}</h1>
    ${m.status === 'cancelled' ? html`<p class="errbox">This meeting has been cancelled.</p>` : ''}
    <p><strong>When:</strong> ${meetingWhen(m)}<br>${m.venue ? html`<strong>Where:</strong> ${m.venue}<br>` : ''}${m.callInfo ? html`<strong>How to join:</strong> ${m.callInfo}` : ''}</p>
    ${m.agendaChangedAt ? html`<p class="note">Agenda updated ${fmtDateTime(m.agendaChangedAt)}.</p>` : ''}
    <h2>Agenda</h2>
    ${m.agenda.length ? html`<ol>${m.agenda.map((a) => html`<li>${a.text} ${a.decisionNeeded ? chip('Decision needed', 'warn') : ''} ${a.link ? html`<a class="small" href="${a.link.type === 'priority' ? '#/fpriority/' : '#/updates/'}${a.link.id}">details</a>` : ''}</li>`)}</ol>` : emptyState('Agenda not published yet.')}
    ${m.decisions.length ? html`<h2>Decisions</h2><ul>${m.decisions.map((d) => html`<li>${d.text}</li>`)}</ul>` : ''}
    ${m.actions.length ? html`<h2>Follow-up actions</h2><div class="table-wrap"><table class="stack"><thead><tr><th>Action</th><th>Owner</th><th>Due</th><th>Status</th></tr></thead><tbody>${m.actions.map((a) => html`<tr><td data-l="Action">${a.text}</td><td data-l="Owner">${a.owner || 'Not set'}</td><td data-l="Due">${a.dueDate ? fmtDate(a.dueDate) : 'No date'}</td><td data-l="Status">${a.status === 'done' ? chip('Done', 'ok') : chip('Open', 'neutral')}</td></tr>`)}</tbody></table></div>` : ''}`);
}

export async function update(main, p) {
  const u = await api.get(`/api/family/updates/${p[1]}`);
  render(main, html`<p><a href="#/">← Home</a></p><h1>${u.title}</h1><p class="muted">${u.project ? u.project + ' · ' : ''}Published ${fmtDateTime(u.publishedAt)}</p><div style="white-space:pre-wrap">${u.body}</div>`);
}

export async function registers(main) {
  const r = await api.get('/api/family/registers');
  render(main, html`<h1>Farm registers</h1>
    <p class="note">Summaries of checked and published Lukoola registers. Original sheets, photos and signatures stay with the administrators.</p>
    <h2>Goats: weekly summary <span class="muted small">(Ebya wiiki mu bufunze)</span></h2>
    ${r.goat.length ? html`<div class="table-wrap"><table class="stack"><thead><tr><th>Herd</th><th>Week</th><th class="num">Opening</th><th class="num">Births</th><th class="num">Deaths</th><th class="num">Sales</th><th class="num">Missing</th><th class="num">Closing</th></tr></thead><tbody>
      ${r.goat.sort((a, b) => b.week.localeCompare(a.week)).map((g) => html`<tr><td data-l="Herd">${g.herd}</td><td data-l="Week">${g.week}</td><td class="num" data-l="Opening">${g.opening}</td><td class="num" data-l="Births">${g.births}</td><td class="num" data-l="Deaths">${g.deaths}</td><td class="num" data-l="Sales">${g.sales}</td><td class="num" data-l="Missing">${g.missing}</td><td class="num" data-l="Closing">${g.closing}</td></tr>`)}
    </tbody></table></div>` : emptyState('No goat registers shared yet.')}
    <h2>Coffee: monthly summary <span class="muted small">(Emmwanyi)</span></h2>
    ${r.coffee.length ? html`<div class="table-wrap"><table class="stack"><thead><tr><th>Plot</th><th>Month</th><th class="num">Checks</th><th>Latest check</th><th class="num">Total</th><th class="num">Healthy</th><th class="num">Diseased</th><th class="num">Dead</th><th class="num">Replanted</th></tr></thead><tbody>
      ${r.coffee.map((c) => html`<tr><td data-l="Plot">${c.farm} · ${c.plot}</td><td data-l="Month">${c.month}</td><td class="num" data-l="Checks">${c.checks}</td><td data-l="Latest check">${c.latestCheck ? fmtDate(c.latestCheck) : 'No date'}</td><td class="num" data-l="Total">${c.total}</td><td class="num" data-l="Healthy">${c.healthy}</td><td class="num" data-l="Diseased">${c.diseased}</td><td class="num" data-l="Dead">${c.dead}</td><td class="num" data-l="Replanted">${c.replanted}</td></tr>`)}
    </tbody></table></div>` : emptyState('No coffee registers shared yet.')}`);
}

export async function notifications(main, p, ctx) {
  const list = await api.get('/api/notifications');
  render(main, html`<div class="spread"><h1>Notifications</h1>${list.some((n) => !n.read) ? html`<button class="btn" id="all">Mark all as read</button>` : ''}</div>
    <p class="muted small">Delivered in this app only (no email or WhatsApp messages are sent).</p>
    ${list.length ? html`<ul class="timeline">${list.map((n) => html`<li><span class="small">${fmtDateTime(n.deliveredAt)}</span><div>${n.read ? chip('Read', 'neutral') : chip('Unread', 'info')} <a href="${n.link || '#/'}" data-id="${n.id}" data-read="${n.read ? 1 : 0}">${n.title}</a>${n.body ? html`<br><span class="muted small">${n.body}</span>` : ''}</div></li>`)}</ul>` : emptyState('No notifications.')}`);
  on(main, 'click', 'a[data-id]', async (e, a) => {
    if (a.dataset.read === '0') { try { await api.post(`/api/notifications/${a.dataset.id}/read`); ctx.refreshBell(); } catch {} }
  });
  main.querySelector('#all')?.addEventListener('click', async () => {
    try { await api.post('/api/notifications/read-all'); ctx.refreshBell(); ctx.refresh(); } catch (e) { toast(errorText(e), 'error'); }
  });
}

import { api, saveRecord } from '../api.js';
import { html, render, raw, fmtDate, fmtDateTime, chip, emptyState, note, field, options, formData, on, toast, errorText, busy, newClientId, confirmDialog, isoToKampala } from '../ui.js';
import { kampalaToIso } from '../../api/src/util.js';
import { projectsList, projectOptions, reminderText } from './admin.js';
import { meetingWhen } from './family.js';

export async function list(main, p, ctx) {
  const tab = new URLSearchParams(location.hash.split('?')[1] || '').get('tab') || 'meetings';
  const [ms, ups] = await Promise.all([api.get('/api/c/meetings'), ctx.can('updates:read') ? api.get('/api/c/updates') : []]);
  const statusChip = (s) => (s === 'published' ? chip('Published', 'ok') : s === 'cancelled' ? chip('Cancelled', 'bad') : chip('Draft: admin only', 'warn'));
  render(main, html`<h1>Meetings and updates</h1>
    <nav class="tabs"><a href="#/admin/meetings" ${tab === 'meetings' ? raw('aria-current="page"') : ''}>Meetings</a><a href="#/admin/meetings?tab=updates" ${tab === 'updates' ? raw('aria-current="page"') : ''}>Updates</a></nav>
    ${tab === 'meetings' ? html`<p><a class="btn btn-primary" href="#/admin/meetings/new">Schedule a meeting</a></p>
      ${ms.length ? html`<div class="table-wrap"><table class="stack"><thead><tr><th>Meeting</th><th>When (EAT)</th><th>Where / how</th><th>Agenda</th><th>Status</th></tr></thead><tbody>
      ${ms.sort((a, b) => b.startsAt.localeCompare(a.startsAt)).map((m) => html`<tr><td data-l="Meeting"><a href="#/admin/meetings/${m.id}">${m.title}</a></td><td data-l="When">${meetingWhen(m)}</td><td data-l="Where">${m.callInfo || m.venue || '—'}</td><td data-l="Agenda">${(m.agenda || []).length} items · ${(m.actions || []).filter((a) => a.status !== 'done').length} open actions</td><td data-l="Status">${statusChip(m.status)}</td></tr>`)}
      </tbody></table></div>` : emptyState('No meetings yet.')}`
    : html`<p><a class="btn btn-primary" href="#/admin/updates/new">Write an update</a></p>
      ${ups.length ? html`<ul>${ups.sort((a, b) => (b.publishedAt || b.updatedAt).localeCompare(a.publishedAt || a.updatedAt)).map((u) => html`<li><a href="#/admin/updates/${u.id}">${u.title}</a> ${statusChip(u.status)} <span class="muted small">${u.publishedAt ? fmtDateTime(u.publishedAt) : 'not published'}</span></li>`)}</ul>` : emptyState('No updates yet.')}`}`);
}

export async function edit(main, p, ctx) {
  const isNew = p[1] === 'new';
  const [priorities, obligations, updates, reminders, users] = await Promise.all([
    ctx.can('priorities:read') ? api.get('/api/c/priorities') : [], ctx.can('finance:read') ? api.get('/api/c/obligations') : [],
    ctx.can('updates:read') ? api.get('/api/c/updates') : [], ctx.can('reminders:read') ? api.get('/api/c/reminders') : [], [],
  ]);
  const m = isNew ? { id: newClientId('mt_'), rev: 0, title: '', startsAt: kampalaToIso(ctx.config.today, '19:00'), venue: '', callInfo: '', status: 'draft', agenda: [], decisions: [], actions: [] } : await api.get(`/api/c/meetings/${p[1]}`);
  const local = JSON.parse(JSON.stringify(m));
  const linkOpts = {
    priority: priorities.map((x) => [x.id, x.title + (x.familyVisible ? '' : ' (admin only)')]),
    obligation: obligations.map((x) => [x.id, `${x.creditor}: ${x.description} (admin only)`]),
    update: updates.map((x) => [x.id, x.title + (x.status === 'published' ? '' : ' (draft)')]),
  };
  const draw = () => {
    const k = isoToKampala(local.startsAt);
    const mine = reminders.filter((r) => r.targetType === 'meetings' && r.targetId === m.id);
    render(main, html`<p><a href="#/admin/meetings">← Meetings</a></p>
      <h1>${isNew ? 'Schedule a meeting' : local.title}</h1>
      ${!isNew ? html`<p>${local.status === 'published' ? chip('Published: family can see this', 'ok') : local.status === 'cancelled' ? chip('Cancelled', 'bad') : chip('Draft: only admins and the secretary can see this', 'warn')} ${local.publishedAt ? html`<span class="muted small">First published ${fmtDateTime(local.publishedAt)}</span>` : ''}</p>` : ''}
      <form class="form" id="mf">
        <div class="grid2">
          ${field('Title', html`<input name="title" required value="${local.title}">`, { required: true })}
          ${field('Date', html`<input type="date" name="date" required value="${k.date}">`, { required: true })}
          ${field('Time (East Africa Time)', html`<input type="time" name="time" required value="${k.time}">`, { required: true })}
          ${field('Venue', html`<input name="venue" value="${local.venue || ''}" placeholder="Leave blank for a call">`)}
          ${field('Call instructions', html`<input name="callInfo" value="${local.callInfo || ''}" placeholder="e.g. WhatsApp group call">`, { hint: 'WhatsApp can be the meeting location. The app does not send WhatsApp messages.' })}
        </div>
        <fieldset><legend>Agenda</legend>
          ${local.agenda.length ? html`<ol class="form">${local.agenda.map((a, i) => html`<li><div class="grid2">
            ${field('Item', html`<input data-ag="${i}" data-k="text" value="${a.text}">`)}
            ${field('Link to', html`<select data-ag="${i}" data-k="linkType">${options([['', 'Free text only'], ['priority', 'A priority'], ['obligation', 'A creditor decision'], ['update', 'A project update']], a.linkType)}</select>`)}
            ${a.linkType ? field('Which', html`<select data-ag="${i}" data-k="linkId">${options([['', 'Choose…'], ...(linkOpts[a.linkType] || [])], a.linkId)}</select>`, { hint: a.linkType === 'obligation' ? 'Family sees only the agenda text, never creditor details.' : 'Family only sees the link if the item is shared with them.' }) : ''}
          </div><label class="check"><input type="checkbox" data-ag="${i}" data-k="decisionNeeded" ${a.decisionNeeded ? raw('checked') : ''}> Family decision needed</label> <button type="button" class="btn btn-small btn-danger" data-rm-ag="${i}">Remove</button> <button type="button" class="btn btn-small" data-mv-ag="${i}" aria-label="Move up">↑</button></li>`)}</ol>` : emptyState('No agenda items yet.')}
          <button type="button" class="btn" id="add-ag">Add agenda item</button>
        </fieldset>
        <fieldset><legend>Decisions</legend>
          ${local.decisions.map((d, i) => html`<div class="row"><input data-dc="${i}" data-k="text" value="${d.text}" aria-label="Decision"><label class="check"><input type="checkbox" data-dc="${i}" data-k="shared" ${d.shared !== false ? raw('checked') : ''}> Show to family</label><button type="button" class="btn btn-small btn-danger" data-rm-dc="${i}">Remove</button></div>`)}
          <button type="button" class="btn" id="add-dc">Record a decision</button>
        </fieldset>
        <fieldset><legend>Follow-up actions</legend>
          ${local.actions.map((a, i) => html`<div class="grid2" style="border-bottom:1px solid var(--line);padding-bottom:8px">
            ${field('Action', html`<input data-ac="${i}" data-k="text" value="${a.text}">`)}
            ${field('Owner', html`<input data-ac="${i}" data-k="owner" value="${a.owner || ''}">`)}
            ${field('Due date', html`<input type="date" data-ac="${i}" data-k="dueDate" value="${a.dueDate || ''}">`)}
            ${field('Status', html`<select data-ac="${i}" data-k="status">${options([['open', 'Open'], ['done', 'Done'], ['missed', 'Missed']], a.status)}</select>`)}
            <div><button type="button" class="btn btn-small btn-danger" data-rm-ac="${i}">Remove</button></div></div>`)}
          <button type="button" class="btn" id="add-ac">Add follow-up action</button>
        </fieldset>
        <div class="actions"><button class="btn btn-primary" id="save">Save draft changes</button>${!isNew ? html`<a class="btn" href="#/history/meetings/${m.id}">Change history</a>` : ''}</div>
      </form>
      ${!isNew ? html`<h2>Publish</h2>
        <div class="card"><h3>Family will see</h3>${familyPreview(local, priorities, updates)}</div>
        <label class="check" style="margin-top:8px"><input type="checkbox" id="notify" checked> Notify everyone in the app when published or when the agenda changes</label>
        <div class="actions">${local.status !== 'published' ? html`<button class="btn btn-primary" id="publish">Publish meeting and agenda</button>` : html`<button class="btn" id="unpublish">Unpublish (back to draft)</button>`}${local.status !== 'cancelled' ? html`<button class="btn btn-danger" id="cancel">Cancel meeting</button>` : ''}</div>
        <p class="small muted">Publishing uses the last saved version. Save your edits first.</p>
        <h2>Reminders</h2>${mine.length ? html`<ul>${mine.map((r) => html`<li><a href="#/reminders/${r.id}">${reminderText(r)}</a></li>`)}</ul>` : emptyState('No reminders.')}<a class="btn" href="#/reminders/new?target=meetings:${m.id}">Add reminder</a>` : ''}`);
  };
  const sync = () => {
    const f = main.querySelector('#mf');
    if (!f) return;
    local.title = f.title.value; local.venue = f.venue.value; local.callInfo = f.callInfo.value;
    if (f.date.value && f.time.value) local.startsAt = kampalaToIso(f.date.value, f.time.value);
    for (const [attr, arr] of [['ag', local.agenda], ['dc', local.decisions], ['ac', local.actions]]) {
      main.querySelectorAll(`[data-${attr}]`).forEach((el) => { arr[el.dataset[attr]][el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value; });
    }
  };
  draw();
  main.addEventListener('change', (e) => { if (e.target.dataset.k === 'linkType') { sync(); local.agenda[e.target.dataset.ag].linkId = ''; draw(); } });
  on(main, 'click', '#add-ag', () => { sync(); local.agenda.push({ id: newClientId('ag'), text: '', linkType: '', linkId: '', decisionNeeded: false }); draw(); });
  on(main, 'click', '#add-dc', () => { sync(); local.decisions.push({ text: '', shared: true }); draw(); });
  on(main, 'click', '#add-ac', () => { sync(); local.actions.push({ id: newClientId('ac'), text: '', owner: '', dueDate: '', status: 'open' }); draw(); });
  on(main, 'click', '[data-rm-ag]', (e, b) => { sync(); local.agenda.splice(+b.dataset.rmAg, 1); draw(); });
  on(main, 'click', '[data-mv-ag]', (e, b) => { sync(); const i = +b.dataset.mvAg; if (i > 0) [local.agenda[i - 1], local.agenda[i]] = [local.agenda[i], local.agenda[i - 1]]; draw(); });
  on(main, 'click', '[data-rm-dc]', (e, b) => { sync(); local.decisions.splice(+b.dataset.rmDc, 1); draw(); });
  on(main, 'click', '[data-rm-ac]', (e, b) => { sync(); local.actions.splice(+b.dataset.rmAc, 1); draw(); });
  on(main, 'submit', '#mf', (e) => {
    e.preventDefault();
    sync();
    busy(main.querySelector('#save'), async () => {
      try { const s = await saveRecord('meetings', { ...local, agenda: local.agenda.filter((a) => a.text.trim()), decisions: local.decisions.filter((d) => d.text.trim()), actions: local.actions.filter((a) => a.text.trim()), actions_: undefined }); toast(s.status === 'published' ? 'Saved. Family sees the changes and an "agenda updated" note.' : 'Saved as draft.'); ctx.go(`#/admin/meetings/${s.id}`); ctx.refresh(); } catch (er) { toast(errorText(er), 'error'); }
    });
  });
  const act = (action, msg) => async () => {
    if (action !== 'unpublish' && !(await confirmDialog(msg, { ok: 'Yes' }))) return;
    try { await api.post(`/api/meetings/${m.id}/${action}`, { expectedRev: m.rev, notify: main.querySelector('#notify')?.checked }); toast('Done. Logged in the activity log.'); ctx.refresh(); ctx.refreshBell(); } catch (er) { toast(errorText(er), 'error'); }
  };
  on(main, 'click', '#publish', act('publish', 'Publish this meeting and agenda to all family members?'));
  on(main, 'click', '#unpublish', act('unpublish'));
  on(main, 'click', '#cancel', act('cancel', 'Mark this meeting as cancelled? Family will see it as cancelled if it was published.'));
}

function familyPreview(m, priorities, updates) {
  const vis = (a) => (a.linkType === 'priority' && priorities.find((x) => x.id === a.linkId)?.familyVisible) || (a.linkType === 'update' && updates.find((x) => x.id === a.linkId)?.status === 'published');
  return html`<p><strong>${m.title}</strong><br>${meetingWhen(m)}${m.venue ? html`<br>Where: ${m.venue}` : ''}${m.callInfo ? html`<br>How to join: ${m.callInfo}` : ''}</p>
    <ol>${m.agenda.map((a) => html`<li>${a.text} ${a.decisionNeeded ? chip('Decision needed', 'warn') : ''} ${a.linkId ? (vis(a) ? html`<span class="small">(with link)</span>` : html`<span class="small muted">(link hidden: not shared)</span>`) : ''}</li>`)}</ol>
    ${m.decisions.filter((d) => d.shared !== false).length ? html`<p><strong>Decisions:</strong> ${m.decisions.filter((d) => d.shared !== false).map((d) => d.text).join('; ')}</p>` : ''}
    ${m.actions.length ? html`<p><strong>Actions:</strong> ${m.actions.map((a) => `${a.text} (${a.owner || 'no owner'}, ${a.dueDate ? fmtDate(a.dueDate) : 'no date'})`).join('; ')}</p>` : ''}`;
}

export async function updateEdit(main, p, ctx) {
  const isNew = p[1] === 'new';
  const projects = await projectsList();
  const u = isNew ? { id: newClientId('up_'), rev: 0, title: '', body: '', projectId: '', status: 'draft' } : await api.get(`/api/c/updates/${p[1]}`);
  render(main, html`<p><a href="#/admin/meetings?tab=updates">← Updates</a></p><h1>${isNew ? 'New update' : u.title}</h1>
    ${!isNew ? html`<p>${u.status === 'published' ? chip('Published: family can see this', 'ok') : chip('Draft: admin only', 'warn')}</p>` : ''}
    <form class="form" id="uf">${field('Title', html`<input name="title" required value="${u.title}">`, { required: true })}
    ${field('Project', html`<select name="projectId">${projectOptions(projects, u.projectId, { blank: 'General' })}</select>`)}
    ${field('Text', html`<textarea name="body" rows="8">${u.body}</textarea>`, { hint: 'Write only what family members should see. Do not paste phone numbers or legal document contents.' })}
    <div class="actions"><button class="btn btn-primary">Save</button></div></form>
    ${!isNew ? html`<div class="card" style="margin-top:12px"><h3>Family will see</h3><h4>${u.title}</h4><div style="white-space:pre-wrap">${u.body}</div></div>
      <label class="check"><input type="checkbox" id="notify" checked> Notify everyone in the app</label>
      <div class="actions">${u.status !== 'published' ? html`<button class="btn btn-primary" id="pub">Publish update</button>` : html`<button class="btn" id="unpub">Unpublish</button>`}</div>` : ''}`);
  main.querySelector('#uf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formData(e.target);
    try { const s = await saveRecord('updates', { ...u, ...v, projectId: v.projectId || null }); toast('Saved.'); ctx.go(`#/admin/updates/${s.id}`); ctx.refresh(); } catch (er) { toast(errorText(er), 'error'); }
  });
  const act = (a) => async () => {
    if (a === 'publish' && !(await confirmDialog('Publish this update to all family members?', { ok: 'Publish' }))) return;
    try { await api.post(`/api/updates/${u.id}/${a}`, { expectedRev: u.rev, notify: main.querySelector('#notify')?.checked }); toast(a === 'publish' ? 'Published.' : 'Unpublished.'); ctx.refresh(); ctx.refreshBell(); } catch (er) { toast(errorText(er), 'error'); }
  };
  main.querySelector('#pub')?.addEventListener('click', act('publish'));
  main.querySelector('#unpub')?.addEventListener('click', act('unpublish'));
}

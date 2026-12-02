import { api } from '../api.js';
import { html, render, raw, fmtDateTime, fmtUGX, chip, emptyState, note, field, options, on, toast, errorText, busy } from '../ui.js';
import { readWorkbook } from '../../api/src/import/xlsx.js';

const COL_LABEL = { projects: 'Projects', budgetLines: 'Budget lines', obligations: 'Creditor obligations', priorities: 'Priorities', inventory: 'Inventory', contacts: 'Contacts', cashSnapshots: 'Cash snapshots' };
const STATUS = { new: ['New', 'info'], unchanged: ['Unchanged', 'neutral'], changed: ['Will update', 'warn'], conflict: ['Changed in app: kept', 'bad'], 'missing-from-source': ['No longer in workbook (kept)', 'warn'], 'archived-in-app': ['Archived in app (skipped)', 'neutral'] };
export const recordLink = (col, id) => ({ budgetLines: `#/finance/budget/${id}`, obligations: `#/finance/obligation/${id}`, priorities: `#/priorities/${id}`, contacts: `#/contacts/${id}`, inventory: `#/inventory/${id}`, cashSnapshots: `#/finance/snapshot/${id}`, projects: '#/projects-admin' })[col] || '#/';
const refText = (r) => `${String(r.sheet || '').trim()} › ${r.ref}${r.text ? `: “${r.text}”` : ''}`;

export async function page(main, p, ctx) {
  const runs = await api.get('/api/import/runs');
  render(main, html`<h1>Import the workbook</h1>
    ${note(html`Choose the budget reconciliation workbook (.xlsx). It is read in your browser and stored privately as the original; it is <strong>never changed</strong>. You will see every proposed record, link, ambiguity and skipped row with its sheet and cell before anything is written. Imported records are admin-only until someone shares them with family. Importing the same file again does not create duplicates.`)}
    <div class="card form"><label class="field"><span class="field-label">Workbook file</span><input type="file" id="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label></div>
    <div id="preview"></div>
    <h2>Previous imports</h2>
    ${runs.length ? html`<div class="table-wrap"><table class="stack"><thead><tr><th>When</th><th>By</th><th>File</th><th>Result</th></tr></thead><tbody>${runs.map((r) => html`<tr><td data-l="When">${fmtDateTime(r.at)}</td><td data-l="By">${r.byName}</td><td data-l="File">${r.fileName}</td><td data-l="Result" class="small">${Object.entries(r.written || {}).filter(([, v]) => v).map(([k, v]) => `${v} ${COL_LABEL[k] || k}`).join(', ') || 'No changes'}</td></tr>`)}</tbody></table></div>` : emptyState('No imports yet.')}
    <p><a href="#/review">Open the review queue →</a></p>`);
  main.querySelector('#file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const box = main.querySelector('#preview');
    render(box, html`<p class="loading">Reading ${file.name}…</p>`);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const workbook = await readWorkbook(bytes);
      const up = await api.upload(`/api/files?purpose=source-workbook&name=${encodeURIComponent(file.name)}`, bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      const pv = await api.post('/api/import/preview', { workbook, fileId: up.file.id });
      showPreview(box, pv, { workbook, fileId: up.file.id, fileName: file.name }, ctx);
    } catch (er) {
      render(box, html`<p class="errbox">Could not read this file: ${errorText(er)}</p>`);
    }
  });
}

function showPreview(box, pv, payload, ctx) {
  const byCol = {};
  for (const r of pv.rows) (byCol[r.collection] ||= []).push(r);
  const toWrite = (pv.counts.new || 0) + (pv.counts.changed || 0);
  render(box, html`
    <h2>Preview</h2>
    <div class="card"><h3>Tabs</h3><ul>${pv.tabs.map((t) => html`<li>${chip('Found', 'ok')} ${t.expected}${t.trimmedMatch ? html` <span class="muted small">(actual tab name “${t.actual}” has extra spaces; original kept for traceability)</span>` : ''}</li>`)}
      ${pv.missingTabs.map((t) => html`<li>${chip('Missing', 'bad')} ${t}: records from this tab cannot be imported. Other tabs still work.</li>`)}</ul>
      <p>${Object.entries(pv.counts).map(([k, v]) => html`${chip(`${STATUS[k]?.[0] || k}: ${v}`, STATUS[k]?.[1] || 'neutral')} `)}</p></div>
    <h3>Totals check</h3>
    <div class="table-wrap"><table class="stack"><thead><tr><th>Total</th><th>Source cell</th><th class="num">Workbook total</th><th class="num">Imported</th><th>Result</th></tr></thead><tbody>
      ${pv.totals.map((t) => html`<tr><td data-l="Total">${t.label}<br><span class="muted small">${t.note}</span></td><td data-l="Cell">${String(t.sheet).trim()} › ${t.ref} <span class="mono">=${t.formula}</span></td><td class="num" data-l="Workbook">${fmtUGX(t.cachedValue)}</td><td class="num" data-l="Imported">${fmtUGX(t.imported)}</td><td data-l="Result">${!t.comparable ? chip('Not comparable', 'neutral') : t.match ? chip('Matches', 'ok') : chip('Differs', 'bad')}</td></tr>`)}
    </tbody></table></div>
    <h3>Needs review after import (${pv.reviews.length})</h3>
    <p class="muted small">Proposed links, discrepancies, unknown amounts and dates, and spelling variants. Each keeps its sheet and cell reference. Nothing is linked or decided until an admin confirms it in the review queue.</p>
    <details><summary>Show all ${pv.reviews.length}</summary><ul>${pv.reviews.map((r) => html`<li>${chip(r.kind, r.severity === 'important' ? 'bad' : r.severity === 'check' ? 'warn' : 'neutral')} ${r.previewStatus !== 'new' ? chip(r.previewStatus, 'neutral') : ''} <strong>${r.title}</strong><br><span class="small">${r.detail}</span><br><span class="small muted">${r.refs.map(refText).join(' · ')}</span></li>`)}</ul></details>
    <h3>Proposed records</h3>
    ${Object.entries(byCol).map(([col, rows]) => html`<details><summary>${COL_LABEL[col] || col}: ${rows.length} (${rows.filter((r) => r.status === 'new').length} new, ${rows.filter((r) => r.status === 'changed').length} to update)</summary>
      <div class="table-wrap"><table class="stack"><thead><tr><th>Record</th><th>Source</th><th>Status</th></tr></thead><tbody>${rows.map((r) => html`<tr><td data-l="Record">${r.label}</td><td data-l="Source" class="small">${r.source ? `${String(r.source.sheet).trim()} › ${r.source.ref}` : ''}${r.source?.cues?.length ? html`<br><span class="muted">${r.source.cues.join(', ')}</span>` : ''}</td><td data-l="Status">${chip(STATUS[r.status]?.[0] || r.status, STATUS[r.status]?.[1] || 'neutral')}</td></tr>`)}</tbody></table></div></details>`)}
    <h3>Skipped rows (${pv.skipped.length})</h3>
    <details><summary>Headers, section labels and formula totals that were not imported as records</summary><ul class="small">${pv.skipped.map((s) => html`<li>${String(s.sheet).trim()} › ${s.ref}: ${s.reason}${s.text ? ` (“${s.text}”)` : ''}</li>`)}</ul><p class="small muted">Blank rows are ignored.</p></details>
    <div class="actions"><button class="btn btn-primary" id="commit" ${toWrite === 0 && !pv.reviews.some((r) => r.previewStatus === 'new' || r.previewStatus === 'source-changed') ? raw('disabled') : ''}>Import ${toWrite} record(s)</button></div>
    ${toWrite === 0 ? html`<p class="muted">Nothing new to write: this workbook matches what is already imported.</p>` : ''}`);
  box.querySelector('#commit')?.addEventListener('click', (e) => busy(e.target, async () => {
    try {
      const r = await api.post('/api/import/commit', { ...payload, previewHash: pv.previewHash });
      toast(`Imported. ${Object.values(r.written).reduce((a, b) => a + b, 0)} record(s) written, ${r.reviewItemsWritten} review item(s).`);
      ctx.go('#/review');
    } catch (er) { toast(errorText(er), 'error'); }
  }));
}

export async function review(main, p, ctx) {
  const list = await api.get('/api/c/reviewItems');
  const f = JSON.parse(sessionStorage.getItem('rv.f') || '{"status":"open","kind":""}');
  const kinds = [...new Set(list.map((r) => r.kind))];
  const draw = () => {
    const rows = list.filter((r) => (!f.status || r.status === f.status) && (!f.kind || r.kind === f.kind)).sort((a, b) => ({ important: 0, check: 1, info: 2 }[a.severity] - { important: 0, check: 1, info: 2 }[b.severity]));
    render(main.querySelector('#rv'), rows.length ? html`<p class="muted small">${rows.length} item(s)</p>${rows.map((r) => html`<article class="card" style="margin-bottom:10px">
      <div class="spread"><div>${chip(r.kind, 'info')} ${chip(r.severity, r.severity === 'important' ? 'bad' : r.severity === 'check' ? 'warn' : 'neutral')} ${r.status === 'resolved' ? chip(`Resolved: ${r.resolution}`, 'ok') : ''}</div></div>
      <h3>${r.title}</h3><p>${r.detail}</p>${r.reopenedNote ? html`<p class="warnbox">${r.reopenedNote}</p>` : ''}
      <p class="small"><strong>Source:</strong> ${r.refs.map(refText).join(' · ')}</p>
      ${r.recordRefs?.length || r.link ? html`<p class="small"><strong>Records:</strong> ${[...(r.recordRefs || []), ...(r.link ? [r.link.a, ...[].concat(r.link.b)] : [])].map((x) => html`<a href="${recordLink(x.collection, x.id)}">${x.collection}</a> `)}</p>` : ''}
      ${r.status === 'open' ? html`<div class="form">${field('Note (optional)', html`<input data-note="${r.id}">`)}<div class="actions">
        ${r.kind === 'link' ? html`<button class="btn btn-primary" data-res="same" data-id="${r.id}">Same item: link them</button><button class="btn" data-res="different" data-id="${r.id}">Different: keep separate</button>` : html`<button class="btn btn-primary" data-res="acknowledged" data-id="${r.id}">Reviewed</button>`}
      </div></div>` : html`<p class="small muted">${r.resolvedByName} · ${fmtDateTime(r.resolvedAt)}${r.resolutionNote ? ` · “${r.resolutionNote}”` : ''} <button class="btn btn-small" data-res="reopen" data-id="${r.id}">Reopen</button></p>`}
    </article>`)}` : emptyState('Nothing in this view.'));
  };
  render(main, html`<h1>Review queue</h1>${note('Confirm whether rows from different tabs are the same task, estimate or obligation, and check flagged discrepancies. Every decision is logged. Linking never adds amounts together.')}
    <div class="filters">${field('Status', html`<select id="fs">${options([['open', 'Open'], ['resolved', 'Resolved'], ['', 'All']], f.status)}</select>`)}${field('Type', html`<select id="fk">${options([['', 'All'], ...kinds.map((k) => [k, k])], f.kind)}</select>`)}</div>
    <div id="rv"></div>`);
  main.querySelector('#fs').addEventListener('change', (e) => { f.status = e.target.value; sessionStorage.setItem('rv.f', JSON.stringify(f)); draw(); });
  main.querySelector('#fk').addEventListener('change', (e) => { f.kind = e.target.value; sessionStorage.setItem('rv.f', JSON.stringify(f)); draw(); });
  on(main, 'click', '[data-res]', (e, b) => busy(b, async () => {
    const r = list.find((x) => x.id === b.dataset.id);
    try {
      const updated = await api.post(`/api/review/${r.id}/resolve`, { decision: b.dataset.res, note: main.querySelector(`[data-note="${r.id}"]`)?.value || '', expectedRev: r.rev });
      Object.assign(r, updated);
      toast(b.dataset.res === 'same' ? 'Linked. Both source references are kept.' : 'Saved.');
      draw();
    } catch (er) { toast(errorText(er), 'error'); }
  }));
  draw();
}

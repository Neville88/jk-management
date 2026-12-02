import { api, saveRecord, fileUrl } from '../api.js';
import { html, render, raw, fmtDate, fmtDateTime, chip, emptyState, note, field, options, on, toast, errorText, busy, newClientId, modal, confirmDialog } from '../ui.js';
import { GOAT_FORM as G, COFFEE_FORM as C, validateGoat, validateCoffee, parseCount, goatCalc, rowUsed, sectionUsed, goatFamilySummary, coffeeMonthRecords, coffeeFamilySummary } from '../../api/src/domain/registers.js';
import { regionFor } from '../../api/src/domain/templates.js';
import { MONTH_NAMES } from '../../api/src/util.js';
import { loadImage, rotatedCanvas, cropCanvas, sharpness, BLUR_THRESHOLD, toJpeg } from '../capture.js';

const lbl = (o) => html`${o.en} <span class="lg">(${o.lg})</span>`;
const ownerLabel = (d) => (d.herdOwner === 'other' ? `Other: ${d.herdOwnerOther}` : G.owners.find((o) => o.key === d.herdOwner)?.label || 'No herd owner');
const LOCAL = (id) => `jk.regdraft.${id}`;

// ------------------------------------------------------------------ list
export async function list(main, p, ctx) {
  const [drafts, goats, coffees, incidents] = await Promise.all(['registerDrafts', 'goatWeeks', 'coffeeMonths', 'incidents'].map((c) => api.get(`/api/c/${c}`)));
  const open = drafts.filter((d) => d.status === 'draft');
  render(main, html`<h1>Lukoola registers</h1>
    ${note('Farm workers keep using the paper forms. Photograph a filled sheet (or type it in by hand), check every value against the sheet, then publish. Photos, signatures and drafts stay private to administrators. Only a published summary can be shared with family.')}
    <div class="cards">
      <div class="card"><h2>Goat register <span class="lg muted small">(Embuzi)</span></h2><div class="actions"><a class="btn btn-primary" href="#/admin/registers/new/goat/photo">Photograph a goat sheet</a><a class="btn" href="#/admin/registers/new/goat/manual">Enter by hand</a></div></div>
      <div class="card"><h2>Coffee register <span class="lg muted small">(Emmwanyi)</span></h2><div class="actions"><a class="btn btn-primary" href="#/admin/registers/new/coffee/photo">Photograph a coffee sheet</a><a class="btn" href="#/admin/registers/new/coffee/manual">Enter by hand</a></div></div>
      <div class="card"><h2>Missing or dead goat</h2><p class="small">Report straight away, before the weekly sheet is published.</p><a class="btn btn-danger" href="#/admin/registers/incident">Report an incident now</a></div>
      <div class="card"><h2>Blank paper forms</h2><div class="actions"><a class="btn" href="#/print/goat">Print goat form</a><a class="btn" href="#/print/coffee">Print coffee form</a></div></div>
    </div>
    <h2>Drafts awaiting review (${open.length})</h2>
    ${open.length ? html`<ul>${open.map((d) => html`<li><a href="#/admin/registers/draft/${d.id}">${d.type === 'goat' ? 'Goat' : 'Coffee'} sheet: ${d.type === 'goat' ? `${ownerLabel(d.data)}, week ${d.data.weekNumber || '?'}` : `${d.data.plot || 'plot ?'}`}</a> ${chip(d.source === 'photo' ? 'From photo' : 'Typed by hand', 'neutral')} ${d.blurry ? chip('Photo may be blurry', 'warn') : ''}<br><span class="muted small">Started by ${d.uploadedByName} · ${fmtDateTime(d.createdAt)}</span></li>`)}</ul>` : emptyState('No drafts.')}
    <h2>Published goat weeks</h2>
    ${goats.length ? html`<div class="table-wrap"><table class="stack"><thead><tr><th>Herd</th><th>Week</th><th class="num">Opening</th><th class="num">Closing (recorded)</th><th class="num">Calculated</th><th>Status</th></tr></thead><tbody>${goats.sort((a, b) => b.year - a.year || b.weekNumber - a.weekNumber).map((g) => html`<tr><td data-l="Herd"><a href="#/admin/registers/goatWeeks/${g.id}">${ownerLabel(g.data)}</a></td><td data-l="Week">Week ${g.weekNumber}, ${g.year}</td><td class="num" data-l="Opening">${g.data.openingStock}</td><td class="num" data-l="Closing">${g.data.summary.closing || '—'}</td><td class="num" data-l="Calculated">${g.calc?.closing ?? '—'}</td><td data-l="Status">${g.needsReview ? chip('Flags to review', 'warn') : chip('Checked', 'ok')} ${g.familyVisible ? chip('Shared', 'info') : ''} ${g.corrections?.length ? chip('Corrected', 'neutral') : ''}</td></tr>`)}</tbody></table></div>` : emptyState('None yet.')}
    <h2>Published coffee months</h2>
    ${coffees.length ? html`<div class="table-wrap"><table class="stack"><thead><tr><th>Plot</th><th>Month</th><th class="num">Rows used</th><th>Status</th></tr></thead><tbody>${coffees.map((c) => html`<tr><td data-l="Plot"><a href="#/admin/registers/coffeeMonths/${c.id}">${c.farm} · ${c.plot}</a></td><td data-l="Month">${MONTH_NAMES[c.month - 1]} ${c.year}</td><td class="num" data-l="Rows">${c.rows.filter(rowUsed).length} of 5</td><td data-l="Status">${c.needsReview ? chip('Flags to review', 'warn') : chip('Checked', 'ok')} ${c.familyVisible ? chip('Shared', 'info') : ''}</td></tr>`)}</tbody></table></div>` : emptyState('None yet.')}
    <h2>Incidents</h2>
    ${incidents.length ? html`<ul>${incidents.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((i) => html`<li><a href="#/registers/incidents/${i.id}">${i.type}: ${i.count ?? '?'} goat(s) ${i.ids}</a> ${i.status === 'open' ? chip('Open', 'bad') : chip('Closed', 'neutral')} <span class="muted small">${fmtDate(i.date)} · ${i.reportedByName}</span></li>`)}</ul>` : emptyState('No incidents reported.')}`);
}

// ------------------------------------------------------------------ start: photo or manual
export async function start(main, p, ctx) {
  const [, type, how] = p;
  const key = `jk.newdraft.${type}.${how}`;
  let clientId = sessionStorage.getItem(key);
  if (!clientId) { clientId = newClientId('cl'); sessionStorage.setItem(key, clientId); }
  const create = async (fileIds = [], blurry = false) => {
    const r = await api.post('/api/registers/drafts', { type, fileIds, clientId, blurry });
    sessionStorage.removeItem(key);
    if (r.duplicate === 'same-photo') toast('This photo was already uploaded. Opening the existing draft instead of creating a second copy.', 'warn');
    if (how === 'photo' && !r.duplicate) {
      try { await api.post(`/api/registers/drafts/${r.draft.id}/extract`); } catch (e) { toast('Automatic reading failed. You can enter the values by hand.', 'warn'); }
    }
    ctx.go(`#/admin/registers/draft/${r.draft.id}`);
  };
  if (how === 'manual') {
    render(main, html`<p class="loading">Creating a draft…</p>`);
    try { await create(); } catch (e) { render(main, html`<p class="errbox">${errorText(e)}</p><button class="btn" onclick="location.reload()">Try again</button>`); }
    return;
  }
  render(main, html`<p><a href="#/admin/registers">← Registers</a></p><h1>Photograph the ${type === 'goat' ? 'goat' : 'coffee'} sheet</h1>
    ${note(type === 'coffee' ? 'Get both month sections in one photo if they are on the same sheet. Each month is kept separate.' : 'Lay the sheet flat in good light. Get all four edges in the picture.')}
    <div class="actions"><label class="btn btn-primary">Take photo<input type="file" accept="image/*" capture="environment" id="cam" hidden></label><label class="btn">Choose from gallery<input type="file" accept="image/*" id="gal" hidden></label></div>
    <div id="edit"></div>`);
  let img = null;
  let original = null;
  let quarter = 0;
  let crop = null;
  const draw = () => {
    const base = rotatedCanvas(img, quarter, 1600);
    const out = cropCanvas(base, crop);
    const sharp = sharpness(out);
    const box = main.querySelector('#edit');
    render(box, html`<div class="actions"><button class="btn" id="rl">⟲ Rotate left</button><button class="btn" id="rr">Rotate right ⟳</button><button class="btn" id="cr">${crop ? 'Undo crop' : 'Crop: drag on the photo'}</button></div>
      <p class="small muted">${crop ? 'Cropped.' : 'Drag a box on the photo around the sheet edges, then it is cropped.'}</p>
      ${sharp < BLUR_THRESHOLD ? html`<p class="warnbox">This photo may be blurry (sharpness ${Math.round(sharp)}). Values may be hard to read. Retake it if you can; you can still continue and type the values.</p>` : html`<p class="small">${chip('Sharpness OK', 'ok')}</p>`}
      <canvas class="capture-canvas" id="cv"></canvas>
      <div class="actions"><button class="btn btn-primary" id="use">Use this photo</button></div><p class="small muted" id="st"></p>`);
    const cv = box.querySelector('#cv');
    const shown = crop ? out : base;
    cv.width = shown.width; cv.height = shown.height;
    cv.getContext('2d').drawImage(shown, 0, 0);
    if (!crop) {
      let s = null;
      const pt = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * cv.width, y: ((e.clientY - r.top) / r.height) * cv.height }; };
      cv.onpointerdown = (e) => { s = pt(e); cv.setPointerCapture(e.pointerId); };
      cv.onpointermove = (e) => { if (!s) return; const q = pt(e); const g = cv.getContext('2d'); g.drawImage(base, 0, 0); g.strokeStyle = '#ffbf00'; g.lineWidth = Math.max(3, cv.width / 300); g.strokeRect(s.x, s.y, q.x - s.x, q.y - s.y); };
      cv.onpointerup = (e) => { if (!s) return; const q = pt(e); const r = { x: Math.min(s.x, q.x), y: Math.min(s.y, q.y), w: Math.abs(q.x - s.x), h: Math.abs(q.y - s.y) }; s = null; if (r.w > 40 && r.h > 40) { crop = r; draw(); } };
    }
    box.querySelector('#rl').onclick = () => { quarter--; crop = null; draw(); };
    box.querySelector('#rr').onclick = () => { quarter++; crop = null; draw(); };
    box.querySelector('#cr').onclick = () => { crop = null; draw(); };
    box.querySelector('#use').onclick = (e) => busy(e.target, async () => {
      const stEl = box.querySelector('#st');
      try {
        stEl.textContent = 'Uploading the original photo (private)…';
        const o = await api.upload(`/api/files?purpose=register-photo&name=${encodeURIComponent(original.name)}`, await original.arrayBuffer(), original.type || 'image/jpeg');
        stEl.textContent = 'Uploading the cropped copy…';
        const full = cropCanvas(rotatedCanvas(img, quarter, 2400), crop && { x: crop.x * (2400 / 1600), y: crop.y * (2400 / 1600), w: crop.w * (2400 / 1600), h: crop.h * (2400 / 1600) });
        const jpg = await toJpeg(full.width ? full : out);
        const pr = await api.upload('/api/files?purpose=register-photo-processed&name=processed.jpg', await jpg.arrayBuffer(), 'image/jpeg');
        stEl.textContent = 'Creating the private draft…';
        await create([{ id: o.file.id, kind: 'original' }, { id: pr.file.id, kind: 'processed' }], sharp < BLUR_THRESHOLD);
      } catch (er) {
        stEl.textContent = er.status === 0 ? 'Not sent: you appear to be offline. Press "Use this photo" again when connected. It will not create two copies.' : '';
        toast(errorText(er), 'error');
      }
    });
  };
  const pick = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    original = f;
    try { img = await loadImage(f); quarter = 0; crop = null; draw(); } catch { toast('This image could not be opened. Try a JPEG or PNG photo.', 'error'); }
  };
  main.querySelector('#cam').addEventListener('change', pick);
  main.querySelector('#gal').addEventListener('change', pick);
}

// ------------------------------------------------------------------ path helpers
const getP = (o, path) => path.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
function setP(o, path, v) {
  const ks = path.split('.');
  const last = ks.pop();
  ks.reduce((x, k) => x[k], o)[last] = v;
}

// ------------------------------------------------------------------ review
export async function review(main, p, ctx) {
  let d = await api.get(`/api/c/registerDrafts/${p[1]}`);
  if (d.status !== 'draft') {
    render(main, html`<p><a href="#/admin/registers">← Registers</a></p><h1>This draft is ${d.status}</h1>${(d.publishedRecordIds || []).map((r) => html`<p><a href="#/admin/registers/${r.collection}/${r.id}">Open the published record</a></p>`)}`);
    return;
  }
  // Unsent changes saved on this device (offline / failed save)?
  let local = null;
  try { local = JSON.parse(localStorage.getItem(LOCAL(d.id)) || 'null'); } catch {}
  const state = { data: JSON.parse(JSON.stringify(d.data)), reviewed: { ...(d.reviewed || {}) }, dirty: false, zoom: 1, pane: 'form' };
  const conf = d.extraction?.confidence || {};
  const regions = d.extraction?.regions || {};
  const imgRef = (d.fileIds || []).find((f) => f.kind === 'processed') || (d.fileIds || [])[0];
  const imgUrl = imgRef ? await fileUrl(imgRef.id).catch(() => null) : null;
  const validate = () => (d.type === 'goat' ? validateGoat(state.data) : validateCoffee(state.data));
  const saveLocal = () => { try { localStorage.setItem(LOCAL(d.id), JSON.stringify({ data: state.data, reviewed: state.reviewed, baseRev: d.rev, at: Date.now() })); } catch {} };

  const ann = (path, issues) => {
    const v = getP(state.data, path);
    const iss = issues.filter((i) => i.path === path);
    const err = iss.find((i) => i.level === 'error');
    const warn = iss.find((i) => i.level === 'warning');
    const c = conf[path];
    const s = String(v ?? '').trim();
    const cls = [err ? 'f-err' : warn ? 'f-warn' : '', c !== undefined && c < 0.7 ? 'f-low' : '', s === '' ? 'f-blank' : /^(nil|tewali)$/i.test(s) ? 'f-nil' : ''].join(' ');
    const flags = [err && err.msg, warn && warn.msg, c !== undefined && c < 0.7 ? `Low confidence (${Math.round(c * 100)}%)` : '', s === '' ? 'Blank' : /^(nil|tewali)$/i.test(s) ? `Written: ${s.toUpperCase()}` : ''].filter(Boolean);
    return { cls, flags };
  };
  const inp = (path, issues, { type = 'text', label = '', opts = null, wide = false } = {}) => {
    const a = ann(path, issues);
    const v = getP(state.data, path) ?? '';
    const control = opts ? html`<select data-path="${path}">${options(opts, v)}</select>` : type === 'textarea' ? html`<textarea data-path="${path}">${v}</textarea>` : html`<input data-path="${path}" type="${type}" value="${v}" ${type === 'text' ? raw('autocomplete="off"') : ''} ${wide ? '' : raw('inputmode="text"')}>`;
    const src = imgUrl && (regions[path] || regionFor(d.type, path));
    return html`<label class="field ${a.cls}">${label ? html`<span class="field-label">${label}</span>` : ''}${control}${a.flags.map((f) => html`<span class="cell-flag">${f}</span>`)}${src ? html`<button type="button" class="show-src" data-src="${path}">Show on photo</button>` : ''}</label>`;
  };
  const reviewedBox = (key, title) => html`<label class="check card" style="margin:8px 0"><input type="checkbox" data-reviewed="${key}" ${state.reviewed[key] ? raw('checked') : ''}> I checked “${title}” against the sheet</label>`;

  const goatForm = (issues) => {
    const g = state.data;
    return html`
      <fieldset><legend>${G.farm}: ${G.title} <span class="lg">(${G.titleLg})</span></legend>
        ${field(lbl(G.herdOwner), html`<div class="row">${G.owners.map((o) => html`<label class="check"><input type="radio" name="herd" data-path="herdOwner" value="${o.key}" ${g.herdOwner === o.key ? raw('checked') : ''}>${o.label}</label>`)}</div>${ann('herdOwner', issues).flags.map((f) => html`<span class="cell-flag">${f}</span>`)}`)}
        ${g.herdOwner === 'other' ? inp('herdOwnerOther', issues, { label: 'Other herd owner’s name' }) : ''}
        <div class="grid2">${inp('caretaker', issues, { label: lbl(G.caretaker) })}${inp('openingStock', issues, { label: lbl(G.openingStock) })}${inp('weekNumber', issues, { label: lbl(G.weekNumber), type: 'number' })}${inp('year', issues, { label: 'Year (needed to tell weeks apart)', type: 'number' })}</div>
        ${reviewedBox('header', 'Herd owner, caretaker, opening stock and week')}
      </fieldset>
      <fieldset><legend>Daily counts</legend>
        <p class="hint">Counts: a number, or NIL / TEWALI if written. Leave blank only if the cell is blank. IDs: separate with commas.</p>
        ${g.days.map((day, i) => html`<fieldset style="margin:8px 0"><legend>${G.days[i].lg} / ${G.days[i].en}</legend><div class="grid2">
          ${inp(`days.${i}.date`, issues, { label: lbl(G.columns.date), type: 'date' })}
          ${inp(`days.${i}.morning`, issues, { label: lbl(G.columns.morning) })}
          ${inp(`days.${i}.evening`, issues, { label: lbl(G.columns.evening) })}
          ${inp(`days.${i}.births`, issues, { label: html`${lbl(G.columns.births)}: No.` })}
          ${inp(`days.${i}.birthIds`, issues, { label: 'Kids’ IDs' })}
          <label class="field ${ann(`days.${i}.birthMothers`, issues).cls}"><span class="field-label">Mother ID × number of kids</span><input data-mothers="${i}" value="${(day.birthMothers || []).map((m) => `${m.motherId} x${m.kids}`).join(', ')}" placeholder="e.g. K-07 x2">${ann(`days.${i}.birthMothers`, issues).flags.filter((f) => f !== 'Blank').map((f) => html`<span class="cell-flag">${f}</span>`)}</label>
          ${inp(`days.${i}.missing`, issues, { label: html`${lbl(G.columns.missing)}: No.` })}
          ${inp(`days.${i}.missingIds`, issues, { label: 'Missing IDs' })}
          ${inp(`days.${i}.deaths`, issues, { label: html`${lbl(G.columns.deaths)}: No.` })}
          ${inp(`days.${i}.deathIds`, issues, { label: 'Dead goats’ IDs' })}
          ${inp(`days.${i}.moves`, issues, { label: html`${lbl(G.columns.moves)}: No.` })}
          ${inp(`days.${i}.moveIds`, issues, { label: 'Sold / moved IDs' })}
          ${inp(`days.${i}.moveType`, issues, { label: 'Sale or other movement?', opts: [['unconfirmed', 'Not confirmed'], ['sale', 'Sale'], ['movement', 'Other movement'], ['mixed', 'Both (explain in notes)']] })}
          ${inp(`days.${i}.sig`, issues, { label: lbl(G.columns.sig), opts: [['', 'Not checked'], ['present', 'Signature present on sheet'], ['absent', 'No signature on sheet'], ['unclear', 'Cannot tell from photo']] })}
        </div></fieldset>`)}
        ${reviewedBox('days', 'All seven days')}
      </fieldset>
      <fieldset><legend>${G.summary.title.en} <span class="lg">(${G.summary.title.lg})</span></legend>
        <div class="grid2">${['opening', 'births', 'deaths', 'sales', 'missing', 'closing'].map((k) => inp(`summary.${k}`, issues, { label: html`${lbl(G.summary[k])} (as recorded)` }))}</div>
        ${(() => { const c = goatCalc(g); return html`<p class="note">Calculated from the daily rows (for checking only, never overwrites the sheet): opening ${c.opening ?? '?'} + births ${c.births} − deaths ${c.deaths} − missing ${c.missing} − sales/movements ${c.moves} = <strong>closing ${c.closing ?? '?'}</strong>. Sales confirmed: ${c.sales}; other or unconfirmed movements: ${c.otherMoves}.</p>`; })()}
        ${inp('observations', issues, { label: lbl(G.observations), type: 'textarea' })}
        ${reviewedBox('summary', 'Weekly summary and observations')}
      </fieldset>
      <fieldset><legend>Verification</legend>
        <p class="hint">Copy only what is on the sheet. The verifier is the person named on the paper, not you.</p>
        <div class="grid2">${inp('verifier.name', issues, { label: lbl(G.verifiedBy) })}${inp('verifier.signature', issues, { label: lbl(G.signature), opts: [['', 'Not checked'], ['present', 'Signature present on sheet'], ['absent', 'No signature on sheet'], ['unclear', 'Cannot tell from photo']] })}${inp('verifier.date', issues, { label: lbl(G.date), type: 'date' })}</div>
        ${reviewedBox('verification', 'Verifier name, signature and date')}
      </fieldset>
      <details><summary>${G.instructions.title}</summary><p class="small">${G.instructions.en}</p><p class="small lg">${G.instructions.lg}</p></details>`;
  };

  const coffeeForm = (issues) => {
    const c = state.data;
    const thisYear = new Date().getFullYear();
    return html`
      <fieldset><legend>${C.title} <span class="lg">(${C.titleLg})</span></legend>
        <div class="grid2">${inp('farm', issues, { label: lbl(C.farm) })}${inp('plot', issues, { label: lbl(C.plot) })}${inp('checkedBy', issues, { label: lbl(C.checkedBy) })}</div>
        ${reviewedBox('header', 'Farm, plot and checked by')}
      </fieldset>
      ${c.sections.map((s, si) => html`<fieldset><legend>Section ${si + 1} ${sectionUsed(s) ? '' : html`${chip('Unused', 'neutral')}`}</legend>
        <p class="hint">Each section is one month. Rows stay in the section they were written in.</p>
        <div class="grid2">${inp(`sections.${si}.month`, issues, { label: lbl(C.month), opts: [['', 'Choose'], ...MONTH_NAMES.map((m, i) => [String(i + 1), m])] })}${inp(`sections.${si}.year`, issues, { label: lbl(C.year), opts: [['', 'Choose'], ...[thisYear - 1, thisYear, thisYear + 1].map((y) => [String(y), String(y)])] })}</div>
        ${s.rows.map((r, ri) => html`<details ${rowUsed(r) ? raw('open') : ''} style="margin:6px 0"><summary><strong>${C.columns.week.lg} / ${C.columns.week.en} ${ri + 1}</strong> ${rowUsed(r) ? (r.checkDate ? fmtDate(r.checkDate) : 'no date') : chip('Unused row', 'neutral')}</summary><div class="grid2">
          ${inp(`sections.${si}.rows.${ri}.checkDate`, issues, { label: lbl(C.columns.checkDate), type: 'date' })}
          ${['total', 'healthy', 'diseased', 'dead', 'seedNeeded', 'seedReplanted'].map((k) => inp(`sections.${si}.rows.${ri}.${k}`, issues, { label: lbl(C.columns[k]) }))}
          ${inp(`sections.${si}.rows.${ri}.herbQty`, issues, { label: html`${lbl(C.columns.herbicide)}: quantity` })}
          ${inp(`sections.${si}.rows.${ri}.herbUnit`, issues, { label: 'Herbicide unit', opts: [['', '—'], ...C.units.map((u) => [u, u])] })}
          ${inp(`sections.${si}.rows.${ri}.herbDate`, issues, { label: 'Herbicide application date', type: 'date' })}
          ${inp(`sections.${si}.rows.${ri}.pestQty`, issues, { label: html`${lbl(C.columns.pesticide)}: quantity` })}
          ${inp(`sections.${si}.rows.${ri}.pestUnit`, issues, { label: 'Pesticide unit', opts: [['', '—'], ...C.units.map((u) => [u, u])] })}
          ${inp(`sections.${si}.rows.${ri}.pestDate`, issues, { label: 'Pesticide application date', type: 'date' })}
          ${inp(`sections.${si}.rows.${ri}.appDatesText`, issues, { label: html`${lbl(C.columns.appDates)} as written` })}
          ${inp(`sections.${si}.rows.${ri}.notes`, issues, { label: lbl(C.columns.notes) })}
        </div></details>`)}
        ${sectionUsed(s) ? reviewedBox(`section${si}`, `Section ${si + 1}`) : html`<p class="small muted">Unused sections are not published.</p>`}
      </fieldset>`)}
      <details><summary>${C.reminder.title.lg} / ${C.reminder.title.en}</summary><p class="small lg">${C.reminder.lg}</p><p class="small">${C.reminder.en}</p></details>`;
  };

  const draw = () => {
    const { issues } = validate();
    const errs = issues.filter((i) => i.level === 'error');
    const warns = issues.filter((i) => i.level === 'warning');
    render(main, html`<p><a href="#/admin/registers">← Registers</a></p>
      <h1>Review ${d.type === 'goat' ? 'goat' : 'coffee'} sheet ${chip('Private draft', 'warn')}</h1>
      ${d.extraction ? html`<p class="${d.extraction.status === 'ok' ? 'note' : 'warnbox'}">${d.extraction.message}</p>` : d.source === 'manual' ? note('Entered by hand. Type the values exactly as written on the sheet.') : ''}
      ${d.blurry ? html`<p class="warnbox">The photo may be blurry. Values marked “Low confidence” need extra care. You can type every value by hand.</p>` : ''}
      ${local && local.at > Date.parse(d.updatedAt) && JSON.stringify(local.data) !== JSON.stringify(d.data) ? html`<p class="warnbox">This device has changes that were not saved to the server (${fmtDateTime(new Date(local.at).toISOString())}). <button class="btn btn-small" id="restore">Restore them</button> <button class="btn btn-small" id="drop">Discard them</button></p>` : ''}
      ${imgUrl ? html`<div class="pane-toggle" role="group" aria-label="Show"><button class="btn btn-small ${state.pane === 'image' ? 'btn-primary' : ''}" data-pane="image">Photo</button><button class="btn btn-small ${state.pane === 'form' ? 'btn-primary' : ''}" data-pane="form">Form</button></div>` : ''}
      <div class="review-layout" data-pane="${state.pane}" style="${imgUrl ? '' : 'grid-template-columns:1fr'}">
        ${imgUrl ? html`<div class="image-pane"><div class="image-tools"><button data-zoom="1.25">Zoom in</button><button data-zoom="0.8">Zoom out</button><button data-zoom="0">Fit</button><a href="${imgUrl}" target="_blank" rel="noopener" style="color:#fff">Open full size</a></div><div class="img-wrap" id="iw"><div style="position:relative;width:${state.zoom * 100}%"><img src="${imgUrl}" alt="Photo of the filled register sheet" style="width:100%"><div class="hl" id="hl" hidden></div></div></div></div>` : ''}
        <div class="form-pane"><form class="form" id="rf" novalidate>${d.type === 'goat' ? goatForm(issues) : coffeeForm(issues)}</form></div>
      </div>
      <div class="card" style="margin-top:12px">
        <h2>Before publishing</h2>
        ${errs.length ? html`<p class="errbox">${errs.length} required item(s) to resolve.</p>` : ''}
        ${errs.length || warns.length ? html`<ul class="issues small">${[...errs, ...warns].slice(0, 40).map((i) => html`<li class="lvl-${i.level}">${i.msg} <button type="button" class="show-src" data-goto="${i.path}">go to field</button></li>`)}</ul>` : html`<p>${chip('No problems found', 'ok')}</p>`}
        <div class="actions"><button class="btn" id="save">Save draft</button><button class="btn btn-primary" id="preview">Preview and publish</button><button class="btn btn-danger" id="discard">Discard draft</button></div>
        <p class="small muted" id="savestate">${state.dirty ? 'Unsaved changes (kept on this device).' : `Saved ${fmtDateTime(d.updatedAt)}`}</p>
      </div>`);
    const iw = main.querySelector('#iw');
    if (state.lastScroll && iw) { iw.scrollLeft = state.lastScroll[0]; iw.scrollTop = state.lastScroll[1]; }
  };

  const onInput = (e) => {
    const el = e.target;
    if (el.dataset.path) setP(state.data, el.dataset.path, el.value);
    else if (el.dataset.mothers !== undefined) {
      state.data.days[el.dataset.mothers].birthMothers = el.value.split(',').map((s) => s.trim()).filter(Boolean).map((s) => { const m = s.match(/^(.*?)\s*[x×*]\s*(\d+)$/i); return m ? { motherId: m[1].trim(), kids: Number(m[2]) } : { motherId: s, kids: 0 }; });
    } else if (el.dataset.reviewed) state.reviewed[el.dataset.reviewed] = el.checked;
    else return;
    state.dirty = true;
    saveLocal();
  };
  main.addEventListener('input', onInput);
  main.addEventListener('change', (e) => {
    onInput(e);
    if (e.target.matches('select, input[type=radio], input[type=checkbox], input[type=date]') || e.type === 'change') {
      const iw = main.querySelector('#iw');
      state.lastScroll = iw ? [iw.scrollLeft, iw.scrollTop] : null;
      const y = window.scrollY;
      const focusPath = document.activeElement?.dataset?.path;
      draw();
      window.scrollTo(0, y);
      if (focusPath) main.querySelector(`[data-path="${CSS.escape(focusPath)}"]`)?.focus({ preventScroll: true });
    }
  });
  on(main, 'click', 'button[data-pane]', (e, b) => { state.pane = b.dataset.pane; draw(); });
  on(main, 'click', '[data-zoom]', (e, b) => { const z = Number(b.dataset.zoom); state.zoom = z === 0 ? 1 : Math.min(5, Math.max(1, state.zoom * z)); draw(); });
  const showSrc = (path) => {
    const r = regions[path] || regionFor(d.type, path);
    const hl = main.querySelector('#hl');
    if (!r || !hl) return;
    if (state.pane === 'form' && window.innerWidth <= 900) { state.pane = 'image'; draw(); return showSrc(path); }
    if (state.zoom < 2) { state.zoom = 2.2; draw(); return showSrc(path); }
    Object.assign(hl.style, { left: `${r[0] * 100}%`, top: `${r[1] * 100}%`, width: `${r[2] * 100}%`, height: `${r[3] * 100}%` });
    hl.hidden = false;
    hl.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  };
  on(main, 'click', '[data-src]', (e, b) => showSrc(b.dataset.src));
  on(main, 'click', '[data-goto]', (e, b) => {
    const el = main.querySelector(`[data-path="${CSS.escape(b.dataset.goto)}"]`);
    if (el) { el.closest('details')?.setAttribute('open', ''); if (window.innerWidth <= 900 && state.pane !== 'form') { state.pane = 'form'; draw(); } el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); }
  });

  const save = async () => {
    try {
      d = await saveRecord('registerDrafts', { ...d, data: state.data, reviewed: state.reviewed });
      state.dirty = false;
      try { localStorage.removeItem(LOCAL(d.id)); } catch {}
      local = null;
      return true;
    } catch (er) {
      if (er.status === 409 && er.data?.current) {
        const keep = await confirmDialog('Someone else saved this draft while you were editing. Keep your version (replaces theirs) or load theirs?', { ok: 'Keep mine', cancel: 'Load theirs' });
        if (keep) { d = { ...d, rev: er.data.current.rev }; return save(); }
        d = er.data.current; state.data = JSON.parse(JSON.stringify(d.data)); state.reviewed = { ...(d.reviewed || {}) }; state.dirty = false; draw();
        return false;
      }
      toast(er.status === 0 ? 'Not saved: you appear to be offline. Your changes are kept on this device.' : errorText(er), 'error');
      return false;
    }
  };
  on(main, 'click', '#save', (e, b) => busy(b, async () => { if (await save()) { toast('Draft saved (still private).'); draw(); } }));
  on(main, 'click', '#restore', () => { state.data = local.data; state.reviewed = local.reviewed || {}; state.dirty = true; local = null; draw(); });
  on(main, 'click', '#drop', () => { try { localStorage.removeItem(LOCAL(d.id)); } catch {} local = null; draw(); });
  on(main, 'click', '#discard', async () => {
    if (!(await confirmDialog('Discard this draft? The photo stays in private storage and the action is logged.', { ok: 'Discard' }))) return;
    try { await api.post(`/api/registers/drafts/${d.id}/discard`); try { localStorage.removeItem(LOCAL(d.id)); } catch {} ctx.go('#/admin/registers'); } catch (er) { toast(errorText(er), 'error'); }
  });
  on(main, 'click', '#preview', (e, b) => busy(b, async () => {
    if (!(await save())) return;
    const { issues } = validate();
    const errs = issues.filter((i) => i.level === 'error');
    const warns = issues.filter((i) => i.level === 'warning');
    const fam = d.type === 'goat' ? [goatFamilySummary(state.data)] : coffeeMonthRecords(state.data).map((m) => coffeeFamilySummary(m));
    const dlg = modal(html`
      ${errs.length ? html`<p class="errbox">Resolve these first:</p><ul class="issues">${errs.map((i) => html`<li class="lvl-error">${i.msg}</li>`)}</ul>` : ''}
      <h3>What will be published (admin record)</h3>
      ${d.type === 'goat' ? html`<p>${ownerLabel(state.data)} · week ${state.data.weekNumber}, ${state.data.year} · caretaker ${state.data.caretaker || '(blank)'} · opening ${state.data.openingStock} · recorded closing ${state.data.summary.closing || '(blank)'}</p>` : html`<p>${state.data.farm} · ${state.data.plot}: ${coffeeMonthRecords(state.data).map((m) => `${MONTH_NAMES[m.month - 1]} ${m.year} (${m.rows.filter(rowUsed).length} rows)`).join(', ') || 'no months'}</p>`}
      ${warns.length ? html`<p class="warnbox">${warns.length} value(s) flagged for checking. They will be published exactly as written with a “needs review” note.</p><ul class="issues small">${warns.map((i) => html`<li class="lvl-warning">${i.msg}</li>`)}</ul><label class="check"><input type="checkbox" id="ack"> I understand these flags</label>` : ''}
      <h3>Family will see (if shared)</h3>
      <div class="table-wrap"><table><tbody>${fam.map((f) => html`<tr><td class="small">${Object.entries(f).map(([k, v]) => `${k}: ${v}`).join(' · ')}</td></tr>`)}</tbody></table></div>
      <p class="small muted">Photos, signatures, IDs and caretaker details are never shown to family.</p>
      <label class="check"><input type="checkbox" id="share" checked> Share this summary with family</label>
      <label class="check"><input type="checkbox" id="confirm"> I compared every section with the sheet and the values are correct</label>
      <div id="dup"></div>
      <div class="actions"><button class="btn btn-primary" id="pub" ${errs.length ? raw('disabled') : ''}>Publish</button></div>`, { title: 'Final check before publishing' });
    const publish = async (extra = {}) => {
      try {
        const r = await api.post(`/api/registers/drafts/${d.id}/publish`, { expectedRev: d.rev, confirm: dlg.querySelector('#confirm').checked, ackWarnings: !!dlg.querySelector('#ack')?.checked || !warns.length, shareWithFamily: dlg.querySelector('#share').checked, ...extra });
        dlg.close();
        try { localStorage.removeItem(LOCAL(d.id)); } catch {}
        toast(r.already ? 'Already published (not duplicated).' : 'Published. The review and publication are in the activity log.');
        const first = (r.published || r.draft.publishedRecordIds || [])[0];
        ctx.go(first ? `#/admin/registers/${first.collection}/${first.id}` : '#/admin/registers');
      } catch (er) {
        if (er.status === 409 && er.data?.duplicate) {
          const dup = er.data.duplicate;
          render(dlg.querySelector('#dup'), html`<div class="warnbox"><p><strong>A published register already exists</strong> for this ${dup.collection === 'goatWeeks' ? 'herd and week' : 'farm, plot and month'} (published ${fmtDateTime(dup.publishedAt)}). <a href="#/admin/registers/${dup.collection}/${dup.id}" target="_blank">Open it</a>.</p>
            <p>Choose deliberately: publish this as a correction (the existing version is kept in history) or cancel and keep this as a draft.</p>
            ${field('Reason for the correction', html`<input id="reason">`)}<div class="actions"><button class="btn btn-primary" id="corr">Publish as a correction</button><button class="btn" id="cx">Cancel</button></div></div>`);
          dlg.querySelector('#corr').onclick = () => publish({ resolution: 'correction', correctionReason: dlg.querySelector('#reason').value });
          dlg.querySelector('#cx').onclick = () => dlg.close();
        } else toast(errorText(er), 'error');
      }
    };
    dlg.querySelector('#pub').onclick = (ev) => busy(ev.target, () => publish());
  }));
  draw();
}

// ------------------------------------------------------------------ published record
export async function published(main, p, ctx) {
  const [, col, id] = p;
  const r = await api.get(`/api/c/${col}/${id}`);
  const files = await Promise.all((r.fileIds || []).map(async (f) => ({ ...f, url: await fileUrl(f.id).catch(() => null) })));
  const goat = col === 'goatWeeks';
  const g = r.data;
  render(main, html`<p><a href="#/admin/registers">← Registers</a></p>
    <h1>${goat ? `${ownerLabel(g)}: week ${r.weekNumber}, ${r.year}` : `${r.farm} · ${r.plot}: ${MONTH_NAMES[r.month - 1]} ${r.year}`}</h1>
    <p>${r.needsReview ? chip('Published with flags to review', 'warn') : chip('Published', 'ok')} ${r.familyVisible ? chip('Summary shared with family', 'info') : chip('Admin only', 'neutral')} · reviewed and published by ${r.publishedByName}, ${fmtDateTime(r.publishedAt)} · ${r.entryMethod === 'photo' ? 'from a photo' : 'typed by hand'}</p>
    ${r.flags?.length ? html`<div class="warnbox"><strong>Flags kept for review</strong><ul class="small">${r.flags.map((f) => html`<li>${f.msg}</li>`)}</ul></div>` : ''}
    ${goat ? html`<div class="table-wrap"><table class="stack reg-table"><thead><tr><th>Day</th><th>Date</th><th>Morning</th><th>Evening</th><th>Births</th><th>Missing</th><th>Deaths</th><th>Sales / moves</th><th>Signature</th></tr></thead><tbody>
      ${g.days.map((x, i) => html`<tr><td data-l="Day">${G.days[i].lg} / ${G.days[i].en}</td><td data-l="Date">${x.date ? fmtDate(x.date) : '—'}</td><td data-l="Morning">${x.morning || '—'}</td><td data-l="Evening">${x.evening || '—'}</td><td data-l="Births">${x.births || '—'} ${x.birthIds}${(x.birthMothers || []).length ? html`<br><span class="small">mothers: ${x.birthMothers.map((m) => `${m.motherId} ×${m.kids}`).join(', ')}</span>` : ''}</td><td data-l="Missing">${x.missing || '—'} ${x.missingIds}</td><td data-l="Deaths">${x.deaths || '—'} ${x.deathIds}</td><td data-l="Sales/moves">${x.moves || '—'} ${x.moveIds} ${parseCount(x.moves).n ? html`<br><span class="small">${x.moveType}</span>` : ''}</td><td data-l="Signature">${x.sig || 'not checked'}</td></tr>`)}
      </tbody></table></div>
      <h2>Weekly summary</h2><p>${['opening', 'births', 'deaths', 'sales', 'missing', 'closing'].map((k) => html`<strong>${G.summary[k].en}</strong>: ${g.summary[k] || '(blank)'} · `)}<br><span class="muted">Calculated closing: ${r.calc?.closing ?? '?'}</span></p>
      <p><strong>Observations:</strong> ${g.observations || '—'}</p><p><strong>Verified by:</strong> ${g.verifier.name || '(blank)'} · signature: ${g.verifier.signature || 'not checked'} · ${g.verifier.date ? fmtDate(g.verifier.date) : 'no date'}</p>`
    : html`<p>Checked by: ${r.checkedBy || '(blank)'}</p><div class="table-wrap"><table class="stack reg-table"><thead><tr><th>Week</th><th>Date</th><th>Total</th><th>Healthy</th><th>Diseased</th><th>Dead</th><th>Needed</th><th>Replanted</th><th>Herbicide</th><th>Pesticide</th><th>Notes</th></tr></thead><tbody>
      ${r.rows.map((x, i) => rowUsed(x) ? html`<tr><td data-l="Week">${i + 1}</td><td data-l="Date">${x.checkDate ? fmtDate(x.checkDate) : '—'}</td><td data-l="Total">${x.total}</td><td data-l="Healthy">${x.healthy}</td><td data-l="Diseased">${x.diseased}</td><td data-l="Dead">${x.dead}</td><td data-l="Needed">${x.seedNeeded}</td><td data-l="Replanted">${x.seedReplanted}</td><td data-l="Herbicide">${x.herbQty ? `${x.herbQty} ${x.herbUnit} on ${x.herbDate ? fmtDate(x.herbDate) : '?'}` : '—'}</td><td data-l="Pesticide">${x.pestQty ? `${x.pestQty} ${x.pestUnit} on ${x.pestDate ? fmtDate(x.pestDate) : '?'}` : '—'}</td><td data-l="Notes">${x.notes}${x.appDatesText ? html`<br><span class="small">as written: ${x.appDatesText}</span>` : ''}</td></tr>` : html`<tr><td data-l="Week">${i + 1}</td><td colspan="10">${chip('Unused row', 'neutral')}</td></tr>`)}
    </tbody></table></div>`}
    ${files.length ? html`<h2>Source photo (private)</h2>${files.map((f) => (f.url ? html`<p><a href="${f.url}" target="_blank" rel="noopener">${f.kind === 'original' ? 'Original photo' : 'Cropped copy'}</a></p>` : ''))}` : ''}
    ${r.corrections?.length ? html`<h2>Corrections</h2><ul>${r.corrections.map((c) => html`<li>${fmtDateTime(c.at)} by ${c.byName}: ${c.reason}</li>`)}</ul>` : ''}
    <div class="actions"><button class="btn" id="correct">Correct this record</button><button class="btn" id="share">${r.familyVisible ? 'Stop sharing with family' : 'Share summary with family'}</button><a class="btn" href="#/history/${col}/${id}">Version history</a></div>
    <p class="small muted">A correction starts a new private draft. The published version stays as it is until the correction is reviewed and confirmed.</p>`);
  main.querySelector('#correct').onclick = (e) => busy(e.target, async () => {
    try {
      const type = goat ? 'goat' : 'coffee';
      const { draft } = await api.post('/api/registers/drafts', { type, clientId: newClientId('corr'), fileIds: [] });
      const data = goat ? r.data : (() => { const c = { farm: r.farm, plot: r.plot, checkedBy: r.checkedBy, sections: [{ month: String(r.month), year: String(r.year), rows: r.rows }, { month: '', year: '', rows: draft.data.sections[1].rows }] }; return c; })();
      await saveRecord('registerDrafts', { ...draft, data, fileIds: r.fileIds, notes: `Correction of ${r.key}` });
      ctx.go(`#/admin/registers/draft/${draft.id}`);
    } catch (er) { toast(errorText(er), 'error'); }
  });
  main.querySelector('#share').onclick = () => toast('Sharing is set when publishing. To change it, use "Correct this record" and choose in the final check.', 'warn');
}

// ------------------------------------------------------------------ incidents
export async function incidentNew(main, p, ctx) {
  const id = newClientId('inc_');
  render(main, html`<p><a href="#/admin/registers">← Registers</a></p><h1>Report a goat incident now</h1>
    ${note('This is sent to administrators immediately, before the weekly sheet. It does not change any published register.')}
    <form class="form" id="f"><div class="grid2">
      ${field('What happened', html`<select name="type">${options([['missing', 'Missing / stolen (Ezibuze / Ezibbiddwa)'], ['death', 'Dead goat (Ezifudde)'], ['other', 'Other']], 'missing')}</select>`)}
      ${field(lbl(G.herdOwner), html`<select name="herdOwner">${options([['', 'Not known'], ...G.owners.map((o) => [o.key, o.label])], '')}</select>`)}
      ${field('Date', html`<input type="date" name="date" value="${ctx.config.today}">`)}
      ${field('Number of goats', html`<input name="count" inputmode="numeric">`, { hint: 'Leave blank if not known yet.' })}
      ${field('Goat IDs (tags)', html`<input name="ids">`)}
    </div>${field('What happened', html`<textarea name="description"></textarea>`)}
    ${field('Photos (e.g. dead goats with tags visible)', html`<input type="file" name="photos" accept="image/*" multiple>`)}
    <button class="btn btn-danger" id="send">Report now</button><p class="small muted" id="st"></p></form>`);
  main.querySelector('#f').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    busy(main.querySelector('#send'), async () => {
      try {
        const fileIds = [];
        for (const file of f.photos.files) fileIds.push({ id: (await api.upload(`/api/files?purpose=incident-photo&name=${encodeURIComponent(file.name)}`, await file.arrayBuffer(), file.type || 'image/jpeg')).file.id, kind: 'photo' });
        await api.post('/api/registers/incidents', { id, type: f.type.value, herdOwner: f.herdOwner.value, date: f.date.value, count: f.count.value, ids: f.ids.value, description: f.description.value, fileIds });
        toast('Reported. Administrators have been notified in the app.');
        ctx.go(`#/registers/incidents/${id}`);
      } catch (er) {
        main.querySelector('#st').textContent = er.status === 0 ? 'Not sent: offline. Press "Report now" again when connected (it will not be reported twice).' : '';
        toast(errorText(er), 'error');
      }
    });
  });
}

export async function incident(main, p, ctx) {
  const i = await api.get(`/api/c/incidents/${p[1]}`);
  const urls = await Promise.all((i.fileIds || []).map((f) => fileUrl(f.id).catch(() => null)));
  render(main, html`<p><a href="#/admin/registers">← Registers</a></p><h1>Incident: ${i.type}</h1>
    <p>${i.status === 'open' ? chip('Open', 'bad') : chip('Closed', 'neutral')} · ${fmtDate(i.date)} · reported by ${i.reportedByName} at ${fmtDateTime(i.createdAt)}</p>
    <p><strong>Herd:</strong> ${G.owners.find((o) => o.key === i.herdOwner)?.label || 'not known'} · <strong>Goats:</strong> ${i.count ?? 'not known'} · <strong>IDs:</strong> ${i.ids || 'none written'}</p><p>${i.description}</p>
    ${urls.filter(Boolean).map((u) => html`<p><a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="Incident photo" style="max-width:280px;border-radius:8px"></a></p>`)}
    ${field('Follow-up note', html`<textarea id="fu">${i.followUp || ''}</textarea>`)}
    <div class="actions"><button class="btn" id="save">Save note</button><button class="btn" id="close">${i.status === 'open' ? 'Close incident' : 'Reopen'}</button></div>`);
  const upd = async (changes) => { try { await saveRecord('incidents', { ...i, ...changes }); toast('Saved.'); ctx.refresh(); } catch (er) { toast(errorText(er), 'error'); } };
  main.querySelector('#save').onclick = () => upd({ followUp: main.querySelector('#fu').value });
  main.querySelector('#close').onclick = () => upd({ followUp: main.querySelector('#fu').value, status: i.status === 'open' ? 'closed' : 'open' });
}

// ------------------------------------------------------------------ printable forms
export async function print(main, p) {
  const goat = p[1] === 'goat';
  const blankRow = (n) => Array.from({ length: n }, () => html`<td></td>`);
  render(main, html`<div class="no-print"><p><a href="#/admin/registers">← Registers</a></p><div class="actions"><button class="btn btn-primary" onclick="window.print()">Print</button></div><p class="small muted">Prints on A4 landscape. Dates are left blank so the form can be reused.</p></div>
  ${goat ? html`<div class="paper">
    <h1>${G.farm}</h1><p class="sub" style="font-size:16px">${G.title}</p><p class="sub"><strong>${G.titleLg}</strong></p>
    <p class="sub">${G.herdOwner.en} (<strong>${G.herdOwner.lg}</strong>): ${G.owners.map((o) => html`☐ <strong style="color:${{ Red: '#c62828', Yellow: '#b58900', Green: '#2e7d32' }[o.color] || '#000'}">${o.label}</strong>${o.key === 'other' ? html`: <span class="line" style="min-width:100px"></span>` : ''} `)}</p>
    <div class="meta"><span>${G.caretaker.en}<br><small><strong>(${G.caretaker.lg})</strong></small><br><span class="line" style="min-width:220px"></span></span><span>${G.openingStock.en}<br><small><strong>(${G.openingStock.lg})</strong></small><br><span class="line"></span></span><span>${G.weekNumber.en}<br><small><strong>(${G.weekNumber.lg})</strong></small><br><span class="line" style="min-width:90px"></span></span></div>
    <table><thead><tr><th>${G.columns.date.lg}<small>${G.columns.date.en}</small></th>${['morning', 'evening', 'births', 'missing', 'deaths', 'moves', 'sig'].map((k) => html`<th>${G.columns[k].lg}<small>${G.columns[k].en}${G.columns[k].sub ? html`<br>${G.columns[k].sub}` : ''}</small></th>`)}</tr></thead>
    <tbody>${G.days.map((d) => html`<tr><td><strong>${d.lg}</strong><small>${d.en}</small></td>${blankRow(7)}</tr>`)}</tbody></table>
    <div class="sec"><strong>${G.summary.title.en}</strong> <small>(${G.summary.title.lg})</small></div>
    <div class="sumrow">${['opening', 'births', 'deaths', 'sales', 'missing', 'closing'].map((k) => html`<div>${G.summary[k].en}<br><small><strong>(${G.summary[k].lg})</strong></small><br><span class="line" style="min-width:80px"></span></div>`)}</div>
    <p class="sub">${G.observations.en}<br><small><strong>(${G.observations.lg})</strong></small></p><p><span class="line" style="width:100%"></span></p><p><span class="line" style="width:100%"></span></p>
    <div class="meta"><span>${G.verifiedBy.en}<br><small><strong>(${G.verifiedBy.lg})</strong></small><br><span class="line" style="min-width:220px"></span></span><span>${G.signature.en}<br><small><strong>(${G.signature.lg})</strong></small><br><span class="line" style="min-width:180px"></span></span><span>${G.date.en}<br><small><strong>(${G.date.lg})</strong></small><br><span class="line" style="min-width:110px"></span></span></div>
    <p class="instr">${G.instructions.title}<br>English: ${G.instructions.en}<br><strong>Luganda: ${G.instructions.lg}</strong></p></div>`
  : html`<div class="paper"><h1>${C.titleLg}</h1><p class="sub" style="font-size:16px">${C.title}</p>
    <div class="meta"><span><strong>${C.farm.lg}</strong> / ${C.farm.en}: <span class="line"></span></span><span><strong>${C.plot.lg}</strong> / ${C.plot.en}: <span class="line"></span></span><span><strong>${C.checkedBy.lg}</strong> / ${C.checkedBy.en}: <span class="line"></span></span></div>
    ${[0, 1].map(() => html`<div class="sec"><strong>${C.month.lg}</strong> / ${C.month.en}: <span class="line"></span> &nbsp; <strong>${C.year.lg}</strong> / ${C.year.en}: <span class="line" style="min-width:90px"></span></div>
    <table><thead><tr>${['week', 'checkDate', 'total', 'healthy', 'diseased', 'dead', 'seedNeeded', 'seedReplanted', 'herbicide', 'pesticide', 'appDates', 'notes'].map((k) => html`<th>${C.columns[k].lg}<small>${C.columns[k].en}${C.columns[k].sub ? html`<br>${C.columns[k].sub}` : ''}</small></th>`)}</tr></thead>
    <tbody>${[1, 2, 3, 4, 5].map((n) => html`<tr><td style="text-align:center"><strong>${n}</strong></td>${blankRow(11)}</tr>`)}</tbody></table>`)}
    <p style="font-size:10px"><strong>${C.reminder.title.lg}</strong> / ${C.reminder.title.en}:<br><strong>${C.reminder.lg}</strong><br>${C.reminder.en}</p></div>`}`);
}

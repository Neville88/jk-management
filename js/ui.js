// Small UI helpers: escaped HTML templates, formatting, form helpers, toasts.
import { fmtDate, fmtDateTime, fmtUGX, fmtMonth, isoToKampala, todayKampala } from '../api/src/util.js';

export { fmtDate, fmtDateTime, fmtUGX, fmtMonth, isoToKampala, todayKampala };

const RAW = Symbol('raw');
export function raw(s) {
  return { [RAW]: String(s ?? '') };
}
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
function part(v) {
  if (v === null || v === undefined || v === false) return '';
  if (Array.isArray(v)) return v.map(part).join('');
  if (typeof v === 'object' && RAW in v) return v[RAW];
  return esc(v);
}
/** Tagged template: interpolations are escaped unless wrapped with raw() or html``. */
export function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => { out += part(v) + strings[i + 1]; });
  return raw(out);
}
export function render(el, tpl) {
  el.innerHTML = tpl[RAW] ?? String(tpl);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function on(root, event, selector, fn) {
  root.addEventListener(event, (e) => {
    const t = e.target.closest(selector);
    if (t && root.contains(t)) fn(e, t);
  });
}

export function toast(msg, kind = 'ok') {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), kind === 'error' ? 9000 : 4500);
}

export function errorText(e) {
  if (!e) return 'Something went wrong.';
  if (e.status === 0) return 'You appear to be offline. Nothing was sent. Your changes are kept on this device; try again when connected.';
  let msg = e.message || String(e);
  if (e.data?.issues?.length) msg += ' ' + e.data.issues.map((i) => i.msg).join(' ');
  return msg;
}

/** Status chip with text (never colour alone). */
export function chip(text, tone = 'neutral', title = '') {
  return html`<span class="chip chip-${tone}" ${title ? raw(`title="${esc(title)}"`) : ''}>${text}</span>`;
}

export function money(n, { unknown = 'Unknown' } = {}) {
  return n === null || n === undefined ? unknown : fmtUGX(n);
}

export function relDays(days) {
  if (days === null || days === undefined) return '';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

export function dueLabel(dueDate, dueText, dueMonth) {
  if (dueDate) return fmtDate(dueDate);
  if (dueMonth) return `${fmtMonth(dueMonth)} (month only${dueText ? `, written "${dueText}"` : ''})`;
  if (dueText) return `Not set (note: "${dueText}")`;
  return 'No date';
}

export function field(label, inner, { hint = '', id = '', required = false } = {}) {
  return html`<label class="field" ${id ? raw(`for="${esc(id)}"`) : ''}><span class="field-label">${label}${required ? html` <span class="req" aria-hidden="true">*</span><span class="sr-only">(required)</span>` : ''}</span>${inner}${hint ? html`<span class="hint">${hint}</span>` : ''}</label>`;
}

export function options(list, selected) {
  return list.map(([v, l]) => html`<option value="${v}" ${String(v) === String(selected ?? '') ? raw('selected') : ''}>${l}</option>`);
}

export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
    else out[el.name] = el.value;
  }
  return out;
}

export function emptyState(text) {
  return html`<p class="empty">${text}</p>`;
}

export function note(text) {
  return html`<p class="note">${text}</p>`;
}

export function sourceRefText(src) {
  if (!src) return '';
  return `${String(src.sheet).trim()} › ${src.ref}${src.sheet !== String(src.sheet).trim() ? ' (tab name has a trailing space)' : ''}`;
}

export function sourceBlock(src) {
  if (!src) return '';
  const vals = Object.entries(src.values || {}).map(([k, v]) => `${k}${src.row}: ${v}`).join(' · ');
  return html`<details class="source"><summary>Source: ${sourceRefText(src)}</summary><p class="mono">${vals}</p>${src.cues?.length ? html`<p>Colour cues in the workbook: ${src.cues.join(', ')} (supporting context only)</p>` : ''}</details>`;
}

export function newClientId(prefix) {
  return prefix + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
}

export function modal(contentTpl, { title = '', onMount } = {}) {
  const dlg = document.createElement('dialog');
  dlg.className = 'modal';
  render(dlg, html`<div class="modal-head"><h2>${title}</h2><button class="btn-icon" data-close aria-label="Close">✕</button></div><div class="modal-body">${contentTpl}</div>`);
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelector('[data-close]').addEventListener('click', () => dlg.close());
  dlg.showModal();
  onMount?.(dlg);
  return dlg;
}

export function confirmDialog(message, { ok = 'Confirm', cancel = 'Cancel' } = {}) {
  return new Promise((resolve) => {
    const dlg = modal(html`<p>${message}</p><div class="actions"><button class="btn" data-no>${cancel}</button><button class="btn btn-primary" data-yes>${ok}</button></div>`, { title: 'Please confirm' });
    dlg.querySelector('[data-yes]').onclick = () => { resolve(true); dlg.close(); };
    dlg.querySelector('[data-no]').onclick = () => { resolve(false); dlg.close(); };
    dlg.addEventListener('close', () => resolve(false));
  });
}

/** Busy state on a button while an async action runs; prevents double submits. */
export async function busy(btn, fn) {
  if (btn?.disabled) return;
  const label = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = 'Working…'; }
  try { return await fn(); } finally { if (btn) { btn.disabled = false; btn.textContent = label; } }
}

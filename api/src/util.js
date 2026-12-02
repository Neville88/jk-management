// Shared helpers. Web-standard APIs only, so this runs in Cloudflare Workers,
// Node 20+ and the browser (fictional demo mode).

export const TZ = 'Africa/Kampala';
export const KAMPALA_OFFSET_MIN = 180; // UTC+3 all year, no daylight saving.

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function newId(prefix = '') {
  return prefix + crypto.randomUUID();
}

export async function sha256Hex(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Stable id derived from a source key, so re-imports map to the same record. */
export async function stableId(prefix, key) {
  return prefix + (await sha256Hex(key)).slice(0, 16);
}

// ---------- Dates ----------
// Date-only values are stored as 'YYYY-MM-DD' strings and are never converted
// through a timezone, so they read the same on every device.

export function isDateOnly(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

/** Today's calendar date in Kampala. */
export function todayKampala(now = new Date()) {
  const k = new Date(now.getTime() + KAMPALA_OFFSET_MIN * 60000);
  return k.toISOString().slice(0, 10);
}

export function addDays(dateOnly, days) {
  const [y, m, d] = dateOnly.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

export function daysBetween(a, b) {
  const pa = Date.UTC(...a.split('-').map((n, i) => (i === 1 ? n - 1 : +n)));
  const pb = Date.UTC(...b.split('-').map((n, i) => (i === 1 ? n - 1 : +n)));
  return Math.round((pb - pa) / 86400000);
}

/** Kampala wall-clock date + time ('2026-12-05', '14:30') -> UTC ISO string. */
export function kampalaToIso(date, time = '00:00') {
  return new Date(`${date}T${time}:00+03:00`).toISOString();
}

/** UTC ISO -> { date, time } in Kampala. */
export function isoToKampala(iso) {
  const k = new Date(new Date(iso).getTime() + KAMPALA_OFFSET_MIN * 60000).toISOString();
  return { date: k.slice(0, 10), time: k.slice(11, 16) };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function fmtDate(dateOnly) {
  if (!isDateOnly(dateOnly)) return dateOnly || '';
  const [y, m, d] = dateOnly.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function fmtDateTime(iso) {
  if (!iso) return '';
  const { date, time } = isoToKampala(iso);
  return `${fmtDate(date)}, ${time} EAT`;
}

export function fmtMonth(ym) {
  if (!/^\d{4}-\d{2}$/.test(ym || '')) return ym || '';
  const [y, m] = ym.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/** Parse 'dd/mm/yy' or 'dd/mm/yyyy' (as written in the workbook) to YYYY-MM-DD. */
export function parseDmy(text) {
  const m = String(text || '').match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{2,4})/);
  if (!m) return null;
  let [, d, mo, y] = m;
  if (y.length === 2) y = '20' + y;
  const iso = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const t = new Date(iso + 'T00:00:00Z');
  if (isNaN(t) || t.toISOString().slice(0, 10) !== iso) return null;
  return iso;
}

// ---------- Money (UGX, whole shillings) ----------

export function fmtUGX(n) {
  if (n === null || n === undefined || n === '') return '';
  const v = Math.round(Number(n));
  const s = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (v < 0 ? '-UGX ' : 'UGX ') + s;
}

export function toAmount(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(/[,\s]|UGX/gi, ''));
  return Number.isFinite(n) ? Math.round(n) : null;
}

// ---------- Text ----------

export function clean(s) {
  if (s === null || s === undefined) return '';
  return String(s).replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
}

export function slug(s) {
  return clean(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj && obj[k] !== undefined) out[k] = obj[k];
  return out;
}

export function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Field-level differences between two versions of a record (top-level fields). */
export function diffFields(before, after, ignore = ['rev', 'updatedAt', 'updatedBy']) {
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  const changes = [];
  for (const k of keys) {
    if (ignore.includes(k)) continue;
    const a = before ? before[k] : undefined;
    const b = after ? after[k] : undefined;
    if (!deepEqual(a, b)) changes.push({ field: k, from: summarize(a), to: summarize(b) });
  }
  return changes;
}

function summarize(v) {
  if (v === undefined) return null;
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > 200 ? s.slice(0, 197) + '...' : s;
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

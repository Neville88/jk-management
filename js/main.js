import { api, MODE, setToken, signInUrl, resetDemo, call } from './api.js';
import { html, render, esc, raw, toast, errorText, on } from './ui.js';
import * as family from './pages/family.js';
import * as admin from './pages/admin.js';
import * as finance from './pages/finance.js';
import * as meetings from './pages/meetings.js';
import * as importer from './pages/importer.js';
import * as registers from './pages/registers.js';
import { installHelp } from './help.js';

// The family page (family/index.html) sets JK_FAMILY_SITE: open to anyone with
// the link, read-only, published items only.
const FAMILY_SITE = !!window.JK_FAMILY_SITE;
const main = document.getElementById('main');
// Each page renders into a fresh element so its event handlers are dropped on navigation.
let view = main;
const nav = document.getElementById('nav');
const ctx = { me: null, caps: [], config: {} };
ctx.can = (cap) => ctx.caps.includes('*') && cap !== 'users:manage' ? true : ctx.caps.includes(cap);
ctx.isStaff = () => !FAMILY_SITE && (ctx.can('priorities:read') || ctx.can('meetings:write'));
ctx.preview = () => sessionStorage.getItem('jk.preview') === '1';
ctx.go = (h) => { if (location.hash === h) route(); else location.hash = h; };
ctx.refresh = () => route();
installHelp(main, () => !ctx.isStaff() || ctx.preview());

// ------------------------------------------------------------ session handoff
(function readHash() {
  const m = location.hash.match(/session=([a-f0-9]{64})/);
  if (m) { setToken(m[1]); history.replaceState(null, '', location.pathname + '#/'); }
  if (/signin-error=not-invited/.test(location.hash)) { sessionStorage.setItem('jk.signinError', 'not-invited'); history.replaceState(null, '', location.pathname + '#/signin'); }
})();

const FAMILY_NAV = [['#/', 'Home'], ['#/projects', 'Projects'], ['#/meetings', 'Meetings'], ['#/registers', 'Registers']];
function staffNav() {
  const items = [['#/', 'Home']];
  if (ctx.can('priorities:read')) items.push(['#/priorities', 'Priorities']);
  if (ctx.can('finance:read')) items.push(['#/finance', 'Finance']);
  if (ctx.can('meetings:read')) items.push(['#/admin/meetings', 'Meetings']);
  if (ctx.can('registers:read')) items.push(['#/admin/registers', 'Registers']);
  if (ctx.can('inventory:read')) items.push(['#/inventory', 'Inventory']);
  if (ctx.can('contacts:read')) items.push(['#/contacts', 'Contacts']);
  if (ctx.can('users:manage')) items.push(['#/users', 'Users']);
  if (ctx.can('audit:read')) items.push(['#/activity', 'Activity Log']);
  items.push(['sep']);
  if (ctx.can('import:read')) items.push(['#/import', 'Import & review']);
  if (ctx.can('reminders:read')) items.push(['#/reminders', 'Reminders']);
  if (ctx.can('projects:write')) items.push(['#/projects-admin', 'Projects']);
  items.push(['#/preview', 'Family preview']);
  items.push(['family/', 'Open family page ↗']);
  return items;
}

function drawChrome() {
  const banner = document.getElementById('banner');
  const parts = [];
  if (MODE === 'demo' || ctx.config.demo) parts.push(html`<div class="bar bar-demo">FICTIONAL DEMO: all names, amounts and records are made up. ${MODE === 'demo' ? html`Data stays in this browser. <button class="btn-small btn" id="reset-demo">Reset demo</button>` : ''}</div>`);
  if (ctx.me && ctx.isStaff() && ctx.preview()) parts.push(html`<div class="bar bar-preview">Previewing what family members see. <button class="btn btn-small" id="end-preview">Back to admin workspace</button></div>`);
  if (!navigator.onLine) parts.push(html`<div class="bar bar-offline">You are offline. Changes cannot be sent until you reconnect.</div>`);
  render(banner, html`${parts}`);
  document.getElementById('reset-demo')?.addEventListener('click', resetDemo);
  document.getElementById('end-preview')?.addEventListener('click', () => { sessionStorage.removeItem('jk.preview'); ctx.go('#/'); });

  const menuBtn = document.getElementById('menu-btn');
  const bell = document.getElementById('bell');
  if (!ctx.me) { render(nav, ''); menuBtn.hidden = true; bell.hidden = true; return; }
  menuBtn.hidden = false;
  bell.hidden = !!ctx.guest || FAMILY_SITE;
  const items = ctx.isStaff() && !ctx.preview() ? staffNav() : FAMILY_NAV;
  const cur = '#/' + (location.hash.slice(2).split('/')[0] || '');
  const tail = FAMILY_SITE || ctx.guest ? '' : html`<span class="nav-user">${ctx.me.name}</span><a href="#/signout">${ctx.config.authMode === 'open' ? 'Switch person' : 'Sign out'}</a>`;
  render(nav, html`${items.map(([h, l]) => h === 'sep' ? html`<span class="nav-sep" aria-hidden="true"></span>` : html`<a href="${h}" ${h.startsWith('#') ? '' : raw('target="_blank" rel="noopener"')} ${(h === cur || (h !== '#/' && location.hash.startsWith(h))) ? raw('aria-current="page"') : ''}>${l}</a>`)}${tail}`);
}

document.getElementById('menu-btn').addEventListener('click', (e) => {
  const open = nav.classList.toggle('open');
  e.currentTarget.setAttribute('aria-expanded', String(open));
});
nav.addEventListener('click', (e) => { if (e.target.closest('a')) { nav.classList.remove('open'); document.getElementById('menu-btn').setAttribute('aria-expanded', 'false'); } });
window.addEventListener('online', drawChrome);
window.addEventListener('offline', drawChrome);

export async function refreshBell() {
  if (!ctx.me) return;
  try {
    const list = await api.get('/api/notifications');
    const unread = list.filter((n) => !n.read).length;
    const el = document.getElementById('bell-count');
    el.hidden = unread === 0;
    el.textContent = unread;
    document.getElementById('bell').setAttribute('aria-label', `Notifications, ${unread} unread`);
  } catch {}
}
ctx.refreshBell = refreshBell;

// ------------------------------------------------------------ sign-in
async function signInPage() {
  const err = sessionStorage.getItem('jk.signinError');
  sessionStorage.removeItem('jk.signinError');
  let people = null;
  try { people = await call('GET', '/auth/people'); } catch {}
  if (people) return pickNamePage(people);
  let devUsers = null;
  try { const r = await call('GET', '/auth/dev-users'); devUsers = r; } catch {}
  render(view, html`<div class="card" style="max-width:560px;margin:24px auto">
    <h1>JK Management</h1>
    <p>Private family management. Access is by invitation only.</p>
    ${err ? html`<p class="errbox">That email address has not been invited. Ask an administrator to invite you.</p>` : ''}
    ${devUsers ? html`
      <p class="note">${MODE === 'demo' ? 'Fictional demo: choose a test account to see each access level.' : 'Development sign-in (local only). Choose a test account.'}</p>
      <div class="form">${devUsers.map((u) => html`<button class="btn" data-email="${u.email}">${u.name} <span class="muted">(${u.role}${u.status === 'invited' ? ', invited' : ''})</span></button>`)}</div>
      ${devUsers.length === 0 ? html`<form class="form" id="boot"><label class="field"><span class="field-label">Bootstrap administrator email</span><input name="email" value="owner@example.test"></label><button class="btn btn-primary">Sign in</button></form>` : ''}`
    : html`<p><a class="btn btn-primary" href="${signInUrl()}">Sign in with your email</a></p><p class="muted small">You will receive a one-time code by email from Cloudflare Access.</p>`}
  </div>`);
  const login = async (email) => {
    try {
      const { token } = await api.post('/auth/dev-login', { email });
      setToken(token);
      await boot();
    } catch (e) { toast(errorText(e), 'error'); }
  };
  on(view, 'click', '[data-email]', (e, b) => login(b.dataset.email));
  view.querySelector('#boot')?.addEventListener('submit', (e) => { e.preventDefault(); login(e.target.email.value.trim()); });
}

function pickNamePage(people) {
  render(view, html`<div class="card" style="max-width:480px;margin:24px auto">
    <h1>JK Management</h1>
    <p>Admin workspace. Choose your name so the activity log shows who did what.</p>
    ${people.length ? html`<form class="form" id="pick">
      <label class="field"><span class="field-label">Who are you?</span>
        <select name="who" required><option value="">Choose your name…</option>${people.map((u) => html`<option value="${u.id}">${u.name}</option>`)}</select></label>
      <button class="btn btn-primary">Continue</button></form>`
    : html`<p class="errbox">No admins are set up yet. Set ADMIN_NAMES on the server (see docs/DEPLOY.md).</p>`}
    <p class="muted small">Family members: use the family page link instead. <a href="family/">Go to the family page</a></p>
  </div>`);
  view.querySelector('#pick')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = e.target.who.value;
    if (!id) return;
    try {
      const { token } = await api.post('/auth/pick', { userId: id });
      setToken(token);
      await boot();
    } catch (er) { toast(errorText(er), 'error'); }
  });
}

// ------------------------------------------------------------ routes
const routes = [
  [/^#\/signin$/, () => signInPage()],
  [/^#\/signout$/, async () => { try { await api.post('/api/logout'); } catch {} setToken(null); ctx.me = null; sessionStorage.removeItem('jk.preview'); drawChrome(); ctx.go('#/signin'); }],
  [/^#\/preview$/, () => { sessionStorage.setItem('jk.preview', '1'); ctx.go('#/'); }],
  [/^#\/?$/, (p) => (ctx.isStaff() && !ctx.preview() ? admin.dashboard(view, p, ctx) : family.home(view, p, ctx))],
  [/^#\/notifications$/, (p) => family.notifications(view, p, ctx)],
  [/^#\/projects$/, (p) => family.projects(view, p, ctx)],
  [/^#\/projects\/([\w-]+)$/, (p) => family.project(view, p, ctx)],
  [/^#\/meetings$/, (p) => (ctx.isStaff() && !ctx.preview() ? ctx.go('#/admin/meetings') : family.meetings(view, p, ctx))],
  [/^#\/meetings\/([\w-]+)$/, (p) => (ctx.can('meetings:read') && !ctx.preview() ? ctx.go(`#/admin/meetings/${p[1]}`) : family.meeting(view, p, ctx))],
  [/^#\/updates\/([\w-]+)$/, (p) => (ctx.can('updates:write') && !ctx.preview() ? ctx.go(`#/admin/updates/${p[1]}`) : family.update(view, p, ctx))],
  [/^#\/registers$/, (p) => (ctx.can('registers:read') && !ctx.preview() ? ctx.go('#/admin/registers') : family.registers(view, p, ctx))],
  [/^#\/fpriority\/([\w-]+)$/, (p) => family.priority(view, p, ctx)],

  [/^#\/priorities$/, (p) => admin.priorities(view, p, ctx)],
  [/^#\/priorities\/([\w-]+)$/, (p) => admin.priorityEdit(view, p, ctx)],
  [/^#\/timeline$/, (p) => admin.timeline(view, p, ctx)],
  [/^#\/inventory$/, (p) => admin.inventory(view, p, ctx)],
  [/^#\/inventory\/([\w-]+)$/, (p) => admin.inventoryEdit(view, p, ctx)],
  [/^#\/contacts$/, (p) => admin.contacts(view, p, ctx)],
  [/^#\/contacts\/([\w-]+)$/, (p) => admin.contactEdit(view, p, ctx)],
  [/^#\/users$/, (p) => admin.users(view, p, ctx)],
  [/^#\/activity$/, (p) => admin.activity(view, p, ctx)],
  [/^#\/reminders$/, (p) => admin.reminders(view, p, ctx)],
  [/^#\/reminders\/([\w-]+)$/, (p) => admin.reminderEdit(view, p, ctx)],
  [/^#\/projects-admin$/, (p) => admin.projectsAdmin(view, p, ctx)],
  [/^#\/history\/(\w+)\/([\w-]+)$/, (p) => admin.history(view, p, ctx)],

  [/^#\/finance$/, (p) => finance.overview(view, p, ctx)],
  [/^#\/finance\/(\w+)$/, (p) => finance.overview(view, p, ctx)],
  [/^#\/finance\/obligation\/([\w-]+)$/, (p) => finance.obligation(view, p, ctx)],
  [/^#\/finance\/budget\/([\w-]+)$/, (p) => finance.budgetLine(view, p, ctx)],
  [/^#\/finance\/plan\/([\w-]+)$/, (p) => finance.plan(view, p, ctx)],
  [/^#\/finance\/snapshot\/([\w-]+)$/, (p) => finance.snapshot(view, p, ctx)],

  [/^#\/admin\/meetings$/, (p) => meetings.list(view, p, ctx)],
  [/^#\/admin\/meetings\/([\w-]+)$/, (p) => meetings.edit(view, p, ctx)],
  [/^#\/admin\/updates\/([\w-]+)$/, (p) => meetings.updateEdit(view, p, ctx)],

  [/^#\/import$/, (p) => importer.page(view, p, ctx)],
  [/^#\/review$/, (p) => importer.review(view, p, ctx)],

  [/^#\/admin\/registers$/, (p) => registers.list(view, p, ctx)],
  [/^#\/admin\/registers\/new\/(goat|coffee)\/(photo|manual)$/, (p) => registers.start(view, p, ctx)],
  [/^#\/admin\/registers\/draft\/([\w-]+)$/, (p) => registers.review(view, p, ctx)],
  [/^#\/admin\/registers\/(goatWeeks|coffeeMonths)\/([\w-]+)$/, (p) => registers.published(view, p, ctx)],
  [/^#\/registers\/incidents\/([\w-]+)$/, (p) => registers.incident(view, p, ctx)],
  [/^#\/admin\/registers\/incident$/, (p) => registers.incidentNew(view, p, ctx)],
  [/^#\/print\/(goat|coffee)$/, (p) => registers.print(view, p, ctx)],
];

let routing = 0;
async function route() {
  const my = ++routing;
  const hash = location.hash || '#/';
  if (FAMILY_SITE && /^#\/(signin|signout|preview|admin|priorities|finance|inventory|contacts|users|activity|import|review|reminders|projects-admin|history|print)/.test(hash)) { location.hash = '#/'; return; }
  if (!ctx.me && hash !== '#/signin') { location.hash = '#/signin'; return; }
  drawChrome();
  const found = routes.find(([re]) => re.test(hash.split('?')[0]));
  view = document.createElement('div');
  main.replaceChildren(view);
  if (!found) { render(view, html`<h1>Not found</h1><p><a href="#/">Go home</a></p>`); return; }
  try {
    render(view, html`<p class="loading">Loading…</p>`);
    await found[1](hash.split('?')[0].match(found[0]), ctx);
    if (my === routing) main.focus({ preventScroll: true });
  } catch (e) {
    if (my !== routing) return;
    if (e.status === 403) render(view, html`<h1>No access</h1><p>Your account does not have access to this page. If you think it should, ask an administrator.</p><p><a href="#/">Go home</a></p>`);
    else if (e.status === 404) render(view, html`<h1>Not found</h1><p>This item does not exist or is not shared with you.</p><p><a href="#/">Go home</a></p>`);
    else if (e.status !== 401) render(view, html`<h1>Could not load this page</h1><p class="errbox">${errorText(e)}</p><p><button class="btn" onclick="location.reload()">Try again</button></p>`);
  }
}
window.addEventListener('hashchange', route);

async function boot() {
  try {
    const me = await api.get('/api/me');
    ctx.guest = !!me.guest;
    if (ctx.guest && !FAMILY_SITE) throw new Error('admin sign-in needed');
    ctx.me = me.user;
    ctx.caps = me.caps;
    ctx.config = me.config;
    ctx.roles = me.roles;
    if (!ctx.guest && !FAMILY_SITE) { refreshBell(); setInterval(refreshBell, 60000); }
    if (location.hash === '#/signin' || !location.hash) location.hash = '#/';
  } catch {
    ctx.me = null;
  }
  route();
}
boot();

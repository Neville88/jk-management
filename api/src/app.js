// JK Management API. One fetch handler used by the Cloudflare Worker, the
// local Node dev server, the tests, and (with fictional data only) the
// in-browser demo. Every private route checks permissions on the server.

import { Db } from './storage.js';
import { HttpError, json, newId, stableId, todayKampala, isoToKampala, addDays, daysBetween, diffFields, toAmount, fmtUGX, fmtDate, isDateOnly } from './util.js';
import { can, capsFor, COLLECTIONS, ROLES, SECRETARY_PRIORITY_FIELDS } from './permissions.js';
import { verifyAccessJwt, createSession, userFromRequest, endSession, accountForEmail, safeReturnUrl, redirect } from './auth.js';
import { obligationStatus, budgetSummary, validateTransaction, planTotals, effectiveDue } from './domain/finance.js';
import { priorityFacts, validatePriority, URGENCY } from './domain/priorities.js';
import { validateGoat, validateCoffee, goatKey, goatCalc, coffeeMonthRecords, goatFamilySummary, coffeeFamilySummary, sectionUsed, blankGoat, blankCoffee } from './domain/registers.js';
import { mapWorkbook } from './import/workbook-map.js';
import { previewImport, commitImport } from './import/importer.js';
import { extract } from './ocr.js';

const SERVER_FIELDS = ['rev', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'importHash', 'importRev', 'importedAt', 'importRunId', 'publishedAt', 'publishedBy'];
const GENERIC_WRITE_BLOCKED = new Set(['transactions', 'files', 'goatWeeks', 'coffeeMonths', 'reviewItems', 'sharedSummaries']);
const MAX_UPLOAD = 15 * 1024 * 1024;
const STAFF_ROLES = ['admin', 'secretary'];
const GUEST = Object.freeze({ id: 'guest', name: 'Family', email: '', role: 'family', status: 'active', guest: true });

export function createApp({ store, env = {}, fetchImpl = fetch, clock = () => new Date() }) {
  const nowIso = () => clock().toISOString();
  const today = () => todayKampala(clock());

  async function audit(db, actor, action, collection, recordId, label, changes = [], extra = {}) {
    const at = nowIso();
    const key = `audit/${at.slice(0, 7)}.json`;
    const entry = { id: newId('a_'), at, actorId: actor?.id || 'system', actorEmail: actor?.email || 'system', actorName: actor?.name || 'System', action, collection, recordId, label: String(label || '').slice(0, 200), changes: (changes || []).slice(0, 40), ...extra };
    for (let i = 0; i < 6; i++) {
      const doc = await db.s.getDoc(key);
      const entries = doc ? doc.data.entries : [];
      try {
        await db.s.putDoc(key, { entries: [...entries, entry] }, doc ? doc.etag : null);
        return entry;
      } catch (e) {
        if (i === 5) throw e;
      }
    }
  }

  // First run in name-picker mode: create the admins listed in ADMIN_NAMES.
  async function ensureAdmins(db) {
    const names = String(env.ADMIN_NAMES || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (!names.length || (await db.list('users', { includeArchived: true })).length) return;
    for (const name of names) {
      const { after } = await db.save('users', { id: newId('u_'), name, email: name.toLowerCase().replace(/[^a-z0-9]+/g, '.') + '@jk.local', role: 'admin', manageUsers: true, status: 'invited', invitedBy: 'setup', invitedAt: nowIso() }, { actorId: 'setup' });
      await audit(db, null, 'invite', 'users', after.id, `${name} (from ADMIN_NAMES setting)`, [{ field: 'role', from: null, to: 'admin' }]);
    }
  }

  // --------------------------------------------------------------- helpers
  const need = (user, cap) => {
    if (!user) throw new HttpError(401, 'Please sign in.');
    if (!can(user, cap)) throw new HttpError(403, 'You do not have access to this.');
  };
  const body = async (req) => {
    try { return await req.json(); } catch { throw new HttpError(400, 'Invalid request body.'); }
  };
  const actorOf = (u) => ({ id: u.id, email: u.email, name: u.name });
  const usersActive = async (db) => (await db.list('users')).filter((u) => u.status !== 'disabled');

  async function notify(db, userIds, { title, body: text = '', link = '', dedupeKey, kind = 'info' }) {
    const existing = await db.all('notifications');
    const recs = [];
    for (const uid of new Set(userIds)) {
      const id = await stableId('n_', `${dedupeKey}|${uid}`);
      if (existing[id]) continue; // already delivered: retries never duplicate
      recs.push({ id, userId: uid, title, body: text, link, kind, read: false, dedupeKey, channel: 'in-app', deliveredAt: nowIso() });
    }
    if (recs.length) await db.saveMany('notifications', recs, { actorId: 'system', now: nowIso() });
    return recs.length;
  }

  async function audienceUsers(db, audience = {}, familyAllowed) {
    const roles = new Set(audience.roles || []);
    const ids = new Set(audience.userIds || []);
    return (await usersActive(db))
      .filter((u) => roles.has(u.role) || ids.has(u.id))
      .filter((u) => familyAllowed || u.role !== 'family')
      .map((u) => u.id);
  }

  // --------------------------------------------------------------- family views
  async function familyData(db) {
    const projects = await db.list('projects');
    const pname = (id) => projects.find((p) => p.id === id)?.name || '';
    const t = today();
    const priorities = (await db.list('priorities')).filter((p) => p.familyVisible).map((p) => {
      const f = priorityFacts(p, t);
      return { id: p.id, title: p.familyTitle || p.title, project: pname(p.projectId), projectId: p.projectId, status: p.status, urgency: p.urgency, dueDate: p.dueDate, dueText: p.dueText, summary: p.familySummary || '', overdue: f.overdue, dueSoon: f.dueSoon };
    });
    const updates = (await db.list('updates')).filter((u) => u.status === 'published').map((u) => ({ id: u.id, title: u.title, body: u.body, projectId: u.projectId, project: pname(u.projectId), publishedAt: u.publishedAt })).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    const visiblePriorityIds = new Set(priorities.map((p) => p.id));
    const visibleUpdateIds = new Set(updates.map((u) => u.id));
    const meetings = (await db.list('meetings')).filter((m) => m.status === 'published' || m.status === 'cancelled' && m.publishedAt).map((m) => ({
      id: m.id, title: m.title, startsAt: m.startsAt, venue: m.venue, callInfo: m.callInfo, status: m.status, publishedAt: m.publishedAt, agendaChangedAt: m.agendaChangedAt || null,
      agenda: (m.agenda || []).map((a) => ({
        id: a.id, text: a.text, decisionNeeded: !!a.decisionNeeded,
        link: a.linkType === 'priority' && visiblePriorityIds.has(a.linkId) ? { type: 'priority', id: a.linkId } : a.linkType === 'update' && visibleUpdateIds.has(a.linkId) ? { type: 'update', id: a.linkId } : null,
      })),
      decisions: (m.decisions || []).filter((d) => d.shared !== false).map((d) => ({ text: d.text })),
      actions: (m.actions || []).map((a) => ({ text: a.text, owner: a.owner, dueDate: a.dueDate, status: a.status })),
    })).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const goat = (await db.list('goatWeeks')).filter((g) => g.familyVisible).map((g) => ({ id: g.id, ...goatFamilySummary(g.data), publishedAt: g.publishedAt }));
    const coffee = (await db.list('coffeeMonths')).filter((c) => c.familyVisible).map((c) => ({ id: c.id, ...coffeeFamilySummary(c), publishedAt: c.publishedAt }));
    const summaries = (await db.list('sharedSummaries')).filter((s) => s.status === 'published').sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    const projectsOut = projects.map((p) => {
      const mine = priorities.filter((x) => x.projectId === p.id);
      return { id: p.id, name: p.name, parentId: p.parentId, description: p.familyDescription || '', total: mine.length, done: mine.filter((x) => x.status === 'done').length, updates: updates.filter((u) => u.projectId === p.id).length };
    });
    return { projects: projectsOut, priorities, updates, meetings, registers: { goat, coffee }, summaries };
  }

  async function familyHome(db) {
    const d = await familyData(db);
    const nowS = nowIso();
    const upcoming = d.meetings.filter((m) => m.status === 'published' && m.startsAt >= nowS);
    const next = upcoming[0] || null;
    return {
      nextMeeting: next,
      needsDecision: next ? next.agenda.filter((a) => a.decisionNeeded) : [],
      due: d.priorities.filter((p) => p.status !== 'done' && (p.overdue || p.dueSoon)).sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')),
      recentUpdates: d.updates.slice(0, 5),
      changedMeetings: d.meetings.filter((m) => m.agendaChangedAt && m.startsAt >= nowS),
      summaries: d.summaries.slice(0, 3).map((s) => ({ id: s.id, kind: s.kind, title: s.title, asOf: s.asOf, body: s.body, columns: s.columns || [], rows: s.rows || [], publishedAt: s.publishedAt })),
    };
  }

  // --------------------------------------------------------------- admin dashboard
  async function adminDashboard(db, user) {
    const t = today();
    const out = {};
    if (can(user, 'priorities:read')) {
      const pr = (await db.list('priorities')).map((p) => ({ ...p, facts: priorityFacts(p, t) }));
      out.urgent = pr.filter((p) => p.facts.urgent).sort((a, b) => URGENCY[a.urgency].rank - URGENCY[b.urgency].rank || (a.dueDate || '9').localeCompare(b.dueDate || '9'));
      out.overdue = pr.filter((p) => p.facts.overdue).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      out.flaggedMissed = pr.filter((p) => p.missedFlag && p.facts.active);
      out.awaiting = { owner: pr.filter((p) => p.facts.active && p.facts.awaiting.includes('owner')).length, date: pr.filter((p) => p.facts.active && p.facts.awaiting.includes('date')).length, estimate: pr.filter((p) => p.facts.active && p.facts.awaiting.includes('estimate')).length };
    }
    if (can(user, 'finance:read')) {
      const txns = await db.list('transactions');
      const obs = (await db.list('obligations')).map((o) => ({ ...o, st: obligationStatus(o, txns, t) }));
      out.payments = {
        overdue: obs.filter((o) => o.st.overdue).sort((a, b) => a.st.daysToDue - b.st.daysToDue),
        dueSoon: obs.filter((o) => o.st.dueSoon).sort((a, b) => a.st.daysToDue - b.st.daysToDue),
        noDueDate: obs.filter((o) => o.st.open && !o.st.due && o.st.balance > 0).length,
        unknownAmount: obs.filter((o) => o.st.status === 'Amount unknown').length,
        forecasts: obs.filter((o) => o.kind === 'forecast' && !o.confirmed).length,
      };
      const snaps = (await db.list('cashSnapshots')).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      out.cashSnapshots = snaps.slice(0, 4);
    }
    if (can(user, 'import:read')) out.openReviewItems = (await db.list('reviewItems')).filter((r) => r.status === 'open').length;
    if (can(user, 'registers:read')) {
      out.registerDrafts = (await db.list('registerDrafts')).filter((d) => d.status === 'draft').length;
      out.openIncidents = (await db.list('incidents')).filter((i) => i.status === 'open');
    }
    const fh = await familyHome(db);
    out.nextMeeting = fh.nextMeeting;
    out.recentUpdates = fh.recentUpdates;
    if (can(user, 'meetings:read')) {
      const ms = (await db.list('meetings')).filter((m) => m.status !== 'cancelled' && m.startsAt >= nowIso()).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      out.nextMeetingAdmin = ms[0] || null;
      out.openActions = (await db.list('meetings')).flatMap((m) => (m.actions || []).filter((a) => a.status !== 'done').map((a) => ({ ...a, meetingId: m.id, meetingTitle: m.title, overdue: a.dueDate && a.dueDate < t })));
    }
    return out;
  }

  // --------------------------------------------------------------- validation hooks
  function validateRecord(col, rec, user, before) {
    const errors = [];
    if (col === 'priorities') errors.push(...validatePriority(rec));
    if (col === 'projects' && !String(rec.name || '').trim()) errors.push('Project name is required.');
    if (col === 'obligations') {
      if (!String(rec.creditor || '').trim()) errors.push('Who is owed is required.');
      if (rec.amountOwed !== null && rec.amountOwed !== undefined && !(Number.isInteger(rec.amountOwed) && rec.amountOwed >= 0)) errors.push('Amount owed must be whole shillings, or leave it unknown.');
      if (rec.dueDate && !isDateOnly(rec.dueDate)) errors.push('Due date must be a date.');
    }
    if (col === 'budgetLines' && rec.estimate !== null && rec.estimate !== undefined && !Number.isInteger(rec.estimate)) errors.push('Estimate must be whole shillings or blank.');
    if (col === 'meetings') {
      if (!String(rec.title || '').trim()) errors.push('Meeting title is required.');
      if (!rec.startsAt || isNaN(new Date(rec.startsAt))) errors.push('Meeting date and time are required.');
    }
    if (col === 'updates' && !String(rec.title || '').trim()) errors.push('Update title is required.');
    if (col === 'paymentPlans' && !(Number(rec.availableCash) >= 0)) errors.push('Enter the cash available for this planning session.');
    if (col === 'reminders') {
      if (!['priorities', 'obligations', 'meetings', 'updates'].includes(rec.targetType)) errors.push('Choose what the reminder is for.');
      if (!rec.targetId) errors.push('Choose the item.');
    }
    if (col === 'cashSnapshots' && !isDateOnly(rec.date)) errors.push('A cash snapshot must have the date it was true on.');
    if (errors.length) throw new HttpError(422, errors.join(' '), { errors });
  }

  async function afterSave(db, user, col, before, after) {
    // Publishing: notify family in-app when the admin asked for it.
    if ((col === 'meetings' || col === 'updates') && after.status === 'published' && after.notifyOnPublish) {
      const firstPublish = before?.status !== 'published';
      const agendaChanged = col === 'meetings' && before?.status === 'published' && JSON.stringify(before.agenda) !== JSON.stringify(after.agenda);
      if (firstPublish || agendaChanged) {
        const ids = (await usersActive(db)).map((u) => u.id);
        const title = col === 'meetings' ? (firstPublish ? `Meeting: ${after.title}` : `Agenda updated: ${after.title}`) : `Update: ${after.title}`;
        const when = col === 'meetings' ? `${fmtDate(isoToKampala(after.startsAt).date)} at ${isoToKampala(after.startsAt).time} EAT` : '';
        await notify(db, ids, { title, body: when, link: col === 'meetings' ? `#/meetings/${after.id}` : `#/updates/${after.id}`, dedupeKey: `publish|${col}|${after.id}|${after.rev}`, kind: 'publish' });
      }
    }
  }

  // --------------------------------------------------------------- reminders
  async function runReminders(db, { manual = false, actor = null } = {}) {
    const t = today();
    const reminders = (await db.list('reminders')).filter((r) => r.active !== false);
    const txns = await db.list('transactions');
    let sent = 0;
    const details = [];
    for (const r of reminders) {
      const target = await db.get(r.targetType, r.targetId);
      if (!target || target.archived) continue;
      let due = null;
      let open = true;
      let label = '';
      let familyAllowed = false;
      let link = '';
      if (r.targetType === 'priorities') {
        due = target.dueDate; open = target.status !== 'done'; label = target.title; familyAllowed = !!target.familyVisible; link = `#/priorities/${target.id}`;
      } else if (r.targetType === 'obligations') {
        const st = obligationStatus(target, txns, t);
        due = st.due?.date || null; open = st.open && (st.balance === null || st.balance > 0); label = `Payment: ${target.creditor}${st.balance ? ' (' + fmtUGX(st.balance) + ')' : ''}`; link = `#/finance/obligation/${target.id}`;
      } else if (r.targetType === 'meetings') {
        due = isoToKampala(target.startsAt).date; open = target.status !== 'cancelled'; label = `Meeting: ${target.title} at ${isoToKampala(target.startsAt).time} EAT`; familyAllowed = target.status === 'published'; link = `#/meetings/${target.id}`;
      } else if (r.targetType === 'updates') {
        due = r.sendOn || null; open = target.status === 'published'; label = `Update: ${target.title}`; familyAllowed = target.status === 'published'; link = `#/updates/${target.id}`;
      }
      if (!due || !open) continue;
      const nowK = isoToKampala(nowIso());
      if ((r.sendTime || '08:00') > nowK.time && !manual) continue;
      const d = daysBetween(t, due);
      let key = null;
      let title = '';
      const advance = [...(r.advanceDays || [1])].sort((a, b) => a - b);
      const hit = advance.find((n) => d >= 0 && d <= n);
      if (hit !== undefined && d >= 0) { key = `${r.id}|adv|${due}|${hit}`; title = d === 0 ? `Due today: ${label}` : `Due in ${d} day${d === 1 ? '' : 's'}: ${label}`; }
      else if (d < 0 && r.overdueFollowUp) {
        const every = r.repeatEveryDays || 7;
        const n = Math.floor((-d - 1) / every);
        key = `${r.id}|overdue|${due}|${n}`; title = `Overdue by ${-d} day${d === -1 ? '' : 's'}: ${label}`;
      }
      if (!key) continue;
      const users = await audienceUsers(db, r.audience, familyAllowed);
      const c = await notify(db, users, { title, body: r.message || '', link, dedupeKey: key, kind: 'reminder' });
      sent += c;
      if (c) details.push({ reminderId: r.id, key, recipients: c });
    }
    const run = { at: nowIso(), mode: 'in-app', manual, sent, details, by: actor?.email || 'scheduler' };
    if (!manual && sent === 0) return run; // keeps storage writes low on the free plan
    const doc = await db.s.getDoc('system/reminder-runs.json');
    const runs = doc ? doc.data.runs : [];
    await db.s.putDoc('system/reminder-runs.json', { runs: [run, ...runs].slice(0, 100) });
    return run;
  }

  async function backup(db) {
    const date = today();
    const keys = await db.s.list('data/');
    for (const k of keys) {
      const d = await db.s.getDoc(k);
      if (d) await db.s.putDoc(`backups/${date}/${k}`, d.data);
    }
    return { date, files: keys.length };
  }

  // --------------------------------------------------------------- register publishing
  async function publishDraft(db, user, draft, b) {
    if (draft.status === 'published') return { already: true, draft }; // retry-safe
    if (draft.status !== 'draft') throw new HttpError(409, 'This draft was discarded.');
    if (b.expectedRev !== draft.rev) throw new HttpError(409, 'This draft was changed by someone else. Reload it before publishing.', { current: draft });
    if (b.confirm !== true) throw new HttpError(422, 'Confirm that you checked every section against the sheet.');
    const sections = draft.type === 'goat' ? ['header', 'days', 'summary', 'verification'] : ['header', ...draft.data.sections.map((s, i) => (sectionUsed(s) ? `section${i}` : null)).filter(Boolean)];
    const missing = sections.filter((s) => !draft.reviewed?.[s]);
    if (missing.length) throw new HttpError(422, `Mark these sections as reviewed first: ${missing.join(', ')}.`);
    const v = draft.type === 'goat' ? validateGoat(draft.data) : validateCoffee(draft.data);
    const errors = v.issues.filter((i) => i.level === 'error');
    if (errors.length) throw new HttpError(422, 'Resolve the required fields first.', { issues: errors });
    const warnings = v.issues.filter((i) => i.level === 'warning');
    if (warnings.length && b.ackWarnings !== true) throw new HttpError(422, 'Acknowledge the flagged values (they will be published with a "needs review" note).', { issues: warnings });
    const at = nowIso();
    const published = [];
    const targets = draft.type === 'goat' ? [{ key: goatKey(draft.data), col: 'goatWeeks', prefix: 'gw_' }] : coffeeMonthRecords(draft.data).map((m) => ({ key: m.key, col: 'coffeeMonths', prefix: 'cm_', month: m }));
    // Duplicate check first, for every target, before anything is written.
    const plan = [];
    for (const tg of targets) {
      const id = await stableId(tg.prefix, tg.key);
      const existing = await db.get(tg.col, id);
      if (existing && !existing.archived && existing.sourceDraftId !== draft.id) {
        if (b.resolution !== 'correction' || !String(b.correctionReason || '').trim()) {
          throw new HttpError(409, 'A published register already exists for this ' + (tg.col === 'goatWeeks' ? 'herd and week' : 'farm, plot and month') + '. Choose "publish as a correction" with a reason, or cancel.', { duplicate: { collection: tg.col, id, key: tg.key, publishedAt: existing.publishedAt, publishedBy: existing.publishedBy } });
        }
      }
      plan.push({ ...tg, id, existing });
    }
    for (const tg of plan) {
      const base = {
        id: tg.id, key: tg.key, sourceDraftId: draft.id, fileIds: (draft.fileIds || []).length ? draft.fileIds : tg.existing?.fileIds || [], entryMethod: draft.source,
        needsReview: warnings.length > 0, flags: warnings, familyVisible: !!b.shareWithFamily,
        reviewedBy: user.id, reviewedByName: user.name, publishedAt: at, publishedBy: user.id, publishedByName: user.name,
        corrections: [...(tg.existing?.corrections || []), ...(tg.existing && tg.existing.sourceDraftId !== draft.id ? [{ at, by: user.id, byName: user.name, reason: b.correctionReason, previousRev: tg.existing.rev, previousDraftId: tg.existing.sourceDraftId }] : [])],
      };
      const rec = tg.col === 'goatWeeks' ? { ...base, data: draft.data, calc: goatCalc(draft.data), herdOwner: draft.data.herdOwner, weekNumber: Number(draft.data.weekNumber), year: Number(draft.data.year) } : { ...base, ...tg.month };
      const { before, after } = await db.save(tg.col, rec, { actorId: user.id, now: at });
      const isCorrection = before && before.sourceDraftId !== draft.id;
      await audit(db, user, isCorrection ? 'register-correction' : 'register-publish', tg.col, after.id, tg.key, isCorrection ? diffFields(before, after).slice(0, 20) : [{ field: 'status', from: 'draft', to: 'published' }], { reason: isCorrection ? b.correctionReason : undefined, sourceDraftId: draft.id });
      published.push({ collection: tg.col, id: after.id });
    }
    const { after } = await db.save('registerDrafts', { ...draft, status: 'published', publishedRecordIds: published, publishedAt: at, publishedBy: user.id, ackWarnings: !!b.ackWarnings }, { actorId: user.id, now: at });
    return { draft: after, published };
  }

  // --------------------------------------------------------------- router
  async function handle(req, db) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const m = req.method;
    const seg = path.split('/').filter(Boolean);

    if (path === '/health') return json({ ok: true, at: nowIso() });

    // ----- sign-in
    if (path === '/auth/login' && m === 'GET') {
      const ret = safeReturnUrl(url.searchParams.get('return') || env.APP_ORIGIN, env);
      if (!ret) throw new HttpError(400, 'Return address is not allowed.');
      const email = await verifyAccessJwt(req.headers.get('cf-access-jwt-assertion'), env, fetchImpl);
      const user = await accountForEmail(db, email, env, (a, ...rest) => audit(db, a, ...rest));
      if (!user) return redirect(`${ret}#signin-error=not-invited`);
      const token = await createSession(db, user.id);
      await audit(db, user, 'sign-in', 'users', user.id, user.email);
      return redirect(`${ret}#session=${token}`);
    }
    if (path === '/auth/dev-users' && m === 'GET') {
      if (env.AUTH_MODE !== 'dev') throw new HttpError(404, 'Not found');
      return json((await db.list('users')).filter((u) => u.status !== 'disabled').map((u) => ({ email: u.email, name: u.name, role: u.role })));
    }
    if (path === '/auth/dev-login' && m === 'POST') {
      if (env.AUTH_MODE !== 'dev') throw new HttpError(404, 'Not found');
      const { email } = await body(req);
      const user = await accountForEmail(db, String(email || '').toLowerCase(), env, (a, ...rest) => audit(db, a, ...rest));
      if (!user) throw new HttpError(403, 'Not invited.');
      const token = await createSession(db, user.id);
      await audit(db, user, 'sign-in', 'users', user.id, user.email + ' (development sign-in)');
      return json({ token });
    }

    // Name-picker sign-in (AUTH_MODE=open, chosen by the owner): admins pick
    // their name from a list, no password. The activity log records the name
    // picked; it cannot prove who was holding the device.
    if (path === '/auth/people' && m === 'GET') {
      if (env.AUTH_MODE !== 'open') throw new HttpError(404, 'Not found');
      await ensureAdmins(db);
      return json((await db.list('users')).filter((u) => u.status !== 'disabled' && STAFF_ROLES.includes(u.role)).sort((a, b) => a.name.localeCompare(b.name)).map((u) => ({ id: u.id, name: u.name, role: u.role })));
    }
    if (path === '/auth/pick' && m === 'POST') {
      if (env.AUTH_MODE !== 'open') throw new HttpError(404, 'Not found');
      const { userId } = await body(req);
      let user = await db.get('users', String(userId || ''));
      if (!user || user.archived || user.status === 'disabled' || !STAFF_ROLES.includes(user.role)) throw new HttpError(403, 'Choose a name from the list.');
      if (user.status === 'invited') user = (await db.save('users', { ...user, status: 'active', activatedAt: nowIso() }, { actorId: user.id })).after;
      const token = await createSession(db, user.id);
      await audit(db, user, 'sign-in', 'users', user.id, `${user.name} (picked name from list)`);
      return json({ token });
    }

    if (seg[0] !== 'api') throw new HttpError(404, 'Not found');
    let user = await userFromRequest(req, db);
    if (!user) {
      // Public family link (FAMILY_PUBLIC=yes): read-only family pages, nothing else.
      const publicOk = env.FAMILY_PUBLIC === 'yes' && m === 'GET' && (seg[1] === 'family' || path === '/api/me' || path === '/api/notifications');
      if (!publicOk) throw new HttpError(401, 'Please sign in.');
      user = GUEST;
    }

    if (path === '/api/logout' && m === 'POST') {
      await endSession(db, user._token);
      return json({ ok: true });
    }
    if (path === '/api/me') {
      const { _token, ...u } = user;
      return json({ user: u, guest: !!user.guest, caps: capsFor(user), roles: Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [k, v.label])), config: { ocrProvider: env.OCR_PROVIDER || 'none', reminderMode: 'in-app', demo: env.DEMO === '1', today: today(), authMode: env.AUTH_MODE === 'dev' ? 'dev' : env.AUTH_MODE === 'open' ? 'open' : 'access', familyPublic: env.FAMILY_PUBLIC === 'yes' } });
    }

    // ----- family portal (any signed-in account; admins use it as the preview)
    if (seg[1] === 'family') {
      need(user, 'family:read');
      if (seg[2] === 'home') return json(await familyHome(db));
      const d = await familyData(db);
      if (seg[2] === 'projects' && !seg[3]) return json(d.projects);
      if (seg[2] === 'projects') {
        const p = d.projects.find((x) => x.id === seg[3]);
        if (!p) throw new HttpError(404, 'Not found');
        return json({ ...p, priorities: d.priorities.filter((x) => x.projectId === p.id), updates: d.updates.filter((u) => u.projectId === p.id) });
      }
      if (seg[2] === 'meetings' && !seg[3]) return json(d.meetings);
      if (seg[2] === 'meetings') { const x = d.meetings.find((y) => y.id === seg[3]); if (!x) throw new HttpError(404, 'Not found'); return json(x); }
      if (seg[2] === 'updates' && !seg[3]) return json(d.updates);
      if (seg[2] === 'updates') { const x = d.updates.find((y) => y.id === seg[3]); if (!x) throw new HttpError(404, 'Not found'); return json(x); }
      if (seg[2] === 'priorities' && seg[3]) { const x = d.priorities.find((y) => y.id === seg[3]); if (!x) throw new HttpError(404, 'Not found'); return json(x); }
      if (seg[2] === 'registers') return json(d.registers);
      if (seg[2] === 'summaries') return json(d.summaries);
      throw new HttpError(404, 'Not found');
    }

    // ----- notifications (own only)
    if (seg[1] === 'notifications') {
      if (m === 'GET') return json((await db.list('notifications')).filter((n) => n.userId === user.id).sort((a, b) => b.deliveredAt.localeCompare(a.deliveredAt)).slice(0, 100));
      if (m === 'POST' && seg[2] === 'read-all') {
        const mine = (await db.list('notifications')).filter((n) => n.userId === user.id && !n.read);
        if (mine.length) await db.saveMany('notifications', mine.map((n) => ({ ...n, read: true, readAt: nowIso() })), { actorId: user.id, now: nowIso() });
        return json({ ok: true, count: mine.length });
      }
      if (m === 'POST' && seg[3] === 'read') {
        const n = await db.get('notifications', seg[2]);
        if (!n || n.userId !== user.id) throw new HttpError(404, 'Not found');
        await db.save('notifications', { ...n, read: !n.read ? true : n.read, readAt: nowIso() }, { actorId: user.id });
        return json({ ok: true });
      }
    }

    if (path === '/api/admin/dashboard') {
      if (!['priorities:read', 'finance:read', 'meetings:read'].some((c) => can(user, c))) throw new HttpError(403, 'You do not have access to this.');
      return json(await adminDashboard(db, user));
    }

    // ----- users & invitations
    if (seg[1] === 'users') {
      if (m === 'GET' && !seg[2]) {
        need(user, 'users:manage');
        return json(await db.list('users', { includeArchived: true }));
      }
      if (m === 'POST' && seg[2] === 'invite') {
        need(user, 'users:manage');
        const b = await body(req);
        let email = String(b.email || '').trim().toLowerCase();
        if (!email && env.AUTH_MODE === 'open' && String(b.name || '').trim()) email = String(b.name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '.') + '@jk.local';
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(422, env.AUTH_MODE === 'open' ? 'Enter a name.' : 'Enter a valid email address.');
        if (!ROLES[b.role]) throw new HttpError(422, 'Choose an access level.');
        if ((await db.list('users', { includeArchived: true })).some((u) => u.email === email)) throw new HttpError(409, 'This email already has an account.');
        const { after } = await db.save('users', { id: newId('u_'), email, name: String(b.name || '').trim() || email, role: b.role, manageUsers: b.role === 'admin' && !!b.manageUsers, status: 'invited', invitedBy: user.id, invitedAt: nowIso() }, { actorId: user.id, expectedRev: 0 });
        await audit(db, user, 'invite', 'users', after.id, email, [{ field: 'role', from: null, to: b.role }]);
        return json({ user: after, signInUrl: env.APP_ORIGIN || '' });
      }
      if (m === 'POST' && seg[2]) {
        need(user, 'users:manage');
        const b = await body(req);
        const cur = await db.get('users', seg[2]);
        if (!cur) throw new HttpError(404, 'Not found');
        const next = { ...cur };
        if (b.role !== undefined) { if (!ROLES[b.role]) throw new HttpError(422, 'Unknown role.'); next.role = b.role; }
        if (b.status !== undefined) { if (!['invited', 'active', 'disabled'].includes(b.status)) throw new HttpError(422, 'Unknown status.'); next.status = b.status; }
        if (b.manageUsers !== undefined) next.manageUsers = next.role === 'admin' && !!b.manageUsers;
        if (b.name !== undefined) next.name = String(b.name).trim();
        if (next.role !== 'admin') next.manageUsers = false;
        const managers = (await db.list('users')).filter((u) => u.role === 'admin' && u.manageUsers && u.status !== 'disabled');
        if (managers.length === 1 && managers[0].id === cur.id && (next.role !== 'admin' || !next.manageUsers || next.status === 'disabled')) throw new HttpError(422, 'You cannot remove the last administrator who can manage accounts.');
        const { before, after } = await db.save('users', next, { actorId: user.id, expectedRev: b.expectedRev });
        const changes = diffFields(before, after);
        await audit(db, user, before.role !== after.role ? 'role-change' : 'user-update', 'users', after.id, after.email, changes);
        return json(after);
      }
    }

    // ----- audit log (read-only; there is no edit or delete route)
    if (path === '/api/audit' && m === 'GET') {
      need(user, 'audit:read');
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const action = url.searchParams.get('action') || '';
      const col = url.searchParams.get('collection') || '';
      const actor = (url.searchParams.get('actor') || '').toLowerCase();
      const from = url.searchParams.get('from') || '';
      const to = url.searchParams.get('to') || '';
      const keys = (await db.s.list('audit/')).sort().reverse().slice(0, 24);
      let entries = [];
      for (const k of keys) entries.push(...((await db.s.getDoc(k))?.data.entries || []));
      entries = entries.filter((e) => (!action || e.action === action) && (!col || e.collection === col) && (!actor || e.actorEmail.toLowerCase().includes(actor) || e.actorName.toLowerCase().includes(actor))
        && (!from || isoToKampala(e.at).date >= from) && (!to || isoToKampala(e.at).date <= to)
        && (!q || JSON.stringify(e).toLowerCase().includes(q)));
      entries.sort((a, b) => b.at.localeCompare(a.at));
      return json(entries.slice(0, 500));
    }

    // ----- files (private; permission checked per file)
    if (seg[1] === 'files') {
      if (m === 'POST') {
        need(user, 'files:write');
        const purpose = url.searchParams.get('purpose') || 'other';
        const bytes = new Uint8Array(await req.arrayBuffer());
        if (!bytes.length || bytes.length > MAX_UPLOAD) throw new HttpError(413, 'File is empty or larger than 15 MB.');
        const contentType = req.headers.get('content-type') || 'application/octet-stream';
        if (!/^(image\/(jpeg|png|webp|heic|heif)|application\/(pdf|vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|octet-stream))$/.test(contentType)) throw new HttpError(415, 'Unsupported file type.');
        const { file, duplicate } = await db.putFile(bytes, { purpose, contentType, name: (url.searchParams.get('name') || '').slice(0, 120), uploadedBy: user.id, uploadedAt: nowIso(), familyVisible: false });
        if (!duplicate) await audit(db, user, 'file-upload', 'files', file.id, `${purpose}: ${file.name}`);
        return json({ file, duplicate });
      }
      if (m === 'GET' && seg[2]) {
        const f = await db.get('files', seg[2]);
        if (!f) throw new HttpError(404, 'Not found');
        if (!(f.familyVisible && can(user, 'family:read')) && !can(user, 'files:read')) throw new HttpError(403, 'You do not have access to this file.');
        const blob = await db.getFileBytes(f.id);
        if (!blob) throw new HttpError(404, 'Not found');
        return new Response(blob.bytes, { headers: { 'content-type': f.contentType, 'cache-control': 'private, no-store', 'content-disposition': 'inline' } });
      }
    }

    // ----- finance
    if (seg[1] === 'finance') {
      if (seg[2] === 'overview' && m === 'GET') {
        need(user, 'finance:read');
        const [obligations, transactions, budgetLines, projects, snaps, plans] = await Promise.all(['obligations', 'transactions', 'budgetLines', 'projects', 'cashSnapshots', 'paymentPlans'].map((c) => db.list(c)));
        const t = today();
        return json({
          today: t,
          obligations: obligations.map((o) => ({ ...o, st: obligationStatus(o, transactions, t) })),
          transactions: transactions.sort((a, b) => b.date.localeCompare(a.date)),
          budgetLines, summary: budgetSummary({ budgetLines, obligations, transactions, projects }),
          cashSnapshots: snaps.sort((a, b) => (b.date || '').localeCompare(a.date || '')),
          paymentPlans: plans.map((p) => ({ ...p, totals: planTotals(p) })).sort((a, b) => (b.date || '').localeCompare(a.date || '')),
        });
      }
      if (seg[2] === 'payments' && m === 'POST' && !seg[3]) {
        need(user, 'finance:write');
        const b = await body(req);
        const id = String(b.id || '');
        if (!/^tx_[\w-]{8,}$/.test(id)) throw new HttpError(422, 'Missing payment id.');
        const existing = await db.get('transactions', id);
        if (existing) return json({ transaction: existing, duplicate: true }); // retry-safe
        const t = { id, obligationId: b.obligationId || null, budgetLineId: b.budgetLineId || null, projectId: b.projectId || null, amount: toAmount(b.amount), date: b.date, reference: String(b.reference || '').slice(0, 200), evidenceFileId: b.evidenceFileId || null, note: String(b.note || '').slice(0, 1000), itemizesImported: !!b.itemizesImported, paymentPlanId: b.paymentPlanId || null, voided: false };
        const errs = validateTransaction(t);
        let ob = null;
        if (t.obligationId) {
          ob = await db.get('obligations', t.obligationId);
          if (!ob) errs.push('Unknown obligation.');
          else {
            if (ob.kind === 'forecast' && !ob.confirmed) errs.push('This is still a forecast. Confirm it as a payable before recording a payment.');
            t.projectId = t.projectId || ob.projectId;
            t.budgetLineId = t.budgetLineId || ob.budgetLineId || null;
            if (t.itemizesImported && !(ob.importedPaidToDate?.amount > 0)) errs.push('This creditor has no imported paid-to-date amount to itemise.');
          }
        }
        if (errs.length) throw new HttpError(422, errs.join(' '), { errors: errs });
        const before = ob ? obligationStatus(ob, await db.list('transactions'), today()) : null;
        const { after } = await db.save('transactions', t, { actorId: user.id, expectedRev: 0 });
        const afterSt = ob ? obligationStatus(ob, await db.list('transactions'), today()) : null;
        await audit(db, user, 'payment-record', 'transactions', after.id, `${fmtUGX(t.amount)} on ${fmtDate(t.date)}${ob ? ' to ' + ob.creditor : ''}`,
          [{ field: 'amount', from: null, to: String(t.amount) }, ...(ob ? [{ field: 'balance', from: String(before.balance), to: String(afterSt.balance) }, { field: 'status', from: before.status, to: afterSt.status }] : [])], { obligationId: t.obligationId });
        return json({ transaction: after, obligationStatus: afterSt });
      }
      if (seg[2] === 'payments' && seg[4] === 'void' && m === 'POST') {
        need(user, 'finance:write');
        const b = await body(req);
        const t = await db.get('transactions', seg[3]);
        if (!t) throw new HttpError(404, 'Not found');
        if (!String(b.reason || '').trim()) throw new HttpError(422, 'Give a reason for voiding this payment.');
        const { after } = await db.save('transactions', { ...t, voided: true, voidReason: b.reason, voidedAt: nowIso(), voidedBy: user.id }, { actorId: user.id, expectedRev: b.expectedRev });
        await audit(db, user, 'payment-void', 'transactions', t.id, `${fmtUGX(t.amount)} on ${fmtDate(t.date)}`, [{ field: 'voided', from: 'false', to: 'true' }], { reason: b.reason });
        return json(after);
      }
      if (seg[2] === 'obligations' && seg[4] === 'confirm' && m === 'POST') {
        need(user, 'finance:write');
        const b = await body(req);
        const ob = await db.get('obligations', seg[3]);
        if (!ob) throw new HttpError(404, 'Not found');
        const amount = b.amountOwed === '' || b.amountOwed === null || b.amountOwed === undefined ? null : toAmount(b.amountOwed);
        const next = { ...ob, kind: 'payable', confirmed: true, amountOwed: amount, amountStatus: amount === null ? 'unknown' : 'confirmed', dueDate: b.dueDate || null, confirmedAt: nowIso(), confirmedBy: user.id, confirmNote: String(b.note || '') };
        const { before, after } = await db.save('obligations', next, { actorId: user.id, expectedRev: b.expectedRev });
        await audit(db, user, 'forecast-confirm', 'obligations', ob.id, ob.description, diffFields(before, after));
        return json(after);
      }
      if (seg[2] === 'share-summary' && m === 'POST') {
        need(user, 'finance:write');
        const b = await body(req);
        const [obligations, transactions, budgetLines, projects] = await Promise.all(['obligations', 'transactions', 'budgetLines', 'projects'].map((c) => db.list(c)));
        const rows = budgetSummary({ budgetLines, obligations, transactions, projects }).filter((r) => (b.projectIds || []).length === 0 || b.projectIds.includes(r.projectId));
        const showCols = b.columns || ['budget', 'actual', 'outstanding'];
        const rec = { id: newId('ss_'), kind: 'finance', title: String(b.title || 'Finance summary'), body: String(b.body || ''), asOf: today(), rows: rows.map((r) => Object.fromEntries([['name', r.name], ...showCols.map((c) => [c, r[c]])])), columns: showCols, status: b.publish ? 'published' : 'draft' };
        if (b.preview) return json(rec);
        rec.publishedAt = b.publish ? nowIso() : undefined;
        rec.publishedBy = b.publish ? user.id : undefined;
        const { after } = await db.save('sharedSummaries', rec, { actorId: user.id, expectedRev: 0 });
        await audit(db, user, b.publish ? 'publish' : 'create', 'sharedSummaries', after.id, after.title, [{ field: 'status', from: null, to: after.status }]);
        return json(after);
      }
      if (seg[2] === 'summaries' && seg[4] === 'unpublish' && m === 'POST') {
        need(user, 'finance:write');
        const s = await db.get('sharedSummaries', seg[3]);
        if (!s) throw new HttpError(404, 'Not found');
        const { after } = await db.save('sharedSummaries', { ...s, status: 'withdrawn' }, { actorId: user.id });
        await audit(db, user, 'unpublish', 'sharedSummaries', s.id, s.title, [{ field: 'status', from: s.status, to: 'withdrawn' }]);
        return json(after);
      }
    }

    // ----- workbook import
    if (seg[1] === 'import') {
      if (m === 'GET' && seg[2] === 'runs') { need(user, 'import:read'); return json((await db.list('importRuns')).sort((a, b) => b.at.localeCompare(a.at))); }
      if (m === 'POST' && (seg[2] === 'preview' || seg[2] === 'commit')) {
        need(user, 'import:write');
        const b = await body(req);
        if (!b.workbook?.sheets) throw new HttpError(422, 'No workbook data.');
        const projects = await db.list('projects', { includeArchived: true });
        const mapped = await mapWorkbook(b.workbook, { projects: projects.length ? projects : undefined });
        const preview = await previewImport(db, mapped);
        if (seg[2] === 'preview') return json(preview);
        if (b.previewHash !== preview.previewHash) throw new HttpError(409, 'The data changed since you previewed. Preview again before importing.');
        const runId = newId('ir_');
        const res = await commitImport(db, mapped, preview, { actor: user, runId, fileId: b.fileId || null, now: nowIso() });
        await db.save('importRuns', { id: runId, at: nowIso(), by: user.id, byName: user.name, fileId: b.fileId || null, fileName: b.fileName || '', counts: preview.counts, written: res.written, totals: preview.totals, skippedCount: preview.skipped.length, missingTabs: preview.missingTabs }, { actorId: user.id });
        await audit(db, user, 'import', 'importRuns', runId, b.fileName || 'workbook', Object.entries(res.written).map(([k, v]) => ({ field: k, from: null, to: String(v) })), { counts: preview.counts });
        return json({ runId, ...res });
      }
    }

    // ----- review queue
    if (seg[1] === 'review' && seg[3] === 'resolve' && m === 'POST') {
      need(user, 'import:write');
      const b = await body(req);
      const rv = await db.get('reviewItems', seg[2]);
      if (!rv) throw new HttpError(404, 'Not found');
      const decision = b.decision;
      if (!['same', 'different', 'acknowledged', 'reopen'].includes(decision)) throw new HttpError(422, 'Unknown decision.');
      if (decision === 'same') {
        if (rv.kind !== 'link') throw new HttpError(422, 'Only link proposals can be confirmed as the same item.');
        await applyLink(db, user, rv.link);
      }
      const { before, after } = await db.save('reviewItems', { ...rv, status: decision === 'reopen' ? 'open' : 'resolved', resolution: decision === 'reopen' ? null : decision, resolutionNote: String(b.note || ''), resolvedBy: user.id, resolvedByName: user.name, resolvedAt: nowIso() }, { actorId: user.id, expectedRev: b.expectedRev });
      await audit(db, user, 'review-resolve', 'reviewItems', rv.id, rv.title, diffFields(before, after).filter((c) => ['status', 'resolution', 'resolutionNote'].includes(c.field)));
      return json(after);
    }

    // ----- meetings: publish / unpublish (explicit actions)
    if ((seg[1] === 'meetings' || seg[1] === 'updates') && seg[3] && ['publish', 'unpublish', 'cancel'].includes(seg[3]) && m === 'POST') {
      need(user, seg[1] + ':write');
      const b = await body(req);
      const col = seg[1];
      const cur = await db.get(col, seg[2]);
      if (!cur) throw new HttpError(404, 'Not found');
      const status = seg[3] === 'publish' ? 'published' : seg[3] === 'cancel' ? 'cancelled' : 'draft';
      const next = { ...cur, status, notifyOnPublish: b.notify !== false };
      if (status === 'published') { next.publishedAt = cur.publishedAt || nowIso(); next.publishedBy = user.id; next.lastPublishedAgenda = cur.agenda; }
      if (status === 'published' && cur.status === 'published') next.agendaChangedAt = nowIso();
      const { before, after } = await db.save(col, next, { actorId: user.id, expectedRev: b.expectedRev });
      await audit(db, user, seg[3], col, after.id, after.title, diffFields(before, after).filter((c) => !['lastPublishedAgenda', 'notifyOnPublish'].includes(c.field)));
      await afterSave(db, user, col, before, after);
      return json(after);
    }

    // ----- reminders
    if (seg[1] === 'reminders' && seg[2] === 'run' && m === 'POST') {
      need(user, 'reminders:write');
      const run = await runReminders(db, { manual: true, actor: user });
      await audit(db, user, 'reminders-run', 'reminders', '-', `Manual run: ${run.sent} notification(s)`);
      return json(run);
    }
    if (seg[1] === 'reminders' && seg[2] === 'runs' && m === 'GET') {
      need(user, 'reminders:read');
      return json((await db.s.getDoc('system/reminder-runs.json'))?.data.runs || []);
    }

    // ----- registers
    if (seg[1] === 'registers') {
      if (seg[2] === 'drafts' && m === 'POST' && !seg[3]) {
        need(user, 'registers:write');
        const b = await body(req);
        if (!['goat', 'coffee'].includes(b.type)) throw new HttpError(422, 'Choose goat or coffee.');
        const drafts = await db.list('registerDrafts', { includeArchived: true });
        const byClient = b.clientId && drafts.find((d) => d.clientId === b.clientId);
        if (byClient) return json({ draft: byClient, duplicate: 'retry' });
        const fileIds = (b.fileIds || []).filter(Boolean);
        for (const f of fileIds) if (!(await db.get('files', f.id))) throw new HttpError(422, 'Upload the photo first.');
        const orig = fileIds.find((f) => f.kind === 'original');
        const dup = orig && drafts.find((d) => d.status !== 'discarded' && (d.fileIds || []).some((f) => f.id === orig.id));
        if (dup) return json({ draft: dup, duplicate: 'same-photo' });
        const d = { id: newId('rd_'), type: b.type, status: 'draft', source: fileIds.length ? 'photo' : 'manual', clientId: b.clientId || null, fileIds, blurry: !!b.blurry, data: b.type === 'goat' ? blankGoat() : blankCoffee(), reviewed: {}, extraction: null, uploadedBy: user.id, uploadedByName: user.name };
        const { after } = await db.save('registerDrafts', d, { actorId: user.id, expectedRev: 0 });
        await audit(db, user, 'register-draft-create', 'registerDrafts', after.id, `${b.type} register (${after.source})`);
        return json({ draft: after });
      }
      if (seg[2] === 'drafts' && seg[4] === 'extract' && m === 'POST') {
        need(user, 'registers:write');
        const d = await db.get('registerDrafts', seg[3]);
        if (!d || d.status !== 'draft') throw new HttpError(404, 'Draft not found.');
        const fileRef = (d.fileIds || []).find((f) => f.kind === 'processed') || (d.fileIds || [])[0];
        const blob = fileRef ? await db.getFileBytes(fileRef.id) : null;
        const res = await extract({ type: d.type, imageBytes: blob?.bytes, contentType: blob?.contentType, hints: { blurry: d.blurry } }, env, fetchImpl);
        const next = { ...d, extraction: { status: res.status, provider: res.provider, message: res.message, confidence: res.confidence || {}, regions: res.regions || {}, at: nowIso() } };
        if (res.status === 'ok' && res.values) next.data = res.values; // proposals only; still a private draft
        const { after } = await db.save('registerDrafts', next, { actorId: user.id });
        await audit(db, user, 'register-extract', 'registerDrafts', d.id, `${res.provider}: ${res.status}`);
        return json(after);
      }
      if (seg[2] === 'drafts' && seg[4] === 'validate' && m === 'POST') {
        need(user, 'registers:read');
        const b = await body(req);
        return json(b.type === 'goat' ? validateGoat(b.data) : validateCoffee(b.data));
      }
      if (seg[2] === 'drafts' && seg[4] === 'publish' && m === 'POST') {
        need(user, 'registers:write');
        const d = await db.get('registerDrafts', seg[3]);
        if (!d) throw new HttpError(404, 'Draft not found.');
        return json(await publishDraft(db, user, d, await body(req)));
      }
      if (seg[2] === 'drafts' && seg[4] === 'discard' && m === 'POST') {
        need(user, 'registers:write');
        const d = await db.get('registerDrafts', seg[3]);
        if (!d || d.status !== 'draft') throw new HttpError(404, 'Draft not found.');
        const { after } = await db.save('registerDrafts', { ...d, status: 'discarded' }, { actorId: user.id });
        await audit(db, user, 'register-draft-discard', 'registerDrafts', d.id, d.type);
        return json(after);
      }
      if (seg[2] === 'incidents' && m === 'POST') {
        need(user, 'registers:write');
        const b = await body(req);
        if (!b.id || !/^inc_[\w-]{8,}$/.test(b.id)) throw new HttpError(422, 'Missing incident id.');
        const ex = await db.get('incidents', b.id);
        if (ex) return json({ incident: ex, duplicate: true });
        const inc = { id: b.id, type: ['missing', 'death', 'other'].includes(b.type) ? b.type : 'other', herdOwner: b.herdOwner || '', date: b.date || today(), count: b.count === '' ? null : Number(b.count) || null, ids: String(b.ids || ''), description: String(b.description || ''), fileIds: b.fileIds || [], status: 'open', reportedBy: user.id, reportedByName: user.name };
        const { after } = await db.save('incidents', inc, { actorId: user.id, expectedRev: 0 });
        await audit(db, user, 'incident-report', 'incidents', after.id, `${inc.type}: ${inc.count ?? '?'} goat(s) ${inc.ids}`);
        const admins = (await usersActive(db)).filter((u) => can(u, 'registers:read')).map((u) => u.id);
        await notify(db, admins, { title: `Goat incident: ${inc.type}${inc.count ? ' (' + inc.count + ')' : ''}`, body: inc.description, link: `#/registers/incidents/${inc.id}`, dedupeKey: `incident|${inc.id}`, kind: 'incident' });
        return json({ incident: after });
      }
    }

    // ----- export (backups)
    if (path === '/api/export' && m === 'GET') {
      need(user, 'users:manage');
      const keys = await db.s.list('data/');
      const out = {};
      for (const k of keys) out[k] = (await db.s.getDoc(k))?.data;
      await audit(db, user, 'export', 'all', '-', `${keys.length} collections exported`);
      return json({ exportedAt: nowIso(), data: out });
    }

    // ----- generic collections
    if (seg[1] === 'c' && seg[2]) {
      const col = seg[2];
      const rule = COLLECTIONS[col];
      if (!rule) throw new HttpError(404, 'Not found');
      if (m === 'GET' && !seg[3]) {
        need(user, rule.read);
        const all = url.searchParams.get('archived') === '1';
        return json(await db.list(col, { includeArchived: all }));
      }
      if (m === 'GET' && seg[4] === 'history') {
        need(user, rule.read);
        return json(await db.history(col, seg[3]));
      }
      if (m === 'GET' && seg[3]) {
        need(user, rule.read);
        const r = await db.get(col, seg[3]);
        if (!r) throw new HttpError(404, 'Not found');
        return json(r);
      }
      if (m === 'PUT' && seg[3]) {
        if (GENERIC_WRITE_BLOCKED.has(col)) throw new HttpError(405, 'Use the dedicated action for this record type.');
        const b = await body(req);
        const cur = await db.get(col, seg[3]);
        let incoming = { ...(b.record || {}) };
        for (const f of SERVER_FIELDS) delete incoming[f];
        incoming.id = seg[3];
        if (col === 'priorities' && !can(user, 'priorities:write')) {
          // Secretary: may flag missed items and add follow-up notes only.
          need(user, 'priorities:flag');
          if (!cur) throw new HttpError(403, 'You do not have access to this.');
          const allowed = Object.fromEntries(SECRETARY_PRIORITY_FIELDS.map((k) => [k, incoming[k]]));
          incoming = { ...cur, ...allowed };
        } else need(user, rule.write);
        if ((col === 'meetings' || col === 'updates') && incoming.status === 'published' && cur?.status !== 'published') throw new HttpError(422, 'Use Publish to publish.');
        if (col === 'registerDrafts' && cur && cur.status !== 'draft') throw new HttpError(409, 'This draft is no longer editable.');
        if (col === 'registerDrafts' && cur) incoming = { ...cur, data: incoming.data, reviewed: incoming.reviewed || {}, notes: incoming.notes };
        if (cur) for (const f of ['archived']) if (incoming[f] === undefined) incoming[f] = cur[f];
        if (incoming.archived && !cur?.archived) throw new HttpError(422, 'Use Archive to archive.');
        validateRecord(col, incoming, user, cur);
        const { before, after } = await db.save(col, incoming, { actorId: user.id, expectedRev: Number(b.expectedRev ?? 0) });
        const changes = diffFields(before, after).filter((c) => !['data'].includes(c.field) || col !== 'registerDrafts');
        const label = after.title || after.name || after.description || after.creditor || after.label || after.id;
        if (col !== 'registerDrafts' || !before) await audit(db, user, before ? 'update' : 'create', col, after.id, label, changes);
        else await audit(db, user, 'register-draft-edit', col, after.id, after.type, changes.length ? changes : [{ field: 'data', from: null, to: 'edited' }]);
        if (col === 'meetings' && before?.status === 'published') {
          // Editing a published meeting keeps family informed via the agenda-changed marker.
          if (JSON.stringify(before.agenda) !== JSON.stringify(after.agenda) || before.startsAt !== after.startsAt || before.venue !== after.venue) {
            const { after: a2 } = await db.save(col, { ...after, agendaChangedAt: nowIso() }, { actorId: user.id });
            await afterSave(db, user, col, before, a2);
            return json(a2);
          }
        }
        return json(after);
      }
      if (m === 'POST' && seg[4] === 'archive') {
        need(user, rule.write);
        if (col === 'transactions') throw new HttpError(405, 'Void a payment instead of archiving it.');
        const b = await body(req);
        const cur = await db.get(col, seg[3]);
        if (!cur) throw new HttpError(404, 'Not found');
        const { after } = await db.save(col, { ...cur, archived: !b.restore, archivedAt: b.restore ? null : nowIso(), archivedBy: b.restore ? null : user.id, archiveReason: String(b.reason || '') }, { actorId: user.id, expectedRev: b.expectedRev });
        await audit(db, user, b.restore ? 'restore' : 'archive', col, cur.id, cur.title || cur.name || cur.description || cur.id, [{ field: 'archived', from: String(!!cur.archived), to: String(!b.restore) }], { reason: b.reason || '' });
        return json(after);
      }
    }
    throw new HttpError(404, 'Not found');
  }

  async function applyLink(db, user, link) {
    const { a, b, relation } = link;
    const set = async (ref, fields) => {
      const cur = await db.get(ref.collection, ref.id);
      if (!cur) throw new HttpError(409, 'A linked record no longer exists. Re-import or dismiss this item.');
      const { before, after } = await db.save(ref.collection, { ...cur, ...fields(cur) }, { actorId: user.id });
      await audit(db, user, 'link', ref.collection, cur.id, cur.title || cur.description || cur.name, diffFields(before, after));
    };
    if (relation === 'budget-obligation') { await set(b, () => ({ budgetLineId: a.id })); await set(a, (c) => ({ obligationIds: [...new Set([...(c.obligationIds || []), b.id])] })); }
    else if (relation === 'budget-priority') await set(b, () => ({ budgetLineId: a.id }));
    else if (relation === 'budget-priority-group') for (const p of b) await set(p, () => ({ budgetLineId: a.id }));
    else if (relation === 'budget-duplicate') {
      const la = await db.get(a.collection, a.id);
      const lb = await db.get(b.collection, b.id);
      const [keep, dup] = lb && lb.estimate !== null && (la?.estimate === null) ? [b, a] : [a, b];
      await set(dup, () => ({ duplicateOf: keep.id }));
    } else if (relation === 'priority-inventory') await set(a, () => ({ inventoryId: b.id }));
    else if (relation === 'contact-obligation') await set(b, () => ({ contactId: a.id }));
  }

  // --------------------------------------------------------------- CORS + errors
  function cors(req, res) {
    const origin = req.headers.get('origin');
    const allowed = String(env.APP_ORIGIN || '').split(',').map((s) => { try { return new URL(s.trim()).origin; } catch { return null; } }).filter(Boolean);
    const h = new Headers(res.headers);
    if (origin && allowed.includes(origin)) {
      h.set('access-control-allow-origin', origin);
      h.set('vary', 'origin');
      h.set('access-control-allow-headers', 'authorization, content-type');
      h.set('access-control-allow-methods', 'GET, POST, PUT, OPTIONS');
      h.set('access-control-max-age', '600');
    }
    h.set('x-content-type-options', 'nosniff');
    h.set('referrer-policy', 'no-referrer');
    return new Response(res.body, { status: res.status, headers: h });
  }

  return {
    async fetch(req) {
      if (req.method === 'OPTIONS') return cors(req, new Response(null, { status: 204 }));
      const db = new Db(store);
      try {
        return cors(req, await handle(req, db));
      } catch (e) {
        if (e instanceof HttpError) return cors(req, json({ error: e.message, ...(e.extra || {}) }, e.status));
        console.error(e);
        return cors(req, json({ error: 'Something went wrong on the server. Nothing was saved unless you see a confirmation.' }, 500));
      }
    },
    async scheduled(kind = 'reminders') {
      const db = new Db(store);
      if (kind === 'backup') return backup(db);
      return runReminders(db);
    },
    _db: () => new Db(store),
  };
}

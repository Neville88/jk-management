// Import preview and commit. Re-importing the same workbook is idempotent:
// records have ids derived from their source position, and a content hash
// decides whether anything changed. Records edited in the app since the last
// import are never overwritten; a review item is raised instead.

import { sha256Hex, stableId } from '../util.js';

const ORDER = ['projects', 'budgetLines', 'obligations', 'priorities', 'inventory', 'contacts', 'cashSnapshots'];

export async function previewImport(db, mapped) {
  const rows = [];
  const seen = new Set();
  for (const col of ORDER) {
    const recs = await db.all(col);
    for (const r of mapped.records.filter((x) => x.collection === col)) {
      const ex = recs[r.data.id];
      seen.add(col + ':' + r.data.id);
      let status;
      if (!ex) status = 'new';
      else if (col === 'projects') status = 'unchanged';
      else if (ex.archived) status = 'archived-in-app';
      else if (ex.importHash === r.importHash) status = 'unchanged';
      else if (ex.rev === ex.importRev) status = 'changed';
      else status = 'conflict';
      rows.push({ collection: col, id: r.data.id, status, label: r.data.title || r.data.description || r.data.name || r.data.label || r.data.id, source: r.data.source, before: status === 'changed' || status === 'conflict' ? pickSource(ex) : null });
    }
    // Records that came from the workbook but are no longer in it: never deleted.
    for (const ex of Object.values(recs)) {
      if (ex.importHash && !seen.has(col + ':' + ex.id) && col !== 'projects') rows.push({ collection: col, id: ex.id, status: 'missing-from-source', label: ex.title || ex.description || ex.name || ex.id, source: ex.source });
    }
  }
  const existingReviews = await db.all('reviewItems');
  const reviews = dedupe(mapped.reviewItems).map((rv) => {
    const ex = existingReviews[rv.id];
    let status = 'new';
    if (ex) status = ex.sourceHash === rv.sourceHash ? (ex.status === 'open' ? 'open' : 'resolved-unchanged') : 'source-changed';
    return { ...rv, previewStatus: status, existingStatus: ex?.status || null };
  });
  const counts = {};
  for (const r of rows) counts[r.status] = (counts[r.status] || 0) + 1;
  const previewHash = await sha256Hex(JSON.stringify(rows.map((r) => [r.collection, r.id, r.status])) + JSON.stringify(reviews.map((r) => [r.id, r.previewStatus])));
  return { rows, reviews, counts, previewHash, totals: mapped.totals, skipped: mapped.skipped, tabs: mapped.tabs, missingTabs: mapped.missingTabs };
}

function pickSource(ex) {
  return { source: ex.source, rev: ex.rev, importRev: ex.importRev };
}

function dedupe(items) {
  const m = new Map();
  for (const i of items) if (!m.has(i.id)) m.set(i.id, i);
  return [...m.values()];
}

export async function commitImport(db, mapped, preview, { actor, runId, fileId, now }) {
  const byId = new Map(mapped.records.map((r) => [r.collection + ':' + r.data.id, r]));
  const written = {};
  const conflicts = [];
  for (const col of ORDER) {
    const recs = await db.all(col);
    const toWrite = [];
    for (const row of preview.rows.filter((x) => x.collection === col)) {
      const r = byId.get(col + ':' + row.id);
      if (row.status === 'new' || row.status === 'changed') {
        const ex = recs[row.id] || {};
        toWrite.push({ ...ex, ...r.data, importHash: r.importHash, importRev: (ex.rev || 0) + 1, importedAt: now, importRunId: runId, sourceFileId: fileId });
      } else if (row.status === 'conflict') conflicts.push(row);
    }
    if (toWrite.length) await db.saveMany(col, toWrite, { actorId: actor.id, now });
    written[col] = toWrite.length;
  }
  // Review queue: add new items, reopen items whose source changed, keep decisions.
  const existing = await db.all('reviewItems');
  const rvWrite = [];
  for (const rv of preview.reviews) {
    const ex = existing[rv.id];
    const { previewStatus, existingStatus, ...clean } = rv;
    if (!ex) rvWrite.push({ ...clean, importRunId: runId });
    else if (previewStatus === 'source-changed') rvWrite.push({ ...ex, ...clean, status: 'open', reopenedNote: 'Source values changed in a later import.', importRunId: runId });
  }
  for (const c of conflicts) {
    const id = await stableId('rv_', `conflict|${c.collection}|${c.id}|${runId}`);
    rvWrite.push({ id, kind: 'conflict', severity: 'important', status: 'open', title: `Source changed after an in-app edit: ${c.label}`, detail: 'The workbook row changed since the last import, but this record has been edited in the app. The app version was kept. Compare and update by hand if needed.', refs: [{ sheet: c.source?.sheet, ref: c.source?.ref, text: c.label }], recordRefs: [{ collection: c.collection, id: c.id }], importRunId: runId });
  }
  if (rvWrite.length) await db.saveMany('reviewItems', rvWrite, { actorId: actor.id, now });
  return { written, reviewItemsWritten: rvWrite.length, conflicts: conflicts.length };
}

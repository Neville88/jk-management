// Maps the "Post -funeral budget reconcilliation" workbook into proposed records.
// Pure function of the parsed workbook: nothing is written here. Every proposed
// record keeps its sheet name (original spelling, including trailing spaces),
// cell reference and source values. Ambiguities become review items rather
// than guesses.

import { stableId, sha256Hex, clean, parseDmy, toAmount } from '../util.js';
import { SEED_PROJECTS, resolveProject } from '../domain/projects.js';

export const EXPECTED_TABS = ['Budget', 'Inventory', 'Contact list', 'Creditors', 'Priority list one off costs'];

// Instructions from the family owner that the source cannot express.
const OWNER_DIRECTIVES = [
  { match: /letters of admin/i, urgency: 'critical', note: 'Highest-priority legal action from the family meeting (owner instruction).' },
];

const COLOR_CUES = {
  FF7F7F7F: 'dark grey fill',
  FFA5A5A5: 'grey fill',
  FFFF9900: 'orange highlight',
  FFFF0000: 'red text',
  FFCC0000: 'red text',
  FF00B050: 'green text',
};

function cues(cells) {
  const out = new Set();
  for (const c of cells) {
    if (!c) continue;
    if (c.fill && COLOR_CUES[c.fill]) out.add(COLOR_CUES[c.fill]);
    if (c.font && COLOR_CUES[c.font] && /text/.test(COLOR_CUES[c.font])) out.add(COLOR_CUES[c.font]);
  }
  return [...out];
}

const isBlankText = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

function rowOf(sheet, r, cols) {
  const o = {};
  for (const c of cols) o[c] = sheet.cells[c + r] || null;
  return o;
}

function val(cell) {
  if (!cell || isBlankText(cell.value)) return null;
  return cell.value;
}

function sourceRef(sheet, r, row) {
  const values = {};
  for (const [k, c] of Object.entries(row)) if (c && !isBlankText(c.value)) values[k] = c.value;
  return { sheet: sheet.name, ref: `${Object.keys(values)[0] || 'A'}${r}`, row: r, values, cues: cues(Object.values(row)) };
}

function cellLabel(sheet, ref) {
  return `'${sheet.name}'!${ref}`;
}

const STOP = new Set(['the', 'of', 'for', 'and', 'to', 'from', 'near', 'next', 'wages', 'land', 'lord', 'x2', 'a', 'upcoming', 'proposed', 'est', 'on', 'in', 's']);

export function tokens(text) {
  return clean(text).toLowerCase()
    .replace(/(\d),(\d)/g, '$1$2')
    .replace(/'s\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t && !STOP.has(t));
}

function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Word pairs that look like the same name spelt differently (1 letter apart). */
export function spellingVariants(textA, textB) {
  const wa = new Set(clean(textA).match(/[A-Za-z]{6,}/g) || []);
  const wb = new Set(clean(textB).match(/[A-Za-z]{6,}/g) || []);
  const out = [];
  for (const x of wa) for (const y of wb) {
    const xl = x.toLowerCase();
    const yl = y.toLowerCase();
    if (xl + 's' === yl || yl + 's' === xl) continue;
    if (xl !== yl && x[0].toLowerCase() === y[0].toLowerCase() && lev(x.toLowerCase(), y.toLowerCase()) === 1) out.push([x, y]);
  }
  return out;
}

// Words too common to identify a person or item on their own.
const GENERIC_FIRST = new Set(['block', 'plot', 'complete', 'contractor', 'panel', 'harvesting', 'additional']);

function jaccard(a, b) {
  const A = new Set(a);
  const B = new Set(b);
  const inter = [...A].filter((x) => B.has(x)).length;
  return inter / (new Set([...A, ...B]).size || 1);
}

function nameMatch(a, b) {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.length || !tb.length) return 0;
  if (ta[0] === tb[0] && ta[0].length >= 4 && !/^\d+$/.test(ta[0]) && !GENERIC_FIRST.has(ta[0])) return Math.max(0.8, jaccard(ta, tb));
  return jaccard(ta, tb);
}

/** Amount cell -> { amount, status, text }. Never treats a blank as zero. */
function amountOf(cell) {
  const v = val(cell);
  if (v === null) return { amount: null, status: 'not_stated', text: '' };
  if (typeof v === 'number') return { amount: Math.round(v), status: 'confirmed', text: String(v) };
  const s = String(v).trim();
  if (s === '?') return { amount: null, status: 'unknown', text: s };
  if (/^n\/?a$/i.test(s)) return { amount: null, status: 'not_applicable', text: s };
  const n = toAmount(s);
  if (n !== null) return { amount: n, status: 'confirmed', text: s };
  return { amount: null, status: 'unknown', text: s };
}

function kAmount(text) {
  // '200k' -> 200000 ; '2.1M' -> 2100000
  const m = String(text).match(/([\d.,]+)\s*([km])\b/i);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  return Math.round(n * (m[2].toLowerCase() === 'k' ? 1e3 : 1e6));
}

function estInText(text) {
  const m = String(text).match(/est\.?\s*([\d,]{4,})/i);
  return m ? Number(m[1].replace(/,/g, '')) : null;
}

/** Date cell -> { dueDate, dueMonth, dueText, note } honouring month-only formats. */
function dueOf(cell) {
  if (!cell || isBlankText(cell.value)) return { dueDate: null, dueMonth: null, dueText: '' };
  if (cell.type === 'd') {
    const fmt = (cell.fmt || '').toLowerCase().replace(/\[[^\]]*\]/g, '');
    const [y, m, d] = cell.value.split('-');
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1];
    if (!/d/.test(fmt)) {
      // e.g. 'mmm-yy' shows "Jan-27": a month, not 27 January.
      return { dueDate: null, dueMonth: `${y}-${m}`, dueText: `${mon}-${y.slice(2)}`, monthOnly: true };
    }
    const shown = /y/.test(fmt) ? `${+d}-${mon}-${y.slice(2)}` : `${+d}-${mon}`;
    return { dueDate: cell.value, dueMonth: null, dueText: shown, yearFromCell: !/y/.test(fmt) };
  }
  const t = clean(cell.value);
  return { dueDate: parseDmy(t), dueMonth: null, dueText: t };
}

export async function mapWorkbook(wb, { projects = SEED_PROJECTS } = {}) {
  const out = { tabs: [], missingTabs: [], records: [], reviewItems: [], skipped: [], totals: [] };
  const tab = {};
  for (const want of EXPECTED_TABS) {
    const found = wb.sheets.find((s) => s.name.trim().toLowerCase() === want.toLowerCase());
    if (found) {
      tab[want] = found;
      out.tabs.push({ expected: want, actual: found.name, trimmedMatch: found.name !== want });
    } else out.missingTabs.push(want);
  }
  for (const s of wb.sheets) if (!Object.values(tab).includes(s)) out.skipped.push({ sheet: s.name, ref: '-', reason: 'Tab not part of the mapping' });

  const rec = (collection, data) => out.records.push({ collection, data });
  const review = async (kind, severity, title, detail, refs, extra = {}) => {
    const key = `${kind}|${refs.map((r) => r.sheet.trim() + '!' + r.ref).join('|')}|${title}`;
    out.reviewItems.push({ id: await stableId('rv_', key), kind, severity, title, detail, refs, status: 'open', ...extra });
  };
  const skip = (sheet, r, reason, text = '') => out.skipped.push({ sheet: sheet.name, ref: `row ${r}`, row: r, reason, text: clean(text) });
  const proj = (text, fallback) => resolveProject(text, projects) || fallback || null;

  // Projects themselves (seeded from workbook names).
  for (const p of projects) rec('projects', { ...p, source: { sheet: 'workbook', ref: 'project names', values: { aliases: p.aliases } } });

  const totalCheck = (sheet, cell, importedSum, label, comparable, note) => {
    const m = String(cell.formula || '').match(/^SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/i);
    let sourceSum = null;
    if (m) {
      sourceSum = 0;
      for (let r = +m[2]; r <= +m[4]; r++) {
        const c = sheet.cells[m[1] + r];
        if (c && typeof c.value === 'number') sourceSum += c.value;
      }
    }
    out.totals.push({
      label, sheet: sheet.name, ref: cell.ref, formula: cell.formula, cachedValue: typeof cell.value === 'number' ? cell.value : null,
      recomputedFromCells: sourceSum, imported: importedSum, comparable,
      match: comparable ? importedSum === cell.value : null, note,
    });
  };

  // ------------------------------------------------------------- Budget
  const budget = tab['Budget'];
  const budgetLines = [];
  if (budget) {
    let section = null;
    let sectionProject = null;
    const totalRows = [];
    for (let r = 1; r <= budget.maxRow; r++) {
      const row = rowOf(budget, r, ['A', 'B', 'C', 'D', 'E', 'F']);
      const present = Object.values(row).filter((c) => c && !isBlankText(c.value));
      if (!present.length) continue;
      const B = clean(val(row.B));
      if (present.some((c) => c.formula)) { totalRows.push({ r, row }); skip(budget, r, 'Formula total (checked against imported values, not imported)', B); continue; }
      const cashM = B.match(/available cash as of\s*(.+)/i);
      if (cashM) {
        const date = parseDmy(cashM[1].replace(/\s+/g, ''));
        rec('cashSnapshots', {
          id: await stableId('cs_', `Budget!${r}`), date, amount: Math.round(val(row.C)), amountText: String(val(row.C)),
          label: B, account: 'Available cash (estate accounts)',
          note: 'Historical figure from the workbook. Not today\'s cash.', source: sourceRef(budget, r, row),
        });
        continue;
      }
      if (row.B?.bold) {
        const isHeader = [row.C, row.D, row.E, row.F].some((c) => c && typeof c.value === 'string' && /due by|cleared|comments/i.test(c.value));
        section = B;
        sectionProject = proj(B, null);
        skip(budget, r, isHeader ? 'Section label and column headers' : 'Section label', B);
        const est = estInText(B);
        if (est) {
          const id = await stableId('bl_', `Budget!${r}:section-estimate`);
          const line = {
            id, projectId: sectionProject, category: section, description: B.replace(/\(est\.[^)]*\)/i, '').trim(),
            estimate: est, estimateStatus: 'confirmed', estimateText: B, forecast: true, status: 'proposed',
            fromSectionHeading: true, revisions: [], notes: 'Estimate written in the section heading.', source: sourceRef(budget, r, row),
          };
          rec('budgetLines', line);
          budgetLines.push(line);
          await review('ambiguity', 'check', `Estimate taken from a section heading: ${B}`, 'The section heading states an overall estimate. It was kept as a separate proposed budget line and is not included in the column C total.', [{ sheet: budget.name, ref: `B${r}`, text: B }]);
        }
        continue;
      }
      if (!B) { skip(budget, r, 'Values without a description', present.map((c) => c.value).join(' ')); continue; }
      const amt = amountOf(row.C);
      const cleared = amountOf(row.E);
      const due = dueOf(row.D);
      const comment = clean(val(row.F));
      const id = await stableId('bl_', `Budget!${r}`);
      const descEst = estInText(B);
      const projectId = proj(B, sectionProject);
      const line = {
        id, projectId, category: section, description: B,
        estimate: amt.amount, estimateStatus: amt.status, estimateText: amt.text,
        descriptionEstimate: descEst, forecast: /^(proposed|upcoming)\b/i.test(B), status: /^(proposed|upcoming)\b/i.test(B) ? 'proposed' : 'recorded',
        dueDate: due.dueDate, dueMonth: due.dueMonth, dueText: due.dueText,
        clearedInSource: cleared.amount, clearedStatus: cleared.status,
        notes: comment, revisions: [], source: sourceRef(budget, r, row),
      };
      rec('budgetLines', line);
      budgetLines.push(line);
      if (!projectId) await review('unknown', 'info', `No project for budget row: ${B}`, `Section "${section}" does not name a project. Assign one in Finance > Budget.`, [{ sheet: budget.name, ref: `B${r}`, text: B }], { recordRefs: [{ collection: 'budgetLines', id }] });
      if (descEst && amt.amount !== null && descEst !== amt.amount) {
        await review('discrepancy', 'important', `Different amounts for "${B}"`,
          `The description says est. ${descEst.toLocaleString('en')} but column C says ${amt.amount.toLocaleString('en')}. These may be different scopes (for example only the priority items). Both values are kept; nothing was chosen.`,
          [{ sheet: budget.name, ref: `B${r}`, text: B }, { sheet: budget.name, ref: `C${r}`, text: String(amt.amount) }], { recordRefs: [{ collection: 'budgetLines', id }] });
      }
      for (const [x, y] of spellingVariants(B, comment)) {
        await review('alias', 'info', `Spelling variant: ${x} / ${y}`, `The row label "${B}" and its comment "${comment}" spell a name differently. Treated as the same only if you confirm.`, [{ sheet: budget.name, ref: `B${r}`, text: B }, { sheet: budget.name, ref: `F${r}`, text: comment }]);
      }
      if (comment.endsWith('?')) {
        await review('unknown', 'check', `Open question on "${B}": ${comment}`, 'The workbook comment asks a question that needs an answer before this becomes a payable.', [{ sheet: budget.name, ref: `F${r}`, text: comment }], { recordRefs: [{ collection: 'budgetLines', id }] });
      }
      if (cleared.amount !== null) {
        // A paid cost: keep the cumulative "Cleared" figure as imported paid-to-date.
        const oid = await stableId('ob_', `Budget!${r}`);
        rec('obligations', {
          id: oid, creditor: B.replace(/\(.*\)/, '').trim(), description: B, projectId, category: section, kind: 'payable', confirmed: true,
          amountOwed: amt.amount, amountStatus: amt.status, amountText: amt.text,
          dueDate: due.dueDate, dueMonth: due.dueMonth, dueText: due.dueText,
          importedPaidToDate: { amount: cleared.amount, sourceRef: cellLabel(budget, `E${r}`), note: 'Cumulative "Cleared" amount from the workbook. No transaction date was recorded.' },
          budgetLineId: id, urgency: 'unset', followUp: comment, source: sourceRef(budget, r, row),
        });
        if (amt.amount !== null && cleared.amount !== amt.amount) {
          await review('discrepancy', 'important', `Cleared amount differs from cost: ${B}`,
            `Cost ${amt.amount.toLocaleString('en')}, cleared ${cleared.amount.toLocaleString('en')} (difference ${(amt.amount - cleared.amount).toLocaleString('en')}). The balance is shown as outstanding until you confirm whether the cost was revised or a balance is still owed.`,
            [{ sheet: budget.name, ref: `C${r}`, text: String(amt.amount) }, { sheet: budget.name, ref: `E${r}`, text: String(cleared.amount) }], { recordRefs: [{ collection: 'obligations', id: oid }] });
        }
      }
      if (due.yearFromCell) {
        await review('ambiguity', 'info', `Due date shown without a year: ${B}`, `The sheet displays "${due.dueText}". The year (${due.dueDate.slice(0, 4)}) comes from the stored cell value.`, [{ sheet: budget.name, ref: `D${r}`, text: due.dueText }]);
      }
      if (due.monthOnly) {
        await review('ambiguity', 'important', `Month-only due date: ${B}`, `The sheet shows "${due.dueText}", which is the month ${due.dueMonth} (format mmm-yy), not a day. No exact due date was entered. Confirm the date.`, [{ sheet: budget.name, ref: `D${r}`, text: due.dueText }]);
      }
    }
    for (const { r, row } of totalRows) {
      for (const c of Object.values(row)) {
        if (!c?.formula) continue;
        const m = c.formula.match(/^SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/i);
        const inRange = (l) => m && l.source.row >= +m[2] && l.source.row <= +m[4] && !l.fromSectionHeading;
        if (c.col === 'C') totalCheck(budget, c, budgetLines.filter(inRange).reduce((s, l) => s + (l.estimate || 0), 0), 'Budget: total of column C (estimates/costs)', true, 'Compared with the sum of imported budget-line amounts from the same rows.');
        else if (c.col === 'E') totalCheck(budget, c, budgetLines.filter(inRange).reduce((s, l) => s + (l.clearedInSource || 0), 0), 'Budget: total cleared (column E)', true, 'Compared with the sum of imported paid-to-date amounts.');
      }
    }
  }

  // ------------------------------------------------------------- Creditors
  const cred = tab['Creditors'];
  const obligations = [];
  if (cred) {
    let section = null;
    let sectionProject = null;
    for (let r = 1; r <= cred.maxRow; r++) {
      const row = rowOf(cred, r, ['A', 'B', 'C', 'D']);
      const present = Object.values(row).filter((c) => c && !isBlankText(c.value));
      if (!present.length) continue;
      const A = clean(val(row.A));
      const totalCell = present.find((c) => c.formula);
      if (totalCell) {
        const m = totalCell.formula.match(/^SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/i);
        const inR = obligations.filter((o) => m && o.source.row >= +m[2] && o.source.row <= +m[4]);
        totalCheck(cred, totalCell, inR.reduce((s, o) => s + (o.amountOwed || 0), 0), 'Creditors: total outstanding (column B)', true,
          'Raw source amounts. The app\'s confirmed outstanding total excludes forecasts such as upcoming weeding until they are confirmed.');
        skip(cred, r, 'Formula total (checked, not imported)', A);
        continue;
      }
      const isHeaderRow = [row.B, row.C, row.D].some((c) => c && typeof c.value === 'string' && /outstanding|notes|ongoing monthly/i.test(c.value));
      if (row.A?.bold && (isHeaderRow || val(row.B) === null)) {
        section = A;
        sectionProject = proj(A, null);
        skip(cred, r, isHeaderRow ? 'Section label and column headers' : 'Section label', A);
        continue;
      }
      if (!A) { skip(cred, r, 'Values without a creditor name', present.map((c) => c.value).join(' ')); continue; }
      const amt = amountOf(row.B);
      const cVal = row.C;
      let due = { dueDate: null, dueMonth: null, dueText: '' };
      let followUp = '';
      let recurring = null;
      if (cVal?.type === 'd') due = dueOf(cVal);
      else if (val(cVal)) {
        const t = clean(val(cVal));
        if (/month/i.test(t)) recurring = { amount: kAmount(t), period: 'month', text: t };
        else followUp = t;
      }
      const dText = clean(val(row.D));
      if (dText) recurring = { amount: kAmount(dText), period: 'month', text: dText };
      const id = await stableId('ob_', `Creditors!${r}`);
      const projectId = proj(A, sectionProject) || (/^ura$/i.test(A) ? 'p_legal' : null);
      const forecast = /^(upcoming|proposed)\b/i.test(A);
      const descAmount = (A.match(/-\s*([\d,]{5,})/) || [])[1];
      const ob = {
        id, creditor: A.replace(/'s wages/i, '').replace(/\(.*\)/, '').trim() || A, description: A, projectId, category: section,
        kind: forecast ? 'forecast' : recurring && amt.amount === null ? 'recurring' : 'payable', confirmed: !forecast,
        amountOwed: amt.amount, amountStatus: amt.status, amountText: amt.text,
        dueDate: due.dueDate, dueMonth: due.dueMonth, dueText: due.dueText,
        importedPaidToDate: null, recurring, followUp, urgency: 'unset', source: sourceRef(cred, r, row),
      };
      rec('obligations', ob);
      obligations.push(ob);
      const ref = (col) => ({ sheet: cred.name, ref: `${col}${r}`, text: String(val(row[col]) ?? '') });
      if (forecast) await review('forecast', 'important', `Forecast, not yet a payable: ${A}`, 'Listed as upcoming. It stays a forecast (not counted as owed) until an admin confirms the work and amount.', [ref('A'), ref('B')], { recordRefs: [{ collection: 'obligations', id }] });
      if (amt.status === 'unknown') await review('unknown', 'check', `Amount unknown: ${A}`, `Source shows "${amt.text}". Kept as unknown, not zero.`, [ref('B')], { recordRefs: [{ collection: 'obligations', id }] });
      if (amt.status === 'not_stated' && !recurring) await review('unknown', 'info', `No amount stated: ${A}`, 'The amount cell is blank. It is not treated as cleared or as zero.', [ref('A')], { recordRefs: [{ collection: 'obligations', id }] });
      if (!due.dueDate && !due.dueMonth && amt.status === 'confirmed' && !forecast) await review('unknown', 'info', `No due date: ${A}`, 'No due date in the source.', [ref('A')], { recordRefs: [{ collection: 'obligations', id }] });
      if (due.monthOnly) await review('ambiguity', 'important', `Month-only due date: ${A}`, `The sheet shows "${due.dueText}" (format mmm-yy). This is ${due.dueMonth}, not a specific day such as 27 January. No exact due date was entered.`, [ref('C')], { recordRefs: [{ collection: 'obligations', id }] });
      if (due.yearFromCell) await review('ambiguity', 'info', `Due date shown without a year: ${A}`, `Displayed as "${due.dueText}"; year ${due.dueDate.slice(0, 4)} comes from the stored cell value.`, [ref('C')]);
      if (recurring && recurring.amount) await review('ambiguity', 'info', `Recurring cost interpreted: ${A}`, `"${recurring.text}" read as UGX ${recurring.amount.toLocaleString('en')} per month. Outstanding is "${amt.text || 'blank'}".`, [ref('C')]);
      if (row.A?.bold) await review('ambiguity', 'check', `Heading with a value: ${A}`, `"${A}" is formatted like a section heading but has "${amt.text}" in the amount column. Imported as a creditor with an unknown amount; confirm what is owed.`, [ref('A'), ref('B')], { recordRefs: [{ collection: 'obligations', id }] });
      if (descAmount) {
        const d = Number(descAmount.replace(/,/g, ''));
        const paid = kAmount((followUp.match(/paid\s*[\d.,]+\s*k/i) || [''])[0]);
        const arithmetic = paid ? ` The note says ${paid.toLocaleString('en')} was paid: ${d.toLocaleString('en')} - ${paid.toLocaleString('en')} = ${(d - paid).toLocaleString('en')}${d - paid === amt.amount ? ', which matches the outstanding amount' : ', which does NOT match the outstanding amount'}.` : '';
        await review('discrepancy', 'check', `Description amount differs from outstanding: ${A}`, `Description mentions ${d.toLocaleString('en')}; outstanding is ${amt.amount?.toLocaleString('en') ?? amt.text}.${arithmetic}`, [ref('A'), ref('B'), ...(followUp ? [ref('C')] : [])], { recordRefs: [{ collection: 'obligations', id }] });
      }
    }
  }

  // ------------------------------------------------------------- Priority list
  const pri = tab['Priority list one off costs'];
  const priorities = [];
  if (pri) {
    let section = null;
    let sectionProject = null;
    let n = 0;
    for (let r = 1; r <= pri.maxRow; r++) {
      const row = rowOf(pri, r, ['A', 'B', 'C', 'D', 'E', 'F']);
      const all = Object.values(row).filter(Boolean);
      for (const c of all) if (typeof c.value === 'string' && c.value.length && c.value.trim() === '') skip(pri, r, `Whitespace-only cell ${c.ref} ignored`);
      const present = all.filter((c) => !isBlankText(c.value));
      if (!present.length) continue;
      const A = clean(val(row.A));
      const B = clean(val(row.B));
      if ([row.C, row.D].some((c) => c && /estimated cost|^notes$/i.test(clean(c.value))) || /type of exe?pense/i.test(A)) { skip(pri, r, 'Column headers', present.map((c) => c.value).join(' | ')); continue; }
      if (A) {
        section = A;
        sectionProject = proj(A, null);
        if (!B) { skip(pri, r, 'Section label', A); continue; }
      }
      if (!B) { skip(pri, r, 'Values without a task', present.map((c) => c.value).join(' ')); continue; }
      const c = amountOf(row.C);
      let notes = clean(val(row.D));
      const id = await stableId('pr_', `Priority!${r}`);
      // Financial notes such as an account balance are stored as their own fact.
      const bal = notes.match(/account balance[;:,]?\s*([\d.,]+\s*[mk]?)\s*as of\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
      if (bal) {
        rec('cashSnapshots', {
          id: await stableId('cs_', `Priority!D${r}`), date: parseDmy(bal[2]), amount: kAmount(bal[1]) ?? toAmount(bal[1]), amountText: bal[1].trim(),
          label: notes, account: 'Account balance (noted beside this task; account not named)', relatedPriorityId: id,
          note: 'Separate financial fact recorded next to the task. Historical, not today\'s cash.', source: { sheet: pri.name, ref: `D${r}`, row: r, values: { D: val(row.D) }, cues: [] },
        });
        await review('ambiguity', 'check', 'Which account is the 2.1M balance?', `"${notes}" sits beside "${B}". It was stored as a separate dated balance, not as part of the task. Confirm which account it refers to.`, [{ sheet: pri.name, ref: `D${r}`, text: notes }]);
        notes = '';
      }
      const dueM = notes.match(/due(?: on)?\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
      const directive = OWNER_DIRECTIVES.find((d) => d.match.test(B));
      const urgency = directive?.urgency || (/\(priority\)/i.test(B) ? 'high' : 'unset');
      const costKind = c.status === 'confirmed' ? 'amount' : 'unknown';
      const p = {
        id, projectId: proj(B, sectionProject) || sectionProject, title: B, owner: '', status: 'open', urgency,
        dueDate: dueM ? parseDmy(dueM[1]) : null, dueText: /due/i.test(notes) ? notes : '',
        notes: [notes, directive?.note].filter(Boolean).join('\n'),
        cost: { kind: costKind, amount: c.amount, text: c.text },
        familyVisible: false, sort: ++n, section, source: sourceRef(pri, r, row),
      };
      rec('priorities', p);
      priorities.push(p);
      const ref = (col) => ({ sheet: pri.name, ref: `${col}${r}`, text: String(val(row[col]) ?? '') });
      if (c.status === 'not_applicable') await review('ambiguity', 'check', `"${c.text}" as cost: ${B}`, `The cost column says "${c.text}". It is kept as "cost unknown" until you confirm whether it means no cost or not yet costed.`, [ref('C')], { recordRefs: [{ collection: 'priorities', id }] });
      if (c.amount !== null && c.amount < 50000) await review('ambiguity', 'check', `Unusually small amount: ${B}`, `Estimated cost is ${c.amount.toLocaleString('en')}. Kept as written; confirm it is not missing zeros.`, [ref('C')], { recordRefs: [{ collection: 'priorities', id }] });
    }
  }

  // ------------------------------------------------------------- Inventory
  const inv = tab['Inventory'];
  const inventory = [];
  if (inv) {
    let group = null;
    let parcel = null;
    let groupNote = '';
    for (let r = 1; r <= inv.maxRow; r++) {
      const row = rowOf(inv, r, ['A', 'B', 'C', 'D', 'E', 'F']);
      const present = Object.values(row).filter((c) => c && !isBlankText(c.value));
      if (!present.length) continue;
      const A = clean(val(row.A));
      const B = clean(val(row.B));
      const headerRow = [row.C, row.D, row.E].some((c) => c && /stage|next steps|^notes$/i.test(clean(c.value)));
      if (A && row.A.bold) {
        if (/^land (bought|leased)/i.test(A)) {
          parcel = A;
          const pid = await stableId('iv_', `Inventory!A${r}`);
          const item = { id: pid, category: 'land', group, name: A, quantityText: (A.match(/\d+\s*a?c+res?.*$/i) || [''])[0], stage: '', notes: '', nextSteps: '', projectId: proj(group, null), source: { sheet: inv.name, ref: `A${r}`, row: r, values: { A }, cues: [] } };
          rec('inventory', item);
          inventory.push(item);
        } else {
          group = A;
          parcel = null;
          groupNote = headerRow && row.B?.bold ? B : '';
        }
      }
      if (headerRow) { skip(inv, r, 'Group label and column headers', present.map((c) => c.value).join(' | ')); continue; }
      if (!B) { if (!A) skip(inv, r, 'Values without an item', present.map((c) => c.value).join(' ')); continue; }
      const C = clean(val(row.C));
      const disp = /^(keep|sell)$/i.test(C) ? C.toLowerCase() : null;
      const qty = (B.match(/\(([^)]+)\)\s*$/) || B.match(/(\d+\s*(?:acres?|hectares?|hac|decimals))/i) || [])[1] || '';
      const category = /vehicle/i.test(group) ? 'vehicle' : /other items/i.test(group) ? 'other_asset' : /unsed|unused|swamp|vacant/i.test(B + C) ? 'land_block' : 'crop_block';
      const crop = /sugarcane/i.test(group) ? 'Sugarcane' : /bean/i.test(group) ? 'Beans' : /maize/i.test(B) ? 'Maize' : '';
      const id = await stableId('iv_', `Inventory!${r}`);
      const item = {
        id, category, group, parcel, groupNote, crop, name: B, quantityText: qty.trim(),
        stage: disp ? '' : C, disposition: disp, dispositionText: disp ? C : '',
        notes: clean(val(row.D)), nextSteps: clean(val(row.E)), costText: clean(val(row.F)),
        projectId: proj(B, null) || proj(group, null) || (category !== 'vehicle' && category !== 'other_asset' ? 'p_masindi' : null),
        source: sourceRef(inv, r, row),
      };
      rec('inventory', item);
      inventory.push(item);
      if (/\(I hectare/i.test(B)) await review('alias', 'info', `Possible typo in quantity: ${B}`, '"I hectare" probably means "1 hectare". Original wording kept.', [{ sheet: inv.name, ref: `B${r}`, text: B }]);
      if (/kiryandongo/i.test(item.notes) && /kyandongo/i.test(B)) await review('alias', 'info', 'Spelling variant: Kyandongo / Kiryandongo', `Row label "${B}" and note "${item.notes}" use different spellings.`, [{ sheet: inv.name, ref: `B${r}`, text: B }, { sheet: inv.name, ref: `D${r}`, text: item.notes }]);
      if (C === '?') await review('unknown', 'info', `Stage unknown: ${B}`, 'Stage is "?" in the source.', [{ sheet: inv.name, ref: `C${r}`, text: C }]);
    }
  }

  // ------------------------------------------------------------- Contacts
  const con = tab['Contact list'];
  const contacts = [];
  if (con) {
    let group = null;
    for (let r = 1; r <= con.maxRow; r++) {
      const row = rowOf(con, r, ['A', 'B', 'C', 'D', 'E']);
      const present = Object.values(row).filter((c) => c && !isBlankText(c.value));
      if (!present.length) continue;
      const A = clean(val(row.A));
      if (A) group = A;
      const headerRow = [row.B, row.C, row.D].some((c) => c && /^(name|role|phone no\.?)$/i.test(clean(c.value)));
      if (headerRow) { skip(con, r, 'Group label and column headers', present.map((c) => c.value).join(' | ')); continue; }
      const B = clean(val(row.B));
      if (!B) { if (A) skip(con, r, 'Group label', A); else skip(con, r, 'Values without a name', present.map((c) => c.value).join(' ')); continue; }
      const raw = val(row.D);
      let phone = '';
      let phoneFlag = '';
      if (raw !== null) {
        const digits = typeof raw === 'number' ? String(Math.round(raw)) : String(raw).replace(/\D/g, '');
        if (digits.length === 9 && digits.startsWith('7')) { phone = '0' + digits; phoneFlag = 'Leading 0 restored (stored as a number in the spreadsheet). Verify.'; }
        else if (digits.length === 10 && digits.startsWith('07')) phone = digits;
        else { phone = digits || String(raw); phoneFlag = `Unusual length (${digits.length} digits). A digit may be missing. Verify before use.`; }
      }
      const role = clean(val(row.C));
      const id = await stableId('ct_', `Contact list!${r}`);
      const c = { id, group, name: B, role, phone, phoneRaw: raw === null ? '' : String(raw), phoneFlag, notes: clean(val(row.E)), projectId: proj(group, null), cue: cues(Object.values(row)).join(', '), source: sourceRef(con, r, row) };
      rec('contacts', c);
      contacts.push(c);
      if (phoneFlag && !/Leading 0/.test(phoneFlag)) await review('ambiguity', 'check', `Phone number needs checking: ${B}`, `${phoneFlag} Source value: ${raw}.`, [{ sheet: con.name, ref: `D${r}`, text: String(raw) }], { recordRefs: [{ collection: 'contacts', id }] });
      if (/&\s*c$/i.test(role)) await review('ambiguity', 'info', `Role looks cut off: ${B}`, `Role reads "${role}".`, [{ sheet: con.name, ref: `C${r}`, text: role }]);
    }
  }

  // ------------------------------------------------------------- Proposed links
  const link = async (title, detail, a, b, relation, refs) => {
    await review('link', 'check', title, detail, refs, { link: { a, b, relation } });
  };
  const srcRef = (rec, col) => ({ sheet: rec.source.sheet, ref: `${col || rec.source.ref.replace(/\d+/, '')}${rec.source.row}`, text: rec.description || rec.title || rec.name || '' });
  const sameProject = (x, y) => !x.projectId || !y.projectId || x.projectId === y.projectId;

  for (const bl of budgetLines.filter((l) => !l.fromSectionHeading)) {
    for (const ob of obligations) {
      if (!sameProject(bl, ob)) continue;
      const s = nameMatch(bl.description, ob.description);
      if (s >= 0.5) {
        const amounts = bl.estimate !== null && ob.amountOwed !== null ? (bl.estimate === ob.amountOwed ? 'Amounts match' : `Amounts differ: Budget ${bl.estimate.toLocaleString('en')}, Creditors ${ob.amountOwed.toLocaleString('en')}`) : 'At least one amount is missing or unknown';
        const dates = bl.dueDate || ob.dueDate || bl.dueMonth || ob.dueMonth ? (bl.dueDate === ob.dueDate && bl.dueMonth === ob.dueMonth ? ' Due dates match.' : ' Due dates differ.') : '';
        await link(`Same item? Budget "${bl.description}" / Creditors "${ob.description}"`,
          `${amounts}.${dates} Confirming links the budget estimate to the creditor obligation. Totals never add them together: budget lines are estimates, obligations are what is owed.`,
          { collection: 'budgetLines', id: bl.id }, { collection: 'obligations', id: ob.id }, 'budget-obligation', [srcRef(bl, 'B'), srcRef(ob, 'A')]);
      }
    }
    for (const p of priorities) {
      if (!sameProject(bl, p)) continue;
      if (nameMatch(bl.description, p.title) >= 0.6) {
        const amounts = bl.estimate !== null && p.cost.amount !== null ? (bl.estimate === p.cost.amount ? 'Amounts match' : 'Amounts differ') : 'Amount missing on one side';
        await link(`Same item? Budget "${bl.description}" / Priority "${p.title}"`, `${amounts}. Confirming links the priority to this budget line so its cost is counted once.`,
          { collection: 'budgetLines', id: bl.id }, { collection: 'priorities', id: p.id }, 'budget-priority', [srcRef(bl, 'B'), srcRef(p, 'B')]);
      }
    }
    // A budget amount that equals the sum of several priority items in the same project.
    const group = priorities.filter((p) => p.projectId && p.projectId === bl.projectId && p.cost.amount !== null);
    const sum = group.reduce((s, p) => s + p.cost.amount, 0);
    if (bl.estimate && group.length > 1 && sum === bl.estimate) {
      await review('link', 'important', `Budget "${bl.description}" equals the sum of ${group.length} priority items`,
        `${group.map((p) => `${p.title} (${p.cost.amount.toLocaleString('en')})`).join(' + ')} = ${sum.toLocaleString('en')}. ${bl.descriptionEstimate ? `The description's est. ${bl.descriptionEstimate.toLocaleString('en')} is larger and may include the uncosted items. ` : ''}Confirm whether the budget line covers exactly these items.`,
        [srcRef(bl, 'B'), ...group.map((p) => srcRef(p, 'C'))], { link: { a: { collection: 'budgetLines', id: bl.id }, b: group.map((p) => ({ collection: 'priorities', id: p.id })), relation: 'budget-priority-group' } });
    }
  }
  for (let i = 0; i < budgetLines.length; i++) {
    for (let j = i + 1; j < budgetLines.length; j++) {
      const a = budgetLines[i];
      const b = budgetLines[j];
      if (a.fromSectionHeading || b.fromSectionHeading || !sameProject(a, b)) continue;
      if (nameMatch(a.description, b.description) >= 0.7) {
        await link(`Possible duplicate budget rows: "${a.description}" and "${b.description}"`, 'Both rows describe the same kind of cost. Confirm whether they are the same item (counted once) or separate.', { collection: 'budgetLines', id: a.id }, { collection: 'budgetLines', id: b.id }, 'budget-duplicate', [srcRef(a, 'B'), srcRef(b, 'B')]);
      }
    }
  }
  for (const p of priorities) {
    for (const it of inventory) {
      if (it.category === 'vehicle' || it.category === 'other_asset' || it.category === 'land') continue;
      if (nameMatch(p.title, it.name) >= 0.6) {
        await link(`Same block? Priority "${p.title}" / Inventory "${it.name}"`, 'Linking shows the block\'s stage and notes on the priority.', { collection: 'priorities', id: p.id }, { collection: 'inventory', id: it.id }, 'priority-inventory', [srcRef(p, 'B'), srcRef(it, 'B')]);
      }
    }
  }
  for (const ct of contacts) {
    for (const ob of obligations) {
      const t1 = tokens(ct.name)[0];
      const t2 = tokens(ob.creditor)[0];
      if (t1 && t1 === t2 && t1.length >= 4) {
        await link(`Same person? Contact "${ct.name}" / Creditor "${ob.description}"`, 'Linking shows this contact on the creditor record for follow-up calls.', { collection: 'contacts', id: ct.id }, { collection: 'obligations', id: ob.id }, 'contact-obligation', [srcRef(ct, 'B'), srcRef(ob, 'A')]);
      }
    }
  }
  // Name collisions that must not be linked automatically: the same "Block N"
  // label used for different things (e.g. a bank title and a farm block).
  for (const p of priorities) {
    const bm = p.title.match(/(?<!(?:near|next to)\s+)block\s*(\d+)/i);
    if (!bm) continue;
    for (const it of inventory) {
      const im = it.name.match(/^block\s*(\d+)/i);
      if (im && im[1] === bm[1] && nameMatch(p.title, it.name) < 0.6) {
        await review('alias', 'info', `"Block ${bm[1]}" appears in two different places`, `"${p.title}" (${pri.name.trim()}) and "${it.name}" (${inv.name.trim()}). They were not linked. Confirm whether they are related.`, [srcRef(p, 'B'), srcRef(it, 'B')]);
      }
    }
  }
  // Spelling variants between rows of the Budget tab (e.g. a place spelt two ways).
  if (budget) {
    const labels = Object.values(budget.cells).filter((c) => c.col === 'B' && typeof c.value === 'string' && !c.bold);
    const done = new Set();
    for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
      for (const [x, y] of spellingVariants(labels[i].value, labels[j].value)) {
        const k = [x, y].sort().join('|');
        if (done.has(k)) continue;
        done.add(k);
        await review('alias', 'info', `Spelling variant: ${x} / ${y}`, 'Two rows spell what may be the same name differently. Both kept as written.', [{ sheet: budget.name, ref: labels[i].ref, text: labels[i].value }, { sheet: budget.name, ref: labels[j].ref, text: labels[j].value }]);
      }
    }
  }

  // Hash each record's source-derived content for idempotent re-imports.
  for (const r of out.records) r.importHash = await sha256Hex(JSON.stringify(r.data));
  for (const rv of out.reviewItems) rv.sourceHash = await sha256Hex(JSON.stringify(rv.refs) + rv.detail);
  return out;
}

// Lukoola goat and coffee registers: field layout (Luganda + English labels
// exactly as on the paper forms), validation and calculated checks.
// Reported values are always kept as recorded. Calculated checks are separate
// and only raise review flags; they never overwrite what was written.

import { MONTH_NAMES } from '../util.js';

// ------------------------------------------------------------------ labels
export const GOAT_FORM = {
  farm: 'LUKOOLA FARM',
  title: 'WEEKLY GOAT STOCK MONITORING REGISTER',
  titleLg: 'Foomu y’Okulondoola Embuzi Buli Wiiki',
  herdOwner: { en: 'Herd Owner', lg: 'Nannyini mbuzi' },
  owners: [
    { key: 'kiwanuka', label: 'Kiwanuka (Red)', color: 'Red' },
    { key: 'kalinda', label: 'Kalinda (Yellow)', color: 'Yellow' },
    { key: 'katabazi', label: 'Katabazi (Green)', color: 'Green' },
    { key: 'other', label: 'Other', color: '' },
  ],
  caretaker: { en: 'Caretaker’s Name', lg: 'Erinnya ly’omulabirizi' },
  openingStock: { en: 'Opening Stock', lg: 'Omuwendo ku ntandikwa' },
  weekNumber: { en: 'Week Number', lg: 'Ennamba ya wiiki' },
  columns: {
    date: { lg: 'Olunaku', en: 'Date' },
    morning: { lg: 'Omuwendo ku makya', en: 'Morning Count' },
    evening: { lg: 'Omuwendo akawungeezi', en: 'Evening Count' },
    births: { lg: 'Ezizaaliddwa', en: 'New Births', sub: '(No. & IDs)' },
    missing: { lg: 'Ezibuze / Ezibbiddwa', en: 'Missing / Stolen', sub: '(No. & IDs)' },
    deaths: { lg: 'Ezifudde', en: 'Dead Goats', sub: '(No. & IDs)' },
    moves: { lg: 'Ezitundiddwa / Ezitwaliddwa', en: 'Sales / Movements', sub: '(No. & IDs)' },
    sig: { lg: 'Omukono gw’omulabirizi', en: 'Caretaker’s Signature' },
  },
  days: [
    { key: 'mon', lg: 'Bbalaza', en: 'Monday' },
    { key: 'tue', lg: 'Lwakubiri', en: 'Tuesday' },
    { key: 'wed', lg: 'Lwakusatu', en: 'Wednesday' },
    { key: 'thu', lg: 'Lwakuna', en: 'Thursday' },
    { key: 'fri', lg: 'Lwakutaano', en: 'Friday' },
    { key: 'sat', lg: 'Lwamukaaga', en: 'Saturday' },
    { key: 'sun', lg: 'Ssande', en: 'Sunday' },
  ],
  summary: {
    title: { en: 'WEEKLY SUMMARY', lg: 'Ebya wiiki mu bufunze' },
    opening: { en: 'Opening Stock', lg: 'Ku ntandikwa' },
    births: { en: 'Births', lg: 'Ezizaaliddwa' },
    deaths: { en: 'Deaths', lg: 'Ezifudde' },
    sales: { en: 'Sales', lg: 'Ezitundiddwa' },
    missing: { en: 'Missing', lg: 'Ezibuze' },
    closing: { en: 'Closing Stock', lg: 'Ku nkomerero' },
  },
  observations: { en: 'Additional Observations / Incidents', lg: 'Ebilala ebyabaddewo' },
  verifiedBy: { en: 'Verified By', lg: 'Akakasizza' },
  signature: { en: 'Signature', lg: 'Omukono' },
  date: { en: 'Date', lg: 'Olunaku' },
  instructions: {
    title: 'INSTRUCTIONS (EBIRAGIRO)',
    en: 'Count all goats, including kids, every morning and evening. Record the number and IDs of missing, stolen, dead or moved goats. For newborns, record the mother’s ID and number of kids. Photograph dead goats with their tags clearly visible. Report missing goats immediately. Enter NIL where applicable.',
    lg: 'Bala embuzi zonna n’abaana baazo buli ku makya n’akawungeezi. Wandiika omuwendo n’ennamba z’ezibuze, ezibbiddwa, ezifudde oba ezitwaliddwa. Wandiika ennamba y’ezaadde n’omuwendo gw’abaana baayo. Kuba ebifaananyi by’ezifudde nga ennamba zaazo zirabika bulungi. Tegeeza amangu ddala nga waliwo ebuze. Wandiika TEWALI nga tewali kibaddewo.',
  },
};

export const COFFEE_FORM = {
  titleLg: 'Ekitabo ky’okulondoola emmwanyi buli wiiki',
  title: 'Weekly Coffee Register',
  farm: { lg: 'Faamu', en: 'Farm' },
  plot: { lg: 'Ekitundu', en: 'Plot or block' },
  checkedBy: { lg: 'Akebedde', en: 'Checked by' },
  month: { lg: 'Omwezi', en: 'Month' },
  year: { lg: 'Omwaka', en: 'Year' },
  columns: {
    week: { lg: 'Wiiki', en: 'Week' },
    checkDate: { lg: 'Olunaku lw’okukebera', en: 'Check date' },
    total: { lg: 'Emiti gyonna', en: 'Total coffee plants' },
    healthy: { lg: 'Emiti emiramu obulungi', en: 'Healthy plants' },
    diseased: { lg: 'Emiti emirwadde', en: 'Diseased plants' },
    dead: { lg: 'Emiti emifu', en: 'Dead plants' },
    seedNeeded: { lg: 'Endokwa ezeetaagisa', en: 'Seedlings needed' },
    seedReplanted: { lg: 'Endokwa ezisimbiddwa', en: 'Seedlings replanted' },
    herbicide: { lg: 'Eddagala ly’omuddo', en: 'Herbicide used', sub: '(quantity + unit)' },
    pesticide: { lg: 'Eddagala ly’ebiwuka', en: 'Pesticide used', sub: '(quantity + unit)' },
    appDates: { lg: 'Olunaku lw’okufuuyira', en: 'Application date(s)' },
    notes: { lg: 'Ebirala', en: 'Notes' },
  },
  reminder: {
    title: { lg: 'Okujjukiza', en: 'Reminder' },
    lg: 'Buli ddagala, wandiika obungi n’ekipimo kyalyo (okugeza 2 L, 500 ml, 1 kg). Bwe gafuuyirwa ku nnaku ez’enjawulo, laga olunaku lwa buli ddagala (okugeza: Omuddo – 06/12; Ebiwuka – 09/12).',
    en: 'For each chemical, write the quantity together with its unit (e.g. 2 L, 500 ml, 1 kg). If products were applied on different days, show which application date belongs to each product (e.g. Herbicide – 06/12; Pesticide – 09/12).',
  },
  units: ['L', 'ml', 'kg', 'g'],
};

// ------------------------------------------------------------------ blanks
export function blankGoat() {
  return {
    herdOwner: '', herdOwnerOther: '', caretaker: '', openingStock: '', weekNumber: '', year: '',
    days: GOAT_FORM.days.map((d) => ({
      day: d.key, date: '', morning: '', evening: '',
      births: '', birthIds: '', birthMothers: [],
      missing: '', missingIds: '', deaths: '', deathIds: '',
      moves: '', moveIds: '', moveType: 'unconfirmed', sig: '',
    })),
    summary: { opening: '', births: '', deaths: '', sales: '', missing: '', closing: '' },
    observations: '', verifier: { name: '', signature: '', date: '' },
  };
}

export function blankCoffeeRow() {
  return { checkDate: '', total: '', healthy: '', diseased: '', dead: '', seedNeeded: '', seedReplanted: '', herbQty: '', herbUnit: '', herbDate: '', pestQty: '', pestUnit: '', pestDate: '', appDatesText: '', notes: '' };
}

export function blankCoffee() {
  return { farm: 'Lukoola', plot: '', checkedBy: '', sections: [0, 1].map(() => ({ month: '', year: '', rows: [0, 1, 2, 3, 4].map(blankCoffeeRow) })) };
}

// ------------------------------------------------------------------ parsing
/** '' -> blank; NIL/TEWALI -> explicit nil (0); digits -> number; else invalid. */
export function parseCount(v) {
  const s = String(v ?? '').trim();
  if (s === '') return { kind: 'blank', n: null };
  if (/^(nil|tewali)$/i.test(s)) return { kind: 'nil', n: 0, text: s.toUpperCase() };
  if (/^\d+$/.test(s)) return { kind: 'number', n: Number(s) };
  return { kind: 'invalid', n: null, text: s };
}

export function idList(v) {
  return String(v ?? '').split(/[,;\s]+/).map((s) => s.trim()).filter((s) => s && !/^(nil|tewali)$/i.test(s));
}

const n0 = (v) => parseCount(v).n ?? 0;

function weekdayOf(dateOnly) {
  const [y, m, d] = dateOnly.split('-').map(Number);
  return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

// ------------------------------------------------------------------ goat
export function goatCalc(g) {
  const sum = (k) => g.days.reduce((s, d) => s + n0(d[k]), 0);
  const sales = g.days.filter((d) => d.moveType === 'sale').reduce((s, d) => s + n0(d.moves), 0);
  const otherMoves = g.days.filter((d) => d.moveType !== 'sale').reduce((s, d) => s + n0(d.moves), 0);
  const opening = parseCount(g.summary.opening).n ?? parseCount(g.openingStock).n;
  const births = sum('births');
  const deaths = sum('deaths');
  const missing = sum('missing');
  const moves = sum('moves');
  return { opening, births, deaths, missing, moves, sales, otherMoves, closing: opening === null ? null : opening + births - deaths - missing - moves };
}

export function goatKey(g) {
  const owner = g.herdOwner === 'other' ? 'other:' + String(g.herdOwnerOther || '').trim().toLowerCase() : g.herdOwner;
  return `goat|${owner}|${g.year}|W${String(g.weekNumber).padStart(2, '0')}`;
}

export function validateGoat(g) {
  const issues = [];
  const add = (path, level, msg) => issues.push({ path, level, msg });
  if (!g.herdOwner) add('herdOwner', 'error', 'Choose the herd owner.');
  if (g.herdOwner === 'other' && !String(g.herdOwnerOther || '').trim()) add('herdOwnerOther', 'error', 'Write the other herd owner’s name.');
  const wk = Number(g.weekNumber);
  if (!(Number.isInteger(wk) && wk >= 1 && wk <= 53)) add('weekNumber', 'error', 'Week number must be 1 to 53.');
  if (!/^\d{4}$/.test(String(g.year))) add('year', 'error', 'Year is needed to tell weeks apart (not on the paper form; take it from the dates).');
  if (!String(g.caretaker || '').trim()) add('caretaker', 'warning', 'Caretaker’s name is blank on the sheet.');
  const os = parseCount(g.openingStock);
  if (os.kind === 'blank') add('openingStock', 'error', 'Opening stock is required.');
  if (os.kind === 'invalid') add('openingStock', 'error', `Opening stock "${os.text}" is not a number.`);

  let prevEvening = null;
  g.days.forEach((d, i) => {
    const p = `days.${i}`;
    for (const k of ['morning', 'evening', 'births', 'missing', 'deaths', 'moves']) {
      const c = parseCount(d[k]);
      if (c.kind === 'invalid') add(`${p}.${k}`, 'error', `"${c.text}" is not a count. Use a number, NIL or TEWALI.`);
    }
    if (d.date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) add(`${p}.date`, 'error', 'Date must be a full date.');
      else if (weekdayOf(d.date) !== d.day) add(`${p}.date`, 'warning', `This date is not a ${GOAT_FORM.days[i].en}. Check the row.`);
    }
    for (const [k, ids] of [['births', 'birthIds'], ['missing', 'missingIds'], ['deaths', 'deathIds'], ['moves', 'moveIds']]) {
      const c = parseCount(d[k]);
      const list = idList(d[ids]);
      if (c.n > 0 && k !== 'births' && list.length !== c.n) add(`${p}.${ids}`, 'warning', `${c.n} recorded but ${list.length} ID(s) written.`);
      if ((c.kind === 'nil' || c.n === 0) && list.length) add(`${p}.${ids}`, 'warning', 'IDs written but the count is NIL/0.');
    }
    const births = parseCount(d.births).n || 0;
    if (births > 0) {
      const kids = (d.birthMothers || []).reduce((s, m) => s + (Number(m.kids) || 0), 0);
      if (!(d.birthMothers || []).length) add(`${p}.birthMothers`, 'warning', 'Births recorded without the mother’s ID and number of kids.');
      else if (kids !== births) add(`${p}.birthMothers`, 'warning', `Mothers’ kids add up to ${kids}, births say ${births}.`);
    }
    if (parseCount(d.moves).n > 0 && d.moveType === 'unconfirmed') add(`${p}.moveType`, 'warning', 'Say whether this was a sale or another movement, or leave as "not confirmed".');
    const m = parseCount(d.morning).n;
    const e = parseCount(d.evening).n;
    if (i === 0 && m !== null && os.n !== null && m !== os.n) add(`${p}.morning`, 'warning', `Monday morning count ${m} differs from opening stock ${os.n}.`);
    if (prevEvening !== null && m !== null && m !== prevEvening) add(`${p}.morning`, 'warning', `Morning count ${m} differs from the previous evening (${prevEvening}).`);
    if (m !== null && e !== null) {
      const expected = m + n0(d.births) - n0(d.deaths) - n0(d.missing) - n0(d.moves);
      if (e !== expected) add(`${p}.evening`, 'warning', `Evening count ${e}; morning ${m} adjusted for the day’s events gives ${expected}.`);
    }
    if ((m !== null || e !== null) && !d.sig) add(`${p}.sig`, 'warning', 'Mark whether the caretaker’s signature is present.');
    if (e !== null) prevEvening = e;
  });

  const calc = goatCalc(g);
  const s = g.summary;
  for (const k of ['opening', 'births', 'deaths', 'sales', 'missing', 'closing']) {
    const c = parseCount(s[k]);
    if (c.kind === 'invalid') add(`summary.${k}`, 'error', `"${c.text}" is not a count.`);
  }
  const cmp = (k, v, label) => {
    const r = parseCount(s[k]);
    if (r.kind !== 'blank' && r.n !== null && v !== null && r.n !== v) add(`summary.${k}`, 'warning', `Recorded ${label} ${r.n}; calculated ${v}. The recorded value is kept.`);
  };
  cmp('opening', os.n, 'opening stock');
  cmp('births', calc.births, 'births');
  cmp('deaths', calc.deaths, 'deaths');
  cmp('missing', calc.missing, 'missing');
  if (calc.otherMoves === 0) cmp('sales', calc.sales, 'sales');
  cmp('closing', calc.closing, 'closing stock');
  if (parseCount(s.closing).kind === 'blank') add('summary.closing', 'warning', 'Closing stock is blank on the sheet.');
  const sunEve = parseCount(g.days[6]?.evening).n;
  const closing = parseCount(s.closing).n;
  if (sunEve !== null && closing !== null && sunEve !== closing) add('summary.closing', 'warning', `Sunday evening count ${sunEve} differs from closing stock ${closing}.`);
  if (!String(g.verifier?.name || '').trim()) add('verifier.name', 'warning', 'Verifier name is blank. Do not fill it in unless it is on the sheet.');
  if (!g.verifier?.signature) add('verifier.signature', 'warning', 'Mark whether the verifier’s signature is present on the sheet.');
  return { issues, calc };
}

export function goatFamilySummary(g) {
  const owner = GOAT_FORM.owners.find((o) => o.key === g.herdOwner);
  const r = (k) => parseCount(g.summary[k]);
  const show = (c) => (c.kind === 'blank' ? 'not recorded' : c.kind === 'nil' ? 'NIL' : String(c.n));
  return {
    herd: g.herdOwner === 'other' ? `Other: ${g.herdOwnerOther}` : owner?.label || g.herdOwner,
    week: `Week ${g.weekNumber}, ${g.year}`,
    opening: show(r('opening').kind === 'blank' ? parseCount(g.openingStock) : r('opening')),
    births: show(r('births')), deaths: show(r('deaths')), sales: show(r('sales')), missing: show(r('missing')), closing: show(r('closing')),
  };
}

// ------------------------------------------------------------------ coffee
export function rowUsed(row) {
  return Object.values(row).some((v) => String(v ?? '').trim() !== '');
}

export function sectionUsed(sec) {
  return sec.rows.some(rowUsed);
}

export function coffeeKeys(c) {
  return c.sections
    .map((s, i) => ({ i, s }))
    .filter(({ s }) => sectionUsed(s))
    .map(({ s, i }) => ({ index: i, key: `coffee|${String(c.farm).trim().toLowerCase()}|${String(c.plot).trim().toLowerCase()}|${s.year}-${String(s.month).padStart(2, '0')}` }));
}

export function validateCoffee(c) {
  const issues = [];
  const add = (path, level, msg) => issues.push({ path, level, msg });
  if (!String(c.farm || '').trim()) add('farm', 'error', 'Farm is required.');
  if (!String(c.plot || '').trim()) add('plot', 'error', 'Plot or block is required.');
  if (!String(c.checkedBy || '').trim()) add('checkedBy', 'warning', '“Checked by” is blank on the sheet.');
  const used = c.sections.filter(sectionUsed);
  if (!used.length) add('sections', 'error', 'No rows have been filled in.');
  const seen = new Set();
  c.sections.forEach((s, si) => {
    if (!sectionUsed(s)) return;
    const p = `sections.${si}`;
    const mo = Number(s.month);
    if (!(mo >= 1 && mo <= 12)) add(`${p}.month`, 'error', 'Choose the month for this section.');
    if (!/^\d{4}$/.test(String(s.year))) add(`${p}.year`, 'error', 'Enter the year for this section.');
    const ym = `${s.year}-${String(s.month).padStart(2, '0')}`;
    if (seen.has(ym)) add(`${p}.month`, 'error', 'Both sections have the same month. Each section is a different month.');
    seen.add(ym);
    s.rows.forEach((r, ri) => {
      if (!rowUsed(r)) return;
      const rp = `${p}.rows.${ri}`;
      if (!r.checkDate) add(`${rp}.checkDate`, 'warning', 'Check date is blank.');
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(r.checkDate)) add(`${rp}.checkDate`, 'error', 'Check date must be a full date.');
      else if (r.checkDate.slice(0, 7) !== ym && mo) add(`${rp}.checkDate`, 'warning', `Date is not in ${MONTH_NAMES[mo - 1]} ${s.year}. It has been left in this section as written.`);
      for (const k of ['total', 'healthy', 'diseased', 'dead', 'seedNeeded', 'seedReplanted']) {
        const v = parseCount(r[k]);
        if (v.kind === 'invalid') add(`${rp}.${k}`, 'error', `"${v.text}" is not a number. Use a number, NIL or TEWALI.`);
      }
      const t = parseCount(r.total).n;
      const h = parseCount(r.healthy).n;
      const di = parseCount(r.diseased).n;
      const de = parseCount(r.dead).n;
      if (t !== null && h !== null && di !== null) {
        const a = h + di;
        const b = h + di + (de || 0);
        if (a !== t && b !== t) add(`${rp}.total`, 'warning', `Healthy ${h} + diseased ${di}${de !== null ? ` + dead ${de}` : ''} does not equal total ${t}.`);
      }
      const need = parseCount(r.seedNeeded).n;
      const rep = parseCount(r.seedReplanted).n;
      if (need !== null && rep !== null && rep > need) add(`${rp}.seedReplanted`, 'warning', `More replanted (${rep}) than needed (${need}).`);
      for (const [q, u, d, name] of [['herbQty', 'herbUnit', 'herbDate', 'Herbicide'], ['pestQty', 'pestUnit', 'pestDate', 'Pesticide']]) {
        const has = String(r[q] || '').trim() && !/^(nil|tewali)$/i.test(r[q]);
        if (has && !r[u]) add(`${rp}.${u}`, 'error', `${name}: add the unit (L, ml, kg, g).`);
        if (has && !/^\d+(\.\d+)?$/.test(String(r[q]).trim())) add(`${rp}.${q}`, 'error', `${name} quantity must be a number.`);
        if (!has && r[u]) add(`${rp}.${q}`, 'warning', `${name}: unit given without a quantity.`);
        if (has && !r[d]) add(`${rp}.${d}`, 'warning', `${name}: which date was it applied?`);
        if (!has && r[d]) add(`${rp}.${d}`, 'warning', `${name}: application date given but no quantity.`);
        if (r[d] && !/^\d{4}-\d{2}-\d{2}$/.test(r[d])) add(`${rp}.${d}`, 'error', `${name}: application date must be a full date.`);
      }
      if (String(r.appDatesText || '').trim() && !r.herbDate && !r.pestDate) add(`${rp}.appDatesText`, 'warning', 'Application dates are written but not assigned to herbicide or pesticide.');
    });
  });
  return { issues };
}

/** Split a two-month sheet into one record per used month section. */
export function coffeeMonthRecords(c) {
  return coffeeKeys(c).map(({ index, key }) => {
    const s = c.sections[index];
    return { key, farm: c.farm, plot: c.plot, checkedBy: c.checkedBy, month: Number(s.month), year: Number(s.year), sectionIndex: index, rows: s.rows };
  });
}

export function coffeeFamilySummary(m) {
  const used = m.rows.filter(rowUsed);
  const last = used.at(-1) || {};
  const v = (x) => { const c = parseCount(x); return c.kind === 'blank' ? 'not recorded' : c.kind === 'nil' ? 'NIL' : String(c.n); };
  return {
    farm: m.farm, plot: m.plot, month: `${MONTH_NAMES[m.month - 1]} ${m.year}`, checks: used.length,
    latestCheck: last.checkDate || '', total: v(last.total), healthy: v(last.healthy), diseased: v(last.diseased), dead: v(last.dead),
    replanted: String(used.reduce((s, r) => s + (parseCount(r.seedReplanted).n || 0), 0)),
  };
}

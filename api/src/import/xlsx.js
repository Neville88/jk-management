// Minimal, dependency-free .xlsx reader. Reads cell values, formulas (with
// cached results), number formats, bold, font colour and fill colour so the
// import preview can keep source values, dates and colour cues traceable.
// The workbook bytes are only read, never modified.

async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function unzip(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not a valid .xlsx file (zip directory not found)');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Corrupt zip directory');
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true);
    const xlen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    const lnlen = dv.getUint16(local + 26, true);
    const lxlen = dv.getUint16(local + 28, true);
    const start = local + 30 + lnlen + lxlen;
    const data = u8.subarray(start, start + csize);
    files[name] = { method, data };
    p += 46 + nlen + xlen + clen;
  }
  return {
    names: Object.keys(files),
    async text(name) {
      const f = files[name];
      if (!f) return null;
      const raw = f.method === 0 ? f.data : await inflateRaw(f.data);
      return dec.decode(raw);
    },
  };
}

function unescapeXml(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]] = unescapeXml(m[2]);
  return out;
}

function textOf(xml) {
  // Concatenate all <t> runs (handles rich text).
  let s = '';
  for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) s += m[1];
  return unescapeXml(s);
}

const BUILTIN_DATE_FMTS = new Set([14, 15, 16, 17, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
const BUILTIN_CODES = { 14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 22: 'm/d/yyyy h:mm', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0' };

function isDateFormat(code) {
  if (!code) return false;
  const c = code.replace(/\[[^\]]*\]/g, '').replace(/"[^"]*"/g, '').replace(/\\./g, '');
  return /[dmy]/i.test(c) && !/#|0\.0/.test(c);
}

function serialToDate(serial, date1904) {
  const base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const t = new Date(base + Math.round(serial * 86400000));
  return t.toISOString().slice(0, 10);
}

function parseStyles(xml) {
  const numFmts = {};
  for (const m of (xml.match(/<numFmts[\s\S]*?<\/numFmts>/) || [''])[0].matchAll(/<numFmt\b[^>]*>/g)) {
    const a = attrs(m[0]);
    numFmts[a.numFmtId] = a.formatCode;
  }
  const color = (frag) => {
    const m = frag && frag.match(/<(?:fgColor|color)\b[^>]*\/?>/);
    if (!m) return null;
    const a = attrs(m[0]);
    if (a.rgb) return a.rgb.toUpperCase();
    if (a.theme !== undefined) return 'theme:' + a.theme;
    if (a.indexed !== undefined) return 'indexed:' + a.indexed;
    return null;
  };
  const fonts = [...((xml.match(/<fonts[\s\S]*?<\/fonts>/) || [''])[0].matchAll(/<font\b[\s\S]*?<\/font>|<font\b[^>]*\/>/g))].map((m) => ({
    bold: /<b\/>|<b\s+val="(1|true)"/.test(m[0]),
    color: color(m[0]),
  }));
  const fills = [...((xml.match(/<fills[\s\S]*?<\/fills>/) || [''])[0].matchAll(/<fill\b[\s\S]*?<\/fill>|<fill\b[^>]*\/>/g))].map((m) => {
    const pt = (m[0].match(/patternType="(\w+)"/) || [])[1];
    return pt && pt !== 'none' ? color(m[0]) : null;
  });
  const xfs = [...((xml.match(/<cellXfs[\s\S]*?<\/cellXfs>/) || [''])[0].matchAll(/<xf\b[^>]*>/g))].map((m) => {
    const a = attrs(m[0]);
    const id = +a.numFmtId || 0;
    return { numFmtId: id, fmt: numFmts[id] || null, font: fonts[+a.fontId || 0] || {}, fill: fills[+a.fillId || 0] || null };
  });
  return xfs;
}

export function colToNum(col) {
  let n = 0;
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

/**
 * Returns { sheets: [{ name, cells: { 'B3': {...} }, maxRow }] }.
 * Each cell: { ref, row, col, value, type: 's'|'n'|'d'|'b', formula, fmt, bold, font, fill }
 * For dates, value is 'YYYY-MM-DD' and serial is kept.
 */
export async function readWorkbook(bytes) {
  const zip = await unzip(bytes);
  const wbXml = await zip.text('xl/workbook.xml');
  if (!wbXml) throw new Error('Not an Excel workbook (xl/workbook.xml missing)');
  const date1904 = /date1904="(1|true)"/.test(wbXml);
  const relsXml = (await zip.text('xl/_rels/workbook.xml.rels')) || '';
  const rels = {};
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const a = attrs(m[0]);
    rels[a.Id] = a.Target.replace(/^\/?xl\//, '').replace(/^\//, '');
  }
  const ssXml = (await zip.text('xl/sharedStrings.xml')) || '';
  const shared = [...ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
  const xfs = parseStyles((await zip.text('xl/styles.xml')) || '');

  const sheets = [];
  for (const m of wbXml.matchAll(/<sheet\b[^>]*>/g)) {
    const a = attrs(m[0]);
    const target = rels[a['r:id']];
    const xml = (await zip.text('xl/' + target)) || '';
    const cells = {};
    let maxRow = 0;
    for (const cm of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ca = attrs('<c ' + cm[1] + '>');
      const inner = cm[2] || '';
      const ref = ca.r;
      const xf = xfs[+ca.s || 0] || { font: {} };
      const fm = inner.match(/<f\b[^>]*>([\s\S]*?)<\/f>/);
      const vm = inner.match(/<v>([\s\S]*?)<\/v>/);
      let value = null;
      let type = 'n';
      if (ca.t === 's' && vm) { value = shared[+vm[1]]; type = 's'; }
      else if (ca.t === 'inlineStr') { value = textOf(inner); type = 's'; }
      else if (ca.t === 'str') { value = vm ? unescapeXml(vm[1]) : ''; type = 's'; }
      else if (ca.t === 'b') { value = vm ? vm[1] === '1' : null; type = 'b'; }
      else if (vm) { value = Number(vm[1]); type = 'n'; }
      if (value === null && !fm) continue;
      const fmt = xf.fmt || BUILTIN_CODES[xf.numFmtId] || null;
      const cell = { ref, row: +ref.match(/\d+/)[0], col: ref.match(/[A-Z]+/)[0], value, type, formula: fm ? unescapeXml(fm[1]) : null, fmt, bold: !!xf.font.bold, font: xf.font.color || null, fill: xf.fill || null };
      if (type === 'n' && typeof value === 'number' && (BUILTIN_DATE_FMTS.has(xf.numFmtId) || isDateFormat(xf.fmt))) {
        cell.serial = value;
        cell.value = serialToDate(value, date1904);
        cell.type = 'd';
      }
      cells[ref] = cell;
      if (cell.row > maxRow) maxRow = cell.row;
    }
    sheets.push({ name: a.name, cells, maxRow });
  }
  return { sheets };
}

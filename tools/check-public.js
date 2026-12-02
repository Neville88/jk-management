// Fails if the public build (or any tracked file) contains private material:
// spreadsheets, PDFs, photos, secrets, or values that only exist in the real
// workbook. Run before publishing: npm run build:pages && npm run check:public
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const dir = process.argv[2] || 'dist';
const BLOCKED_EXT = /\.(xlsx|xls|csv|pdf|jpe?g|png|heic|webp|pem|key|env)$/i;
// Patterns that indicate secrets or private data.
const PATTERNS = [
  [/\b0?7\d{8}\b/, 'Ugandan mobile number'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/\b(sk|pk)_(live|test)_[A-Za-z0-9]{10,}/, 'API key'],
  [/re_[A-Za-z0-9]{20,}/, 'API key'],
  [/ACCESS_AUD\s*[:=]\s*["'][0-9a-f]{20,}/i, 'Access AUD value'],
  [/\b(29,?400,?000|21,?048,?575|7,?481,?575|5,?560,?000)\b/, 'real workbook total'],
  [/Plot\s*317|Pearl Bank|Atuhire|Ssebowa|Obwego|Nsubuga/i, 'real name from the workbook'],
];
const ALLOWED = new Set(['tools/check-public.js']);

const bad = [];
async function walk(d) {
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!['node_modules', '.git', '.data', '.wrangler'].includes(e.name)) await walk(p); continue; }
    const rel = path.relative(dir, p).replace(/\\/g, '/');
    if (ALLOWED.has(rel)) continue;
    if (BLOCKED_EXT.test(e.name)) { bad.push(`${rel}: file type not allowed in public build`); continue; }
    if ((await stat(p)).size > 2_000_000) { bad.push(`${rel}: unexpectedly large`); continue; }
    const text = await readFile(p, 'utf8');
    for (const [re, what] of PATTERNS) if (re.test(text)) bad.push(`${rel}: contains ${what} (${text.match(re)[0]})`);
  }
}
await walk(dir);
if (bad.length) {
  console.error('PUBLIC BUILD CHECK FAILED:\n' + bad.map((b) => '  - ' + b).join('\n'));
  process.exit(1);
}
console.log(`Public build check passed for ${dir}/`);

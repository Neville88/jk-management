// Builds the static site for GitHub Pages into dist/.
//   JK_API_BASE=https://jk-management-api.<you>.workers.dev  -> production app
//   (unset)                                                   -> FICTIONAL demo
// Only code and fictional fixtures are copied. Never real records.
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const apiBase = (process.env.JK_API_BASE || '').trim().replace(/\/+$/, '');

await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });
await cp(path.join(ROOT, 'web'), DIST, { recursive: true });
// Shared code (validation, form labels, workbook reader) used by the browser.
await cp(path.join(ROOT, 'api', 'src'), path.join(DIST, 'api', 'src'), { recursive: true });
if (!apiBase) await cp(path.join(ROOT, 'fixtures'), path.join(DIST, 'fixtures'), { recursive: true });
await writeFile(path.join(DIST, 'config.js'), apiBase
  ? `window.JK_CONFIG = { mode: 'server', apiBase: ${JSON.stringify(apiBase)} };\n`
  : `window.JK_CONFIG = { mode: 'demo' };\n`);
await writeFile(path.join(DIST, '.nojekyll'), '');
await writeFile(path.join(DIST, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
console.log(`Built dist/ in ${apiBase ? 'server mode -> ' + apiBase : 'FICTIONAL demo mode'}`);

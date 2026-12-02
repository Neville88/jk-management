// Off-site backup: downloads every collection through the private API
// (administrator who can manage accounts) and saves it under backups/ (git-ignored).
//   JK_API_BASE=https://... JK_SESSION=<token> npm run backup
// Get a session token by signing in, then in the browser console run:
//   localStorage.getItem('jk.session')
// Photos are not included; they stay in R2 (see docs/OPERATIONS.md#backups).
import { mkdir, writeFile } from 'node:fs/promises';

const base = (process.env.JK_API_BASE || 'http://localhost:8787').replace(/\/+$/, '');
const token = process.env.JK_SESSION;
if (!token) { console.error('Set JK_SESSION to an administrator session token.'); process.exit(1); }
const r = await fetch(base + '/api/export', { headers: { authorization: 'Bearer ' + token } });
if (!r.ok) { console.error('Export failed:', r.status, await r.text()); process.exit(1); }
const body = await r.json();
await mkdir('backups', { recursive: true });
const file = `backups/jk-export-${body.exportedAt.replace(/[:.]/g, '-')}.json`;
await writeFile(file, JSON.stringify(body, null, 1));
console.log(`Saved ${Object.keys(body.data).length} collections to ${file}`);

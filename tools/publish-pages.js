// Builds the site and publishes it to the gh-pages branch of this repository.
//   npm run publish:pages
// Uses apiBase from deploy.config.json (or JK_API_BASE). Runs the public-build
// scan first and stops if anything private is found.
import { execFileSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(await readFile(path.join(ROOT, 'deploy.config.json'), 'utf8').catch(() => '{}'));
const apiBase = process.env.JK_API_BASE ?? cfg.apiBase ?? '';
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', cwd: ROOT, ...opts });
const remote = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: ROOT }).toString().trim();

run(process.execPath, ['tools/build-pages.js'], { env: { ...process.env, JK_API_BASE: apiBase } });
run(process.execPath, ['tools/check-public.js', 'dist']);
const dist = path.join(ROOT, 'dist');
const git = (...a) => run('git', a, { cwd: dist });
git('init', '-q', '-b', 'gh-pages');
git('add', '-A');
git('-c', 'user.name=JK Management publisher', '-c', 'user.email=publisher@users.noreply.github.com', 'commit', '-q', '-m', `Publish site (${apiBase ? 'live' : 'fictional demo'})`);
git('push', '-f', remote, 'gh-pages');
await rm(path.join(dist, '.git'), { recursive: true, force: true });
console.log('Published to the gh-pages branch.');

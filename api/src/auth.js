// Sign-in.
// Production: Cloudflare Access (managed identity, one-time email codes sent by
// Cloudflare) protects only GET /auth/login. The Worker verifies the Access JWT,
// checks the email belongs to an invited account, and hands the app a session
// token in the URL fragment. API calls then use `Authorization: Bearer <token>`,
// which avoids third-party cookies (important on iPhones).
// Development and the fictional demo: AUTH_MODE=dev allows picking a test user.

import { HttpError, sha256Hex, json } from './util.js';

const SESSION_DAYS = 30;

function b64urlToBytes(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

let certCache = { at: 0, keys: [] };

export async function verifyAccessJwt(token, env, fetchImpl = fetch) {
  if (!token) throw new HttpError(401, 'Missing Cloudflare Access token');
  const [h, p, sig] = token.split('.');
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(h)));
  const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(p)));
  if (Date.now() - certCache.at > 3600_000) {
    const r = await fetchImpl(`https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`);
    certCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  const jwk = certCache.keys.find((k) => k.kid === header.kid);
  if (!jwk || header.alg !== 'RS256') throw new HttpError(401, 'Unknown signing key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(sig), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) throw new HttpError(401, 'Invalid Access token signature');
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.ACCESS_AUD)) throw new HttpError(401, 'Access token audience mismatch');
  if (payload.exp * 1000 < Date.now()) throw new HttpError(401, 'Access token expired');
  if (payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) throw new HttpError(401, 'Access token issuer mismatch');
  return String(payload.email || '').toLowerCase();
}

export async function createSession(db, userId) {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const token = [...raw].map((b) => b.toString(16).padStart(2, '0')).join('');
  const exp = Date.now() + SESSION_DAYS * 86400_000;
  await db.s.putDoc(`sessions/${await sha256Hex(token)}.json`, { userId, exp });
  return token;
}

export async function userFromRequest(req, db) {
  const h = req.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!token || token.length > 200) return null;
  const doc = await db.s.getDoc(`sessions/${await sha256Hex(token)}.json`);
  if (!doc || doc.data.exp < Date.now()) return null;
  const user = await db.get('users', doc.data.userId);
  if (!user || user.status === 'disabled' || user.archived) return null;
  return { ...user, _token: token };
}

export async function endSession(db, token) {
  await db.s.delete(`sessions/${await sha256Hex(token)}.json`);
}

/** Find the invited account for an email; activate it on first sign-in. */
export async function accountForEmail(db, email, env, audit) {
  const users = await db.list('users');
  let user = users.find((u) => u.email === email);
  const bootstrap = String(env.BOOTSTRAP_ADMIN_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  if (!user && users.length === 0 && bootstrap.includes(email)) {
    // First ever sign-in by a configured owner creates the first administrator.
    const { after } = await db.save('users', { id: 'u_' + crypto.randomUUID(), email, name: email.split('@')[0], role: 'admin', manageUsers: true, status: 'active', activatedAt: new Date().toISOString() }, { actorId: 'bootstrap' });
    await audit({ id: after.id, email, name: after.name }, 'bootstrap-admin', 'users', after.id, email, []);
    return after;
  }
  if (!user || user.status === 'disabled') return null;
  if (user.status === 'invited') {
    const { after } = await db.save('users', { ...user, status: 'active', activatedAt: new Date().toISOString() }, { actorId: user.id });
    await audit(after, 'invitation-accepted', 'users', after.id, email, [{ field: 'status', from: 'invited', to: 'active' }]);
    user = after;
  }
  return user;
}

export function safeReturnUrl(ret, env) {
  const allowed = String(env.APP_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
  try {
    const u = new URL(ret);
    if (allowed.some((a) => u.origin === new URL(a).origin && u.href.startsWith(a))) return u.href.split('#')[0];
  } catch {}
  return null;
}

export function redirect(url) {
  return new Response(null, { status: 302, headers: { location: url, 'cache-control': 'no-store' } });
}

export { json };

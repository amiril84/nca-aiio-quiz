import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { AppEnv, C, Env, User } from './util';
import { addSeconds, body, clientIp, hmac, HttpError, newId, nowIso, randInt, randomToken, safeEqual, sha256, bad } from './util';
import { sendLoginCode } from './email';

const CODE_TTL = 10 * 60;
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
const PER_EMAIL_HOUR = 5;
const PER_IP_HOUR = 20;
const SESSION_DAYS = 30;
const COOKIE = 'sid';

export const normEmail = (e: unknown) => String(e ?? '').trim().toLowerCase();
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;
export const normInviteCode = (s: unknown) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

async function codeHash(env: Env, email: string, code: string) { return hmac(env.OTP_PEPPER || 'dev-pepper', `${email}:${code}`); }

function newCode() { return String(randInt(1_000_000)).padStart(6, '0'); }

/** Rate limits: Workers RL binding (burst), plus hourly counters in D1. Returns seconds to wait for resend, or throws. */
async function checkLimits(c: C, email: string) {
  const ip = clientIp(c);
  if (c.env.RL_AUTH) {
    const r = await c.env.RL_AUTH.limit({ key: `ip:${ip}` });
    if (!r.success) throw new HttpError(429, 'Too many requests. Please wait a minute and try again.');
  }
  const hourAgo = addSeconds(nowIso(), -3600);
  const row = await c.env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM login_codes WHERE email=?1 AND created_at>?2) AS e,
            (SELECT COUNT(*) FROM login_codes WHERE ip=?3 AND created_at>?2) AS i,
            (SELECT MAX(created_at) FROM login_codes WHERE email=?1) AS last`).bind(email, hourAgo, ip).first<{ e: number; i: number; last: string | null }>();
  if (row?.last) {
    const wait = RESEND_SECONDS - Math.floor((Date.now() - Date.parse(row.last)) / 1000);
    if (wait > 0) throw new HttpError(429, `Please wait ${wait} seconds before requesting another code.`, { retryAfter: wait });
  }
  if ((row?.e ?? 0) >= PER_EMAIL_HOUR) throw new HttpError(429, 'Too many codes requested for this email. Try again in an hour.');
  if ((row?.i ?? 0) >= PER_IP_HOUR) throw new HttpError(429, 'Too many code requests from this network. Try again later.');
  return ip;
}

async function issueCode(c: C, email: string, purpose: 'login' | 'register', ip: string, name?: string, invitationId?: string) {
  const code = newCode();
  const now = nowIso();
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE login_codes SET invalidated=1 WHERE email=? AND used_at IS NULL AND invalidated=0`).bind(email),
    c.env.DB.prepare(`INSERT INTO login_codes (id,email,code_hash,purpose,pending_name,pending_invitation_id,created_at,expires_at,ip) VALUES (?,?,?,?,?,?,?,?,?)`)
      .bind(newId(), email, await codeHash(c.env, email, code), purpose, name ?? null, invitationId ?? null, now, addSeconds(now, CODE_TTL), ip),
  ]);
  await sendLoginCode(c.env, email, name, code);
  return code;
}

async function findInvitation(c: C, raw: unknown) {
  const code = normInviteCode(raw);
  if (code.length !== 8) throw bad('That invitation code is not valid. Check it and try again.');
  const inv = await c.env.DB.prepare(`SELECT * FROM invitations WHERE code=?`).bind(code).first<any>();
  if (!inv) throw bad('That invitation code is not valid. Check it and try again.');
  if (inv.status === 'used') throw bad('This invitation code has already been used.');
  if (inv.status === 'revoked') throw bad('This invitation code has been revoked. Ask the admin for a new one.');
  if (inv.expires_at < nowIso()) throw bad('This invitation code has expired. Ask the admin for a new one.');
  return inv;
}

/** Make sure the admin account from ADMIN_EMAIL exists (FR-AUTH-14). */
export async function ensureAdmin(env: Env) {
  const email = normEmail(env.ADMIN_EMAIL);
  if (!email) return;
  await env.DB.prepare(`INSERT INTO users (id,email,name,role,status,created_at) VALUES (?,?,?,?,?,?)
    ON CONFLICT(email) DO UPDATE SET role='admin', status='active'`).bind(newId(), email, 'Admin', 'admin', 'active', nowIso()).run();
}

async function createAuthSession(c: C, userId: string) {
  const token = randomToken();
  const now = nowIso();
  await c.env.DB.prepare(`INSERT INTO auth_sessions (id,user_id,token_hash,created_at,expires_at,last_seen_at,user_agent) VALUES (?,?,?,?,?,?,?)`)
    .bind(newId(), userId, await sha256(token), now, addSeconds(now, SESSION_DAYS * 86400), now, (c.req.header('user-agent') || '').slice(0, 200)).run();
  setSessionCookie(c, token);
}

function setSessionCookie(c: C, token: string) {
  const secure = new URL(c.req.url).protocol === 'https:';
  setCookie(c, COOKIE, token, { httpOnly: true, secure, sameSite: 'Lax', path: '/', maxAge: SESSION_DAYS * 86400 });
}

export const auth = new Hono<AppEnv>();

auth.post('/register/start', async c => {
  const b = await body(c);
  const email = normEmail(b.email);
  const name = String(b.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!name) throw bad('Please enter your name.');
  if (!validEmail(email)) throw bad('Please enter a valid email address.');
  const inv = await findInvitation(c, b.code);
  const exists = await c.env.DB.prepare(`SELECT id FROM users WHERE email=?`).bind(email).first();
  if (exists) throw bad('This email already has an account. Use Sign in instead.');
  const ip = await checkLimits(c, email);
  const code = await issueCode(c, email, 'register', ip, name, inv.id);
  return c.json({ ok: true, ...(c.env.DEV_ECHO_CODES === '1' ? { devCode: code } : {}) });
});

auth.post('/login/start', async c => {
  const b = await body(c);
  const email = normEmail(b.email);
  if (!validEmail(email)) throw bad('Please enter a valid email address.');
  if (email === normEmail(c.env.ADMIN_EMAIL)) await ensureAdmin(c.env);
  const ip = await checkLimits(c, email);
  const user = await c.env.DB.prepare(`SELECT * FROM users WHERE email=?`).bind(email).first<User>();
  let code: string | undefined;
  if (user && user.status === 'active') code = await issueCode(c, email, 'login', ip, user.name);
  else {
    // Record the request (for rate limits) without sending anything.
    const now = nowIso();
    await c.env.DB.prepare(`INSERT INTO login_codes (id,email,code_hash,purpose,created_at,expires_at,invalidated,ip) VALUES (?,?,?,?,?,?,1,?)`)
      .bind(newId(), email, 'none', 'login', now, now, ip).run();
  }
  return c.json({ ok: true, message: 'If this email is registered, a code is on its way.', ...(c.env.DEV_ECHO_CODES === '1' && code ? { devCode: code } : {}) });
});

auth.post('/verify', async c => {
  const b = await body(c);
  const email = normEmail(b.email);
  const code = String(b.code ?? '').replace(/\D/g, '');
  const row = await c.env.DB.prepare(`SELECT * FROM login_codes WHERE email=? AND used_at IS NULL AND invalidated=0 ORDER BY created_at DESC LIMIT 1`).bind(email).first<any>();
  if (!row || row.expires_at < nowIso()) throw bad('This code has expired. Request a new one.', { expired: true });
  if (row.attempts >= MAX_ATTEMPTS) throw bad('Too many wrong attempts. Request a new code.', { expired: true });
  const ok = code.length === 6 && safeEqual(row.code_hash, await codeHash(c.env, email, code));
  if (!ok) {
    const attempts = row.attempts + 1;
    await c.env.DB.prepare(`UPDATE login_codes SET attempts=?, invalidated=? WHERE id=?`).bind(attempts, attempts >= MAX_ATTEMPTS ? 1 : 0, row.id).run();
    const left = MAX_ATTEMPTS - attempts;
    throw bad(left > 0 ? `That code is not right. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Too many wrong attempts. Request a new code.', { expired: left <= 0 });
  }
  await c.env.DB.prepare(`UPDATE login_codes SET used_at=? WHERE id=?`).bind(nowIso(), row.id).run();

  let user: User | null;
  if (row.purpose === 'register') {
    const inv = await c.env.DB.prepare(`SELECT * FROM invitations WHERE id=?`).bind(row.pending_invitation_id).first<any>();
    if (!inv || inv.status !== 'active' || inv.expires_at < nowIso()) throw bad('This invitation is no longer valid. Ask the admin for a new one.');
    const existing = await c.env.DB.prepare(`SELECT id FROM users WHERE email=?`).bind(email).first();
    if (existing) throw bad('This email already has an account. Use Sign in instead.');
    const id = newId(), now = nowIso();
    const res = await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE invitations SET status='used', used_by=?, used_at=? WHERE id=? AND status='active'`).bind(id, now, inv.id),
      c.env.DB.prepare(`INSERT INTO users (id,email,name,role,status,invitation_id,created_at,last_active_at) VALUES (?,?,?,?,?,?,?,?)`)
        .bind(id, email, row.pending_name || email, 'learner', 'active', inv.id, now, now),
    ]);
    if (!res[0].meta.changes) throw bad('This invitation has just been used. Ask the admin for a new one.');
    user = await c.env.DB.prepare(`SELECT * FROM users WHERE id=?`).bind(id).first<User>();
  } else {
    user = await c.env.DB.prepare(`SELECT * FROM users WHERE email=?`).bind(email).first<User>();
    if (!user || user.status !== 'active') throw new HttpError(403, 'Your account is inactive. Contact the admin.');
  }
  await createAuthSession(c, user!.id);
  return c.json({ ok: true, user: publicUser(user!) });
});

auth.post('/logout', async c => {
  const token = getCookie(c, COOKIE);
  if (token) await c.env.DB.prepare(`DELETE FROM auth_sessions WHERE token_hash=?`).bind(await sha256(token)).run();
  deleteCookie(c, COOKIE, { path: '/' });
  return c.json({ ok: true });
});

auth.post('/logout-all', async c => {
  const user = await currentUser(c);
  if (user) await c.env.DB.prepare(`DELETE FROM auth_sessions WHERE user_id=?`).bind(user.id).run();
  deleteCookie(c, COOKIE, { path: '/' });
  return c.json({ ok: true });
});

export const publicUser = (u: User) => ({ id: u.id, email: u.email, name: u.name, role: u.role });

/** Resolve the signed-in user, sliding the session expiry. */
export async function currentUser(c: C): Promise<User | null> {
  const token = getCookie(c, COOKIE);
  if (!token) return null;
  const row = await c.env.DB.prepare(`SELECT s.id AS sid, s.expires_at, s.last_seen_at, u.* FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?`)
    .bind(await sha256(token)).first<any>();
  if (!row || row.expires_at < nowIso()) return null;
  if (row.status !== 'active') throw new HttpError(403, 'Your account is inactive. Contact the admin.', { inactive: true });
  const now = nowIso();
  // Slide the expiry at most once an hour to keep writes low.
  if (Date.now() - Date.parse(row.last_seen_at) > 3600_000) {
    await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE auth_sessions SET last_seen_at=?, expires_at=? WHERE id=?`).bind(now, addSeconds(now, SESSION_DAYS * 86400), row.sid),
      c.env.DB.prepare(`UPDATE users SET last_active_at=? WHERE id=?`).bind(now, row.id),
    ]);
    setSessionCookie(c, token);
  }
  c.set('authSessionId', row.sid);
  return row as User;
}

export async function requireUser(c: C, next: () => Promise<void>) {
  const u = await currentUser(c);
  if (!u) throw new HttpError(401, 'Please sign in.');
  c.set('user', u);
  await next();
}

export async function requireAdmin(c: C, next: () => Promise<void>) {
  const u = c.get('user');
  if (!u || u.role !== 'admin') throw new HttpError(403, 'Admins only.');
  await next();
}

import type { Context } from 'hono';

export interface RateLimiter { limit(opts: { key: string }): Promise<{ success: boolean }> }

export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  ASSETS: Fetcher;
  EMAIL: { send(msg: unknown): Promise<{ messageId?: string }> };
  RL_AUTH?: RateLimiter;
  ADMIN_EMAIL: string;
  OTP_PEPPER: string;
  APP_URL: string;
  MAIL_FROM_ADDRESS: string;
  MAIL_FROM_NAME: string;
  LESSON_BASE_URL: string;
  DEV_ECHO_CODES?: string; // local development only: return login codes in API responses
}

export interface User { id: string; email: string; name: string; role: 'admin' | 'learner'; status: string; created_at: string; last_active_at: string | null }
export type AppEnv = { Bindings: Env; Variables: { user: User; authSessionId: string } };
export type C = Context<AppEnv>;

export const nowIso = () => new Date().toISOString();
export const addSeconds = (iso: string, s: number) => new Date(Date.parse(iso) + s * 1000).toISOString();

const ULID_ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function newId(): string {
  let t = Date.now(), ts = '';
  for (let i = 0; i < 10; i++) { ts = ULID_ALPHA[t % 32] + ts; t = Math.floor(t / 32); }
  const r = crypto.getRandomValues(new Uint8Array(16));
  let rnd = '';
  for (let i = 0; i < 16; i++) rnd += ULID_ALPHA[r[i] % 32];
  return ts + rnd;
}

export function randInt(n: number): number {
  // unbiased random integer in [0, n)
  const max = Math.floor(0x100000000 / n) * n;
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= max);
  return a[0] % n;
}

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export async function sha256(s: string) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
export async function hmac(key: string, s: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(s)));
}
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
export function randomToken(bytes = 32) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) { super(message); }
}
export const bad = (msg: string, extra?: Record<string, unknown>) => new HttpError(400, msg, extra);

export async function body<T = any>(c: C): Promise<T> {
  try { return await c.req.json<T>(); } catch { throw bad('Invalid JSON body.'); }
}

export const J = <T = any>(s: string | null | undefined, d: T): T => { if (s == null) return d; try { return JSON.parse(s) as T; } catch { return d; } };

export const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every(x => b.includes(x));

export function clientIp(c: C) { return c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || 'local'; }

/** Run statements in batches (D1 batch is atomic per call). */
export async function batchAll(db: D1Database, stmts: D1PreparedStatement[], size = 80) {
  for (let i = 0; i < stmts.length; i += size) await db.batch(stmts.slice(i, i + size));
}

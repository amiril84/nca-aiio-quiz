import { Hono } from 'hono';
import type { AppEnv, Env } from './util';
import { HttpError } from './util';
import { auth, publicUser, requireAdmin, requireUser } from './auth';
import { quiz, sweep } from './quiz';
import { progress } from './progress';
import { admin } from './admin';
import { DOMAINS, OBJECTIVES } from '../shared/taxonomy';

const app = new Hono<AppEnv>();

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message, ...err.extra }, err.status as any);
  console.error(err);
  return c.json({ error: 'Something went wrong. Please try again.' }, 500);
});

// CSRF: state-changing API requests must come from this origin.
app.use('/api/*', async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    const origin = c.req.header('origin');
    if (origin && origin !== new URL(c.req.url).origin) throw new HttpError(403, 'Cross-site request blocked.');
  }
  await next();
  c.header('Cache-Control', 'no-store');
});

app.route('/api/auth', auth);
app.get('/api/taxonomy', c => c.json({ domains: DOMAINS, objectives: OBJECTIVES }));

app.use('/api/*', requireUser);
app.get('/api/me', c => c.json(publicUser(c.get('user'))));
app.route('/api', quiz);
app.route('/api', progress);
app.use('/api/admin/*', requireAdmin);
app.route('/api/admin', admin);
app.all('/api/*', c => c.json({ error: 'Not found.' }, 404));

// Images from uploaded question files (signed-in users only).
app.get('/media/*', requireUser, async c => {
  const key = decodeURIComponent(new URL(c.req.url).pathname.replace(/^\/media\//, ''));
  if (key.includes('..')) throw new HttpError(400, 'Bad path.');
  const obj = await c.env.MEDIA.get(key);
  if (!obj) return c.text('Not found', 404);
  const h = new Headers();
  obj.writeHttpMetadata(h);
  h.set('Cache-Control', 'private, max-age=86400');
  h.set('X-Content-Type-Options', 'nosniff');
  if (h.get('content-type')?.includes('svg')) h.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
  return new Response(obj.body, { headers: h });
});

app.all('*', c => c.env.ASSETS.fetch(c.req.raw));

export default {
  fetch: app.fetch,
  async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(sweep(env).then(n => { if (n) console.log(`auto-submitted ${n} expired exam session(s)`); }));
  },
} satisfies ExportedHandler<Env>;

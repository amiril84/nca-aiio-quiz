// UI screenshots + horizontal-overflow check against a running `wrangler dev` (DEV_ECHO_CODES=1).
// Usage: node tests/e2e/ui-shots.mjs <outDir> [baseUrl]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { execSync } from 'node:child_process';
const OUT = process.argv[2] || 'shots';
const BASE = process.argv[3] || 'http://127.0.0.1:8787';
const ADMIN = process.env.ADMIN_EMAIL || 'admin@example.test';
const clearCodes = () => execSync(`npx wrangler d1 execute DB --local --command "DELETE FROM login_codes"`, { stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });

async function apiLogin(email) {
  clearCodes();
  const s = await (await fetch(BASE + '/api/auth/login/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) })).json();
  const r = await fetch(BASE + '/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, code: s.devCode }) });
  return r.headers.get('set-cookie').split(';')[0].split('=')[1];
}
const call = async (sid, path, body, method) => (await fetch(BASE + '/api' + path, { method: method || (body ? 'POST' : 'GET'), headers: { cookie: 'sid=' + sid, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json();

const adminSid = await apiLogin(ADMIN);
// Learner with history: one finished study mock, one in-progress drill.
const inv = await call(adminSid, '/admin/invitations', { note: 'UI' });
const email = `ui${Date.now()}@example.test`;
clearCodes();
const rs = await (await fetch(BASE + '/api/auth/register/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: inv.code, name: 'Sari Learner', email }) })).json();
const vr = await fetch(BASE + '/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, code: rs.devCode }) });
const sid = vr.headers.get('set-cookie').split(';')[0].split('=')[1];
const cat = await call(sid, '/catalog');
const done = await call(sid, '/sessions', { kind: 'mock', setId: cat.mockSets[0].id, submode: 'study' });
for (let p = 1; p <= 50; p++) await call(sid, `/sessions/${done.id}/items/${p}`, { selected: [p % 3] }, 'PUT');
await call(sid, `/sessions/${done.id}/items/4`, { flagged: true }, 'PUT');
await call(sid, `/sessions/${done.id}/finish`, {});
const drill = await call(sid, '/sessions', { kind: 'drill', filters: {} });
const exam = await call(sid, '/sessions', { kind: 'mock', setId: cat.mockSets[1].id, submode: 'exam' });

const devices = [['iphone', 390, 844], ['ipad', 820, 1180], ['laptop', 1440, 900]];
const learnerPages = [['home', '/'], ['drill', '/drill'], ['study', `/s/${drill.id}`], ['exam', `/s/${exam.id}`], ['results', `/r/${done.id}`], ['progress', '/progress'], ['account', '/account']];
const adminPages = [['admin-invites', '/admin/invitations'], ['admin-users', '/admin/users'], ['admin-upload', '/admin/upload'], ['admin-sets', '/admin/sets'], ['admin-questions', '/admin/questions']];
const browser = await chromium.launch();
const problems = [];
for (const [dname, w, h] of devices) for (const theme of ['light', 'dark']) {
  for (const [who, pages] of [[sid, learnerPages], [adminSid, adminPages]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, colorScheme: theme, hasTouch: dname !== 'laptop' });
    await ctx.addCookies([{ name: 'sid', value: who, url: BASE }]);
    const page = await ctx.newPage();
    page.on('pageerror', e => problems.push(`${dname}/${theme}: JS error ${e.message}`));
    for (const [name, path] of pages) {
      await page.goto(BASE + path, { waitUntil: 'networkidle' });
      await page.waitForTimeout(300);
      if (name === 'study') { const o = page.locator('.opt').first(); if (await o.count()) { await o.click(); await page.waitForTimeout(400); } }
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (ov > 0) problems.push(`${dname}/${theme}/${name}: horizontal overflow ${ov}px`);
      await page.screenshot({ path: `${OUT}/${dname}-${theme}-${name}.png`, fullPage: false });
    }
    await ctx.close();
  }
}
// Sign-in page
for (const [dname, w, h] of devices) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const page = await ctx.newPage();
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' });
  await page.screenshot({ path: `${OUT}/${dname}-light-login.png` }); await ctx.close();
}
await browser.close();
console.log(problems.length ? problems.join('\n') : 'No overflow or JS errors.');

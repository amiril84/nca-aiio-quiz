import { execSync } from 'node:child_process';
// API smoke test against a running `wrangler dev` (DEV_ECHO_CODES=1). Usage: node tests/e2e/api-smoke.mjs [baseUrl]
import fs from 'node:fs';
const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const ADMIN = process.env.ADMIN_EMAIL || 'admin@example.test';
let ok = 0;
const assert = (c, m) => { if (!c) throw new Error('FAIL: ' + m); ok++; console.log('  ✓', m); };

function client() {
  let cookie = '';
  return async (path, { method, body, form } = {}) => {
    const init = { method: method || (body || form ? 'POST' : 'GET'), headers: {} };
    if (cookie) init.headers.cookie = cookie;
    if (form) init.body = form; else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['content-type'] = 'application/json'; }
    const r = await fetch(BASE + '/api' + path, init);
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const data = await r.json().catch(() => ({}));
    return { status: r.status, data };
  };
}
async function signIn(api, email) {
  const s = await api('/auth/login/start', { body: { email } });
  const v = await api('/auth/verify', { body: { email, code: s.data.devCode } });
  if (v.status !== 200) throw new Error('login failed ' + JSON.stringify(v.data));
  return v.data.user;
}

const admin = client();
console.log('Auth');
const a = await signIn(admin, ADMIN);
assert(a.role === 'admin', 'admin signs in without invitation');
const learnerEmail = `learner${Date.now()}@example.test`;
const inv = (await admin('/admin/invitations', { body: { note: 'Budi' } })).data;
assert(inv.code.length === 8 && inv.status === 'active', 'admin creates invitation');
const L = client();
assert((await L('/catalog')).status === 401, 'catalog needs sign-in');
assert((await L('/auth/register/start', { body: { code: 'ZZZZ-ZZZZ', name: 'X', email: learnerEmail } })).status === 400, 'bad invitation rejected');
const rs = await L('/auth/register/start', { body: { code: inv.code.slice(0, 4) + '-' + inv.code.slice(4), name: 'Budi Learner', email: learnerEmail } });
assert(rs.status === 200 && rs.data.devCode, 'register start sends code');
const wrong = await L('/auth/verify', { body: { email: learnerEmail, code: rs.data.devCode === '000000' ? '111111' : '000000' } });
assert(wrong.status === 400 && /4 attempts left/.test(wrong.data.error), 'wrong code counts attempts');
const rv = await L('/auth/verify', { body: { email: learnerEmail, code: rs.data.devCode } });
assert(rv.status === 200 && rv.data.user.role === 'learner', 'learner account created on verify');
const invs = (await admin('/admin/invitations')).data;
assert(invs.find(i => i.id === inv.id).status === 'used', 'invitation marked used');
const L2 = client();
assert((await L2('/auth/register/start', { body: { code: inv.code, name: 'Other', email: 'other@example.test' } })).data.error.includes('already been used'), 'used invitation rejected');
assert((await L('/admin/users')).status === 403, 'learner blocked from admin API');
const again = await L('/auth/login/start', { body: { email: learnerEmail } });
assert(again.status === 429, 'resend blocked within 60s');

console.log('Catalog');
const cat = (await L('/catalog')).data;
assert(cat.mockSets.filter(s => s.origin === 'seed').length === 6 && cat.mockSets[0].title.startsWith('Official'), '6 seeded mock sets, Official first');
assert(Object.values(cat.drill).reduce((s, x) => s + x.total, 0) === 176, 'drill pool has 176');
assert(Object.values(cat.randomMock.pool).reduce((s, x) => s + x, 0) === 275, 'mock pool has 275');

console.log('Mock exam mode');
const m1 = cat.mockSets.find(s => s.title === 'Mock exam 1');
const ex = (await L('/sessions', { body: { kind: 'mock', setId: m1.id, submode: 'exam' } })).data;
let sess = (await L(`/sessions/${ex.id}`)).data;
assert(sess.items.length === 50 && sess.submode === 'exam', 'exam session has 50 items');
assert(Math.round((Date.parse(sess.deadline) - Date.parse(sess.serverNow)) / 60000) === 60, 'exam deadline is 60 minutes');
assert(sess.items.every(i => i.reveal === null && i.difficulty === null && !('answer' in i)), 'no answers or difficulty leaked in exam mode');
assert((await L(`/sessions/${ex.id}/items/0/reveal`, { method: 'POST' })).status === 403, 'show answer blocked in exam mode');
assert((await L(`/sessions/${ex.id}/pause`, { body: {} })).status === 403, 'pause blocked in exam mode');
const dup = await L('/sessions', { body: { kind: 'mock', setId: m1.id, submode: 'study' } });
assert(dup.status === 409 && dup.data.sessionId === ex.id, 'second session for same set returns 409 with existing id');
for (let i = 0; i < 10; i++) {
  const it = sess.items[i];
  const sel = it.choose > 1 ? [0, 1, 2].slice(0, it.choose) : [0];
  await L(`/sessions/${ex.id}/items/${i}`, { method: 'PUT', body: { selected: sel } });
}
const tooMany = await L(`/sessions/${ex.id}/items/0`, { method: 'PUT', body: { selected: [0, 1, 2, 3, 4] } });
assert(tooMany.status === 400, 'cannot select more than Choose N');
await L(`/sessions/${ex.id}/items/3`, { method: 'PUT', body: { flagged: true } });
await L(`/sessions/${ex.id}/position`, { method: 'PUT', body: { index: 7 } });
sess = (await L(`/sessions/${ex.id}`)).data;
assert(sess.position === 7 && sess.items[3].flagged, 'position and flag saved');
const fin = await L(`/sessions/${ex.id}/finish`, { body: {} });
assert(fin.status === 200, 'exam finished');
const res = (await L(`/sessions/${ex.id}/results`)).data;
assert(res.session.total === 50 && res.counts.unanswered === 40, 'results count 40 unanswered');
assert(res.domains.length === 3 && res.objectives.length > 10, 'results have topic and sub-topic breakdowns');
assert(res.items.every(i => i.reveal && Array.isArray(i.reveal.answer)), 'results reveal answers after finish');
assert(res.retry.wrong === 50 - res.session.correct && res.retry.flagged === 1, 'retry counts');

console.log('Study mode + reveal');
const st = (await L('/sessions', { body: { kind: 'mock', setId: cat.mockSets[0].id, submode: 'study' } })).data;
let s2 = (await L(`/sessions/${st.id}`)).data;
assert(s2.items.length === 25 && s2.deadline === null, 'official mock study: 25 q, no deadline');
const r0 = (await L(`/sessions/${st.id}/items/0/reveal`, { method: 'POST' })).data;
assert(r0.verdict === 'revealed' && r0.answer.length >= 1, 'reveal before answering = revealed');
assert((await L(`/sessions/${st.id}/items/0`, { method: 'PUT', body: { selected: [0] } })).status === 409, 'revealed question is locked');
const it1 = s2.items[1];
// answer correctly by peeking via reveal on a later run is not possible; choose option then reveal
await L(`/sessions/${st.id}/items/1`, { method: 'PUT', body: { selected: it1.choose > 1 ? [0, 1].slice(0, it1.choose) : [0] } });
const r1 = (await L(`/sessions/${st.id}/items/1/reveal`, { method: 'POST' })).data;
assert(['correct', 'incorrect'].includes(r1.verdict), 'reveal after answering gives verdict');
assert((await L(`/sessions/${st.id}/pause`, { body: { index: 1 } })).status === 200, 'study mode can pause');
const cat2 = (await L('/catalog')).data;
assert(cat2.inProgress.some(p => p.id === st.id && p.position === 2), 'paused session listed in progress at Q2');

console.log('Cancel');
assert((await L(`/sessions/${st.id}`, { method: 'DELETE' })).status === 200, 'cancel deletes session');
assert((await L(`/sessions/${st.id}`)).status === 404, 'cancelled session is gone');

console.log('Random Mock');
const rm = (await L('/sessions', { body: { kind: 'random_mock', submode: 'study' } })).data;
const rms = (await L(`/sessions/${rm.id}`)).data;
const counts = rms.items.reduce((m, i) => (m[i.domain] = (m[i.domain] || 0) + 1, m), {});
assert(rms.items.length === 50 && counts.EAK === 19 && counts.INF === 20 && counts.OPS === 11, `random mock is 19/20/11 (${JSON.stringify(counts)})`);
const caseIdx = rms.items.map((x, i) => x.case ? [x.case.title, i] : null).filter(Boolean);
const byCase = {}; caseIdx.forEach(([t, i]) => (byCase[t] = byCase[t] || []).push(i));
assert(Object.values(byCase).every(ix => ix[ix.length - 1] - ix[0] === ix.length - 1), 'case groups kept together');
const seenIds = new Set(res.items.map(i => i.qid));
assert(rms.items.filter(i => seenIds.has(i.qid)).length <= 10, 'unseen questions preferred');
await L(`/sessions/${rm.id}`, { method: 'DELETE' });

console.log('Drill');
const d1 = await L('/sessions', { body: { kind: 'drill', drill: { domains: ['INF'], objectives: ['INF-7', 'INF-9'], count: '10', filter: 'all' } } });
const ds = (await L(`/sessions/${d1.data.id}`)).data;
assert(ds.items.length === 10 && ds.items.every(i => ['INF-7', 'INF-9'].includes(i.objective)) && ds.submode === 'study', 'drill: 10 questions from INF-7/INF-9, study');
await L(`/sessions/${d1.data.id}/finish`, { body: {} });
const pw = await L('/sessions', { body: { kind: 'drill', drill: { domains: ['INF'], objectives: ['INF-7', 'INF-9'], count: 'all', filter: 'prev_wrong' } } });
const pws = (await L(`/sessions/${pw.data.id}`)).data;
assert(pws.items.length >= 10 && pws.items.every(i => ['INF-7', 'INF-9'].includes(i.objective)), `previously-wrong drill returns wrong ones (${pws.items.length})`);
await L(`/sessions/${pw.data.id}`, { method: 'DELETE' });
const empty = await L('/sessions', { body: { kind: 'drill', drill: { domains: ['OPS'], objectives: ['INF-1'], count: '10', filter: 'all' } } });
assert(empty.status === 400, 'drill with no matches rejected');

console.log('Retry');
const rt = await L('/sessions', { body: { kind: 'retry', retry: { sessionId: ex.id, type: 'both' } } });
const rts = (await L(`/sessions/${rt.data.id}`)).data;
assert(rts.items.length === res.retry.both && rts.submode === 'study', 'retry wrong+flagged has right count');
await L(`/sessions/${rt.data.id}/finish`, { body: {} });

console.log('Progress');
const pr = (await L('/progress?mode=all&range=10')).data;
assert(pr.history.length === 3 && pr.objectives.length === 22, 'progress: 3 sessions, 22 objectives');
assert(pr.objectives.some(o => o.status === 'weak'), 'weak objectives detected');
assert(pr.coverage.pools.mock.total === 275, 'coverage pools');
const prm = (await L('/progress?mode=mock&submode=exam')).data;
assert(prm.history.length === 1, 'filter mock exam-mode');

console.log('Upload');
const md = fs.readFileSync(new URL('../../src/web/public/import-sample.md', import.meta.url), 'utf8');
let fd = new FormData(); fd.append('file', new Blob([md], { type: 'text/markdown' }), 'sample.md');
const parsed = (await admin('/admin/uploads/parse', { form: fd })).data;
assert(parsed.errors.length === 0 && parsed.counts.questions === 3 && parsed.counts.multi === 1, 'sample parses: 3 q, 1 multi, no errors');
assert(Object.values(parsed.objectives).every(Boolean), 'objectives auto-mapped by number');
const com = await admin(`/admin/uploads/drafts/${parsed.draftId}/commit`, { body: { mode: 'mock', title: 'Sample Mock', duplicates: 'import' } });
assert(com.status === 200 && com.data.imported === 3, 'imported as mock set');
const cat3 = (await L('/catalog')).data;
const up = cat3.mockSets.find(s => s.id === com.data.setId);
assert(up && up.n === 3 && up.minutes === 4, 'uploaded mock visible with 72 s/question');
fd = new FormData(); fd.append('file', new Blob([md], { type: 'text/markdown' }), 'sample.md');
const again2 = (await admin('/admin/uploads/parse', { form: fd })).data;
assert(again2.duplicates.length === 3, 're-upload detects 3 duplicates');
const bad = md.replace('- [x] An NVIDIA BlueField DPU', '- [ ] An NVIDIA BlueField DPU');
fd = new FormData(); fd.append('file', new Blob([bad]), 'bad.md');
const pb = (await admin('/admin/uploads/parse', { form: fd })).data;
assert(pb.errors.some(e => e.startsWith('Q1: no correct option')), 'missing [x] is an error');
assert((await admin(`/admin/uploads/drafts/${pb.draftId}/commit`, { body: { mode: 'drill', title: 'x' } })).status === 400, 'cannot import a file with errors');
const unmapped = md.replace('objective: 1.2 Compare and contrast training and inference architecture requirements and considerations.', 'objective: Inference stuff');
fd = new FormData(); fd.append('file', new Blob([unmapped]), 'u.md');
const pu = (await admin('/admin/uploads/parse', { form: fd })).data;
assert(pu.objectives['Inference stuff'] === null, 'unknown objective needs mapping');
assert((await admin(`/admin/uploads/drafts/${pu.draftId}/commit`, { body: { mode: 'drill', title: 'u', duplicates: 'import' } })).status === 400, 'commit blocked until mapped');
const pc = await admin(`/admin/uploads/drafts/${pu.draftId}/commit`, { body: { mode: 'drill', title: 'u', duplicates: 'import', objectiveMap: { 'Inference stuff': 'EAK-2' } } });
assert(pc.status === 200 && pc.data.imported === 3, 'commit after mapping');

console.log('Sets and users');
assert((await admin(`/admin/sets/${com.data.setId}`, { method: 'PATCH', body: { status: 'hidden' } })).status === 200, 'hide set');
assert(!(await L('/catalog')).data.mockSets.some(s => s.id === com.data.setId), 'hidden set not in catalog');
const del = (await admin(`/admin/sets/${pc.data.setId}`, { method: 'DELETE' })).data;
assert(del.soft === false, 'unused set hard-deleted');
const users = (await admin('/admin/users')).data;
const lu = users.find(u => u.email === learnerEmail);
assert(lu.completed === 3, 'admin sees learner sessions');
assert((await admin(`/admin/users/${lu.id}/deactivate`, { method: 'POST' })).status === 200, 'deactivate user');
assert((await L('/catalog')).status === 401, 'deactivated user signed out everywhere');
execSync(`npx wrangler d1 execute DB --local --command "DELETE FROM login_codes"`, { stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
const re = client(); const rl = await re('/auth/login/start', { body: { email: learnerEmail } });
assert(rl.status === 200 && !rl.data.devCode, 'deactivated user gets no login code (status ' + rl.status + ')');
await admin(`/admin/users/${lu.id}/activate`, { method: 'POST' });

console.log('Exam expiry');
execSync(`npx wrangler d1 execute DB --local --command "DELETE FROM login_codes"`, { stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
const re2 = client(); await signIn(re2, learnerEmail);
const xs = (await re2('/sessions', { body: { kind: 'mock', setId: cat.mockSets[1].id, submode: 'exam', replace: true } })).data;
await re2(`/sessions/${xs.id}/items/1`, { method: 'PUT', body: { selected: [0] } });
execSync(`npx wrangler d1 execute DB --local --command "UPDATE quiz_sessions SET deadline_at='2020-01-01T00:00:00.000Z' WHERE id='${xs.id}'"`, { stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
const xg = await re2(`/sessions/${xs.id}`);
assert(xg.data.status === 'completed' && xg.data.autoSubmitted === true, 'expired exam auto-submits on open');
assert((await re2(`/sessions/${xs.id}/items/2`, { method: 'PUT', body: { selected: [0] } })).status >= 400, 'no answers after expiry');
const xr = (await re2(`/sessions/${xs.id}/results`)).data;
assert(xr.session.total === 50 && xr.session.autoSubmitted, 'expired exam scored over all 50 (unanswered wrong)');
console.log(`\nAll ${ok} checks passed.`);

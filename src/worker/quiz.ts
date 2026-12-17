import { Hono } from 'hono';
import type { AppEnv, C, Env } from './util';
import { addSeconds, bad, body, HttpError, J, newId, nowIso, sameSet, shuffle } from './util';
import { DOMAINS, SECONDS_PER_QUESTION } from '../shared/taxonomy';
import { progressSummary, userQuestionStats } from './progress';

export interface QRow {
  id: string; set_id: string; number_in_set: number; objective_code: string; domain_code: string; secondary: string;
  difficulty: string | null; type: string | null; fmt: string; case_id: string | null; case_order: number | null;
  stem_md: string; options: string; answer: string; why: string; explanation_md: string; sources: string;
  lesson_url: string | null; shuffle: number; status: string;
}
export interface SessionRow {
  id: string; user_id: string; kind: string; slot: string; set_id: string | null; parent_session_id: string | null; title: string;
  submode: 'study' | 'exam'; config: string; status: string; current_index: number; started_at: string; deadline_at: string | null;
  time_limit_seconds: number | null; updated_at: string; finished_at: string | null; auto_submitted: number; elapsed_seconds: number;
  score_correct: number | null; score_total: number;
}
export interface ItemRow {
  session_id: string; position: number; question_id: string; option_order: string; selected: string; flagged: number;
  revealed_at: string | null; revealed_before_answer: number; is_correct: number | null; answered_at: string | null;
}

const GRACE_SECONDS = 5;

export async function loadQuestions(db: D1Database, ids: string[]): Promise<Map<string, QRow>> {
  const map = new Map<string, QRow>();
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const r = await db.prepare(`SELECT * FROM questions WHERE id IN (${chunk.map(() => '?').join(',')})`).bind(...chunk).all<QRow>();
    for (const q of r.results) map.set(q.id, q);
  }
  return map;
}

export async function loadCases(db: D1Database, ids: string[]) {
  const map = new Map<string, { title: string; text: string }>();
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return map;
  const r = await db.prepare(`SELECT * FROM cases WHERE id IN (${uniq.map(() => '?').join(',')})`).bind(...uniq).all<any>();
  for (const x of r.results) map.set(x.id, { title: x.title, text: x.text_md });
  return map;
}

/** Group questions into units: a case study keeps all its questions together, in order. */
function toUnits(qs: QRow[]): QRow[][] {
  const cases = new Map<string, QRow[]>();
  const units: QRow[][] = [];
  for (const q of qs) {
    if (q.case_id) {
      if (!cases.has(q.case_id)) { const u: QRow[] = []; cases.set(q.case_id, u); units.push(u); }
      cases.get(q.case_id)!.push(q);
    } else units.push([q]);
  }
  for (const u of cases.values()) u.sort((a, b) => (a.case_order ?? 0) - (b.case_order ?? 0));
  return units;
}

async function activePool(db: D1Database, mode: 'mock' | 'drill', setId?: string) {
  const r = await db.prepare(`SELECT q.* FROM questions q JOIN question_sets s ON s.id=q.set_id
    WHERE q.status='active' AND s.status='active' AND s.mode=? ${setId ? 'AND s.id=?' : ''} ORDER BY q.set_id, q.number_in_set`)
    .bind(...(setId ? [mode, setId] : [mode])).all<QRow>();
  return r.results;
}

/** Random Mock (FR-MOCK-02/03): 19/20/11, unseen first, then least recently answered; case groups kept whole. */
export function pickRandomMock(pool: QRow[], lastSeen: Map<string, string>, total = 50) {
  const quota: Record<string, number> = Object.fromEntries(DOMAINS.map(d => [d.code, d.blueprint]));
  const units = shuffle(toUnits(pool)).map(u => ({ u, seen: u.map(q => lastSeen.get(q.id) || '').sort().at(-1) || '' }));
  units.sort((a, b) => (a.seen === b.seen ? 0 : a.seen < b.seen ? -1 : 1)); // '' (never seen) first, then oldest
  const chosen: QRow[][] = [];
  const counts: Record<string, number> = { EAK: 0, INF: 0, OPS: 0 };
  const used = new Set<number>();
  const fits = (u: QRow[]) => {
    const add: Record<string, number> = {};
    for (const q of u) add[q.domain_code] = (add[q.domain_code] || 0) + 1;
    return Object.entries(add).every(([d, n]) => counts[d] + n <= quota[d]);
  };
  units.forEach((x, i) => { if (fits(x.u)) { chosen.push(x.u); used.add(i); x.u.forEach(q => counts[q.domain_code]++); } });
  let size = chosen.reduce((s, u) => s + u.length, 0);
  const shortfall = total - size;
  if (shortfall > 0) {
    units.forEach((x, i) => {
      if (used.has(i) || size + x.u.length > total) return;
      chosen.push(x.u); used.add(i); size += x.u.length; x.u.forEach(q => counts[q.domain_code]++);
    });
  }
  return { units: shuffle(chosen), counts, shortfall: Math.max(0, shortfall) };
}

function optionOrder(q: QRow): number[] {
  const n = J<string[]>(q.options, []).length;
  const idx = Array.from({ length: n }, (_, i) => i);
  return q.shuffle ? shuffle(idx) : idx;
}

/** 'mock' for mock exams (and retries of them), 'drill' otherwise. */
export const familyOf = (s: { kind: string; config: string }): 'mock' | 'drill' =>
  s.kind === 'mock' || s.kind === 'random_mock' ? 'mock' : s.kind === 'retry' ? (J<any>(s.config, {}).family === 'mock' ? 'mock' : 'drill') : 'drill';

const slotFor =(kind: string, setId?: string) => (kind === 'mock' ? `mock:${setId}` : kind);

export const quiz = new Hono<AppEnv>();

quiz.get('/catalog', async c => {
  const u = c.get('user');
  const db = c.env.DB;
  const [sets, scores, drillRows, inprog, stats] = await Promise.all([
    db.prepare(`SELECT s.id, s.title, s.description, s.origin, s.sort, s.created_at,
        COUNT(q.id) AS n, SUM(q.domain_code='EAK') AS eak, SUM(q.domain_code='INF') AS inf, SUM(q.domain_code='OPS') AS ops
      FROM question_sets s JOIN questions q ON q.set_id=s.id AND q.status='active'
      WHERE s.mode='mock' AND s.status='active' GROUP BY s.id ORDER BY (s.origin='seed') DESC, CASE WHEN s.origin='seed' THEN s.sort END, s.created_at DESC`).all<any>(),
    db.prepare(`SELECT kind, set_id, submode, score_correct, score_total, finished_at FROM quiz_sessions
      WHERE user_id=? AND status='completed' AND kind IN ('mock','random_mock') ORDER BY finished_at DESC`).bind(u.id).all<any>(),
    db.prepare(`SELECT q.id, q.objective_code, q.domain_code FROM questions q JOIN question_sets s ON s.id=q.set_id
      WHERE q.status='active' AND s.status='active' AND s.mode='drill'`).all<any>(),
    inProgress(c.env, u.id),
    userQuestionStats(db, u.id),
  ]);
  const scoreFor = (kind: string, setId: string | null) => {
    const rows = scores.results.filter(r => r.kind === kind && (kind === 'random_mock' || r.set_id === setId));
    if (!rows.length) return null;
    const pct = (r: any) => Math.round((100 * r.score_correct) / r.score_total);
    return { last: { pct: pct(rows[0]), at: rows[0].finished_at, submode: rows[0].submode }, best: Math.max(...rows.map(pct)), attempts: rows.length };
  };
  const mockPool = await db.prepare(`SELECT q.domain_code AS d, COUNT(*) AS n FROM questions q JOIN question_sets s ON s.id=q.set_id
      WHERE q.status='active' AND s.status='active' AND s.mode='mock' GROUP BY q.domain_code`).all<any>();
  const drill: Record<string, { total: number; notAnswered: number; prevWrong: number }> = {};
  for (const q of drillRows.results) {
    const d = (drill[q.objective_code] ||= { total: 0, notAnswered: 0, prevWrong: 0 });
    const s = stats.get(q.id);
    d.total++;
    if (!s || !s.answered) d.notAnswered++;
    if (s && s.lastCorrect === 0) d.prevWrong++;
  }
  return c.json({
    mockSets: sets.results.map(s => ({
      id: s.id, title: s.title, description: s.description, origin: s.origin, n: s.n, split: { EAK: s.eak, INF: s.inf, OPS: s.ops },
      minutes: Math.round((s.n * SECONDS_PER_QUESTION) / 60), score: scoreFor('mock', s.id),
    })),
    randomMock: { pool: Object.fromEntries(mockPool.results.map(r => [r.d, r.n])), score: scoreFor('random_mock', null) },
    drill,
    inProgress: inprog,
    summary: await progressSummary(db, u.id),
  });
});

export async function inProgress(env: Env, userId: string) {
  const r = await env.DB.prepare(`SELECT s.*, (SELECT COUNT(*) FROM session_items i WHERE i.session_id=s.id AND (i.selected!='[]' OR i.revealed_at IS NOT NULL)) AS answered
    FROM quiz_sessions s WHERE s.user_id=? AND s.status='in_progress' ORDER BY s.updated_at DESC`).bind(userId).all<any>();
  const out = [];
  for (const s of r.results) {
    if (s.submode === 'exam' && s.deadline_at && Date.parse(s.deadline_at) + GRACE_SECONDS * 1000 < Date.now()) {
      await finishSession(env, s, true);
      continue;
    }
    out.push({ id: s.id, kind: s.kind, setId: s.set_id, title: s.title, submode: s.submode, answered: s.answered, total: s.score_total,
      position: s.current_index + 1, deadline: s.deadline_at, updated: s.updated_at });
  }
  return out;
}

quiz.post('/sessions', async c => {
  const u = c.get('user');
  const db = c.env.DB;
  const b = await body(c);
  const kind = String(b.kind);
  if (!['mock', 'random_mock', 'drill', 'retry'].includes(kind)) throw bad('Unknown session kind.');
  const submode: 'study' | 'exam' = kind === 'mock' || kind === 'random_mock' ? (b.submode === 'exam' ? 'exam' : 'study') : 'study';
  let title = '', units: QRow[][] = [], setId: string | null = null, parent: string | null = null, config: any = {}, note: string | null = null;

  if (kind === 'mock') {
    const set = await db.prepare(`SELECT * FROM question_sets WHERE id=? AND mode='mock' AND status='active'`).bind(b.setId).first<any>();
    if (!set) throw bad('That mock exam is not available.');
    setId = set.id; title = set.title;
    units = shuffle(toUnits(await activePool(db, 'mock', set.id)));
  } else if (kind === 'random_mock') {
    title = 'Random Mock';
    const stats = await userQuestionStats(db, u.id);
    const last = new Map<string, string>();
    for (const [id, s] of stats) if (s.answered) last.set(id, s.lastAt);
    const r = pickRandomMock(await activePool(db, 'mock'), last);
    units = r.units;
    if (r.shortfall) note = 'The mock pool did not have enough questions in every domain, so some were filled from other domains.';
    config = { counts: r.counts };
  } else if (kind === 'drill') {
    const d = b.drill || {};
    const domains: string[] = Array.isArray(d.domains) && d.domains.length ? d.domains : DOMAINS.map(x => x.code);
    const objectives: string[] = Array.isArray(d.objectives) ? d.objectives : [];
    const filter = ['all', 'not_answered', 'prev_wrong'].includes(d.filter) ? d.filter : 'all';
    const count = d.count === 'all' ? Infinity : Math.max(1, Math.min(200, +d.count || 10));
    let pool = (await activePool(db, 'drill')).filter(q => domains.includes(q.domain_code) && (!objectives.length || objectives.includes(q.objective_code)));
    if (filter !== 'all') {
      const stats = await userQuestionStats(db, u.id);
      pool = pool.filter(q => { const s = stats.get(q.id); return filter === 'not_answered' ? !s || !s.answered : !!s && s.lastCorrect === 0; });
    }
    if (!pool.length) throw bad('No questions match these settings.');
    const all = shuffle(toUnits(pool));
    let n = 0;
    for (const unit of all) { if (n >= count) break; units.push(unit); n += unit.length; }
    if (count !== Infinity && n < count) note = `Only ${n} question${n === 1 ? '' : 's'} matched, so the drill has ${n}.`;
    const domLabel = domains.length === 3 ? 'All domains' : domains.map(x => DOMAINS.find(d => d.code === x)?.name).join(', ');
    title = `Drill: ${objectives.length ? `${objectives.length} objective${objectives.length > 1 ? 's' : ''}` : domLabel}`;
    config = { domains, objectives, filter, count: d.count };
  } else {
    const p = await db.prepare(`SELECT * FROM quiz_sessions WHERE id=? AND user_id=? AND status='completed'`).bind(b.retry?.sessionId, u.id).first<SessionRow>();
    if (!p) throw bad('That session is not available for a retry.');
    const type = ['wrong', 'flagged', 'both'].includes(b.retry?.type) ? b.retry.type : 'wrong';
    const items = (await db.prepare(`SELECT * FROM session_items WHERE session_id=? ORDER BY position`).bind(p.id).all<ItemRow>()).results
      .filter(i => (type !== 'flagged' && i.is_correct === 0) || (type !== 'wrong' && i.flagged));
    if (!items.length) throw bad('There are no questions to retry.');
    const qs = await loadQuestions(db, items.map(i => i.question_id));
    units = shuffle(items.map(i => qs.get(i.question_id)).filter((q): q is QRow => !!q && q.status !== 'deleted').map(q => [q]));
    parent = p.id; setId = p.set_id;
    title = `Retry ${type === 'both' ? 'wrong + flagged' : type}: ${p.title}`;
    config = { type, family: familyOf(p) };
  }

  const questions = units.flat();
  if (!questions.length) throw bad('No questions are available.');
  const slot = slotFor(kind, setId ?? undefined);
  const existing = await db.prepare(`SELECT id FROM quiz_sessions WHERE user_id=? AND slot=? AND status='in_progress'`).bind(u.id, slot).first<{ id: string }>();
  if (existing) {
    if (!b.replace) throw new HttpError(409, 'You already have this session in progress.', { code: 'exists', sessionId: existing.id });
    await deleteSession(db, existing.id);
  }

  const id = newId(), now = nowIso();
  const limit = submode === 'exam' ? questions.length * SECONDS_PER_QUESTION : null;
  const stmts = [db.prepare(`INSERT INTO quiz_sessions (id,user_id,kind,slot,set_id,parent_session_id,title,submode,config,status,current_index,started_at,deadline_at,time_limit_seconds,updated_at,score_total)
    VALUES (?,?,?,?,?,?,?,?,?,'in_progress',0,?,?,?,?,?)`).bind(id, u.id, kind, slot, setId, parent, title, submode, JSON.stringify(config), now,
    limit ? addSeconds(now, limit) : null, limit, now, questions.length)];
  questions.forEach((q, i) => stmts.push(db.prepare(`INSERT INTO session_items (session_id,position,question_id,option_order) VALUES (?,?,?,?)`)
    .bind(id, i, q.id, JSON.stringify(optionOrder(q)))));
  await db.batch(stmts);
  return c.json({ id, note });
});

async function ownSession(c: C, id: string) {
  const s = await c.env.DB.prepare(`SELECT * FROM quiz_sessions WHERE id=?`).bind(id).first<SessionRow>();
  if (!s || s.user_id !== c.get('user').id) throw new HttpError(404, 'Session not found.');
  return s;
}

const expired = (s: SessionRow) => s.submode === 'exam' && !!s.deadline_at && Date.now() > Date.parse(s.deadline_at) + GRACE_SECONDS * 1000;

/** Throws 409 if the session can no longer be changed (finishing it first when the exam time is up). */
async function assertWritable(c: C, s: SessionRow) {
  if (s.status !== 'in_progress') throw new HttpError(409, 'This session is already finished.', { code: 'finished' });
  if (expired(s)) { await finishSession(c.env, s, true); throw new HttpError(409, "Time's up. Your exam was submitted automatically.", { code: 'finished' }); }
}

interface RevealPayload { answer: number[]; why: Record<number, string>; explanation: string; sources: { label: string; url: string }[]; lessonUrl: string | null; verdict: 'correct' | 'incorrect' | 'revealed' | 'unanswered' }

export function revealPayload(q: QRow, it: ItemRow): RevealPayload {
  const order = J<number[]>(it.option_order, []);
  const toDisplay = (o: number) => order.indexOf(o);
  const why = J<Record<string, string>>(q.why, {});
  const selected = J<number[]>(it.selected, []);
  const verdict = it.revealed_before_answer ? 'revealed' : !selected.length ? 'unanswered' : sameSet(selected, J<number[]>(q.answer, [])) ? 'correct' : 'incorrect';
  return {
    answer: J<number[]>(q.answer, []).map(toDisplay).sort((a, b) => a - b),
    why: Object.fromEntries(Object.entries(why).map(([k, v]) => [toDisplay(+k), v])),
    explanation: q.explanation_md, sources: J(q.sources, []), lessonUrl: q.lesson_url, verdict,
  };
}

export function playerItem(q: QRow, it: ItemRow, cases: Map<string, { title: string; text: string }>, opts: { exam: boolean; reveal: boolean }) {
  const order = J<number[]>(it.option_order, []);
  const options = J<string[]>(q.options, []);
  return {
    pos: it.position, qid: q.id, domain: q.domain_code, objective: q.objective_code, secondary: J<string[]>(q.secondary, []),
    difficulty: opts.exam ? null : q.difficulty, type: q.type, fmt: q.fmt,
    case: q.case_id ? cases.get(q.case_id) ?? null : null,
    stem: q.stem_md, options: order.map(o => options[o]), choose: J<number[]>(q.answer, []).length,
    selected: J<number[]>(it.selected, []).map(o => order.indexOf(o)).sort((a, b) => a - b),
    flagged: !!it.flagged, revealed: !!it.revealed_at,
    reveal: opts.reveal ? revealPayload(q, it) : null,
  };
}

quiz.get('/sessions/:id', async c => {
  let s = await ownSession(c, c.req.param('id'));
  if (s.status === 'in_progress' && expired(s)) { await finishSession(c.env, s, true); s = (await ownSession(c, s.id)); }
  if (s.status === 'completed') return c.json({ id: s.id, status: 'completed', autoSubmitted: !!s.auto_submitted });
  const items = (await c.env.DB.prepare(`SELECT * FROM session_items WHERE session_id=? ORDER BY position`).bind(s.id).all<ItemRow>()).results;
  const qs = await loadQuestions(c.env.DB, items.map(i => i.question_id));
  const cases = await loadCases(c.env.DB, [...qs.values()].map(q => q.case_id!).filter(Boolean));
  const exam = s.submode === 'exam';
  return c.json({
    id: s.id, status: s.status, kind: s.kind, title: s.title, submode: s.submode, position: s.current_index,
    startedAt: s.started_at, deadline: s.deadline_at, timeLimit: s.time_limit_seconds, elapsed: s.elapsed_seconds, serverNow: nowIso(),
    items: items.map(it => playerItem(qs.get(it.question_id)!, it, cases, { exam, reveal: !exam && !!it.revealed_at })),
  });
});

async function getItem(c: C, s: SessionRow, pos: number) {
  const it = await c.env.DB.prepare(`SELECT * FROM session_items WHERE session_id=? AND position=?`).bind(s.id, pos).first<ItemRow>();
  if (!it) throw new HttpError(404, 'Question not found in this session.');
  return it;
}

const activeDelta = (v: unknown) => Math.max(0, Math.min(300, Math.floor(+(v as number) || 0)));

quiz.put('/sessions/:id/items/:pos', async c => {
  const s = await ownSession(c, c.req.param('id'));
  await assertWritable(c, s);
  const it = await getItem(c, s, +c.req.param('pos'));
  const b = await body(c);
  const sets: string[] = [], vals: unknown[] = [];
  if (Array.isArray(b.selected)) {
    if (it.revealed_at) throw new HttpError(409, 'This question is locked because its answer was shown.', { code: 'locked' });
    const q = (await loadQuestions(c.env.DB, [it.question_id])).get(it.question_id)!;
    const order = J<number[]>(it.option_order, []);
    const choose = J<number[]>(q.answer, []).length;
    const disp = [...new Set(b.selected.map((x: unknown) => Math.floor(+(x as number))))] as number[];
    if (disp.some(x => !(x >= 0 && x < order.length))) throw bad('Invalid option.');
    if (disp.length > Math.max(choose, 1)) throw bad(`Choose ${choose}.`);
    sets.push('selected=?', 'answered_at=?');
    vals.push(JSON.stringify(disp.map(x => order[x]).sort((a, b) => a - b)), disp.length ? nowIso() : null);
  }
  if (typeof b.flagged === 'boolean') { sets.push('flagged=?'); vals.push(b.flagged ? 1 : 0); }
  const stmts = [];
  if (sets.length) stmts.push(c.env.DB.prepare(`UPDATE session_items SET ${sets.join(',')} WHERE session_id=? AND position=?`).bind(...vals, s.id, it.position));
  stmts.push(c.env.DB.prepare(`UPDATE quiz_sessions SET updated_at=?, current_index=?, elapsed_seconds=elapsed_seconds+? WHERE id=?`)
    .bind(nowIso(), it.position, activeDelta(b.activeSeconds), s.id));
  await c.env.DB.batch(stmts);
  return c.json({ ok: true });
});

quiz.post('/sessions/:id/items/:pos/reveal', async c => {
  const s = await ownSession(c, c.req.param('id'));
  await assertWritable(c, s);
  if (s.submode === 'exam') throw new HttpError(403, 'Show answer is not available in exam mode.');
  const it = await getItem(c, s, +c.req.param('pos'));
  const q = (await loadQuestions(c.env.DB, [it.question_id])).get(it.question_id)!;
  if (!it.revealed_at) {
    const selected = J<number[]>(it.selected, []);
    it.revealed_at = nowIso();
    it.revealed_before_answer = selected.length ? 0 : 1;
    it.is_correct = selected.length && sameSet(selected, J<number[]>(q.answer, [])) ? 1 : 0;
    await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE session_items SET revealed_at=?, revealed_before_answer=?, is_correct=? WHERE session_id=? AND position=?`)
        .bind(it.revealed_at, it.revealed_before_answer, it.is_correct, s.id, it.position),
      c.env.DB.prepare(`UPDATE quiz_sessions SET updated_at=?, current_index=? WHERE id=?`).bind(nowIso(), it.position, s.id),
    ]);
  }
  return c.json(revealPayload(q, it));
});

quiz.put('/sessions/:id/position', async c => {
  const s = await ownSession(c, c.req.param('id'));
  await assertWritable(c, s);
  const b = await body(c);
  const idx = Math.max(0, Math.min(s.score_total - 1, Math.floor(+b.index || 0)));
  await c.env.DB.prepare(`UPDATE quiz_sessions SET current_index=?, updated_at=?, elapsed_seconds=elapsed_seconds+? WHERE id=?`)
    .bind(idx, nowIso(), activeDelta(b.activeSeconds), s.id).run();
  return c.json({ ok: true });
});

quiz.post('/sessions/:id/pause', async c => {
  const s = await ownSession(c, c.req.param('id'));
  await assertWritable(c, s);
  if (s.submode === 'exam') throw new HttpError(403, 'Exam mode cannot be paused.');
  const b = await body(c).catch(() => ({} as any));
  if (b.index != null) await c.env.DB.prepare(`UPDATE quiz_sessions SET current_index=?, updated_at=?, elapsed_seconds=elapsed_seconds+? WHERE id=?`)
    .bind(Math.max(0, Math.min(s.score_total - 1, Math.floor(+b.index))), nowIso(), activeDelta(b.activeSeconds), s.id).run();
  return c.json({ ok: true });
});

quiz.post('/sessions/:id/finish', async c => {
  const s = await ownSession(c, c.req.param('id'));
  if (s.status === 'completed') return c.json({ ok: true, id: s.id });
  const b = await body(c).catch(() => ({} as any));
  if (b.activeSeconds) s.elapsed_seconds += activeDelta(b.activeSeconds);
  await finishSession(c.env, s, expired(s));
  return c.json({ ok: true, id: s.id });
});

quiz.delete('/sessions/:id', async c => {
  const s = await ownSession(c, c.req.param('id'));
  if (s.status !== 'in_progress') throw bad('Only a session in progress can be cancelled.');
  await deleteSession(c.env.DB, s.id);
  return c.json({ ok: true });
});

export async function deleteSession(db: D1Database, id: string) {
  await db.batch([
    db.prepare(`DELETE FROM session_items WHERE session_id=?`).bind(id),
    db.prepare(`DELETE FROM quiz_sessions WHERE id=?`).bind(id),
  ]);
}

/** Score a session (FR-RES-01) and mark it completed. */
export async function finishSession(env: Env, s: SessionRow, auto: boolean) {
  const db = env.DB;
  const items = (await db.prepare(`SELECT * FROM session_items WHERE session_id=?`).bind(s.id).all<ItemRow>()).results;
  const qs = await loadQuestions(db, items.map(i => i.question_id));
  let correct = 0;
  const stmts: D1PreparedStatement[] = [];
  for (const it of items) {
    const q = qs.get(it.question_id);
    const sel = J<number[]>(it.selected, []);
    const ok = !!q && !it.revealed_before_answer && sel.length > 0 && sameSet(sel, J<number[]>(q.answer, [])) ? 1 : 0;
    correct += ok;
    if (it.is_correct !== ok) stmts.push(db.prepare(`UPDATE session_items SET is_correct=? WHERE session_id=? AND position=?`).bind(ok, s.id, it.position));
  }
  const now = nowIso();
  let elapsed = s.elapsed_seconds;
  let finished = now;
  if (s.submode === 'exam' && s.deadline_at) {
    const end = Math.min(Date.now(), Date.parse(s.deadline_at));
    finished = new Date(end).toISOString();
    elapsed = Math.round((end - Date.parse(s.started_at)) / 1000);
  }
  stmts.push(db.prepare(`UPDATE quiz_sessions SET status='completed', finished_at=?, auto_submitted=?, score_correct=?, elapsed_seconds=?, updated_at=? WHERE id=? AND status='in_progress'`)
    .bind(finished, auto ? 1 : 0, correct, elapsed, now, s.id));
  for (let i = 0; i < stmts.length; i += 90) await db.batch(stmts.slice(i, i + 90));
}

/** Cron: auto-submit exam sessions whose time ran out; purge stale auth data. */
export async function sweep(env: Env) {
  const cutoff = addSeconds(nowIso(), -GRACE_SECONDS);
  const r = await env.DB.prepare(`SELECT * FROM quiz_sessions WHERE status='in_progress' AND submode='exam' AND deadline_at < ? LIMIT 50`).bind(cutoff).all<SessionRow>();
  for (const s of r.results) await finishSession(env, s, true);
  const dayAgo = addSeconds(nowIso(), -86400);
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM login_codes WHERE created_at < ?`).bind(dayAgo),
    env.DB.prepare(`DELETE FROM auth_sessions WHERE expires_at < ?`).bind(nowIso()),
    env.DB.prepare(`DELETE FROM upload_drafts WHERE created_at < ?`).bind(dayAgo),
  ]);
  return r.results.length;
}

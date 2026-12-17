import { Hono } from 'hono';
import type { AppEnv } from './util';
import { HttpError, J } from './util';
import { DOMAINS, OBJECTIVES, TARGET_PCT, WEAK_MIN_ANSWERED } from '../shared/taxonomy';
import { familyOf, loadCases, loadQuestions, playerItem } from './quiz';
import type { ItemRow, SessionRow } from './quiz';

export interface QStat { answered: boolean; lastAt: string; lastCorrect: 0 | 1 | null; lastGradedAt: string }

/** Per-question history for one user: answered at all, and the latest graded result. */
export async function userQuestionStats(db: D1Database, userId: string) {
  const r = await db.prepare(`SELECT si.question_id, si.selected, si.revealed_at, si.is_correct, si.answered_at, s.finished_at, s.started_at
    FROM session_items si JOIN quiz_sessions s ON s.id=si.session_id WHERE s.user_id=?`).bind(userId).all<any>();
  const map = new Map<string, QStat>();
  for (const x of r.results) {
    const answered = x.selected !== '[]' || !!x.revealed_at;
    const t = x.answered_at || x.revealed_at || x.finished_at || x.started_at;
    const s = map.get(x.question_id) || { answered: false, lastAt: '', lastCorrect: null, lastGradedAt: '' };
    if (answered) { s.answered = true; if (t > s.lastAt) s.lastAt = t; }
    if (x.is_correct != null) {
      const gt = x.revealed_at || x.finished_at || t;
      if (gt >= s.lastGradedAt) { s.lastGradedAt = gt; s.lastCorrect = x.is_correct; }
    }
    map.set(x.question_id, s);
  }
  return map;
}

const pct = (c: number, n: number) => (n ? Math.round((100 * c) / n) : null);

async function itemsForSessions(db: D1Database, ids: string[]) {
  const out: { session_id: string; is_correct: number; objective_code: string; domain_code: string; question_id: string }[] = [];
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const r = await db.prepare(`SELECT si.session_id, si.is_correct, si.question_id, q.objective_code, q.domain_code
      FROM session_items si JOIN questions q ON q.id=si.question_id WHERE si.session_id IN (${chunk.map(() => '?').join(',')})`).bind(...chunk).all<any>();
    out.push(...r.results);
  }
  return out;
}

function objectiveTable(items: { is_correct: number; objective_code: string }[]) {
  const t: Record<string, { n: number; c: number }> = {};
  for (const i of items) { const x = (t[i.objective_code] ||= { n: 0, c: 0 }); x.n++; x.c += i.is_correct ? 1 : 0; }
  return t;
}

const status = (x?: { n: number; c: number }) => (!x || x.n < WEAK_MIN_ANSWERED ? 'nodata' : (100 * x.c) / x.n < TARGET_PCT ? 'weak' : 'ok');

/** Home summary: last score and the three weakest objectives over the last 10 sessions. */
export async function progressSummary(db: D1Database, userId: string) {
  const s = (await db.prepare(`SELECT id, title, kind, submode, score_correct, score_total, finished_at FROM quiz_sessions
    WHERE user_id=? AND status='completed' ORDER BY finished_at DESC LIMIT 10`).bind(userId).all<any>()).results;
  if (!s.length) return { last: null, weakest: [], sessions: 0 };
  const t = objectiveTable(await itemsForSessions(db, s.map(x => x.id)));
  const weakest = Object.entries(t).filter(([, x]) => status(x) === 'weak')
    .map(([code, x]) => ({ code, pct: pct(x.c, x.n)!, n: x.n })).sort((a, b) => a.pct - b.pct).slice(0, 3);
  const l = s[0];
  return { last: { id: l.id, title: l.title, pct: pct(l.score_correct, l.score_total), at: l.finished_at, kind: l.kind, submode: l.submode }, weakest, sessions: s.length };
}

export const progress = new Hono<AppEnv>();

progress.get('/sessions/:id/results', async c => {
  const db = c.env.DB;
  const s = await db.prepare(`SELECT * FROM quiz_sessions WHERE id=?`).bind(c.req.param('id')).first<SessionRow>();
  const u = c.get('user');
  if (!s || (s.user_id !== u.id && u.role !== 'admin')) throw new HttpError(404, 'Session not found.');
  if (s.status !== 'completed') throw new HttpError(409, 'This session is not finished yet.', { code: 'in_progress' });
  const items = (await db.prepare(`SELECT * FROM session_items WHERE session_id=? ORDER BY position`).bind(s.id).all<ItemRow>()).results;
  const qs = await loadQuestions(db, items.map(i => i.question_id));
  const cases = await loadCases(db, [...qs.values()].map(q => q.case_id!).filter(Boolean));
  const list = items.map(it => {
    const q = qs.get(it.question_id)!;
    return { ...playerItem(q, it, cases, { exam: false, reveal: true }), isCorrect: !!it.is_correct, revealedBeforeAnswer: !!it.revealed_before_answer, lessonUrl: q.lesson_url };
  });
  const dom: Record<string, { n: number; c: number }> = {};
  const obj: Record<string, { n: number; c: number; also: Set<string>; lessons: Set<string> }> = {};
  for (const x of list) {
    const d = (dom[x.domain] ||= { n: 0, c: 0 }); d.n++; d.c += x.isCorrect ? 1 : 0;
    const o = (obj[x.objective] ||= { n: 0, c: 0, also: new Set(), lessons: new Set() }); o.n++; o.c += x.isCorrect ? 1 : 0;
    x.secondary.forEach(z => o.also.add(z));
    if (x.lessonUrl) o.lessons.add(x.lessonUrl);
  }
  const counts = {
    correct: list.filter(x => x.isCorrect).length,
    wrong: list.filter(x => !x.isCorrect && x.selected.length && !x.revealedBeforeAnswer).length,
    unanswered: list.filter(x => !x.selected.length && !x.revealedBeforeAnswer).length,
    revealed: list.filter(x => x.revealedBeforeAnswer).length,
    flagged: list.filter(x => x.flagged).length,
  };
  const fam = familyOf(s);
  const trend = (await db.prepare(`SELECT id, kind, config, score_correct, score_total, finished_at FROM quiz_sessions WHERE user_id=? AND status='completed' ORDER BY finished_at DESC LIMIT 60`)
    .bind(s.user_id).all<any>()).results.filter(x => familyOf(x) === fam).slice(0, 10).reverse()
    .map(x => ({ id: x.id, pct: pct(x.score_correct, x.score_total), at: x.finished_at }));
  const objectives = OBJECTIVES.filter(o => obj[o.code]).map(o => {
    const x = obj[o.code];
    return { code: o.code, n: x.n, c: x.c, pct: pct(x.c, x.n), also: [...x.also].filter(z => z !== o.code), lessons: [...x.lessons].slice(0, 3) };
  });
  return c.json({
    session: { id: s.id, title: s.title, kind: s.kind, family: fam, submode: s.submode, startedAt: s.started_at, finishedAt: s.finished_at,
      elapsed: s.elapsed_seconds, timeLimit: s.time_limit_seconds, autoSubmitted: !!s.auto_submitted, correct: s.score_correct, total: s.score_total,
      pct: pct(s.score_correct ?? 0, s.score_total), parentId: s.parent_session_id },
    counts,
    domains: DOMAINS.filter(d => dom[d.code]).map(d => ({ code: d.code, n: dom[d.code].n, c: dom[d.code].c, pct: pct(dom[d.code].c, dom[d.code].n) })),
    objectives,
    weak: objectives.filter(o => (o.pct ?? 100) < TARGET_PCT).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0)),
    items: list,
    retry: { wrong: list.filter(x => !x.isCorrect).length, flagged: counts.flagged, both: list.filter(x => !x.isCorrect || x.flagged).length },
    trend,
  });
});

progress.get('/progress', async c => {
  const db = c.env.DB;
  const qUser = c.req.query('user');
  const me = c.get('user');
  const userId = qUser && me.role === 'admin' ? qUser : me.id;
  const mode = c.req.query('mode') || 'all';           // all | mock | drill
  const submode = c.req.query('submode') || 'all';     // all | study | exam
  const range = c.req.query('range') || '10';          // 5 | 10 | all
  const all = (await db.prepare(`SELECT id, kind, title, submode, config, score_correct, score_total, finished_at, started_at, elapsed_seconds, time_limit_seconds, auto_submitted
    FROM quiz_sessions WHERE user_id=? AND status='completed' ORDER BY finished_at DESC`).bind(userId).all<any>()).results
    .map(s => ({ ...s, family: familyOf(s) }));
  const filtered = all.filter(s => (mode === 'all' || s.family === mode) && (submode === 'all' || s.submode === submode));
  const N = range === 'all' ? Infinity : Math.max(1, +range || 10);
  const inRange = filtered.slice(0, N);
  const prevRange = N === Infinity ? [] : filtered.slice(N, 2 * N);
  const items = await itemsForSessions(db, filtered.map(s => s.id));
  const bySession = new Map<string, typeof items>();
  for (const i of items) { const a = bySession.get(i.session_id) || []; a.push(i); bySession.set(i.session_id, a); }
  const pick = (ss: any[]) => ss.flatMap(s => bySession.get(s.id) || []);
  const tRange = objectiveTable(pick(inRange)), tAll = objectiveTable(items), tPrev = objectiveTable(pick(prevRange));
  const chrono = inRange.slice().reverse();

  const objectives = OBJECTIVES.map(o => {
    const r = tRange[o.code], a = tAll[o.code], p = tPrev[o.code];
    const spark = chrono.map(s => {
      const its = (bySession.get(s.id) || []).filter(i => i.objective_code === o.code);
      return its.length ? pct(its.filter(i => i.is_correct).length, its.length) : null;
    }).filter((x): x is number => x != null);
    const cur = r ? pct(r.c, r.n) : null, prev = p && p.n ? pct(p.c, p.n) : null;
    return { code: o.code, n: r?.n ?? 0, c: r?.c ?? 0, pct: cur, allPct: a ? pct(a.c, a.n) : null, allN: a?.n ?? 0,
      delta: cur != null && prev != null ? cur - prev : null, spark, status: status(r) };
  });
  const order = { weak: 0, ok: 1, nodata: 2 } as Record<string, number>;
  objectives.sort((x, y) => order[x.status] - order[y.status] || (x.pct ?? 101) - (y.pct ?? 101));

  // Coverage: distinct questions answered vs available (active)
  const [avail, stats] = await Promise.all([
    db.prepare(`SELECT q.id, q.objective_code, q.domain_code, s.mode FROM questions q JOIN question_sets s ON s.id=q.set_id WHERE q.status='active' AND s.status='active'`).all<any>(),
    userQuestionStats(db, userId),
  ]);
  const cov: Record<string, { seen: number; total: number }> = {};
  const pools = { mock: { seen: 0, total: 0 }, drill: { seen: 0, total: 0 } } as Record<string, { seen: number; total: number }>;
  for (const q of avail.results) {
    const seen = stats.get(q.id)?.answered ? 1 : 0;
    for (const k of [q.domain_code, q.objective_code]) { const x = (cov[k] ||= { seen: 0, total: 0 }); x.total++; x.seen += seen; }
    pools[q.mode].total++; pools[q.mode].seen += seen;
  }

  return c.json({
    filters: { mode, submode, range },
    scoreTrend: chrono.map(s => ({ id: s.id, at: s.finished_at, pct: pct(s.score_correct, s.score_total), family: s.family, submode: s.submode, title: s.title })),
    domainTrend: chrono.map(s => {
      const its = bySession.get(s.id) || [];
      return { id: s.id, at: s.finished_at, ...Object.fromEntries(DOMAINS.map(d => {
        const x = its.filter(i => i.domain_code === d.code);
        return [d.code, x.length ? pct(x.filter(i => i.is_correct).length, x.length) : null];
      })) };
    }),
    objectives,
    weakest: objectives.filter(o => o.status === 'weak').slice(0, 3),
    coverage: { byKey: cov, pools },
    history: filtered.map(s => ({ id: s.id, title: s.title, kind: s.kind, family: s.family, submode: s.submode, at: s.finished_at,
      pct: pct(s.score_correct, s.score_total), correct: s.score_correct, total: s.score_total, elapsed: s.elapsed_seconds, auto: !!s.auto_submitted })),
    totalSessions: all.length,
  });
});


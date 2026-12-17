import { Hono } from 'hono';
import { unzipSync } from 'fflate';
import type { AppEnv } from './util';
import { addSeconds, bad, body, HttpError, J, newId, nowIso, randInt } from './util';
import { autoMapping, parseQuizMarkdown, resolveObjective } from '../shared/mdimport';
import type { ParseResult } from '../shared/mdimport';
import { OBJ_BY_CODE, SECONDS_PER_QUESTION } from '../shared/taxonomy';

const INVITE_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
const INVITE_DAYS = 7;
const MAX_UPLOAD = 10 * 1024 * 1024;
const IMG_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };

export const admin = new Hono<AppEnv>();

/* ---------------- Invitations ---------------- */

admin.post('/invitations', async c => {
  const b = await body(c).catch(() => ({} as any));
  const note = String(b.note ?? '').trim().slice(0, 120) || null;
  for (let attempt = 0; attempt < 5; attempt++) {
    let code = '';
    for (let i = 0; i < 8; i++) code += INVITE_ALPHA[randInt(INVITE_ALPHA.length)];
    const now = nowIso();
    const id = newId();
    try {
      await c.env.DB.prepare(`INSERT INTO invitations (id,code,note,created_by,created_at,expires_at,status) VALUES (?,?,?,?,?,?, 'active')`)
        .bind(id, code, note, c.get('user').id, now, addSeconds(now, INVITE_DAYS * 86400)).run();
      return c.json(await c.env.DB.prepare(`SELECT * FROM invitations WHERE id=?`).bind(id).first());
    } catch (e) { if (!String(e).includes('UNIQUE')) throw e; }
  }
  throw new HttpError(500, 'Could not create a unique code. Try again.');
});

admin.get('/invitations', async c => {
  const r = await c.env.DB.prepare(`SELECT i.*, u.name AS used_by_name, u.email AS used_by_email FROM invitations i LEFT JOIN users u ON u.id=i.used_by ORDER BY i.created_at DESC`).all<any>();
  const now = nowIso();
  return c.json(r.results.map(x => ({ ...x, status: x.status === 'active' && x.expires_at < now ? 'expired' : x.status })));
});

admin.post('/invitations/:id/revoke', async c => {
  const r = await c.env.DB.prepare(`UPDATE invitations SET status='revoked' WHERE id=? AND status='active'`).bind(c.req.param('id')).run();
  if (!r.meta.changes) throw bad('Only an active invitation can be revoked.');
  return c.json({ ok: true });
});

/* ---------------- Users ---------------- */

admin.get('/users', async c => {
  const r = await c.env.DB.prepare(`SELECT u.id, u.email, u.name, u.role, u.status, u.created_at, u.last_active_at, i.code AS invitation_code,
      (SELECT COUNT(*) FROM quiz_sessions s WHERE s.user_id=u.id AND s.status='completed') AS completed,
      (SELECT ROUND(AVG(100.0*s.score_correct/s.score_total)) FROM quiz_sessions s WHERE s.user_id=u.id AND s.status='completed' AND s.kind IN ('mock','random_mock')) AS avg_mock,
      (SELECT MAX(s.updated_at) FROM quiz_sessions s WHERE s.user_id=u.id) AS last_session
    FROM users u LEFT JOIN invitations i ON i.id=u.invitation_id ORDER BY u.created_at DESC`).all<any>();
  return c.json(r.results.map(u => ({ ...u, last_active_at: [u.last_active_at, u.last_session].filter(Boolean).sort().at(-1) || null })));
});

admin.get('/users/:id', async c => {
  const u = await c.env.DB.prepare(`SELECT u.*, i.code AS invitation_code FROM users u LEFT JOIN invitations i ON i.id=u.invitation_id WHERE u.id=?`).bind(c.req.param('id')).first<any>();
  if (!u) throw new HttpError(404, 'User not found.');
  const sessions = await c.env.DB.prepare(`SELECT id, title, kind, submode, status, score_correct, score_total, started_at, finished_at FROM quiz_sessions WHERE user_id=? ORDER BY started_at DESC LIMIT 30`).bind(u.id).all<any>();
  return c.json({ user: u, sessions: sessions.results });
});

admin.post('/users/:id/:action{deactivate|activate}', async c => {
  const id = c.req.param('id');
  const action = c.req.param('action');
  if (id === c.get('user').id) throw bad('You cannot change your own account status.');
  const stmts = [c.env.DB.prepare(`UPDATE users SET status=? WHERE id=?`).bind(action === 'deactivate' ? 'inactive' : 'active', id)];
  if (action === 'deactivate') stmts.push(c.env.DB.prepare(`DELETE FROM auth_sessions WHERE user_id=?`).bind(id));
  await c.env.DB.batch(stmts);
  return c.json({ ok: true });
});

/* ---------------- Uploads ---------------- */

interface Draft {
  filename: string;
  parsed: ParseResult;
  mediaPrefix: string | null;
  duplicates: { n: number; existingId: string }[];
}

admin.post('/uploads/parse', async c => {
  const form = await c.req.formData().catch(() => { throw bad('Upload a file.'); });
  const file = form.get('file');
  if (!file || typeof file === 'string') throw bad('Upload a .md or .zip file.');
  if (file.size > MAX_UPLOAD) throw bad('The file is larger than 10 MB.');
  const name = file.name || 'upload.md';
  const buf = new Uint8Array(await file.arrayBuffer());
  let md = '';
  const images = new Map<string, Uint8Array>();
  if (/\.zip$/i.test(name)) {
    let entries: Record<string, Uint8Array>;
    try { entries = unzipSync(buf); } catch { throw bad('That zip file could not be opened.'); }
    const names = Object.keys(entries).filter(n => !n.startsWith('__MACOSX/') && !n.split('/').some(p => p.startsWith('.')) && !n.endsWith('/'));
    for (const n of names) if (n.includes('..') || n.startsWith('/')) throw bad('The zip contains an unsafe path.');
    const mds = names.filter(n => /\.md$/i.test(n));
    if (mds.length !== 1) throw bad(`The zip must contain exactly one .md file (found ${mds.length}).`);
    md = new TextDecoder().decode(entries[mds[0]]);
    const base = mds[0].includes('/') ? mds[0].slice(0, mds[0].lastIndexOf('/') + 1) : '';
    for (const n of names) {
      if (!n.startsWith(base + 'images/')) continue;
      const ext = n.split('.').pop()!.toLowerCase();
      if (!IMG_TYPES[ext]) continue;
      images.set(n.slice(base.length), entries[n]);
    }
  } else if (/\.(md|markdown|txt)$/i.test(name)) {
    md = new TextDecoder().decode(buf);
  } else throw bad('Upload a .md or .zip file.');

  const parsed = parseQuizMarkdown(md);
  for (const ref of parsed.images) {
    if (/^https?:\/\//.test(ref)) continue;
    if (!images.has(ref)) parsed.errors.push(`Image "${ref}" is not in the upload${/\.zip$/i.test(name) ? "'s images/ folder" : '; upload a .zip with an images/ folder'}.`);
  }
  const draftId = newId();
  let mediaPrefix: string | null = null;
  if (images.size && !parsed.errors.length) {
    mediaPrefix = `uploads/${draftId}/`;
    for (const [p, bytes] of images) {
      if (!parsed.images.includes(p)) continue;
      await c.env.MEDIA.put(mediaPrefix + p, bytes, { httpMetadata: { contentType: IMG_TYPES[p.split('.').pop()!.toLowerCase()] } });
    }
  }
  // Duplicate check against existing questions and within the file
  const duplicates: Draft['duplicates'] = [];
  const norms = parsed.questions.map(q => q.stemNorm);
  for (let i = 0; i < norms.length; i += 90) {
    const chunk = norms.slice(i, i + 90);
    const r = await c.env.DB.prepare(`SELECT id, stem_norm FROM questions WHERE status!='deleted' AND stem_norm IN (${chunk.map(() => '?').join(',')})`).bind(...chunk).all<any>();
    for (const row of r.results) for (const q of parsed.questions) if (q.stemNorm === row.stem_norm && !duplicates.some(d => d.n === q.n)) duplicates.push({ n: q.n, existingId: row.id });
  }
  parsed.questions.forEach((q, i) => {
    const j = norms.indexOf(q.stemNorm);
    if (j < i) parsed.warnings.push(`Q${q.n}: same question text as Q${parsed.questions[j].n} in this file.`);
  });
  const draft: Draft = { filename: name, parsed, mediaPrefix, duplicates };
  await c.env.DB.prepare(`INSERT INTO upload_drafts (id, created_by, created_at, filename, data) VALUES (?,?,?,?,?)`)
    .bind(draftId, c.get('user').id, nowIso(), name, JSON.stringify(draft)).run();
  return c.json({ draftId, ...draftView(draft) });
});

function rewriteMedia(s: string, prefix: string | null) {
  return prefix ? s.replace(/(!\[[^\]]*\]\()images\//g, `$1/media/${prefix}images/`) : s;
}

function draftView(d: Draft) {
  const p = d.parsed;
  const map = autoMapping(p);
  return {
    filename: d.filename, meta: p.meta, errors: p.errors, warnings: p.warnings,
    counts: { questions: p.questions.length, single: p.questions.filter(q => q.options.filter(o => o.correct).length === 1).length,
      multi: p.questions.filter(q => q.options.filter(o => o.correct).length > 1).length },
    sections: map.sections, objectives: map.objectives,
    missingObjective: p.questions.filter(q => !q.objective).map(q => `Q${q.n}`),
    duplicates: d.duplicates,
    minutes: Math.round((p.questions.length * SECONDS_PER_QUESTION) / 60),
    questions: p.questions.map(q => ({ n: q.n, section: q.section, objective: q.objective, objectiveCode: q.objectiveCode, difficulty: q.difficulty,
      stem: rewriteMedia(q.stem, d.mediaPrefix), options: q.options.map(o => ({ ...o, text: rewriteMedia(o.text, d.mediaPrefix) })),
      explanation: rewriteMedia(q.explanation, d.mediaPrefix), sources: q.sources, shuffle: q.shuffle })),
  };
}

admin.get('/uploads/drafts/:id', async c => {
  const row = await c.env.DB.prepare(`SELECT * FROM upload_drafts WHERE id=?`).bind(c.req.param('id')).first<any>();
  if (!row) throw new HttpError(404, 'This upload has expired. Upload the file again.');
  return c.json({ draftId: row.id, ...draftView(JSON.parse(row.data)) });
});

admin.post('/uploads/drafts/:id/commit', async c => {
  const db = c.env.DB;
  const row = await db.prepare(`SELECT * FROM upload_drafts WHERE id=?`).bind(c.req.param('id')).first<any>();
  if (!row) throw new HttpError(404, 'This upload has expired. Upload the file again.');
  const d: Draft = JSON.parse(row.data);
  const b = await body(c);
  if (d.parsed.errors.length) throw bad('Fix the errors in the file and upload it again.');
  const mode = b.mode === 'mock' ? 'mock' : b.mode === 'drill' ? 'drill' : null;
  if (!mode) throw bad('Choose Drill or Mock Exam.');
  const title = String(b.title ?? d.parsed.meta.title ?? '').trim().slice(0, 120);
  if (!title) throw bad('Enter a title.');
  const description = String(b.description ?? '').trim().slice(0, 500) || null;
  const objMap: Record<string, string> = b.objectiveMap || {};
  const qMap: Record<string, string> = b.questionMap || {};
  const skipDup = b.duplicates !== 'import';
  const dupNs = new Set(d.duplicates.map(x => x.n));
  const qs = d.parsed.questions.filter(q => !(skipDup && dupNs.has(q.n)));
  if (!qs.length) throw bad('Every question in this file is a duplicate; nothing to import.');
  const unresolved = qs.filter(q => !resolveObjective(q, objMap, qMap)).map(q => `Q${q.n}`);
  if (unresolved.length) throw bad(`Map an objective for: ${unresolved.join(', ')}.`, { unresolved });

  const seq = ((await db.prepare(`SELECT MAX(seq) AS m FROM uploads`).first<{ m: number | null }>())?.m ?? 0) + 1;
  const tag = `U${String(seq).padStart(3, '0')}`;
  const now = nowIso();
  const uploadId = newId(), setId = `set-u${String(seq).padStart(3, '0')}`;
  const stmts = [
    db.prepare(`INSERT INTO question_sets (id,exam,mode,title,description,origin,upload_id,sort,status,created_at) VALUES (?,?,?,?,?,'upload',?,1000,'active',?)`)
      .bind(setId, 'NCA-AIIO', mode, title, description, uploadId, now),
    db.prepare(`INSERT INTO uploads (id,seq,filename,uploaded_by,uploaded_at,mode,set_id,question_count,skipped_duplicates,report,status) VALUES (?,?,?,?,?,?,?,?,?,?, 'imported')`)
      .bind(uploadId, seq, d.filename, c.get('user').id, now, mode, setId, qs.length, d.parsed.questions.length - qs.length,
        JSON.stringify({ warnings: d.parsed.warnings, meta: d.parsed.meta })),
  ];
  for (const q of qs) {
    const code = resolveObjective(q, objMap, qMap)!;
    const why: Record<number, string> = {};
    q.options.forEach((o, i) => { if (o.reason) why[i] = rewriteMedia(o.reason, d.mediaPrefix); });
    const answer = q.options.map((o, i) => (o.correct ? i : -1)).filter(i => i >= 0);
    stmts.push(db.prepare(`INSERT INTO questions (id,set_id,number_in_set,objective_code,domain_code,secondary,difficulty,type,fmt,stem_md,options,answer,why,explanation_md,sources,lesson_url,shuffle,stem_norm,status,created_at)
      VALUES (?,?,?,?,?,'[]',?,?,'md',?,?,?,?,?,?,NULL,?,?,'active',?)`).bind(
      `${tag}-${String(q.n).padStart(3, '0')}`, setId, q.n, code, OBJ_BY_CODE[code].domain, q.difficulty ?? null, answer.length > 1 ? 'multi' : null,
      rewriteMedia(q.stem, d.mediaPrefix), JSON.stringify(q.options.map(o => rewriteMedia(o.text, d.mediaPrefix))), JSON.stringify(answer), JSON.stringify(why),
      rewriteMedia(q.explanation, d.mediaPrefix), JSON.stringify(q.sources), q.shuffle ? 1 : 0, q.stemNorm, now));
  }
  stmts.push(db.prepare(`DELETE FROM upload_drafts WHERE id=?`).bind(row.id));
  await db.batch(stmts); // atomic: all or nothing
  return c.json({ ok: true, setId, uploadId, imported: qs.length, skipped: d.parsed.questions.length - qs.length });
});

admin.get('/uploads', async c => {
  const r = await c.env.DB.prepare(`SELECT up.*, s.title AS set_title, s.status AS set_status, u.name AS uploaded_by_name FROM uploads up
    LEFT JOIN question_sets s ON s.id=up.set_id LEFT JOIN users u ON u.id=up.uploaded_by ORDER BY up.seq DESC`).all<any>();
  return c.json(r.results);
});

/* ---------------- Sets & questions ---------------- */

admin.get('/sets', async c => {
  const r = await c.env.DB.prepare(`SELECT s.*, COUNT(q.id) AS n, SUM(q.status='active') AS active_n,
      (SELECT COUNT(*) FROM session_items si JOIN questions q2 ON q2.id=si.question_id WHERE q2.set_id=s.id) AS used
    FROM question_sets s LEFT JOIN questions q ON q.set_id=s.id GROUP BY s.id ORDER BY s.mode DESC, (s.origin='seed') DESC, s.sort, s.created_at`).all<any>();
  return c.json(r.results);
});

admin.patch('/sets/:id', async c => {
  const b = await body(c);
  const sets: string[] = [], vals: unknown[] = [];
  if (['active', 'hidden'].includes(b.status)) { sets.push('status=?'); vals.push(b.status); }
  if (typeof b.title === 'string' && b.title.trim()) { sets.push('title=?'); vals.push(b.title.trim().slice(0, 120)); }
  if (typeof b.description === 'string') { sets.push('description=?'); vals.push(b.description.trim().slice(0, 500) || null); }
  if (!sets.length) throw bad('Nothing to change.');
  await c.env.DB.prepare(`UPDATE question_sets SET ${sets.join(',')} WHERE id=? AND status!='deleted'`).bind(...vals, c.req.param('id')).run();
  return c.json({ ok: true });
});

admin.delete('/sets/:id', async c => {
  const id = c.req.param('id');
  const db = c.env.DB;
  const used = await db.prepare(`SELECT COUNT(*) AS n FROM session_items si JOIN questions q ON q.id=si.question_id WHERE q.set_id=?`).bind(id).first<{ n: number }>();
  if (used?.n) {
    await db.batch([
      db.prepare(`UPDATE question_sets SET status='deleted' WHERE id=?`).bind(id),
      db.prepare(`UPDATE questions SET status='deleted' WHERE set_id=?`).bind(id),
    ]);
    return c.json({ ok: true, soft: true });
  }
  await db.batch([
    db.prepare(`DELETE FROM questions WHERE set_id=?`).bind(id),
    db.prepare(`DELETE FROM question_sets WHERE id=?`).bind(id),
  ]);
  return c.json({ ok: true, soft: false });
});

admin.get('/questions', async c => {
  const q = c.req.query();
  const where: string[] = [], vals: unknown[] = [];
  if (q.mode) { where.push('s.mode=?'); vals.push(q.mode); }
  if (q.set) { where.push('q.set_id=?'); vals.push(q.set); }
  if (q.domain) { where.push('q.domain_code=?'); vals.push(q.domain); }
  if (q.objective) { where.push('q.objective_code=?'); vals.push(q.objective); }
  if (q.difficulty) { where.push('q.difficulty=?'); vals.push(q.difficulty); }
  if (q.type) { where.push('q.type=?'); vals.push(q.type); }
  if (q.status) { where.push('q.status=?'); vals.push(q.status); } else where.push(`q.status!='deleted'`);
  if (q.search) { where.push('(q.id LIKE ? OR q.stem_md LIKE ?)'); vals.push(`%${q.search}%`, `%${q.search}%`); }
  const limit = Math.min(100, Number(q.limit) || 50), offset = Math.max(0, Number(q.offset) || 0);
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const [rows, total] = await Promise.all([
    c.env.DB.prepare(`SELECT q.id, q.set_id, s.title AS set_title, s.mode, q.objective_code, q.domain_code, q.difficulty, q.type, q.status, substr(q.stem_md,1,180) AS stem
      FROM questions q JOIN question_sets s ON s.id=q.set_id ${w} ORDER BY s.mode DESC, s.sort, s.created_at, q.number_in_set LIMIT ? OFFSET ?`).bind(...vals, limit, offset).all<any>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS n FROM questions q JOIN question_sets s ON s.id=q.set_id ${w}`).bind(...vals).first<{ n: number }>(),
  ]);
  return c.json({ total: total?.n ?? 0, rows: rows.results });
});

admin.get('/questions/:id', async c => {
  const q = await c.env.DB.prepare(`SELECT q.*, s.title AS set_title, s.mode FROM questions q JOIN question_sets s ON s.id=q.set_id WHERE q.id=?`).bind(c.req.param('id')).first<any>();
  if (!q) throw new HttpError(404, 'Question not found.');
  const st = await c.env.DB.prepare(`SELECT COUNT(*) AS n, SUM(is_correct=1) AS c, SUM(revealed_before_answer=1) AS r FROM session_items WHERE question_id=? AND (is_correct IS NOT NULL)`).bind(q.id).first<any>();
  const cs = q.case_id ? await c.env.DB.prepare(`SELECT title, text_md AS text FROM cases WHERE id=?`).bind(q.case_id).first() : null;
  return c.json({
    ...q, options: J(q.options, []), answer: J(q.answer, []), why: J(q.why, {}), sources: J(q.sources, []), secondary: J(q.secondary, []), case: cs,
    stats: { answered: st?.n ?? 0, correctPct: st?.n ? Math.round((100 * (st.c ?? 0)) / st.n) : null, revealedPct: st?.n ? Math.round((100 * (st.r ?? 0)) / st.n) : null },
  });
});

admin.patch('/questions/:id', async c => {
  const b = await body(c);
  if (!['active', 'hidden'].includes(b.status)) throw bad('Status must be active or hidden.');
  await c.env.DB.prepare(`UPDATE questions SET status=? WHERE id=? AND status!='deleted'`).bind(b.status, c.req.param('id')).run();
  return c.json({ ok: true });
});

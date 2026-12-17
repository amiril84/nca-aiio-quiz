import { useEffect, useState } from 'preact/hooks';
import { api, ApiError } from '../../lib/api';
import { navigate, query } from '../../lib/router';
import { fmtDate, LETTERS, objLabel } from '../../lib/format';
import { Md, Modal, Spinner, toast } from '../../components/ui';
import { DOMAINS, OBJECTIVES, TYPE_LABEL } from '../../../shared/taxonomy';

export function Sets() {
  const [list, setList] = useState<any[] | null>(null);
  const [del, setDel] = useState<any | null>(null);
  const load = () => api('/admin/sets').then(setList);
  useEffect(() => { load(); }, []);
  const setStatus = async (s: any, status: string) => {
    try { await api(`/admin/sets/${s.id}`, { method: 'PATCH', body: { status } }); toast(status === 'hidden' ? 'Set hidden from learners.' : 'Set is visible again.'); load(); }
    catch (e) { toast((e as ApiError).message, 'err'); }
  };
  if (!list) return <Spinner />;
  const groups: [string, any[]][] = [['Mock exams', list.filter(s => s.mode === 'mock' && s.status !== 'deleted')], ['Drill', list.filter(s => s.mode === 'drill' && s.status !== 'deleted')], ['Deleted', list.filter(s => s.status === 'deleted')]];
  return (
    <div>
      <h2 style={{ marginTop: '16px' }}>Question sets</h2>
      <p class="muted">Hidden sets disappear from learners' catalogue, Random Mock and Drill; their history stays.</p>
      {groups.filter(([, l]) => l.length).map(([name, l]) => <>
        <h3>{name}</h3>
        <div class="scroll"><table class="t">
          <thead><tr><th>Title</th><th>Origin</th><th class="n" style={{ textAlign: 'right' }}>Questions</th><th>Status</th><th>Created</th><th></th></tr></thead>
          <tbody>{l.map(s => <tr>
            <td><a href={`/admin/questions?set=${s.id}`}>{s.title}</a></td>
            <td>{s.origin === 'seed' ? 'Seeded' : 'Upload'}</td>
            <td class="n">{s.active_n ?? 0}/{s.n}</td>
            <td><span class={`st-${s.status}`}>{s.status}</span></td>
            <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(s.created_at)}</td>
            <td>{s.status !== 'deleted' && <div class="btns" style={{ flexWrap: 'nowrap' }}>
              {s.status === 'active' ? <button class="btn ghost sm" onClick={() => setStatus(s, 'hidden')}>Hide</button> : <button class="btn ghost sm" onClick={() => setStatus(s, 'active')}>Unhide</button>}
              <button class="btn warn sm" onClick={() => setDel(s)}>Delete</button></div>}</td>
          </tr>)}</tbody>
        </table></div>
      </>)}
      {del && <Modal title={`Delete "${del.title}"?`} onClose={() => setDel(null)}>
        {del.used ? <p>Learners have answered questions from this set, so it will be <b>soft-deleted</b>: hidden everywhere and listed under Deleted, while past results still show these questions.</p>
          : <p>No one has used this set yet, so its {del.n} questions will be <b>removed permanently</b>.</p>}
        <div class="btns"><button class="btn ghost" onClick={() => setDel(null)}>Cancel</button>
          <button class="btn danger" onClick={async () => { try { const r = await api(`/admin/sets/${del.id}`, { method: 'DELETE' }); toast(r.soft ? 'Set soft-deleted.' : 'Set deleted.'); } catch (e) { toast((e as ApiError).message, 'err'); } setDel(null); load(); }}>Delete</button></div>
      </Modal>}
    </div>
  );
}

export function Questions() {
  const q0 = query();
  const [f, setF] = useState({ search: '', mode: '', set: q0.get('set') || '', domain: '', objective: '', difficulty: '', type: '', status: '' });
  const [offset, setOffset] = useState(0);
  const [d, setD] = useState<{ total: number; rows: any[] } | null>(null);
  const [sets, setSets] = useState<any[]>([]);
  useEffect(() => { api('/admin/sets').then(setSets); }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
      p.set('offset', String(offset)); p.set('limit', '50');
      api(`/admin/questions?${p}`).then(setD);
    }, 200);
    return () => clearTimeout(t);
  }, [f, offset]);
  const upd = (k: string, v: string) => { setOffset(0); setF({ ...f, [k]: v }); };
  const sel = (k: string, label: string, opts: [string, string][]) => <select value={(f as any)[k]} onChange={e => upd(k, (e.target as HTMLSelectElement).value)} aria-label={label}>
    <option value="">{label}: all</option>{opts.map(([v, l]) => <option value={v}>{l}</option>)}</select>;
  return (
    <div>
      <h2 style={{ marginTop: '16px' }}>Questions {d && <span class="small">({d.total})</span>}</h2>
      <div class="toolbar">
        <input type="search" placeholder="Search text or id" value={f.search} onInput={e => upd('search', (e.target as HTMLInputElement).value)} aria-label="Search questions" />
        {sel('mode', 'Mode', [['mock', 'Mock'], ['drill', 'Drill']])}
        {sel('set', 'Set', sets.filter(s => s.status !== 'deleted').map(s => [s.id, s.title]))}
        {sel('domain', 'Domain', DOMAINS.map(x => [x.code, `${x.code} ${x.name}`]))}
        {sel('objective', 'Objective', OBJECTIVES.map(o => [o.code, `${o.number} ${o.short}`]))}
        {sel('difficulty', 'Difficulty', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']])}
        {sel('type', 'Type', Object.entries(TYPE_LABEL))}
        {sel('status', 'Status', [['active', 'Active'], ['hidden', 'Hidden'], ['deleted', 'Deleted']])}
      </div>
      {!d ? <Spinner /> : <>
        <div class="scroll"><table class="t">
          <thead><tr><th>Id</th><th>Question</th><th>Objective</th><th>Set</th><th>Status</th></tr></thead>
          <tbody>{d.rows.map(r => <tr class="click" onClick={() => navigate(`/admin/questions/${r.id}`)}>
            <td style={{ whiteSpace: 'nowrap' }}><a href={`/admin/questions/${r.id}`}>{r.id}</a></td>
            <td>{r.stem.replace(/[#*_`>\[\]!]/g, '')}{r.stem.length >= 180 ? '…' : ''}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{objLabel(r.objective_code)}</td>
            <td>{r.set_title}</td><td><span class={`st-${r.status}`}>{r.status}</span></td>
          </tr>)}{!d.rows.length && <tr><td colSpan={5} class="muted">No questions match.</td></tr>}</tbody>
        </table></div>
        <div class="btns" style={{ marginTop: '12px' }}>
          <button class="btn ghost sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>◀ Previous</button>
          <span class="small">{d.total ? `${offset + 1}–${Math.min(offset + 50, d.total)} of ${d.total}` : ''}</span>
          <button class="btn ghost sm" disabled={offset + 50 >= d.total} onClick={() => setOffset(offset + 50)}>Next ▶</button>
        </div>
      </>}
    </div>
  );
}

export function QuestionDetail({ id }: { id: string }) {
  const [q, setQ] = useState<any | null>(null);
  const load = () => api(`/admin/questions/${id}`).then(setQ);
  useEffect(() => { load(); }, [id]);
  if (!q) return <Spinner />;
  const toggle = async () => {
    try { await api(`/admin/questions/${id}`, { method: 'PATCH', body: { status: q.status === 'active' ? 'hidden' : 'active' } }); toast(q.status === 'active' ? 'Question hidden.' : 'Question visible again.'); load(); }
    catch (e) { toast((e as ApiError).message, 'err'); }
  };
  return (
    <div style={{ maxWidth: '860px' }}>
      <p style={{ marginTop: '16px' }}><a href="/admin/questions" onClick={e => { if (history.length > 1) { e.preventDefault(); history.back(); } }}>← Questions</a></p>
      <div class="section-head" style={{ marginTop: '4px' }}>
        <div><h2 style={{ margin: 0 }}>{q.id}</h2><span class="muted">{q.set_title} · {q.mode} · <span class={`st-${q.status}`}>{q.status}</span></span></div>
        {q.status !== 'deleted' && <button class="btn ghost" onClick={toggle}>{q.status === 'active' ? 'Hide question' : 'Unhide question'}</button>}
      </div>
      <div class="facts">
        <div class="fact"><div class="big">{q.stats.answered}</div><div>times answered</div></div>
        <div class="fact"><div class="big">{q.stats.correctPct ?? '—'}{q.stats.correctPct != null && '%'}</div><div>correct</div></div>
        <div class="fact"><div class="big" style={{ color: 'var(--a)' }}>{q.stats.revealedPct ?? '—'}{q.stats.revealedPct != null && '%'}</div><div>revealed before answering</div></div>
      </div>
      <article class="card">
        <div class="chips" style={{ marginBottom: '8px' }}>
          <span class="chip">{q.domain_code}</span><span class="chip light">{objLabel(q.objective_code)}</span>
          {q.secondary.map((s: string) => <span class="chip light">also {s}</span>)}
          {q.type && <span class="chip blue">{TYPE_LABEL[q.type] || q.type}</span>}{q.difficulty && <span class="chip light">{q.difficulty}</span>}
        </div>
        {q.case && <div class="case"><b>Case study: {q.case.title}</b><Md text={q.case.text} fmt={q.fmt} /></div>}
        <div class="stem"><Md text={q.stem_md} fmt={q.fmt} /></div>
        {q.options.map((o: string, i: number) => <div class={`opt ${q.answer.includes(i) ? 'right' : ''} locked`}>
          <span class="k">{q.answer.includes(i) ? '✓' : LETTERS[i]}</span>
          <span class="t"><Md text={o} fmt={q.fmt} inline />{q.why[i] && <span class="why"><Md text={q.why[i]} fmt={q.fmt} inline /></span>}</span></div>)}
        <div class="exp"><Md text={q.explanation_md} fmt={q.fmt} />
          <div class="srcs">{q.lesson_url && <a href={q.lesson_url} target="_blank" rel="noopener">📖 Read lesson</a>}{q.sources.map((s: any) => <a href={s.url} target="_blank" rel="noopener">Source: {s.label}</a>)}</div></div>
      </article>
    </div>
  );
}

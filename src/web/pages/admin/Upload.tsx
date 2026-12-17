import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError } from '../../lib/api';
import { fmtDateTime } from '../../lib/format';
import { Md, Spinner, toast } from '../../components/ui';
import { OBJECTIVES, OBJ_BY_CODE } from '../../../shared/taxonomy';
import { LETTERS } from '../../lib/format';

interface DraftView {
  draftId: string; filename: string; meta: Record<string, string>; errors: string[]; warnings: string[];
  counts: { questions: number; single: number; multi: number };
  sections: Record<string, string | null>; objectives: Record<string, string | null>;
  missingObjective: string[]; duplicates: { n: number; existingId: string }[]; minutes: number;
  questions: { n: number; section?: string; objective?: string; objectiveCode: string | null; difficulty?: string; stem: string; options: { text: string; correct: boolean; reason?: string }[]; explanation: string; shuffle: boolean }[];
}

function ObjSelect({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <select value={value} onChange={e => onChange((e.target as HTMLSelectElement).value)} aria-label={label} style={{ maxWidth: '420px' }}>
    <option value="">Choose an objective…</option>
    {OBJECTIVES.map(o => <option value={o.code}>{o.number} {o.short} ({o.code})</option>)}
  </select>;
}

export function Upload() {
  const [draft, setDraft] = useState<DraftView | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [mode, setMode] = useState<'drill' | 'mock' | ''>('');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [objMap, setObjMap] = useState<Record<string, string>>({});
  const [qMap, setQMap] = useState<Record<string, string>>({});
  const [dups, setDups] = useState<'skip' | 'import'>('skip');
  const [done, setDone] = useState<{ setId: string; imported: number; skipped: number; mode: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const upload = async (f: File) => {
    setBusy(true); setDone(null);
    const form = new FormData(); form.append('file', f);
    try {
      const d = await api<DraftView>('/admin/uploads/parse', { form });
      setDraft(d); setTitle(d.meta.title || ''); setDesc(''); setMode(''); setObjMap({}); setQMap({}); setDups('skip');
    } catch (e) { toast((e as ApiError).message, 'err'); } finally { setBusy(false); }
  };

  const unmatched = draft ? Object.entries(draft.objectives).filter(([, c]) => !c).map(([v]) => v) : [];
  const dupSet = new Set(draft?.duplicates.map(d => d.n));
  const importing = draft ? draft.questions.filter(q => !(dups === 'skip' && dupSet.has(q.n))) : [];
  const needs = importing.filter(q => {
    if (qMap[`Q${q.n}`]) return false;
    if (q.objective) return !(draft!.objectives[q.objective] || objMap[q.objective]);
    return true;
  });
  const ready = !!draft && !draft.errors.length && !!mode && !!title.trim() && !needs.length && importing.length > 0;

  const commit = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const r = await api(`/admin/uploads/drafts/${draft.draftId}/commit`, { body: { mode, title, description: desc, objectiveMap: objMap, questionMap: qMap, duplicates: dups } });
      setDone({ ...r, mode }); setDraft(null);
    } catch (e) { toast((e as ApiError).message, 'err'); } finally { setBusy(false); }
  };

  return (
    <div>
      <h2 style={{ marginTop: '16px' }}>Upload questions</h2>
      <p class="muted">Upload one <b>.md</b> file in the Quiz App import template (the output of the <code>quiz-pdf-to-markdown</code> skill), or a <b>.zip</b> with the .md and an <code>images/</code> folder. Max 10 MB. <a href="/import-sample.md" download>Download a sample file</a>.</p>
      {done && <div class="note">Imported <b>{done.imported}</b> question{done.imported === 1 ? '' : 's'}{done.skipped ? ` (${done.skipped} duplicates skipped)` : ''} as {done.mode === 'mock' ? 'a new mock exam' : 'drill questions'}. <a href="/admin/sets">View sets</a></div>}

      <div class={`dropzone ${over ? 'over' : ''}`} role="button" tabIndex={0} onClick={() => input.current?.click()}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click(); } }}
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer?.files[0]; if (f) upload(f); }}>
        <b>{busy ? 'Checking the file…' : 'Drop a .md or .zip file here, or click to choose'}</b>
        <input ref={input} type="file" accept=".md,.markdown,.zip,text/markdown,application/zip" hidden onChange={e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) upload(f); (e.target as HTMLInputElement).value = ''; }} />
      </div>

      {draft && <>
        <div class="step"><b>1</b><h3>Validation · {draft.filename}</h3></div>
        <div class="facts" style={{ margin: '8px 0' }}>
          <div class="fact"><div class="big">{draft.counts.questions}</div><div>questions</div></div>
          <div class="fact"><div class="big">{draft.counts.single}</div><div>single answer</div></div>
          <div class="fact"><div class="big">{draft.counts.multi}</div><div>multi answer</div></div>
          <div class="fact"><div class={`big ${draft.errors.length ? 'red' : ''}`}>{draft.errors.length}</div><div>errors</div></div>
          <div class="fact"><div class="big" style={{ color: 'var(--a)' }}>{draft.warnings.length}</div><div>warnings</div></div>
        </div>
        {draft.errors.length > 0 && <><p class="err">Fix these errors in the file and upload it again. Nothing has been imported.</p>
          <ul class="vlist">{draft.errors.map(e => <li class="e">Error · {e}</li>)}</ul></>}
        {draft.warnings.length > 0 && <ul class="vlist">{draft.warnings.map(w => <li class="w">Warning · {w}</li>)}</ul>}
        {!draft.errors.length && <p class="st-active">✓ The file passes validation.</p>}

        {!draft.errors.length && <>
          <div class="step"><b>2</b><h3>Map sub-topics</h3></div>
          <div class="scroll"><table class="t">
            <thead><tr><th>Objective in file</th><th>Maps to</th></tr></thead>
            <tbody>
              {Object.entries(draft.objectives).map(([v, code]) => <tr>
                <td>{v}</td>
                <td>{code ? <span class="st-active">✓ {OBJ_BY_CODE[code].number} {OBJ_BY_CODE[code].short}</span>
                  : <ObjSelect label={`Objective for ${v}`} value={objMap[v] || ''} onChange={c => setObjMap({ ...objMap, [v]: c })} />}</td>
              </tr>)}
              {draft.missingObjective.map(k => <tr>
                <td>{k} <span class="small">(no objective in file)</span></td>
                <td><ObjSelect label={`Objective for ${k}`} value={qMap[k] || ''} onChange={c => setQMap({ ...qMap, [k]: c })} /></td>
              </tr>)}
            </tbody>
          </table></div>
          {unmatched.length + draft.missingObjective.length === 0 && <p class="small">All objectives matched automatically by number. Sections are taken from each objective's domain.</p>}

          <div class="step"><b>3</b><h3>Destination</h3></div>
          <div class="choice-grid">
            <label class={`check ${mode === 'drill' ? 'on' : ''}`}><input type="radio" name="dest" checked={mode === 'drill'} onChange={() => setMode('drill')} />
              <span class="t"><b>Drill</b><br /><span class="small">Questions join the Drill pool.</span></span></label>
            <label class={`check ${mode === 'mock' ? 'on' : ''}`}><input type="radio" name="dest" checked={mode === 'mock'} onChange={() => setMode('mock')} />
              <span class="t"><b>Mock Exam</b><br /><span class="small">A new mock set · exam mode {importing.length} × 72 s = {Math.round((importing.length * 72) / 60)} min.</span></span></label>
          </div>
          <label class="f" for="ttl">{mode === 'drill' ? 'Batch label' : 'Mock exam title'}</label>
          <input id="ttl" type="text" value={title} maxLength={120} onInput={e => setTitle((e.target as HTMLInputElement).value)} />
          {mode === 'mock' && <><label class="f" for="dsc">Description <span class="small">(optional)</span></label>
            <textarea id="dsc" value={desc} maxLength={500} onInput={e => setDesc((e.target as HTMLTextAreaElement).value)} style={{ minHeight: '70px' }} /></>}

          {draft.duplicates.length > 0 && <>
            <div class="step"><b>4</b><h3>Duplicates</h3></div>
            <p>{draft.duplicates.length} question{draft.duplicates.length === 1 ? '' : 's'} match existing questions: {draft.duplicates.map(d => `Q${d.n} = ${d.existingId}`).join(', ')}.</p>
            <div class="choice-grid">
              <label class={`check ${dups === 'skip' ? 'on' : ''}`}><input type="radio" name="dup" checked={dups === 'skip'} onChange={() => setDups('skip')} /><span class="t"><b>Skip duplicates</b> (recommended)</span></label>
              <label class={`check ${dups === 'import' ? 'on' : ''}`}><input type="radio" name="dup" checked={dups === 'import'} onChange={() => setDups('import')} /><span class="t"><b>Import anyway</b></span></label>
            </div>
          </>}

          <div class="step"><b>{draft.duplicates.length ? 5 : 4}</b><h3>Preview and import</h3></div>
          <p class="small">Open a question to see it as learners will.</p>
          {draft.questions.map(q => (
            <details class="qr">
              <summary><span class="st">Q{q.n}{dupSet.has(q.n) ? ' · dup' : ''}</span><span class="sx">{q.stem.replace(/[#*_`>\[\]!]/g, '').slice(0, 140)}</span></summary>
              <div class="body">
                <div class="chips" style={{ marginBottom: '8px' }}>{(q.objectiveCode || objMap[q.objective || ''] || qMap[`Q${q.n}`]) && <span class="chip light">{OBJ_BY_CODE[q.objectiveCode || objMap[q.objective || ''] || qMap[`Q${q.n}`]].number}</span>}
                  {q.difficulty && <span class="chip light">{q.difficulty}</span>}{!q.shuffle && <span class="chip amber">fixed order</span>}</div>
                <div class="stem"><Md text={q.stem} /></div>
                {q.options.map((o, i) => <div class={`opt ${o.correct ? 'right' : ''} locked`}><span class="k">{o.correct ? '✓' : LETTERS[i]}</span><span class="t"><Md text={o.text} inline />{o.reason && <span class="why"><Md text={o.reason} inline /></span>}</span></div>)}
                <div class="exp"><Md text={q.explanation} /></div>
              </div>
            </details>
          ))}
          <div class="panel" style={{ marginTop: '18px', display: 'flex', flexWrap: 'wrap', gap: '10px 18px', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>{needs.length ? <span class="err">Map an objective for {needs.map(q => `Q${q.n}`).join(', ')}.</span> : !mode ? 'Choose Drill or Mock Exam.' : `Ready to import ${importing.length} question${importing.length === 1 ? '' : 's'}.`}</div>
            <div class="btns"><button class="btn quiet" onClick={() => setDraft(null)}>Discard</button><button class="btn" disabled={!ready || busy} onClick={commit}>{busy ? 'Importing…' : `Import ${importing.length}`}</button></div>
          </div>
        </>}
      </>}
    </div>
  );
}

export function UploadHistory() {
  const [list, setList] = useState<any[] | null>(null);
  useEffect(() => { api('/admin/uploads').then(setList); }, []);
  if (!list) return <Spinner />;
  return (
    <div>
      <h2 style={{ marginTop: '16px' }}>Upload history</h2>
      <div class="scroll"><table class="t">
        <thead><tr><th>#</th><th>Date</th><th>File</th><th>Destination</th><th class="n" style={{ textAlign: 'right' }}>Questions</th><th class="n" style={{ textAlign: 'right' }}>Skipped</th><th>Set status</th></tr></thead>
        <tbody>{list.map(u => <tr>
          <td>U{String(u.seq).padStart(3, '0')}</td><td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(u.uploaded_at)}</td><td>{u.filename}</td>
          <td>{u.mode === 'mock' ? 'Mock' : 'Drill'} · <a href={`/admin/questions?set=${u.set_id}`}>{u.set_title}</a></td>
          <td class="n">{u.question_count}</td><td class="n">{u.skipped_duplicates}</td>
          <td><span class={`st-${u.set_status}`}>{u.set_status}</span> · <a href="/admin/sets">manage</a></td>
        </tr>)}{!list.length && <tr><td colSpan={7} class="muted">No uploads yet.</td></tr>}</tbody>
      </table></div>
    </div>
  );
}

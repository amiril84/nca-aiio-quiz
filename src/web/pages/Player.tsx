import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api, ApiError } from '../lib/api';
import { navigate } from '../lib/router';
import { clock, domName, LETTERS, objLabel } from '../lib/format';
import { Md, Modal, Seg, Spinner, toast, useTitle } from '../components/ui';
import { OBJ_BY_CODE, TYPE_LABEL } from '../../shared/taxonomy';

interface Reveal { answer: number[]; why: Record<number, string>; explanation: string; sources: { label: string; url: string }[]; lessonUrl: string | null; verdict: 'correct' | 'incorrect' | 'revealed' | 'unanswered' }
export interface Item {
  pos: number; qid: string; domain: string; objective: string; secondary: string[]; difficulty: string | null; type: string | null; fmt: string;
  case: { title: string; text: string } | null; stem: string; options: string[]; choose: number; selected: number[]; flagged: boolean; revealed: boolean; reveal: Reveal | null;
}
interface SessionData { id: string; status: string; kind: string; title: string; submode: 'study' | 'exam'; position: number; deadline: string | null; timeLimit: number | null; serverNow: string; items: Item[]; autoSubmitted?: boolean }

type SaveState = 'saved' | 'saving' | 'offline';

export function OptionList({ item, onPick, locked }: { item: Item; onPick?: (i: number) => void; locked: boolean }) {
  const multi = item.choose > 1;
  const r = item.reveal;
  return (
    <div role={multi ? 'group' : 'radiogroup'} aria-label="Answer options">
      {item.options.map((o, i) => {
        const sel = item.selected.includes(i);
        const right = r?.answer.includes(i);
        const cls = ['opt', multi ? 'check2' : 'radio', r ? (right ? 'right' : sel ? 'wrong' : '') : sel ? 'sel' : '', locked ? 'locked' : ''].join(' ');
        return (
          <button type="button" class={cls} role={multi ? 'checkbox' : 'radio'} aria-checked={sel} aria-disabled={locked}
            onClick={() => !locked && onPick?.(i)}>
            <span class="k" aria-hidden="true">{r ? (right ? '✓' : sel ? '✕' : LETTERS[i]) : LETTERS[i]}</span>
            <span class="t">
              <Md text={o} fmt={item.fmt} inline />
              {r && right && <span class="tag">{sel ? 'Your answer · correct' : 'Correct answer'}</span>}
              {r && !right && sel && <span class="tag">Your answer</span>}
              {r && r.why[i] && <span class="why"><Md text={r.why[i]} fmt={item.fmt} inline /></span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function RevealBlock({ item }: { item: Item }) {
  const r = item.reveal!;
  const v = { correct: ['ok', 'Correct'], incorrect: ['no', 'Incorrect'], revealed: ['rev', 'Revealed before answering · counts as wrong'], unanswered: ['no', 'Not answered'] }[r.verdict];
  return (
    <div class="exp">
      <p class={`verdict ${v[0]}`}>{v[1]}</p>
      <Md text={r.explanation} fmt={item.fmt} />
      <div class="srcs">
        {r.lessonUrl && <a href={r.lessonUrl} target="_blank" rel="noopener">📖 Read lesson</a>}
        {r.sources.map(s => <a href={s.url} target="_blank" rel="noopener noreferrer">Source: {s.label}</a>)}
      </div>
    </div>
  );
}

export function QuestionMeta({ item, n, total, exam }: { item: Item; n: number; total: number; exam: boolean }) {
  const o = OBJ_BY_CODE[item.objective];
  return (
    <div class="chips" style={{ alignItems: 'center', marginBottom: '8px' }}>
      <span class="qno">Q{n}</span>{total > 0 && <span class="small" style={{ marginRight: '6px' }}>of {total}</span>}
      <span class="chip" title={domName(item.domain)}>{item.domain}</span>
      <span class="chip light" title={o?.text}>{objLabel(item.objective)}</span>
      {item.choose > 1 ? <span class="chip blue">Select {item.choose}</span> : item.type && TYPE_LABEL[item.type] && <span class="chip blue">{TYPE_LABEL[item.type]}</span>}
      {!exam && item.difficulty && <span class="chip light">{item.difficulty[0].toUpperCase() + item.difficulty.slice(1)}</span>}
    </div>
  );
}

function Navigator({ items, idx, exam, onGo }: { items: Item[]; idx: number; exam: boolean; onGo: (i: number) => void }) {
  const [f, setF] = useState<'all' | 'unanswered' | 'flagged'>('all');
  const answered = items.filter(i => i.selected.length || i.revealed).length;
  return (
    <div class="navbox">
      <h4>Questions</h4>
      <div class="small">{answered} of {items.length} answered · {items.filter(i => i.flagged).length} flagged</div>
      <div style={{ marginTop: '10px' }}><Seg label="Filter questions" value={f} onChange={setF} options={[['all', 'All'], ['unanswered', 'Unanswered'], ['flagged', 'Flagged']]} /></div>
      <div class="navg">
        {items.map((it, i) => {
          const show = f === 'all' || (f === 'unanswered' ? !it.selected.length && !it.revealed : it.flagged);
          const st = it.reveal && !exam ? (it.reveal.verdict === 'correct' ? 'ok' : it.reveal.verdict === 'revealed' ? 'rev' : 'bad') : it.selected.length ? 'ans' : '';
          return <button class={`${st} ${i === idx ? 'cur' : ''} ${it.flagged ? 'fl' : ''} ${show ? '' : 'dim'}`} onClick={() => onGo(i)}
            aria-label={`Question ${i + 1}${it.selected.length ? ', answered' : ''}${it.flagged ? ', flagged' : ''}`} aria-current={i === idx}>{i + 1}</button>;
        })}
      </div>
      <div class="legend">
        <span><i style={{ background: 'var(--ink)', borderColor: 'var(--ink)' }} />Answered</span>
        {!exam && <><span><i style={{ background: 'var(--g)', borderColor: 'var(--g)' }} />Correct</span><span><i style={{ background: 'var(--r)', borderColor: 'var(--r)' }} />Wrong</span></>}
        <span><i style={{ background: 'var(--a)', borderColor: 'var(--a)', borderRadius: '50%' }} />Flagged</span>
      </div>
    </div>
  );
}

export function Player({ id }: { id: string }) {
  const [data, setData] = useState<SessionData | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [idx, setIdx] = useState(0);
  const [save, setSave] = useState<SaveState>('saved');
  const [modal, setModal] = useState<'' | 'finish' | 'cancel' | 'nav' | 'menu'>('');
  const [remaining, setRemaining] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note] = useState(() => { const n = sessionStorage.getItem(`note:${id}`); sessionStorage.removeItem(`note:${id}`); return n; });
  const queue = useRef<(() => Promise<unknown>)[]>([]);
  const running = useRef(false);
  const active = useRef(0);
  const offset = useRef(0);
  const warned = useRef({ ten: false, one: false });
  const done = useRef(false);
  const finishing = useRef(false);
  useTitle(data?.title || 'Session');

  const goResults = useCallback((auto = false) => { done.current = true; navigate(`/r/${id}${auto ? '?auto=1' : ''}`, true); }, [id]);

  useEffect(() => {
    api<SessionData>(`/sessions/${id}`).then(d => {
      if (d.status === 'completed') return goResults(d.autoSubmitted);
      offset.current = Date.parse(d.serverNow) - Date.now();
      setData(d); setItems(d.items); setIdx(Math.min(d.position, d.items.length - 1));
    }).catch((e: ApiError) => { toast(e.message, 'err'); navigate('/', true); });
  }, [id]);

  // Count active (visible) seconds for "time used" in study mode.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') active.current++; }, 1000);
    return () => clearInterval(t);
  }, []);
  const takeActive = () => { const a = active.current; active.current = 0; return a; };

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    while (queue.current.length && !done.current) {
      setSave('saving');
      try { await queue.current[0](); queue.current.shift(); }
      catch (e) {
        const x = e as ApiError;
        if (x.status === 0) { setSave('offline'); await new Promise(r => setTimeout(r, 3000)); continue; }
        queue.current.shift();
        if (x.status === 409 && x.data?.code === 'finished') { toast(x.message, 'warn', 6000); goResults(true); break; }
        toast(x.message, 'err');
      }
    }
    running.current = false;
    if (!queue.current.length) setSave('saved');
  }, [goResults]);
  const enqueue = useCallback((op: () => Promise<unknown>) => { queue.current.push(op); run(); }, [run]);
  const flush = async () => { while (queue.current.length || running.current) await new Promise(r => setTimeout(r, 100)); };

  const exam = data?.submode === 'exam';
  const item = items[idx];

  const update = (i: number, patch: Partial<Item>) => setItems(list => list.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  const pick = (opt: number) => {
    if (!item || item.revealed) return;
    let sel: number[];
    if (item.choose > 1) {
      if (item.selected.includes(opt)) sel = item.selected.filter(x => x !== opt);
      else if (item.selected.length >= item.choose) { toast(`Choose ${item.choose}. Unselect one first.`, 'warn'); return; }
      else sel = [...item.selected, opt].sort();
    } else sel = item.selected[0] === opt ? [] : [opt];
    update(idx, { selected: sel });
    const pos = item.pos;
    enqueue(() => api(`/sessions/${id}/items/${pos}`, { method: 'PUT', body: { selected: sel, activeSeconds: takeActive() } }));
  };

  const flag = () => {
    if (!item) return;
    const f = !item.flagged;
    update(idx, { flagged: f });
    const pos = item.pos;
    enqueue(() => api(`/sessions/${id}/items/${pos}`, { method: 'PUT', body: { flagged: f, activeSeconds: takeActive() } }));
  };

  const go = (i: number) => {
    if (!data || i < 0 || i >= items.length || i === idx) return;
    setIdx(i); setModal('');
    window.scrollTo({ top: 0 });
    enqueue(() => api(`/sessions/${id}/position`, { method: 'PUT', body: { index: i, activeSeconds: takeActive() } }));
  };

  const reveal = () => {
    if (!item || exam || item.revealed) return;
    const at = idx, pos = item.pos;
    enqueue(async () => {
      const r = await api<Reveal>(`/sessions/${id}/items/${pos}/reveal`, { method: 'POST' });
      update(at, { revealed: true, reveal: r });
    });
  };

  const pause = async () => {
    setBusy(true);
    await flush();
    try { await api(`/sessions/${id}/pause`, { body: { index: idx, activeSeconds: takeActive() } }); toast('Paused. Resume any time from Home.'); navigate('/'); }
    catch (e) { toast((e as ApiError).message, 'err'); } finally { setBusy(false); }
  };

  const finish = useCallback(async (auto = false) => {
    if (done.current || finishing.current) return;
    finishing.current = true;
    setBusy(true);
    await flush();
    try { await api(`/sessions/${id}/finish`, { body: { activeSeconds: takeActive() } }); goResults(auto); }
    catch (e) { finishing.current = false; toast((e as ApiError).message, 'err'); setBusy(false); }
  }, [id, goResults]);

  const cancel = async () => {
    setBusy(true);
    done.current = true;
    try { await api(`/sessions/${id}`, { method: 'DELETE' }); toast('Session cancelled and deleted.'); navigate('/', true); }
    catch (e) { done.current = false; toast((e as ApiError).message, 'err'); setBusy(false); }
  };

  // Exam countdown (server deadline, client clock corrected by the server offset).
  useEffect(() => {
    if (!data?.deadline) return;
    const dl = Date.parse(data.deadline);
    const tick = () => {
      const left = Math.round((dl - (Date.now() + offset.current)) / 1000);
      setRemaining(left);
      if (left <= 600 && left > 60 && !warned.current.ten) { warned.current.ten = true; toast('10 minutes left.', 'warn'); }
      if (left <= 60 && left > 0 && !warned.current.one) { warned.current.one = true; warned.current.ten = true; toast('1 minute left.', 'warn'); }
      if (left <= 0) finish(true);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [data?.deadline, finish]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (modal || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select')) return;
      if (/^[1-8]$/.test(e.key) && item && +e.key <= item.options.length) { e.preventDefault(); pick(+e.key - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); idx === items.length - 1 ? setModal('finish') : go(idx + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1); }
      else if (e.key.toLowerCase() === 'f') flag();
      else if (e.key.toLowerCase() === 's' && !exam) reveal();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => { if (queue.current.length) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, []);

  // Swipe between questions on touch screens.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const onTouchEnd = (e: TouchEvent) => {
    if (!touch.current) return;
    const dx = e.changedTouches[0].clientX - touch.current.x, dy = e.changedTouches[0].clientY - touch.current.y;
    touch.current = null;
    if (Math.abs(dx) > 80 && Math.abs(dy) < 40 && !window.getSelection()?.toString()) go(dx < 0 ? idx + 1 : idx - 1);
  };

  const stats = useMemo(() => ({
    answered: items.filter(i => i.selected.length || i.revealed).length,
    unanswered: items.map((it, i) => (!it.selected.length && !it.revealed ? i : -1)).filter(i => i >= 0),
    flagged: items.map((it, i) => (it.flagged ? i : -1)).filter(i => i >= 0),
  }), [items]);

  if (!data || !item) return <Spinner />;
  const last = idx === items.length - 1;
  const timerCls = remaining == null ? '' : remaining <= 60 ? 'crit' : remaining <= 600 ? 'warn' : '';
  const nav = <Navigator items={items} idx={idx} exam={exam} onGo={go} />;
  const numList = (arr: number[]) => arr.length ? arr.map((i, k) => <>{k ? ', ' : ''}<a href="#" onClick={e => { e.preventDefault(); go(i); }}>{i + 1}</a></>) : 'none';

  return (
    <>
      <div class="qhead">
        <div class="in">
          <div class="row">
            <div style={{ minWidth: 0 }}>
              <div class="ttl">{data.title}</div>
              <div class="meta">
                <span class="count">{stats.answered}/{items.length} answered</span>
                <span class="chip light">{exam ? 'Exam mode' : 'Study mode'}</span>
                <span class={`saved ${save === 'offline' ? 'off' : ''}`} aria-live="polite">{save === 'saved' ? '✓ Saved' : save === 'saving' ? 'Saving…' : 'Offline, will retry'}</span>
              </div>
            </div>
            <div class="btns" style={{ flexWrap: 'nowrap' }}>
              {remaining != null && <span class={`timer ${timerCls}`} role="timer" aria-label={`Time left ${clock(remaining)}`}>{clock(remaining)}</span>}
              <button class="btn quiet sm navtoggle" onClick={() => setModal('nav')} aria-label="Question navigator">☷ <span class="hide-sm">Questions</span></button>
              {!exam && <button class="btn quiet sm hide-sm" disabled={busy} onClick={pause}>Pause</button>}
              <button class="btn warn sm hide-sm" onClick={() => setModal('cancel')}>Cancel</button>
              <button class="btn sm hide-sm" onClick={() => setModal('finish')}>Finish</button>
              <button class="btn quiet sm show-sm" aria-label="More actions" onClick={() => setModal('menu')}>⋯</button>
            </div>
          </div>
        </div>
        <div class="prog" aria-hidden="true"><i style={{ width: `${(100 * stats.answered) / items.length}%` }} /></div>
      </div>

      <div class="wrap">
        {note && <div class="note amber">{note}</div>}
        <div class="pgrid">
          <div>
            <article class="card" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} aria-labelledby="qstem">
              <QuestionMeta item={item} n={idx + 1} total={items.length} exam={exam} />
              {item.case && <div class="case"><b>Case study: {item.case.title}</b><Md text={item.case.text} fmt={item.fmt} /></div>}
              <div id="qstem" class="stem"><Md text={item.stem} fmt={item.fmt} /></div>
              {item.choose > 1 && <p class="multi-note">Choose {item.choose}.</p>}
              <OptionList item={item} onPick={pick} locked={item.revealed} />
              {item.reveal && <RevealBlock item={item} />}
            </article>
            <div class="actbar">
              <button class="btn ghost" disabled={idx === 0} onClick={() => go(idx - 1)} aria-label="Previous question">◀ <span class="hide-sm">Previous</span></button>
              <button class="btn ghost flag" aria-pressed={item.flagged} onClick={flag}>⚑ <span>{item.flagged ? 'Flagged' : 'Flag'}</span></button>
              {!exam && <button class="btn ghost" disabled={item.revealed} onClick={reveal}
                title={!item.selected.length ? 'Showing the answer before you choose counts as wrong' : 'Show the answer and explanation'}>Show answer</button>}
              <span class="sp" />
              {last ? <button class="btn" onClick={() => setModal('finish')}>Finish</button>
                : <button class="btn" onClick={() => go(idx + 1)} aria-label="Next question"><span class="hide-sm">Next</span> ▶</button>}
            </div>
            <p class="kbd-help">Shortcuts: <kbd>1</kbd>–<kbd>5</kbd> choose · <kbd>←</kbd> <kbd>→</kbd> move · <kbd>F</kbd> flag{!exam && <> · <kbd>S</kbd> show answer</>}</p>
          </div>
          <aside>{nav}</aside>
        </div>
      </div>

      {modal === 'nav' && <Modal title="Questions" onClose={() => setModal('')}>{nav}<div class="btns"><button class="btn quiet" onClick={() => setModal('')}>Close</button></div></Modal>}
      {modal === 'menu' && <Modal title="Session" onClose={() => setModal('')}>
        <div style={{ display: 'grid', gap: '8px' }}>
          {!exam && <button class="btn ghost" disabled={busy} onClick={pause}>Pause and leave</button>}
          <button class="btn" onClick={() => setModal('finish')}>Finish and score</button>
          <button class="btn warn" onClick={() => setModal('cancel')}>Cancel session</button>
          <button class="btn quiet" onClick={() => setModal('')}>Close</button>
        </div>
      </Modal>}
      {modal === 'cancel' && <Modal title="Cancel this session?" onClose={() => setModal('')}>
        <p>Your answers will be deleted and it won't appear in your history.</p>
        <div class="btns">
          <button class="btn ghost" data-autofocus onClick={() => setModal('')}>Keep going</button>
          <button class="btn danger" disabled={busy} onClick={cancel}>Delete session</button>
        </div>
      </Modal>}
      {modal === 'finish' && <Modal title="Finish and score?" onClose={() => setModal('')}>
        <div class="facts" style={{ margin: '6px 0 12px' }}>
          <div class="fact"><div class="big">{stats.answered}</div><div>answered</div></div>
          <div class="fact"><div class={`big ${stats.unanswered.length ? 'red' : ''}`}>{stats.unanswered.length}</div><div>unanswered</div></div>
          <div class="fact"><div class="big" style={{ color: 'var(--a)' }}>{stats.flagged.length}</div><div>flagged</div></div>
        </div>
        <p><b>Unanswered:</b> {numList(stats.unanswered)}</p>
        <p><b>Flagged:</b> {numList(stats.flagged)}</p>
        {stats.unanswered.length > 0 && <p class="small">Unanswered questions count as wrong.</p>}
        <div class="btns">
          <button class="btn ghost" data-autofocus onClick={() => setModal('')}>Back to questions</button>
          <button class="btn" disabled={busy} onClick={() => finish(false)}>Finish and score</button>
        </div>
      </Modal>}
    </>
  );
}

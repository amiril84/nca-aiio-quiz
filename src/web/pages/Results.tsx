import { useEffect, useState } from 'preact/hooks';
import { api, ApiError } from '../lib/api';
import { navigate, query } from '../lib/router';
import { domName, fmtDate, fmtDateTime, fmtDuration, LETTERS, objLabel } from '../lib/format';
import { Md, Spinner, toast, useTitle } from '../components/ui';
import { LineChart, PctBar } from '../components/charts';
import { useStarter } from '../components/Starter';
import { OptionList, QuestionMeta, RevealBlock } from './Player';
import type { Item } from './Player';
import { DOMAINS, OBJ_BY_CODE, TARGET_PCT } from '../../shared/taxonomy';

type RItem = Item & { isCorrect: boolean; revealedBeforeAnswer: boolean; lessonUrl: string | null };
interface ResultData {
  session: { id: string; title: string; kind: string; family: string; submode: string; startedAt: string; finishedAt: string; elapsed: number; timeLimit: number | null; autoSubmitted: boolean; correct: number; total: number; pct: number };
  counts: { correct: number; wrong: number; unanswered: number; revealed: number; flagged: number };
  domains: { code: string; n: number; c: number; pct: number }[];
  objectives: { code: string; n: number; c: number; pct: number; also: string[]; lessons: string[] }[];
  weak: ResultData['objectives'];
  items: RItem[];
  retry: { wrong: number; flagged: number; both: number };
  trend: { id: string; pct: number; at: string }[];
}

const lessonName = (u: string) => { const m = u.match(/L(\d+)-(\d+)\.html(#.*)?$/); return m ? `Lesson ${+m[1]}.${m[2]}` : 'Lesson'; };

function ReviewItem({ it, n }: { it: RItem; n: number }) {
  const st = it.isCorrect ? ['ok', 'Correct'] : it.revealedBeforeAnswer ? ['rev', 'Revealed'] : !it.selected.length ? ['no', 'Unanswered'] : ['no', 'Wrong'];
  const plain = it.stem.replace(/[#*_`>\[\]]/g, '').replace(/\s+/g, ' ');
  return (
    <details class="qr">
      <summary><span class={`st ${st[0]}`}>{st[0] === 'ok' ? '✓' : st[0] === 'rev' ? '◐' : '✕'} Q{n} {st[1]}</span><span class="sx">{plain.length > 150 ? plain.slice(0, 150) + '…' : plain}{it.flagged ? ' ⚑' : ''}</span></summary>
      <div class="body">
        <QuestionMeta item={it} n={n} total={0} exam={false} />
        {it.case && <div class="case"><b>Case study: {it.case.title}</b><Md text={it.case.text} fmt={it.fmt} /></div>}
        <div class="stem"><Md text={it.stem} fmt={it.fmt} /></div>
        <OptionList item={it} locked />
        <p class="small">Your answer: <b>{it.selected.length ? it.selected.map(i => LETTERS[i]).join(', ') : '—'}</b> · Correct: <b>{it.reveal!.answer.map(i => LETTERS[i]).join(', ')}</b></p>
        <RevealBlock item={it} />
      </div>
    </details>
  );
}

export function Results({ id }: { id: string }) {
  const [d, setD] = useState<ResultData | null>(null);
  const [tab, setTab] = useState<'wrong' | 'flagged' | 'all'>('wrong');
  const { start, modal, busy } = useStarter();
  const auto = query().get('auto') === '1';
  useTitle(d ? `Results: ${d.session.title}` : 'Results');
  useEffect(() => {
    api<ResultData>(`/sessions/${id}/results`).then(setD).catch((e: ApiError) => {
      if (e.data?.code === 'in_progress') navigate(`/s/${id}`, true); else { toast(e.message, 'err'); navigate('/', true); }
    });
  }, [id]);
  if (!d) return <Spinner />;
  const s = d.session;
  const above = s.pct >= TARGET_PCT;
  const wrongList = d.items.map((it, i) => [it, i] as const).filter(([it]) => !it.isCorrect);
  const flagList = d.items.map((it, i) => [it, i] as const).filter(([it]) => it.flagged);
  const list = tab === 'wrong' ? wrongList : tab === 'flagged' ? flagList : d.items.map((it, i) => [it, i] as const);
  const thisIdx = d.trend.findIndex(t => t.id === s.id);

  return (
    <div class="wrap">
      <p class="kick" style={{ marginTop: '26px' }}>{s.kind === 'drill' ? 'Drill' : s.kind === 'retry' ? 'Retry' : 'Mock exam'} · {s.submode === 'exam' ? 'Exam mode' : 'Study mode'} · results</p>
      <h1>{s.title}</h1>
      {(auto || s.autoSubmitted) && <div class="note amber">Time's up. Your exam was submitted automatically.</div>}
      <section class="hero">
        <div>
          <div class={`score ${above ? '' : 'lo'}`}>{s.pct}<span>%</span></div>
          <p style={{ fontSize: '18px', margin: '6px 0' }}><b>{s.correct} / {s.total}</b> correct<br /><span class={`status ${above ? 'ok' : 'weak'}`}>{above ? 'Above' : 'Below'} the {TARGET_PCT}% target</span></p>
          <p class="small">NVIDIA does not publish the real pass mark; {TARGET_PCT}% is a practice target.</p>
        </div>
        <div class="facts" style={{ margin: 0 }}>
          <div class="fact"><div class="big">{d.counts.correct}</div><div>correct</div></div>
          <div class="fact"><div class="big red">{d.counts.wrong}</div><div>wrong</div></div>
          <div class="fact"><div class="big red">{d.counts.unanswered}</div><div>unanswered</div></div>
          {s.submode === 'study' && <div class="fact"><div class="big" style={{ color: 'var(--a)' }}>{d.counts.revealed}</div><div>revealed before answering</div></div>}
          <div class="fact"><div class="big" style={{ color: 'var(--a)' }}>{d.counts.flagged}</div><div>flagged</div></div>
          <div class="fact"><div class="big" style={{ fontSize: '24px' }}>{fmtDuration(s.elapsed)}</div><div>time used{s.timeLimit ? ` of ${Math.round(s.timeLimit / 60)} min` : ''}</div></div>
        </div>
      </section>
      <p class="small">Finished {fmtDateTime(s.finishedAt)}</p>

      <div class="btns" style={{ margin: '14px 0' }}>
        <button class="btn" disabled={!d.retry.wrong || busy} onClick={() => start({ kind: 'retry', retry: { sessionId: s.id, type: 'wrong' } })}>Retry wrong only ({d.retry.wrong})</button>
        <button class="btn ghost" disabled={!d.retry.flagged || busy} onClick={() => start({ kind: 'retry', retry: { sessionId: s.id, type: 'flagged' } })}>Retry flagged only ({d.retry.flagged})</button>
        <button class="btn ghost" disabled={!d.retry.both || busy} onClick={() => start({ kind: 'retry', retry: { sessionId: s.id, type: 'both' } })}>Retry wrong + flagged ({d.retry.both})</button>
      </div>

      <div class="two">
        <section>
          <h2>By topic</h2>
          <div class="dbar">{d.domains.map(x => <PctBar label={`${x.code} · ${domName(x.code)}`} c={x.c} n={x.n} />)}</div>
          <h2>Weak in this session</h2>
          {d.weak.length ? <div class="weak">
            {d.weak.map(o => (
              <div class="wk">
                <div class="h"><span>{objLabel(o.code)}</span><span style={{ color: 'var(--r)' }}>{o.c}/{o.n} · {o.pct}%</span></div>
                <div class="small">{OBJ_BY_CODE[o.code]?.text}</div>
                {o.lessons.length > 0 && <ul>{o.lessons.map(l => <li><a href={l} target="_blank" rel="noopener">{lessonName(l)}</a></li>)}</ul>}
              </div>
            ))}
            <div><a class="btn green" href={`/drill?objectives=${d.weak.map(o => o.code).join(',')}`}>Practise weak objectives</a></div>
          </div> : <p class="muted">No objective below {TARGET_PCT}% in this session. 🎉</p>}
        </section>
        <section>
          <h2>By sub-topic</h2>
          <div class="scroll">
            <table class="t">
              <thead><tr><th>Objective</th><th class="n" style={{ textAlign: 'right' }}>Score</th></tr></thead>
              <tbody>
                {DOMAINS.filter(dm => d.objectives.some(o => o.code.startsWith(dm.code))).map(dm => <>
                  <tr class="grp"><td colSpan={2}>{dm.number}. {dm.name}</td></tr>
                  {d.objectives.filter(o => o.code.startsWith(dm.code + '-')).map(o => (
                    <tr>
                      <td><b>{OBJ_BY_CODE[o.code].number}</b> {OBJ_BY_CODE[o.code].short}
                        {o.also.length > 0 && <div class="chips" style={{ marginTop: '4px' }}>{o.also.map(a => <span class="chip light">also tests {OBJ_BY_CODE[a]?.number ?? a}</span>)}</div>}</td>
                      <td class={`n ${o.pct < TARGET_PCT ? 'lo' : ''}`}>{o.c}/{o.n} · {o.pct}%</td>
                    </tr>
                  ))}
                </>)}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {d.trend.length > 1 && <section>
        <div class="section-head"><h2>Your trend</h2><a href="/progress">Open My Progress →</a></div>
        <div class="panel">
          <LineChart title={`Last ${d.trend.length} ${s.family === 'mock' ? 'mock exam' : 'drill'} scores`} labels={d.trend.map(t => fmtDate(t.at).replace(/ \d{4}$/, ''))}
            series={[{ name: 'Score', color: 'var(--g)', points: d.trend.map(t => t.pct), highlight: thisIdx }]} />
          <p class="small">Last {d.trend.length} {s.family === 'mock' ? 'mock exam' : 'drill and retry'} scores. The ringed point is this session.</p>
        </div>
      </section>}

      <section>
        <h2>Review questions</h2>
        <div class="seg" role="tablist" aria-label="Which questions">
          {([['wrong', `Wrong (${wrongList.length})`], ['flagged', `Flagged (${flagList.length})`], ['all', `All (${d.items.length})`]] as const).map(([k, l]) =>
            <button role="tab" aria-selected={tab === k} class={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
        </div>
        <div style={{ marginTop: '10px' }}>
          {list.length ? list.map(([it, i]) => <ReviewItem key={it.qid + i} it={it} n={i + 1} />) : <p class="muted">Nothing here.</p>}
        </div>
      </section>
      <div class="btns" style={{ marginTop: '26px' }}><a class="btn ghost" href="/">Back to Home</a><a class="btn ghost" href="/progress">My Progress</a></div>
      {modal}
    </div>
  );
}

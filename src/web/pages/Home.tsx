import { useEffect, useState } from 'preact/hooks';
import type { Me } from '../main';
import { api } from '../lib/api';
import { fmtDate, objLabel, plural } from '../lib/format';
import { MockStartDialog, useStarter } from '../components/Starter';
import { Spinner, useTitle } from '../components/ui';
import { DOMAINS, TARGET_PCT } from '../../shared/taxonomy';

interface Catalog {
  mockSets: { id: string; title: string; description: string; origin: string; n: number; split: Record<string, number>; minutes: number; score: Score | null }[];
  randomMock: { pool: Record<string, number>; score: Score | null };
  drill: Record<string, { total: number; notAnswered: number; prevWrong: number }>;
  inProgress: { id: string; kind: string; setId: string | null; title: string; submode: string; answered: number; total: number; position: number; deadline: string | null }[];
  summary: { last: { id: string; title: string; pct: number; at: string } | null; weakest: { code: string; pct: number; n: number }[]; sessions: number };
}
interface Score { last: { pct: number; at: string; submode: string }; best: number; attempts: number }

function ScoreLine({ s }: { s: Score | null }) {
  if (!s) return <div class="stat"><span>Not attempted yet</span></div>;
  return <div class="stat">
    <span>Last <b class={s.last.pct < TARGET_PCT ? 'muted' : ''}>{s.last.pct}%</b> · {fmtDate(s.last.at)}</span>
    <span>Best <b>{s.best}%</b></span>
    <span>{plural(s.attempts, 'attempt')}</span>
  </div>;
}

function Left({ deadline }: { deadline: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((Date.parse(deadline) - now) / 1000));
  return <span class="chip red">⏱ {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')} left</span>;
}

export function Home({ me }: { me: Me }) {
  useTitle('Home');
  const [cat, setCat] = useState<Catalog | null>(null);
  const [dialog, setDialog] = useState<{ title: string; n: number; payload: any } | null>(null);
  const { start, modal } = useStarter();
  useEffect(() => { api<Catalog>('/catalog').then(setCat); }, []);
  if (!cat) return <Spinner />;
  const inprog = (kind: string, setId?: string) => cat.inProgress.find(p => p.kind === kind && (!setId || p.setId === setId));
  const drillTotal = Object.values(cat.drill).reduce((s, x) => s + x.total, 0);
  const poolTotal = Object.values(cat.randomMock.pool).reduce((s, x) => s + x, 0);
  const first = me.name.split(' ')[0];

  return (
    <div class="wrap">
      <section class="hero-home">
        <p class="kick">NVIDIA-Certified Associate · AI Infrastructure and Operations</p>
        <h1>Hi {first}, ready to practise?</h1>
        <div class="facts">
          <div class="fact"><div class="big">50</div><div>questions on the real exam</div></div>
          <div class="fact"><div class="big">60</div><div>minutes</div></div>
          <div class="fact"><div class="big">{TARGET_PCT}%</div><div>practice target</div></div>
          <div class="fact"><div class="big">3</div><div>domains: {DOMAINS.map(d => `${d.code} ${d.weight}%`).join(' · ')}</div></div>
        </div>
      </section>

      {cat.inProgress.length > 0 && <section aria-labelledby="ip">
        <h2 id="ip">In progress</h2>
        <div class="strip">
          {cat.inProgress.map(p => (
            <div class="resume">
              <p><b>{p.title}</b> <span class="chip light">{p.submode === 'exam' ? 'Exam mode' : 'Study'}</span>{' '}
                {p.deadline && <Left deadline={p.deadline} />}<br />
                <span class="small">{p.answered}/{p.total} answered · on question {p.position}</span></p>
              <a class="btn" href={`/s/${p.id}`}>Resume</a>
            </div>
          ))}
        </div>
      </section>}

      <section aria-labelledby="mock">
        <div class="section-head"><h2 id="mock">Mock Exams</h2><span class="small">Study mode (untimed) or exam mode (72 s per question)</span></div>
        <div class="grid-cards">
          <div class="qcard feature">
            <div class="chips"><span class="chip">Random</span><span class="chip light">19 / 20 / 11</span></div>
            <h3>Random Mock</h3>
            <p class="desc">A fresh 50-question exam drawn from all {poolTotal} mock questions in the exam's domain weights. Questions you haven't seen come first.</p>
            <ScoreLine s={cat.randomMock.score} />
            <div class="btns">
              {inprog('random_mock') ? <a class="btn ghost" href={`/s/${inprog('random_mock')!.id}`}>Resume</a> : null}
              <button class="btn" onClick={() => setDialog({ title: 'Random Mock', n: 50, payload: { kind: 'random_mock' } })}>Start</button>
            </div>
          </div>
          {cat.mockSets.map(s => (
            <div class="qcard">
              <div class="chips"><span class="chip light">{s.n} questions</span><span class="chip light">{s.minutes} min</span>{s.origin === 'upload' && <span class="chip blue">New</span>}</div>
              <h3>{s.title}</h3>
              <p class="desc">{s.description || `${s.split.EAK} EAK · ${s.split.INF} INF · ${s.split.OPS} OPS`}</p>
              <ScoreLine s={s.score} />
              <div class="btns">
                {inprog('mock', s.id) ? <a class="btn ghost" href={`/s/${inprog('mock', s.id)!.id}`}>Resume</a> : null}
                <button class="btn" onClick={() => setDialog({ title: s.title, n: s.n, payload: { kind: 'mock', setId: s.id } })}>Start</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="drill">
        <div class="section-head"><h2 id="drill">Drill</h2><span class="small">Always untimed study mode</span></div>
        <div class="qcard feature" style={{ maxWidth: '760px' }}>
          <h3>Build a drill</h3>
          <p class="desc">Pick domains or specific objectives, how many questions, and whether to focus on questions you haven't answered or got wrong. {drillTotal} drill questions available.</p>
          <div class="btns"><a class="btn" href="/drill">Set up a drill</a>
            {cat.summary.weakest.length > 0 && <a class="btn ghost" href={`/drill?objectives=${cat.summary.weakest.map(w => w.code).join(',')}`}>Practise my weak objectives</a>}
          </div>
        </div>
      </section>

      <section aria-labelledby="prog">
        <div class="section-head"><h2 id="prog">My Progress</h2><a href="/progress">See all →</a></div>
        {cat.summary.last ? <div class="two">
          <div class="panel">
            <p class="small" style={{ margin: 0 }}>Last result</p>
            <p style={{ margin: '4px 0' }}><a href={`/r/${cat.summary.last.id}`}><b>{cat.summary.last.title}</b></a></p>
            <div class={`score ${cat.summary.last.pct < TARGET_PCT ? 'lo' : ''}`} style={{ fontSize: '56px' }}>{cat.summary.last.pct}<span>%</span></div>
            <p class="small">{fmtDate(cat.summary.last.at)}</p>
          </div>
          <div class="panel">
            <p class="small" style={{ margin: '0 0 8px' }}>Weakest objectives (last {plural(cat.summary.sessions, 'session')})</p>
            {cat.summary.weakest.length ? <ul style={{ margin: 0, paddingLeft: '18px' }}>
              {cat.summary.weakest.map(w => <li><b>{objLabel(w.code)}</b> · <span style={{ color: 'var(--r)', fontWeight: 600 }}>{w.pct}%</span> <span class="small">({w.n} answered)</span></li>)}
            </ul> : <p class="small">No weak objectives yet. An objective is weak when it is below {TARGET_PCT}% with at least 3 answers.</p>}
          </div>
        </div> : <p class="muted">Finish your first session to see your scores and weak areas here.</p>}
      </section>

      {dialog && <MockStartDialog title={dialog.title} n={dialog.n} onClose={() => setDialog(null)}
        onStart={submode => { const p = { ...dialog.payload, submode }; setDialog(null); start(p); }} />}
      {modal}
    </div>
  );
}

import { useEffect, useState } from 'preact/hooks';
import { api } from '../lib/api';
import { navigate } from '../lib/router';
import { fmtDate, fmtDuration, objLabel } from '../lib/format';
import { LineChart, Sparkline } from '../components/charts';
import { Seg, Spinner, useTitle } from '../components/ui';
import { DOMAINS, OBJ_BY_CODE, TARGET_PCT, WEAK_MIN_ANSWERED } from '../../shared/taxonomy';

interface ObjRow { code: string; n: number; c: number; pct: number | null; allPct: number | null; allN: number; delta: number | null; spark: number[]; status: 'weak' | 'ok' | 'nodata' }
interface ProgressData {
  scoreTrend: { id: string; at: string; pct: number; family: string; submode: string; title: string }[];
  domainTrend: ({ id: string; at: string } & Record<string, number | null>)[];
  objectives: ObjRow[];
  weakest: ObjRow[];
  coverage: { byKey: Record<string, { seen: number; total: number }>; pools: Record<string, { seen: number; total: number }> };
  history: { id: string; title: string; kind: string; family: string; submode: string; at: string; pct: number; correct: number; total: number; elapsed: number; auto: boolean }[];
  totalSessions: number;
}

const STATUS_LABEL = { weak: 'Weak', ok: 'OK', nodata: 'Not enough data' };

export function ProgressView({ userId }: { userId?: string }) {
  const [mode, setMode] = useState<'all' | 'mock' | 'drill'>('all');
  const [submode, setSub] = useState<'all' | 'study' | 'exam'>('all');
  const [range, setRange] = useState<'5' | '10' | 'all'>('10');
  const [d, setD] = useState<ProgressData | null>(null);
  useEffect(() => {
    setD(null);
    api<ProgressData>(`/progress?mode=${mode}&submode=${submode}&range=${range}${userId ? `&user=${userId}` : ''}`).then(setD);
  }, [mode, submode, range, userId]);

  const labels = (d?.scoreTrend || []).map(t => fmtDate(t.at).replace(/ \d{4}$/, ''));
  return (
    <div>
      <div class="toolbar" style={{ gap: '10px 16px' }}>
        <Seg label="Mode" value={mode} onChange={setMode} options={[['all', 'All'], ['mock', 'Mock'], ['drill', 'Drill']]} />
        {mode !== 'drill' && <Seg label="Mock sub-mode" value={submode} onChange={setSub} options={[['all', 'Study + Exam'], ['study', 'Study'], ['exam', 'Exam']]} />}
        <Seg label="Range" value={range} onChange={setRange} options={[['5', 'Last 5'], ['10', 'Last 10'], ['all', 'All']]} />
      </div>
      {!d ? <Spinner /> : !d.history.length ? <p class="empty">No finished sessions match these filters yet.</p> : <>
        {d.weakest.length > 0 && <div class="tip">
          <b>Weakest objectives:</b>{' '}
          {d.weakest.map((o, i) => <>{i ? ' · ' : ''}<b>{objLabel(o.code)}</b> <span style={{ color: 'var(--r)' }}>{o.pct}%</span></>)}
          {!userId && <div style={{ marginTop: '10px' }}><a class="btn green sm" href={`/drill?objectives=${d.weakest.map(o => o.code).join(',')}`}>Practise these</a></div>}
        </div>}
        <div class="two">
          <section>
            <h2>Score trend</h2>
            <div class="panel"><LineChart title="Score per session" labels={labels} series={[{ name: 'Score', color: 'var(--g)', points: d.scoreTrend.map(t => t.pct) }]} /></div>
          </section>
          <section>
            <h2>Topic trend</h2>
            <div class="panel">
              <LineChart title="Accuracy per domain per session" labels={labels} series={DOMAINS.map(dm => ({ name: dm.code, color: dm.color, points: d.domainTrend.map(t => t[dm.code] as number | null) }))} />
              <div class="legend-row">{DOMAINS.map(dm => <span><span class="dot" style={{ background: dm.color }} /> {dm.code} · {dm.name}</span>)}</div>
            </div>
          </section>
        </div>

        <h2>Sub-topics</h2>
        <p class="small">Weak = below {TARGET_PCT}% with at least {WEAK_MIN_ANSWERED} questions answered in the selected range. Change = versus the previous {range === 'all' ? 'range' : `${range} sessions`}.</p>
        <div class="scroll">
          <table class="t">
            <thead><tr><th>Objective</th><th>Status</th><th class="n" style={{ textAlign: 'right' }}>In range</th><th class="n" style={{ textAlign: 'right' }}>All time</th><th class="n" style={{ textAlign: 'right' }}>Change</th><th>Trend</th></tr></thead>
            <tbody>{d.objectives.map(o => (
              <tr>
                <td><b>{OBJ_BY_CODE[o.code].number}</b> {OBJ_BY_CODE[o.code].short}<div class="small">{o.code.split('-')[0]}</div></td>
                <td><span class={`status ${o.status}`}>{STATUS_LABEL[o.status]}</span></td>
                <td class={`n ${o.status === 'weak' ? 'lo' : ''}`}>{o.n ? `${o.pct}% · ${o.c}/${o.n}` : '—'}</td>
                <td class="n">{o.allN ? `${o.allPct}%` : '—'}</td>
                <td class="n">{o.delta == null ? '—' : <span class={`delta ${o.delta > 0 ? 'up' : o.delta < 0 ? 'down' : ''}`}>{o.delta > 0 ? '▲' : o.delta < 0 ? '▼' : '='} {Math.abs(o.delta)}</span>}</td>
                <td><Sparkline points={o.spark} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>

        <h2>Coverage</h2>
        <div class="two">
          <div class="panel">
            {(['mock', 'drill'] as const).map(k => {
              const p = d.coverage.pools[k];
              return <div style={{ margin: '6px 0 12px' }}><div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{k === 'mock' ? 'Mock pool' : 'Drill pool'}</b><span class="small">{p.seen}/{p.total} seen</span></div>
                <div class="mini-bar"><i style={{ width: `${p.total ? (100 * p.seen) / p.total : 0}%` }} /></div></div>;
            })}
            {DOMAINS.map(dm => { const c = d.coverage.byKey[dm.code] || { seen: 0, total: 0 };
              return <div style={{ margin: '6px 0 12px' }}><div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{dm.code} · {dm.name}</span><span class="small">{c.seen}/{c.total}</span></div>
                <div class="mini-bar"><i style={{ width: `${c.total ? (100 * c.seen) / c.total : 0}%`, background: dm.color }} /></div></div>; })}
          </div>
          <div class="panel">
            <p class="small" style={{ marginTop: 0 }}>Questions seen per objective</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: '8px 14px' }}>
              {Object.values(OBJ_BY_CODE).map(o => { const c = d.coverage.byKey[o.code] || { seen: 0, total: 0 };
                return <div title={o.text}><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13.5px' }}><b>{o.number}</b><span class="small">{c.seen}/{c.total}</span></div>
                  <div class="mini-bar"><i style={{ width: `${c.total ? (100 * c.seen) / c.total : 0}%` }} /></div></div>; })}
            </div>
          </div>
        </div>

        <h2>History</h2>
        <div class="scroll">
          <table class="t">
            <thead><tr><th>Date</th><th>Session</th><th>Mode</th><th class="n" style={{ textAlign: 'right' }}>Score</th><th class="n" style={{ textAlign: 'right' }}>Time</th></tr></thead>
            <tbody>{d.history.map(h => (
              <tr class="click" onClick={() => navigate(`/r/${h.id}`)}>
                <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(h.at)}</td>
                <td><a href={`/r/${h.id}`}>{h.title}</a> {h.kind === 'retry' && <span class="chip amber">Retry</span>}</td>
                <td>{h.family === 'mock' ? 'Mock' : 'Drill'} · {h.submode === 'exam' ? 'Exam' : 'Study'}{h.auto ? ' · auto' : ''}</td>
                <td class={`n ${h.pct < TARGET_PCT ? 'lo' : ''}`}>{h.pct}% · {h.correct}/{h.total}</td>
                <td class="n">{fmtDuration(h.elapsed)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </>}
    </div>
  );
}

export function Progress() {
  useTitle('My Progress');
  return <div class="wrap">
    <p class="kick" style={{ marginTop: '26px' }}>Weak-area trends across your sessions</p>
    <h1>My Progress</h1>
    <ProgressView />
  </div>;
}

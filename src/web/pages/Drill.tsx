import { useEffect, useMemo, useState } from 'preact/hooks';
import { api } from '../lib/api';
import { query } from '../lib/router';
import { useStarter } from '../components/Starter';
import { Seg, Spinner, useTitle } from '../components/ui';
import { DOMAINS, OBJECTIVES } from '../../shared/taxonomy';

type Counts = Record<string, { total: number; notAnswered: number; prevWrong: number }>;
type Filter = 'all' | 'not_answered' | 'prev_wrong';
type Count = '10' | '20' | 'all';

export function DrillSetup() {
  useTitle('Drill');
  const [counts, setCounts] = useState<Counts | null>(null);
  const pre = (query().get('objectives') || '').split(',').filter(c => OBJECTIVES.some(o => o.code === c));
  const [domains, setDomains] = useState<string[]>(pre.length ? [...new Set(pre.map(c => c.split('-')[0]))] : DOMAINS.map(d => d.code));
  const [objs, setObjs] = useState<string[]>(pre);
  const [narrow, setNarrow] = useState(pre.length > 0);
  const [count, setCount] = useState<Count>('10');
  const [filter, setFilter] = useState<Filter>('all');
  const { start, modal, busy } = useStarter();
  useEffect(() => { api('/catalog').then(c => setCounts(c.drill)); }, []);

  const key = filter === 'all' ? 'total' : filter === 'not_answered' ? 'notAnswered' : 'prevWrong';
  const matching = useMemo(() => {
    if (!counts) return 0;
    return OBJECTIVES.filter(o => domains.includes(o.domain) && (!narrow || !objs.length || objs.includes(o.code)))
      .reduce((s, o) => s + (counts[o.code]?.[key] ?? 0), 0);
  }, [counts, domains, objs, narrow, key]);
  if (!counts) return <Spinner />;
  const want = count === 'all' ? matching : Math.min(+count, matching);
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]);

  return (
    <div class="wrap">
      <p class="kick" style={{ marginTop: '26px' }}>Drill · untimed study mode</p>
      <h1>Set up a drill</h1>
      <p class="lead">Focus on the areas you need. You can flag, pause, show answers and move freely between questions.</p>

      <div class="step"><b>1</b><h3>Domains</h3></div>
      <div class="choice-grid">
        {DOMAINS.map(d => {
          const n = OBJECTIVES.filter(o => o.domain === d.code).reduce((s, o) => s + (counts[o.code]?.[key] ?? 0), 0);
          return <label class={`check ${domains.includes(d.code) ? 'on' : ''}`}>
            <input type="checkbox" checked={domains.includes(d.code)} onChange={() => { const nd = toggle(domains, d.code); setDomains(nd); setObjs(objs.filter(o => nd.includes(o.split('-')[0]))); }} />
            <span class="t"><b>{d.code}</b> · {d.name}</span><span class="n">{n} q</span>
          </label>;
        })}
      </div>

      <div class="step"><b>2</b><h3>Objectives <span class="small" style={{ fontWeight: 400 }}>(optional)</span></h3></div>
      <label class="check" style={{ maxWidth: '520px' }}>
        <input type="checkbox" checked={narrow} onChange={() => setNarrow(!narrow)} />
        <span class="t">Narrow to specific objectives</span>
      </label>
      {narrow && DOMAINS.filter(d => domains.includes(d.code)).map(d => (
        <div>
          <h4 style={{ margin: '16px 0 8px' }}>{d.number}. {d.name}</h4>
          <div class="choice-grid">
            {OBJECTIVES.filter(o => o.domain === d.code).map(o => (
              <label class={`check ${objs.includes(o.code) ? 'on' : ''}`} title={o.text}>
                <input type="checkbox" checked={objs.includes(o.code)} onChange={() => setObjs(toggle(objs, o.code))} />
                <span class="t"><b>{o.number}</b> {o.short}</span><span class="n">{counts[o.code]?.[key] ?? 0} q</span>
              </label>
            ))}
          </div>
        </div>
      ))}

      <div class="step"><b>3</b><h3>How many questions</h3></div>
      <Seg label="Number of questions" value={count} onChange={setCount} options={[['10', '10'], ['20', '20'], ['all', 'All available']]} />

      <div class="step"><b>4</b><h3>Which questions</h3></div>
      <Seg label="Question filter" value={filter} onChange={setFilter} options={[['all', 'All questions'], ['not_answered', 'Not answered yet'], ['prev_wrong', 'Previously wrong']]} />

      <div class="panel" style={{ marginTop: '26px', display: 'flex', gap: '12px 20px', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div aria-live="polite">
          <b style={{ fontSize: '20px' }}>{matching}</b> matching question{matching === 1 ? '' : 's'}
          {matching > 0 && count !== 'all' && matching < +count && <div class="small">Only {matching} match, so the drill will have {matching}.</div>}
          {matching === 0 && <div class="small">Nothing matches. Choose more domains or objectives, or another filter.</div>}
        </div>
        <button class="btn" disabled={!matching || !domains.length || busy}
          onClick={() => start({ kind: 'drill', drill: { domains, objectives: narrow ? objs : [], count, filter } })}>
          Start drill · {want} question{want === 1 ? '' : 's'}
        </button>
      </div>
      {modal}
    </div>
  );
}

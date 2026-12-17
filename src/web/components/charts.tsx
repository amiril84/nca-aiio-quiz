import { TARGET_PCT } from '../../shared/taxonomy';

export interface Series { name: string; color: string; points: (number | null)[]; highlight?: number }

/** Simple responsive line chart, 0–100 %, with the 70 % target line. */
export function LineChart({ series, labels, height = 200, title }: { series: Series[]; labels: string[]; height?: number; title: string }) {
  const W = 640, H = height, L = 34, R = 10, T = 10, B = 26;
  const n = Math.max(labels.length, 1);
  const x = (i: number) => (n === 1 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (n - 1));
  const y = (v: number) => T + ((100 - v) * (H - T - B)) / 100;
  const step = Math.ceil(n / 8);
  return (
    <svg class="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
      {[0, 25, 50, 75, 100].map(v => <g><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" /><text x={L - 6} y={y(v) + 4} text-anchor="end">{v}</text></g>)}
      <line x1={L} x2={W - R} y1={y(TARGET_PCT)} y2={y(TARGET_PCT)} stroke="var(--ink)" stroke-dasharray="5 4" opacity=".55" />
      <text x={W - R} y={y(TARGET_PCT) - 4} text-anchor="end">target {TARGET_PCT}%</text>
      {labels.map((l, i) => (i % step === 0 || i === n - 1) && <text x={x(i)} y={H - 6} text-anchor="middle">{l}</text>)}
      {series.map(s => {
        const pts = s.points.map((v, i) => (v == null ? null : [x(i), y(v)] as const));
        let d = '', pen = false;
        pts.forEach(p => { if (!p) { pen = false; return; } d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)} `; pen = true; });
        return <g>
          <path d={d} fill="none" stroke={s.color} stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
          {pts.map((p, i) => p && <circle cx={p[0]} cy={p[1]} r={i === s.highlight ? 6 : 3.5} fill={i === s.highlight ? 'var(--bg)' : s.color} stroke={s.color} stroke-width={i === s.highlight ? 3 : 0}><title>{`${s.name}: ${s.points[i]}%`}</title></circle>)}
        </g>;
      })}
    </svg>
  );
}

export function Sparkline({ points, width = 90, height = 26 }: { points: number[]; width?: number; height?: number }) {
  if (points.length < 2) return <span class="small">{points.length ? `${points[0]}%` : '—'}</span>;
  const x = (i: number) => 2 + (i * (width - 4)) / (points.length - 1);
  const y = (v: number) => 2 + ((100 - v) * (height - 4)) / 100;
  const last = points[points.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-label={`Trend ${points.join(', ')}%`} role="img">
      <line x1="0" x2={width} y1={y(TARGET_PCT)} y2={y(TARGET_PCT)} stroke="var(--line)" stroke-dasharray="3 3" />
      <polyline points={points.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke={last < TARGET_PCT ? 'var(--r)' : 'var(--g)'} stroke-width="2" />
      <circle cx={x(points.length - 1)} cy={y(last)} r="2.5" fill={last < TARGET_PCT ? 'var(--r)' : 'var(--g)'} />
    </svg>
  );
}

export function PctBar({ label, c, n, sub }: { label: string; c: number; n: number; sub?: string }) {
  const p = n ? Math.round((100 * c) / n) : 0;
  return <>
    <span>{label}{sub && <div class="small">{sub}</div>}</span>
    <div class="bar" role="img" aria-label={`${p}%`}><i class={p < TARGET_PCT ? 'lo' : ''} style={{ width: `${p}%` }} /><span class="tgt" style={{ left: `${TARGET_PCT}%` }} /></div>
    <span class="v">{c}/{n} · {p}%</span>
  </>;
}

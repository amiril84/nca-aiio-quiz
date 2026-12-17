import { OBJ_BY_CODE, DOMAIN_BY_CODE } from '../../shared/taxonomy';

export const fmtDate = (iso?: string | null) => iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
export const fmtDateTime = (iso?: string | null) => iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export function fmtDuration(s?: number | null) {
  if (s == null) return '—';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}h ${m}m` : m ? `${m}m ${String(sec).padStart(2, '0')}s` : `${sec}s`;
}
export const clock = (s: number) => { s = Math.max(0, Math.floor(s)); const m = Math.floor(s / 60); return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
export const objLabel = (code: string) => { const o = OBJ_BY_CODE[code]; return o ? `${o.number} ${o.short}` : code; };
export const domName = (code: string) => DOMAIN_BY_CODE[code]?.name ?? code;
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const fmtInvite = (c: string) => c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
export const LETTERS = 'ABCDEFGH';

import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { render } from '../lib/md';

export function Md({ text, fmt = 'md', inline = false, class: cls = '' }: { text: string; fmt?: string; inline?: boolean; class?: string }) {
  const Tag = inline ? 'span' : 'div';
  return <Tag class={`md ${cls}`} dangerouslySetInnerHTML={{ __html: render(text, fmt, inline) }} />;
}

export const Spinner = () => <div class="spin" role="status" aria-label="Loading" />;

export function Modal({ title, onClose, children, labelledBy = 'modal-title' }: { title: string; onClose?: () => void; children: ComponentChildren; labelledBy?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current!;
    (el.querySelector('[data-autofocus]') as HTMLElement || el.querySelector('button, a, input, select, textarea') as HTMLElement)?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) { e.stopPropagation(); onClose(); }
      if (e.key === 'Tab') {
        const f = [...el.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input, select, textarea')];
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener('keydown', key, true);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key, true); document.body.style.overflow = ''; prev?.focus?.(); };
  }, []);
  return (
    <div class="backdrop" onClick={e => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby={labelledBy} ref={ref}>
        <h3 id={labelledBy}>{title}</h3>
        {children}
      </div>
    </div>
  );
}

type Toast = { id: number; text: string; kind: '' | 'warn' | 'err' };
let toasts: Toast[] = [];
const subs = new Set<(t: Toast[]) => void>();
export function toast(text: string, kind: Toast['kind'] = '', ms = 4000) {
  const t = { id: Math.random(), text, kind };
  toasts = [...toasts, t]; subs.forEach(f => f(toasts));
  setTimeout(() => { toasts = toasts.filter(x => x !== t); subs.forEach(f => f(toasts)); }, ms);
}
export function Toasts() {
  const [list, set] = useState<Toast[]>([]);
  useEffect(() => { subs.add(set); return () => { subs.delete(set); }; }, []);
  return <div class="toasts" aria-live="polite">{list.map(t => <div key={t.id} class={`toast ${t.kind}`}>{t.text}</div>)}</div>;
}

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  }
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return <div class="seg" role="group" aria-label={label}>
    {options.map(([v, l]) => <button type="button" class={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}
  </div>;
}

export function useTitle(t: string) { useEffect(() => { document.title = t ? `${t} · NCA-AIIO Quiz` : 'NCA-AIIO Quiz'; }, [t]); }

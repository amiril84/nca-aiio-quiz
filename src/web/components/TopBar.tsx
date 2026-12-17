import { useEffect, useState } from 'preact/hooks';
import type { Me } from '../main';
import { api } from '../lib/api';

type Theme = 'system' | 'light' | 'dark';
export function getTheme(): Theme { const t = localStorage.getItem('theme'); return t === 'light' || t === 'dark' ? t : 'system'; }
export function setTheme(t: Theme) {
  if (t === 'system') { localStorage.removeItem('theme'); delete document.documentElement.dataset.theme; }
  else { localStorage.setItem('theme', t); document.documentElement.dataset.theme = t; }
}

export function TopBar({ me, path }: { me: Me; path: string }) {
  const [menu, setMenu] = useState(false);
  const [acct, setAcct] = useState(false);
  const [theme, setT] = useState<Theme>(getTheme());
  useEffect(() => { setMenu(false); setAcct(false); }, [path]);
  useEffect(() => {
    if (!acct) return;
    const close = (e: Event) => { if (!(e.target as Element).closest('.acct')) setAcct(false); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [acct]);
  const cycle = () => { const n: Theme = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system'; setTheme(n); setT(n); };
  const on = (p: string) => (p === '/' ? path === '/' : path.startsWith(p)) ? 'on' : '';
  return (
    <header class="topbar">
      <div class="in" style={{ position: 'relative' }}>
        <a class="brand" href="/"><i aria-hidden="true" />NCA-AIIO Quiz</a>
        <nav class={`nav-links ${menu ? 'open' : ''}`} aria-label="Main">
          <a href="/" class={on('/')}>Home</a>
          <a href="/drill" class={on('/drill')}>Drill</a>
          <a href="/progress" class={on('/progress')}>My Progress</a>
          {me.role === 'admin' && <a href="/admin/invitations" class={on('/admin')}>Admin</a>}
        </nav>
        <div class="btns" style={{ flexWrap: 'nowrap' }}>
          <button class="btn quiet icon" onClick={cycle} title={`Theme: ${theme}`} aria-label={`Theme: ${theme}. Change theme`}>
            <ThemeIcon t={theme} />
          </button>
          <div class="acct">
            <button class="btn quiet sm" aria-haspopup="menu" aria-expanded={acct} onClick={() => setAcct(!acct)} style={{ minHeight: '44px' }}>
              {me.name.split(' ')[0]} ▾
            </button>
            {acct && <div class="dropdown" role="menu">
              <div class="who"><b>{me.name}</b><span class="muted">{me.email}</span></div>
              <a href="/account" role="menuitem">Account</a>
              <button role="menuitem" onClick={async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); location.href = '/login'; }}>Sign out</button>
            </div>}
          </div>
          <button class="btn quiet icon menu-btn" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>☰</button>
        </div>
      </div>
    </header>
  );
}

function ThemeIcon({ t }: { t: Theme }) {
  const p = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' as const, 'aria-hidden': true };
  if (t === 'dark') return <svg {...p}><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>;
  if (t === 'light') return <svg {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>;
  return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" /></svg>;
}

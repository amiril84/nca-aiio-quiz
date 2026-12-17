import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import './styles.css';
import { api } from './lib/api';
import { installLinkInterceptor, match, navigate, useLocation } from './lib/router';
import { Spinner, Toasts } from './components/ui';
import { TopBar } from './components/TopBar';
import { AuthPage } from './pages/Auth';
import { Home } from './pages/Home';
import { DrillSetup } from './pages/Drill';
import { Player } from './pages/Player';
import { Results } from './pages/Results';
import { Progress } from './pages/Progress';
import { Account } from './pages/Account';
import { Admin } from './pages/admin/Admin';

export interface Me { id: string; email: string; name: string; role: 'admin' | 'learner' }

function App() {
  const loc = useLocation();
  const path = loc.split('?')[0];
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  useEffect(() => {
    api<Me>('/me').then(setMe).catch(() => setMe(null));
    const f = () => setMe(null);
    window.addEventListener('unauthorized', f);
    return () => window.removeEventListener('unauthorized', f);
  }, []);

  useEffect(() => {
    if (me === null && !['/login', '/register'].includes(path)) navigate(`/login?next=${encodeURIComponent(loc)}`, true);
    if (me && ['/login', '/register'].includes(path)) navigate('/', true);
    if (me && me.role !== 'admin' && path.startsWith('/admin')) navigate('/', true);
  }, [me, path]);

  useEffect(() => { document.body.classList.toggle('playing', path.startsWith('/s/')); }, [path]);

  if (me === undefined) return <Spinner />;
  if (me === null) return <><AuthPage onSignedIn={u => { setMe(u); const next = new URLSearchParams(location.search).get('next'); navigate(next && next.startsWith('/') && !next.startsWith('//') ? next : '/', true); }} /><Toasts /></>;

  let page;
  let m: Record<string, string> | null;
  if (path === '/') page = <Home me={me} />;
  else if (path === '/drill') page = <DrillSetup />;
  else if ((m = match('/s/:id', path))) page = <Player id={m.id} key={m.id} />;
  else if ((m = match('/r/:id', path))) page = <Results id={m.id} key={m.id} />;
  else if (path === '/progress') page = <Progress />;
  else if (path === '/account') page = <Account me={me} onChange={setMe} />;
  else if (path.startsWith('/admin') && me.role === 'admin') page = <Admin path={path} />;
  else page = <div class="wrap empty"><h2>Page not found</h2><p><a href="/">Go to Home</a></p></div>;

  const playing = path.startsWith('/s/');
  return <>
    {!playing && <TopBar me={me} path={path} />}
    <main id="main">{page}</main>
    {!playing && <footer class="wrap footer">
      Unofficial study material, not affiliated with, sponsored by or endorsed by NVIDIA. NVIDIA product names are trademarks of NVIDIA Corporation.
      Questions come from the <a href="https://nca-aiio.masaril.dev" target="_blank" rel="noopener">NCA-AIIO Master Study Hub</a>.
      We store only your name, email and quiz activity.
    </footer>}
    <Toasts />
  </>;
}

installLinkInterceptor();
render(<App />, document.getElementById('app')!);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

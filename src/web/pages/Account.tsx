import { useState } from 'preact/hooks';
import type { Me } from '../main';
import { api } from '../lib/api';
import { getTheme, setTheme } from '../components/TopBar';
import { Modal, Seg, useTitle } from '../components/ui';

export function Account({ me }: { me: Me; onChange: (m: Me | null) => void }) {
  useTitle('Account');
  const [theme, setT] = useState(getTheme());
  const [confirm, setConfirm] = useState(false);
  return (
    <div class="wrap" style={{ maxWidth: '760px' }}>
      <h1 style={{ marginTop: '26px' }}>Account</h1>
      <div class="panel" style={{ marginTop: '18px' }}>
        <p class="small" style={{ margin: 0 }}>Name</p><p><b>{me.name}</b></p>
        <p class="small" style={{ margin: 0 }}>Email</p><p><b>{me.email}</b></p>
        <p class="small" style={{ margin: 0 }}>Role</p><p style={{ marginBottom: 0 }}><b>{me.role === 'admin' ? 'Admin' : 'Learner'}</b></p>
      </div>
      <h2>Appearance</h2>
      <Seg label="Theme" value={theme} onChange={t => { setTheme(t); setT(t); }} options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} />
      <h2>Sessions</h2>
      <p class="muted">You stay signed in on each device for 30 days. Signing out everywhere ends the sessions on all your devices.</p>
      <div class="btns">
        <button class="btn ghost" onClick={async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); location.href = '/login'; }}>Sign out</button>
        <button class="btn warn" onClick={() => setConfirm(true)}>Sign out everywhere</button>
      </div>
      {confirm && <Modal title="Sign out everywhere?" onClose={() => setConfirm(false)}>
        <p>You will need a new login code on every device, including this one.</p>
        <div class="btns"><button class="btn ghost" onClick={() => setConfirm(false)}>Cancel</button>
          <button class="btn danger" onClick={async () => { await api('/auth/logout-all', { method: 'POST' }).catch(() => {}); location.href = '/login'; }}>Sign out everywhere</button></div>
      </Modal>}
    </div>
  );
}

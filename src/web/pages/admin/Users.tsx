import { useEffect, useState } from 'preact/hooks';
import { api, ApiError } from '../../lib/api';
import { navigate } from '../../lib/router';
import { fmtDate, fmtDateTime, fmtInvite } from '../../lib/format';
import { Modal, Spinner, toast } from '../../components/ui';
import { ProgressView } from '../Progress';

interface U { id: string; email: string; name: string; role: string; status: string; created_at: string; last_active_at: string | null; invitation_code: string | null; completed: number; avg_mock: number | null }

export function Users() {
  const [list, setList] = useState<U[] | null>(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'created' | 'active' | 'name' | 'score'>('created');
  useEffect(() => { api<U[]>('/admin/users').then(setList); }, []);
  if (!list) return <Spinner />;
  const rows = list.filter(u => !q || (u.name + ' ' + u.email).toLowerCase().includes(q.toLowerCase())).sort((a, b) =>
    sort === 'name' ? a.name.localeCompare(b.name) : sort === 'active' ? String(b.last_active_at).localeCompare(String(a.last_active_at))
      : sort === 'score' ? (b.avg_mock ?? -1) - (a.avg_mock ?? -1) : b.created_at.localeCompare(a.created_at));
  return (
    <div>
      <h2 style={{ marginTop: '16px' }}>Users <span class="small">({list.length})</span></h2>
      <div class="toolbar">
        <input type="search" placeholder="Search name or email" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} aria-label="Search users" />
        <select value={sort} onChange={e => setSort((e.target as HTMLSelectElement).value as any)} aria-label="Sort">
          <option value="created">Newest first</option><option value="active">Last active</option><option value="name">Name</option><option value="score">Avg mock score</option>
        </select>
      </div>
      <div class="scroll"><table class="t">
        <thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Registered</th><th>Last active</th><th class="n" style={{ textAlign: 'right' }}>Sessions</th><th class="n" style={{ textAlign: 'right' }}>Avg mock</th><th>Invite</th></tr></thead>
        <tbody>{rows.map(u => (
          <tr class="click" onClick={() => navigate(`/admin/users/${u.id}`)}>
            <td><a href={`/admin/users/${u.id}`}>{u.name}</a>{u.role === 'admin' && <> <span class="chip">Admin</span></>}</td>
            <td>{u.email}</td>
            <td><span class={`st-${u.status}`}>{u.status === 'active' ? 'Active' : 'Inactive'}</span></td>
            <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(u.created_at)}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(u.last_active_at)}</td>
            <td class="n">{u.completed}</td>
            <td class="n">{u.avg_mock != null ? `${u.avg_mock}%` : '—'}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{u.invitation_code ? fmtInvite(u.invitation_code) : '—'}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}

export function UserDetail({ id }: { id: string }) {
  const [d, setD] = useState<{ user: any; sessions: any[] } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const load = () => api(`/admin/users/${id}`).then(setD);
  useEffect(() => { load(); }, [id]);
  if (!d) return <Spinner />;
  const u = d.user;
  const act = u.status === 'active' ? 'deactivate' : 'activate';
  return (
    <div>
      <p style={{ marginTop: '16px' }}><a href="/admin/users">← All users</a></p>
      <div class="section-head" style={{ marginTop: '6px' }}>
        <div><h2 style={{ margin: 0 }}>{u.name}</h2><span class="muted">{u.email} · {u.role} · registered {fmtDate(u.created_at)}{u.invitation_code ? ` · invite ${fmtInvite(u.invitation_code)}` : ''}</span></div>
        {u.role !== 'admin' && <button class={`btn ${act === 'deactivate' ? 'warn' : ''}`} onClick={() => setConfirm(true)}>{act === 'deactivate' ? 'Deactivate' : 'Reactivate'}</button>}
      </div>
      <p>Status: <span class={`st-${u.status}`}>{u.status === 'active' ? 'Active' : 'Inactive'}</span></p>
      <h3>Recent sessions</h3>
      <div class="scroll"><table class="t">
        <thead><tr><th>Started</th><th>Session</th><th>Mode</th><th>Status</th><th class="n" style={{ textAlign: 'right' }}>Score</th></tr></thead>
        <tbody>{d.sessions.map(s => <tr>
          <td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(s.started_at)}</td>
          <td>{s.status === 'completed' ? <a href={`/r/${s.id}`}>{s.title}</a> : s.title}</td>
          <td>{s.submode === 'exam' ? 'Exam' : 'Study'}</td><td>{s.status === 'completed' ? 'Finished' : 'In progress'}</td>
          <td class="n">{s.score_correct != null ? `${Math.round((100 * s.score_correct) / s.score_total)}%` : '—'}</td>
        </tr>)}{!d.sessions.length && <tr><td colSpan={5} class="muted">No sessions yet.</td></tr>}</tbody>
      </table></div>
      <h3>Progress</h3>
      <ProgressView userId={id} />
      {confirm && <Modal title={`${act === 'deactivate' ? 'Deactivate' : 'Reactivate'} ${u.name}?`} onClose={() => setConfirm(false)}>
        <p>{act === 'deactivate' ? 'They are signed out everywhere and cannot request login codes until reactivated. Their history is kept.' : 'They can sign in again with a login code.'}</p>
        <div class="btns"><button class="btn ghost" onClick={() => setConfirm(false)}>Cancel</button>
          <button class={`btn ${act === 'deactivate' ? 'danger' : ''}`} onClick={async () => {
            try { await api(`/admin/users/${id}/${act}`, { method: 'POST' }); toast(act === 'deactivate' ? 'User deactivated.' : 'User reactivated.'); } catch (e) { toast((e as ApiError).message, 'err'); }
            setConfirm(false); load();
          }}>{act === 'deactivate' ? 'Deactivate' : 'Reactivate'}</button></div>
      </Modal>}
    </div>
  );
}

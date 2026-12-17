import { useEffect, useState } from 'preact/hooks';
import { api, ApiError } from '../../lib/api';
import { fmtDate, fmtInvite } from '../../lib/format';
import { copyText, Modal, Seg, Spinner, toast } from '../../components/ui';

interface Invitation { id: string; code: string; note: string | null; created_at: string; expires_at: string; status: string; used_by_name?: string; used_by_email?: string; used_at?: string }

export function whatsappMessage(inv: Invitation) {
  const name = inv.note && !/^\+?[\d\s()-]+$/.test(inv.note) ? inv.note.split(/[,(]/)[0].trim() : 'there';
  const code = fmtInvite(inv.code);
  const until = new Date(inv.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const link = `${location.origin}/register?code=${code}`;
  return `Hi ${name}! 👋

You're invited to NCA-AIIO Quiz, a practice app for the NVIDIA-Certified Associate: AI Infrastructure and Operations (NCA-AIIO) exam.

Your invitation code: *${code}*
(valid until ${until}, single use)

How to join:
1. Open ${link}
2. Enter your name and email
3. Type the 6-digit code we email you

After that, sign in any time with your email. We'll send you a fresh login code each time, no password needed.

Good luck with your prep! 🚀`;
}

function ShareBox({ inv }: { inv: Invitation }) {
  const msg = whatsappMessage(inv);
  return <>
    <p style={{ margin: '0 0 6px' }}>Code <b style={{ fontSize: '22px', letterSpacing: '1px' }}>{fmtInvite(inv.code)}</b> · valid until {fmtDate(inv.expires_at)}</p>
    <div class="msg-box">{msg}</div>
    <div class="btns" style={{ marginTop: '12px' }}>
      <button class="btn" data-autofocus onClick={async () => toast((await copyText(msg)) ? 'Message copied.' : 'Copy failed. Select the text and copy it.', '')}>Copy message</button>
      <a class="btn green" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener">Open in WhatsApp</a>
      <button class="btn ghost" onClick={async () => toast((await copyText(fmtInvite(inv.code))) ? 'Code copied.' : 'Copy failed.')}>Copy code</button>
    </div>
  </>;
}

export function Invitations() {
  const [list, setList] = useState<Invitation[] | null>(null);
  const [filter, setFilter] = useState<'all' | 'active' | 'used' | 'expired' | 'revoked'>('all');
  const [creating, setCreating] = useState(false);
  const [note, setNote] = useState('');
  const [shown, setShown] = useState<Invitation | null>(null);
  const [revoke, setRevoke] = useState<Invitation | null>(null);
  const load = () => api<Invitation[]>('/admin/invitations').then(setList);
  useEffect(() => { load(); }, []);

  const create = async () => {
    try {
      const inv = await api<Invitation>('/admin/invitations', { body: { note } });
      setCreating(false); setNote(''); setShown(inv); load();
    } catch (e) { toast((e as ApiError).message, 'err'); }
  };
  const rows = (list || []).filter(i => filter === 'all' || i.status === filter);
  return (
    <div>
      <div class="section-head" style={{ marginTop: '16px' }}><h2>Invitations</h2><button class="btn" onClick={() => setCreating(true)}>New invitation</button></div>
      <p class="muted">Codes are single use and valid for 7 days. Send the ready-made message over WhatsApp.</p>
      <div class="toolbar"><Seg label="Status" value={filter} onChange={setFilter} options={[['all', 'All'], ['active', 'Active'], ['used', 'Used'], ['expired', 'Expired'], ['revoked', 'Revoked']]} /></div>
      {!list ? <Spinner /> : <div class="scroll"><table class="t">
        <thead><tr><th>Code</th><th>Note</th><th>Created</th><th>Expires</th><th>Status</th><th></th></tr></thead>
        <tbody>{rows.map(i => (
          <tr>
            <td style={{ whiteSpace: 'nowrap' }}><b>{fmtInvite(i.code)}</b></td>
            <td>{i.note || <span class="muted">—</span>}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(i.created_at)}</td>
            <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(i.expires_at)}</td>
            <td><span class={`st-${i.status}`}>{i.status[0].toUpperCase() + i.status.slice(1)}</span>
              {i.status === 'used' && <div class="small">by {i.used_by_name} ({i.used_by_email}) on {fmtDate(i.used_at)}</div>}</td>
            <td><div class="btns" style={{ flexWrap: 'nowrap' }}>
              {i.status === 'active' && <><button class="btn ghost sm" onClick={() => setShown(i)}>Message</button><button class="btn warn sm" onClick={() => setRevoke(i)}>Revoke</button></>}
            </div></td>
          </tr>
        ))}{!rows.length && <tr><td colSpan={6} class="muted">No invitations.</td></tr>}</tbody>
      </table></div>}

      {creating && <Modal title="New invitation" onClose={() => setCreating(false)}>
        <label class="f" for="note">Recipient note <span class="small">(optional, only you see it)</span></label>
        <input id="note" type="text" value={note} maxLength={120} placeholder="e.g. Budi, +62 812…" onInput={e => setNote((e.target as HTMLInputElement).value)} data-autofocus />
        <p class="small">If the note starts with a name, the message greets them by that name.</p>
        <div class="btns"><button class="btn quiet" onClick={() => setCreating(false)}>Cancel</button><button class="btn" onClick={create}>Create invitation</button></div>
      </Modal>}
      {shown && <Modal title="Invitation ready" onClose={() => setShown(null)}><ShareBox inv={shown} /><div class="btns"><button class="btn quiet" onClick={() => setShown(null)}>Done</button></div></Modal>}
      {revoke && <Modal title={`Revoke ${fmtInvite(revoke.code)}?`} onClose={() => setRevoke(null)}>
        <p>The code stops working immediately.</p>
        <div class="btns"><button class="btn ghost" onClick={() => setRevoke(null)}>Keep it</button>
          <button class="btn danger" onClick={async () => { try { await api(`/admin/invitations/${revoke.id}/revoke`, { method: 'POST' }); toast('Invitation revoked.'); } catch (e) { toast((e as ApiError).message, 'err'); } setRevoke(null); load(); }}>Revoke</button></div>
      </Modal>}
    </div>
  );
}
